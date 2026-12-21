package app.simplecapital.expenses;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Pure, local parser for the small set of bank notification shapes shown in the balance review. */
final class BankNotificationParser {
    private static final Pattern AMOUNT = Pattern.compile(
            "R\\$\\s*([0-9]{1,3}(?:\\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})",
            Pattern.CASE_INSENSITIVE);
    // OTP/declined/reversed/scheduled/bill-and-limit notices never become a preview row, even when
    // they also mention an approved purchase or payment ("compra não aprovada", "estorno da compra
    // aprovada", "código para confirmar a compra"). Balance/bill information on its own ("seu saldo
    // atual é…", "sua fatura fechou em…") has no purchase/payment/Pix verb below, so it is rejected
    // by type() without also dropping a real purchase that merely footnotes the balance.
    private static final Pattern EXCLUDED = Pattern.compile(
            "negad|recusad|cancelad|estorn|reembols|tentativa|codigo|senha|\\botp\\b|limite"
                    + "|fatura fechada|fatura disponivel|fechamento da fatura|vencimento|agendad"
                    + "|nao (foi )?(aprovad|realizad|confirmad|efetuad)");
    private static final Pattern CARD_LAST4 = Pattern.compile(
            "(?i)(?:final|terminando em|terminado em)\\s*:?\\s*(\\d{4})(?!\\d)"
                    + "|[*\\u2022\\u00b7]{2,}\\s*(\\d{4})(?!\\d)");
    // Where a merchant/counterparty name ends: the card tail, the amount, a date/time, or the
    // sentence end. The name itself is captured raw (case and accents kept) for display only.
    private static final String NAME_END =
            "(?=\\s+(?:para o cart[aã]o|no cart[aã]o|com o cart[aã]o|cart[aã]o final|final\\s*:?\\s*\\d{4}"
                    + "|no valor|via pix|pelo pix|em\\s+\\d{1,2}/|[aà]s\\s+\\d|[-\\u2013]\\s*cart[aã]o)\\b"
                    + "|\\s*[.,;]|$)";
    private static final Pattern[] MERCHANT = {
            // Nubank today: "Compra de R$ 35,00 APROVADA em VIVO LITE*VIVO EASY para o cartão com final 1073."
            Pattern.compile("(?i)\\b(?:aprovada|realizada|confirmada|efetuada)\\s+em\\s+(.+?)" + NAME_END),
            // "Compra em MERCADO LIVRE aprovada" / "compra no crédito em LOJA realizada"
            Pattern.compile("(?i)\\bcompra\\b[^.]{0,40}?\\bem\\s+(.+?)(?=\\s+(?:aprovada|realizada|confirmada|efetuada)\\b)"),
            // "…no valor de R$ 89,90 em MERCADO LIVRE" (Inter) and any amount-then-place shape
            Pattern.compile("(?i)R\\$\\s*[0-9.,]+\\s+em\\s+(.+?)" + NAME_END),
            // "Você pagou R$ 59,99 para Netflix", "Pix enviado de R$ 150,00 para João Pedro"
            Pattern.compile("(?i)\\b(?:pagou|pagamento|pix enviado|pix realizado|transfer[eê]ncia (?:enviada|realizada))"
                    + "\\b[^.]{0,80}?\\bpara\\s+(.+?)" + NAME_END),
            // "Você recebeu um Pix de R$ 25,00 de Maria Silva" — the payer, after the amount
            Pattern.compile("(?i)R\\$\\s*[0-9.,]+\\s+de\\s+(.+?)" + NAME_END),
    };
    private static final Pattern MERCHANT_REJECT = Pattern.compile(
            "(?i)^(seu|sua|seus|suas|o|a|os|as|um|uma|conta|cart[aã]o|cr[eé]dito|d[eé]bito|pix|valor|dia|data|total|fatura|boleto)\\b"
                    + "|R\\$|\\bfinal\\s*:?\\s*\\d{4}\\b");
    private static final long MAX_CENTS = 100_000_000_000L;
    private static final long MAX_AGE_MS = 24L * 60 * 60 * 1000;
    private static final long FUTURE_TOLERANCE_MS = 60_000L;

    static final class Parsed {
        final String bank;
        final String kind;
        final long cents;
        final String merchant;
        final String cardLast4;

        Parsed(String bank, String kind, long cents, String merchant, String cardLast4) {
            this.bank = bank;
            this.kind = kind;
            this.cents = cents;
            this.merchant = merchant;
            this.cardLast4 = cardLast4;
        }
    }

    private BankNotificationParser() { }

    static Parsed parse(String packageName, String raw, long postTime, long now) {
        String bank = bankForPackage(packageName);
        if (bank.isEmpty() || postTime < now - MAX_AGE_MS || postTime > now + FUTURE_TOLERANCE_MS) return null;
        String text = normalized(raw);
        if (EXCLUDED.matcher(text).find()) return null;
        String kind = type(text);
        if (kind.isEmpty()) return null;
        String source = raw == null ? "" : raw;
        Matcher match = AMOUNT.matcher(source);
        if (!match.find()) return null;
        long cents;
        try {
            cents = Long.parseLong(match.group(1).replace(".", "").replace(",", ""));
        } catch (NumberFormatException e) {
            return null;
        }
        if (cents <= 0 || cents > MAX_CENTS) return null;
        return new Parsed(bank, kind, cents, merchant(source), cardLast4(source));
    }

    static String bankForPackage(String packageName) {
        switch (packageName == null ? "" : packageName) {
            case "com.nu.production": return "nubank";
            case "com.c6bank.app": return "c6";
            case "br.com.intermedium": return "inter";
            case "com.picpay": return "picpay";
            case "com.mercadopago.wallet": return "mercadopago";
            case "com.recarga.recarga": return "recargapay";
            case "com.bradesco":
            case "br.com.bradesco.cartoes": return "bradesco";
            // 99Pay standalone app (Google Play: com.pay99.wallet, 99 Tecnologia).
            // The main 99 app (com.taxis99) also hosts a 99Pay tab, but its notices are
            // mostly rides/food, so it stays out on purpose.
            case "com.pay99.wallet": return "99pay";
            // InfinitePay (Google Play: io.cloudwalk.infinitepaydash, CloudWalk).
            case "io.cloudwalk.infinitepaydash": return "infinitepay";
            default:
                // Plausible variants of the two above (a renamed/flavoured build keeps the
                // brand in the package); anything else stays unknown.
                String pkg = packageName == null ? "" : packageName.toLowerCase(Locale.ROOT);
                if (pkg.contains("pay99") || pkg.contains("99pay")) return "99pay";
                if (pkg.contains("infinitepay")) return "infinitepay";
                return "";
        }
    }

    private static String normalized(String text) {
        return Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT);
    }

    private static String type(String text) {
        if (text.matches("(?s).*(pix recebido|recebeu (um )?pix|pix de r\\$ [0-9.,]+ recebido"
                + "|recebeu r\\$ [0-9.,]+ via pix).*")) return "Pix recebido";
        if (text.matches("(?s).*(transferencia recebida).*")) return "Transferência recebida";
        if (text.matches("(?s).*(pagamento recebido|recebeu um pagamento).*")) return "Pagamento recebido";
        // InfinitePay card sales: money in, like a received payment.
        if (text.matches("(?s).*(\\bvenda\\b[^.]{0,40}?\\b(aprovada|realizada|confirmada|efetuada)\\b"
                + "|voce vendeu).*")) return "Venda recebida";
        if (text.matches("(?s).*(pix enviado|pix realizado|pix realizada|enviou (um )?pix|pix de r\\$ [0-9.,]+ enviado"
                + "|enviou r\\$ [0-9.,]+ via pix).*")) return "Pix enviado";
        if (text.matches("(?s).*(transferencia (enviada|realizada)).*")) return "Transferência enviada";
        // The approval word may sit before the amount ("compra no crédito aprovada"), after it
        // ("compra de R$ 35,00 aprovada em…"), or after the merchant — but always in the same
        // sentence as "compra", so a stray "aprovado" (limit, credit) never counts on its own.
        if (text.matches("(?s).*\\bcompra\\b[^.]{0,80}?\\b(aprovada|realizada|confirmada|efetuada)\\b.*")
                || text.matches("(?s).*(compra no valor|fez uma compra).*")) return "Compra";
        if (text.matches("(?s).*\\bpagamento\\b[^.]{0,80}?\\b(aprovado|realizado|confirmado|efetuado|com sucesso)\\b.*")
                || text.matches("(?s).*(voce pagou|fez um pagamento).*")) return "Pagamento";
        return "";
    }

    private static String merchant(String raw) {
        for (Pattern pattern : MERCHANT) {
            Matcher match = pattern.matcher(raw);
            if (!match.find()) continue;
            String name = match.group(1).trim().replaceAll("[\\s.,;:!-]+$", "");
            if (name.length() < 2 || name.length() > 64 || !name.matches("(?s).*[\\p{L}].*")
                    || MERCHANT_REJECT.matcher(name).find()) continue;
            return name;
        }
        return "";
    }

    private static String cardLast4(String raw) {
        Matcher match = CARD_LAST4.matcher(raw);
        if (!match.find()) return "";
        return match.group(1) != null ? match.group(1) : match.group(2);
    }
}

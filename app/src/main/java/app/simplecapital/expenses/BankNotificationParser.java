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
    private static final Pattern EXCLUDED = Pattern.compile(
            "negad|recusad|cancelad|estorn|tentativa|codigo|senha|limite|fatura fechada|vencimento|agendad");
    private static final long MAX_CENTS = 100_000_000_000L;
    private static final long MAX_AGE_MS = 24L * 60 * 60 * 1000;
    private static final long FUTURE_TOLERANCE_MS = 60_000L;

    static final class Parsed {
        final String bank;
        final String kind;
        final long cents;

        Parsed(String bank, String kind, long cents) {
            this.bank = bank;
            this.kind = kind;
            this.cents = cents;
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
        Matcher match = AMOUNT.matcher(raw == null ? "" : raw);
        if (!match.find()) return null;
        long cents;
        try {
            cents = Long.parseLong(match.group(1).replace(".", "").replace(",", ""));
        } catch (NumberFormatException e) {
            return null;
        }
        return cents <= 0 || cents > MAX_CENTS ? null : new Parsed(bank, kind, cents);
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
            default: return "";
        }
    }

    private static String normalized(String text) {
        return Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT);
    }

    private static String type(String text) {
        if (text.matches("(?s).*(pix recebido|recebeu um pix|recebeu pix).*")) return "Pix recebido";
        if (text.matches("(?s).*(pix enviado|pix realizado|enviou um pix).*")) return "Pix enviado";
        if (text.matches("(?s).*(compra aprovada|compra realizada|compra no valor).*")) return "Compra";
        if (text.matches("(?s).*(pagamento realizado|pagamento confirmado|pagamento aprovado).*")) return "Pagamento";
        return "";
    }
}

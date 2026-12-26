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
    // OTP/declined/scheduled/limit notices never become a preview row, even when
    // they also mention an approved purchase or payment ("compra não aprovada",
    // "código para confirmar a compra"). Item 37 (paridade CapitalFlow 1.0.1130):
    // estorno/reembolso vira recebimento próprio e aviso de fatura (fechou/vence)
    // vira sugestão própria — nenhum dos dois é gasto, e nenhum lança sozinho.
    // Balance information on its own ("seu saldo atual é…") has no verb below,
    // so type() rejects it without dropping a purchase that footnotes the balance.
    private static final Pattern EXCLUDED = Pattern.compile(
            "negad|recusad|tentativa|codigo|senha|\\botp\\b|limite (aprovado|aumentou)"
                    + "|agendad|parcela venc|emprestimo (aprovado|pre-aprovado)"
                    + "|nao (foi )?(aprovad|realizad|confirmad|efetuad)"
                    // Ride/wallet noise that also carries an amount: coupons, discounts,
                    // fare estimates and credit promos are not a charge that happened.
                    + "|cupom|desconto|promocao|estimad|previsao|a partir de"
                    + "|(viagem|corrida) gratis|ganhe r\\$|creditos? (uber|99)");
    private static final Pattern CARD_LAST4 = Pattern.compile(
            "(?i)(?:final|terminando em|terminado em)\\s*:?\\s*(\\d{4})(?!\\d)"
                    + "|[*\\u2022\\u00b7]{2,}\\s*(\\d{4})(?!\\d)");
    // Where a merchant/counterparty name ends: the card tail, the amount, a date/time, or the
    // sentence end. The name itself is captured raw (case and accents kept) for display only.
    private static final String NAME_END =
            "(?=\\s+(?:para o cart[aã]o|no cart[aã]o|com o cart[aã]o|cart[aã]o final|final\\s*:?\\s*\\d{4}"
                    + "|no valor|via pix|pelo pix|em\\s+\\d{1,2}/|em\\s+\\d{1,2}\\s*(?:x|vezes|parcelas?)\\b"
                    + "|parcelad[oa]\\b|parcela\\s+\\d|[aà]s\\s+\\d|[-\\u2013]\\s*cart[aã]o|foi\\s+estornad[oa])\\b"
                    + "|\\s*[.,;]|$)";
    private static final Pattern[] MERCHANT = {
            // Quem mandou/recebeu rotulado (item 37): "Destinatário: João Pedro",
            // "Favorecido Maria Silva", "Pagador: Empresa X" — nos dois sentidos.
            Pattern.compile("(?i)\\b(?:destinat[aá]rio|favorecido|recebedor|benefici[aá]rio|pagador|remetente)"
                    + "\\s*:?\\s+(.+?)" + NAME_END),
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
    // Quem mandou (item 39, paridade CapitalFlow 1.0.1132): mais redações
    // p/ o nome já sugerir o cliente; só o nome curto fica, texto bruto nunca.
    private static final Pattern PAYER_LABEL = Pattern.compile(
            "(?i)\\b(?:pagador|remetente|origem|enviado por|transferido por|quem enviou)\\s*:?\\s+(.+?)" + NAME_END);
    private static final Pattern PAYER_AFTER_DE = Pattern.compile(
            "(?:recebeu|recebido|recebimento)[^.]{0,60}?\\bde\\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ' .-]{2,47}?)(?:\\.|,|;| via| pelo| no | na | em sua| -| R\\$|$)",
            Pattern.UNICODE_CASE);
    private static final Pattern PAYER_PIX_DE = Pattern.compile(
            "(?:pix|transfer[eê]ncia|pagamento|recebimento)\\s+(?:recebid[oa]\\s+)?de\\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ' .-]{2,47}?)(?:\\.|,|;| via| pelo| no | na | em sua| -| R\\$|$)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern PAYER_SENT = Pattern.compile(
            "^\\s*([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ' .-]{2,47}?)\\s+(?:enviou|transferiu|pagou|mandou|fez um pix)\\b",
            Pattern.UNICODE_CASE);
    private static final Pattern PAYER_AFTER_DE_LOWER = Pattern.compile(
            "(?:recebeu|recebido)[^.]{0,40}?\\bde\\s+([a-zà-öø-ÿ][a-zà-öø-ÿ' .-]{4,47}?)(?:\\.|,|;| via| pelo| no | na | em sua| -| R\\$|$)",
            Pattern.UNICODE_CASE);
    private static final Pattern MERCHANT_REJECT = Pattern.compile(
            "(?i)^(seu|sua|seus|suas|o|a|os|as|um|uma|conta|cart[aã]o|cr[eé]dito|d[eé]bito|pix|valor|dia|data|total|fatura|boleto|voc[eê])\\b"
                    + "|R\\$|\\bfinal\\s*:?\\s*\\d{4}\\b");
    // Conta × cartão explícito no texto (item 37); sem pista, o modo é chute
    // sinalizado (modeKnown=false, "a conferir"), nunca certeza silenciosa.
    // Carteira (Samsung Pay/Google Carteira) é cartão de banco desconhecido.
    private static final Pattern CARD_EXPLICIT = Pattern.compile(
            "cartao de credito|no credito|compra no cartao|final\\s*:?\\s*\\d{4}");
    private static final Pattern ACCOUNT_EXPLICIT = Pattern.compile(
            "pix|transferencia|debito|conta corrente|conta digital|boleto|saque|tarifa|salario|beneficio|recarga");
    // Compra parcelada reconhecida no texto (item 32, paridade CapitalFlow
    // 1.0.1128): só número/total e o sentido do valor atravessam para a
    // conferência, nunca o texto bruto. Padrão explícito reconhece; padrão
    // nu "2/10" ou "10x" solto sinaliza ambíguo — nunca chuta em silêncio.
    private static final Pattern INSTALLMENT_EXPLICIT = Pattern.compile(
            "parc(?:ela)?\\.?\\s*(\\d{1,2})\\s*(?:de|/)\\s*(\\d{1,2})\\b",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INSTALLMENT_PER = Pattern.compile(
            "\\b(\\d{1,2})\\s*(?:x|parcelas?)\\s+de\\s+R\\$\\s*([\\d.]{1,15}(?:,\\d{2})?)?",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INSTALLMENT_TOTAL = Pattern.compile(
            "\\b(?:parcelad[oa]\\s+)?em\\s+(\\d{1,2})\\s*(?:x|vezes|parcelas?)\\b(?!\\s+de\\s+R\\$)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INSTALLMENT_BARE = Pattern.compile(
            "(?<![0-9/])(?<![Ee][Mm] )(?<![Ee][Mm]  )(?<![Dd][Ii][Aa] )(?<![Dd][Ii][Aa]  )(?<![Dd][Aa][Tt][Aa] )(\\d{1,2})\\s*/\\s*(\\d{1,2})(?![0-9/])");
    private static final Pattern INSTALLMENT_LOOSE_X = Pattern.compile(
            "\\b(\\d{1,2})\\s*x\\b", Pattern.CASE_INSENSITIVE);
    private static final long MAX_CENTS = 100_000_000_000L;
    private static final long MAX_AGE_MS = 24L * 60 * 60 * 1000;
    private static final long FUTURE_TOLERANCE_MS = 60_000L;

    static final class Parsed {
        final String bank;
        final String kind;
        final long cents;
        final String merchant;
        final String cardLast4;
        // Parcela reconhecida (item 32): 0/"" quando o aviso não é parcelado.
        // installmentKind: "per" (valor é o da parcela), "total" (valor é o
        // total da compra) ou "amb" (ambíguo, conferir na janela).
        final int installmentNumber;
        final int installmentTotal;
        final String installmentKind;
        final boolean installmentAmbiguous;
        // Conta × cartão (item 37): "card"/"account"; modeKnown=false é chute
        // sinalizado ("a conferir"), nunca certeza silenciosa.
        final String mode;
        final boolean modeKnown;

        Parsed(String bank, String kind, long cents, String merchant, String cardLast4) {
            this(bank, kind, cents, merchant, cardLast4, 0, 0, "", false, "", false);
        }

        Parsed(String bank, String kind, long cents, String merchant, String cardLast4,
               int installmentNumber, int installmentTotal, String installmentKind,
               boolean installmentAmbiguous, String mode, boolean modeKnown) {
            this.bank = bank;
            this.kind = kind;
            this.cents = cents;
            this.merchant = merchant;
            this.cardLast4 = cardLast4;
            this.installmentNumber = installmentNumber;
            this.installmentTotal = installmentTotal;
            this.installmentKind = installmentKind;
            this.installmentAmbiguous = installmentAmbiguous;
            this.mode = mode;
            this.modeKnown = modeKnown;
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
        // A ride notice names streets/driver, not a merchant: the suggestion's
        // payee is the ride brand itself (filled in by the inbox).
        String merchant = "Corrida".equals(kind) ? "" : merchant(source, kind);
        // Parcela só em compra (saída no cartão): recebimento/fatura/corrida
        // nunca viram compra parcelada por um "10x" qualquer no texto.
        Installment inst = "Compra".equals(kind) ? installment(source, cents) : null;
        // Compra parcelada é no cartão: modo conhecido mesmo sem "cartão"
        // explícito no texto (carteira continua banco desconhecido).
        String[] mode = inst != null && !"samsungpay".equals(bank) && !"googlewallet".equals(bank)
                ? new String[]{"card", "true"}
                : mode(bank, kind, text);
        if (inst == null)
            return new Parsed(bank, kind, cents, merchant, cardLast4(source),
                    0, 0, "", false, mode[0], Boolean.parseBoolean(mode[1]));
        return new Parsed(bank, kind, cents, merchant, cardLast4(source),
                inst.number, inst.total, inst.kind, inst.ambiguous,
                mode[0], Boolean.parseBoolean(mode[1]));
    }

    /* Conta × cartão (item 37, mesma regra do CapitalFlow): pista explícita
       vence; carteira é cartão de banco desconhecido (chute sinalizado);
       aviso de fatura é do cartão; pagamento de fatura sai da conta;
       estorno sem pista pode voltar p/ conta ou p/ limite do cartão;
       compra/pagamento sem pista é chute de cartão "a conferir". */
    private static String[] mode(String bank, String kind, String text) {
        if ("samsungpay".equals(bank) || "googlewallet".equals(bank))
            return new String[]{"card", "false"};
        if ("Aviso de fatura".equals(kind)) return new String[]{"card", "true"};
        if ("Pagamento de fatura".equals(kind)) return new String[]{"account", "true"};
        boolean card = CARD_EXPLICIT.matcher(text).find();
        boolean account = ACCOUNT_EXPLICIT.matcher(text).find();
        if (card && !account) return new String[]{"card", "true"};
        if (account && !card) return new String[]{"account", "true"};
        if (card && account) {
            // Débito com final é o cartão de débito da conta, não crédito.
            if (text.contains("debito")) return new String[]{"account", "true"};
            return new String[]{"card", "false"};
        }
        boolean income = kind.endsWith("recebido") || kind.endsWith("recebida")
                || "Estorno/reembolso".equals(kind) || "Salário/benefício".equals(kind);
        if (income)
            return new String[]{"account", "Estorno/reembolso".equals(kind) ? "false" : "true"};
        return new String[]{"card", "false"};
    }

    /* Catálogo de fontes financeiras reconhecíveis (item 37, mesmo do
       CapitalFlow 1.0.1130): 33 pacotes conferidos nas listagens oficiais
       da Play Store em 26/12/2026. Estar no catálogo NÃO liga leitura
       nenhuma: captura exige permissão do Android + fonte marcada por
       ele; instalada e não marcada é sinalizada, nunca lida em silêncio.
       O <queries> do manifesto espelha esta lista p/ a detecção de
       instalados funcionar no Android 11+. */
    static final String[] PACKAGES = {
            "com.bradesco", "com.nu.production", "com.c6bank.app", "br.com.intermedium",
            "com.picpay", "com.mercadopago.wallet", "com.pay99.wallet",
            "io.cloudwalk.infinitepaydash", "com.recarga.recarga", "br.com.bradesco.cartoes",
            "com.samsung.android.spay", "com.samsung.android.spayfw", "com.ubercab", "com.taxis99",
            "com.itau", "br.com.bb.android", "br.com.gabba.Caixa", "br.gov.caixa.tem",
            "com.santander.app", "br.com.uol.ps.myaccount", "br.com.sicoobnet",
            "br.com.sicredimobi.smart", "br.com.banrisul", "br.com.neon",
            "br.com.bradesco.next", "br.com.digio", "br.livetouch.safra.net",
            "br.com.bancopan.cartoes", "br.com.bancobmg.bancodigital",
            "com.btg.pactual.digital.mobile", "br.com.xp.carteira",
            "co.stone.banking.mobile.flagship", "com.google.android.apps.walletnfcrel"
    };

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
            // Catálogo amplo (item 37): bancos/financeiras detectáveis.
            case "com.itau": return "itau";
            case "br.com.bb.android": return "bb";
            case "br.com.gabba.Caixa": return "caixa";
            case "br.gov.caixa.tem": return "caixatem";
            case "com.santander.app": return "santander";
            case "br.com.uol.ps.myaccount": return "pagbank";
            case "br.com.sicoobnet": return "sicoob";
            case "br.com.sicredimobi.smart": return "sicredi";
            case "br.com.banrisul": return "banrisul";
            case "br.com.neon": return "neon";
            case "br.com.bradesco.next": return "next";
            case "br.com.digio": return "digio";
            case "br.livetouch.safra.net": return "safra";
            case "br.com.bancopan.cartoes": return "pan";
            case "br.com.bancobmg.bancodigital": return "bmg";
            case "com.btg.pactual.digital.mobile": return "btg";
            case "br.com.xp.carteira": return "xp";
            case "co.stone.banking.mobile.flagship": return "stone";
            case "com.google.android.apps.walletnfcrel": return "googlewallet";
            // 99Pay standalone app (Google Play: com.pay99.wallet, 99 Tecnologia).
            case "com.pay99.wallet": return "99pay";
            // Radar parity (23/12/2026): Samsung Pay (Samsung Wallet, Google Play:
            // com.samsung.android.spay, Samsung Electronics), Uber rides
            // (com.ubercab, Uber Technologies) and 99 rides (com.taxis99, 99
            // Tecnologia). Packages checked against the store listings; the
            // notification wordings below are presumed, not yet validated on a
            // real device.
            case "com.samsung.android.spay":
            case "com.samsung.android.spayfw": return "samsungpay";
            case "com.ubercab": return "uber";
            case "com.taxis99": return "99";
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

    // Same-sentence spans below allow a dot before a digit: the thousand
    // separator in "R$ 1.000,00" is not a sentence end (item 32 tests).
    private static String type(String text) {
        if (text.matches("(?s).*(pix recebido|recebeu (um )?pix|pix de r\\$ [0-9.,]+ recebido"
                + "|recebeu r\\$ [0-9.,]+ via pix).*")) return "Pix recebido";
        if (text.matches("(?s).*(transferencia recebida).*")) return "Transferência recebida";
        // Salário/benefício e estorno/reembolso são recebimento (item 37),
        // antes de qualquer verbo de compra que o texto também cite
        // ("estorno da compra aprovada" não é compra nova).
        if (text.matches("(?s).*(salario (creditado|depositado|recebido|caiu)|proventos (creditados|depositados)"
                + "|beneficio (creditado|depositado|liberado)|recebeu (o |seu )?salario).*"))
            return "Salário/benefício";
        if (text.matches("(?s).*(estorno (recebido|realizado|de|do|da)|estornad[oa]"
                + "|reembolso (recebido|realizado|de)|devolucao (recebida|de|do|da)).*"))
            return "Estorno/reembolso";
        if (text.matches("(?s).*(pagamento recebido|recebeu um pagamento).*")) return "Pagamento recebido";
        // InfinitePay card sales: money in, like a received payment.
        if (text.matches("(?s).*(\\bvenda\\b(?:[^.]|\\.(?=\\d)){0,40}?\\b(aprovada|realizada|confirmada|efetuada)\\b"
                + "|voce vendeu).*")) return "Venda recebida";
        // Presumed ride receipts (Uber/99, not yet validated on a device): the ride
        // finished and cost/was charged an amount. Driver-arriving and estimate
        // notices have no such verb (and estimates are excluded above).
        if (text.matches("(?s).*\\b(viagem|corrida)\\b(?:[^.]|\\.(?=\\d)){0,60}?\\b(custou|finalizada|concluida|encerrada)\\b.*")
                || text.matches("(?s).*\\b(custou|total da (viagem|corrida)|recibo da (viagem|corrida)"
                        + "|pagou(?:[^.]|\\.(?=\\d)){0,40}?\\b(viagem|corrida)\\b).*")) return "Corrida";
        if (text.matches("(?s).*(pix enviado|pix realizado|pix realizada|enviou (um )?pix|pix de r\\$ [0-9.,]+ enviado"
                + "|enviou r\\$ [0-9.,]+ via pix).*")) return "Pix enviado";
        if (text.matches("(?s).*(transferencia (enviada|realizada)).*")) return "Transferência enviada";
        // The approval word may sit before the amount ("compra no crédito aprovada"), after it
        // ("compra de R$ 35,00 aprovada em…"), or after the merchant — but always in the same
        // sentence as "compra", so a stray "aprovado" (limit, credit) never counts on its own.
        if (text.matches("(?s).*\\bcompra\\b(?:[^.]|\\.(?=\\d)){0,80}?\\b(aprovada|realizada|confirmada|efetuada)\\b.*")
                || text.matches("(?s).*(compra no valor|fez uma compra).*")) return "Compra";
        // Card-bill payment ("pagamento da fatura do cartão realizado"): its own kind so the
        // review can classify it as paying the bill (no new expense), not a generic payment.
        if (text.matches("(?s).*(pagamento|pagou)(?:[^.]|\\.(?=\\d)){0,60}?\\bfatura\\b.*")
                || text.matches("(?s).*\\bfatura\\b(?:[^.]|\\.(?=\\d)){0,60}?\\b(paga|pago|quitada|baixada)\\b.*"))
            return "Pagamento de fatura";
        // Saídas nomeadas (item 37): boleto/saque/tarifa/recarga quando o
        // texto diz — antes do pagamento genérico p/ não perder o tipo.
        if (text.matches("(?s).*(boleto (pago|quitado)|pagamento do boleto|pagou (o |um )?boleto).*"))
            return "Boleto pago";
        if (text.matches("(?s).*(saque (realizado|efetuado|de r\\$)|voce sacou).*")) return "Saque";
        if (text.matches("(?s).*(tarifa (cobrada|de)|juros (cobrados|do rotativo)|iof (cobrado|de)"
                + "|encargos? (cobrados?|de)).*")) return "Tarifa/encargo";
        if (text.matches("(?s).*\\bpagamento\\b(?:[^.]|\\.(?=\\d)){0,80}?\\b(aprovado|realizado|confirmado|efetuado|com sucesso)\\b.*")
                || text.matches("(?s).*(voce pagou|fez um pagamento|conta paga).*")) return "Pagamento";
        if (text.matches("(?s).*(recarga (realizada|efetuada|de celular)|recarregou).*")) return "Recarga";
        // Aviso de fatura (fechou/vence/disponível) NÃO é gasto nem
        // pagamento: sugestão própria p/ conferir/pagar (item 37). Só
        // chega aqui sem verbo de compra/pagamento/Pix acima.
        if (text.matches("(?s).*(fatura (fechada|fechou|disponivel|vence|vencendo|em aberto)"
                + "|sua fatura|vencimento da fatura|pagamento minimo"
                + "|fatura do cartao (fecha|vence)).*")) return "Aviso de fatura";
        return "";
    }

    private static String cleanPayer(String value) {
        String clean = value.trim().replaceAll("[\\s.,;:!-]+$", "")
                .replaceAll("(?i)\\s+(via|pelo|por)\\s+(pix|transferência|transferencia).*$", "")
                .replaceAll("\\s*[-–]\\s*(banco|pix).*$", "")
                .replaceAll("[*•xX]{2,}.*$", "")
                .replaceAll("\\s+", " ").trim();
        if (clean.length() < 3 || clean.length() > 64) return "";
        String lower = normalized(clean);
        if (lower.startsWith("voce") || lower.startsWith("sua conta") || lower.startsWith("conta")
                || lower.startsWith("pix") || lower.startsWith("transfer")
                || lower.startsWith("pagamento") || lower.startsWith("recebimento")
                || lower.contains("r$") || MERCHANT_REJECT.matcher(clean).find()) return "";
        return clean;
    }

    private static String merchant(String raw, String kind) {
        boolean income = kind.endsWith("recebido") || kind.endsWith("recebida");
        if (income) {
            for (Pattern pattern : new Pattern[]{PAYER_LABEL, PAYER_AFTER_DE, PAYER_PIX_DE, PAYER_SENT,
                    PAYER_AFTER_DE_LOWER}) {
                Matcher match = pattern.matcher(raw);
                if (!match.find()) continue;
                String name = cleanPayer(match.group(1));
                if (!name.isEmpty()) return name;
            }
        }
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

    private static final class Installment {
        final int number;
        final int total;
        final String kind;
        final boolean ambiguous;

        Installment(int number, int total, String kind, boolean ambiguous) {
            this.number = number;
            this.total = total;
            this.kind = kind;
            this.ambiguous = ambiguous;
        }
    }

    private static boolean validPair(int n, int total) {
        return n >= 1 && total >= 2 && total <= 48 && n <= total;
    }

    /* Mesma regra do parser compartilhado (parc.js / CapitalFlow): todos os
       padrões explícitos são coletados; dois distintos = ambíguo, nunca o
       primeiro vence em silêncio. Padrão nu divergente do explícito também
       conflita; sem explícito, padrão nu/"10x" solto sinaliza ambíguo. */
    private static Installment installment(String rawInput, long cents) {
        String raw = rawInput.replaceAll("\\s+", " ").replaceAll("(\\d)\\s*/\\s*(\\d)", "$1/$2").replaceAll("(\\d)\\s*/\\s*(\\d)", "$1/$2");
        java.util.Set<String> candidates = new java.util.LinkedHashSet<>();
        Matcher explicit = INSTALLMENT_EXPLICIT.matcher(raw);
        while (explicit.find()) {
            int n = Integer.parseInt(explicit.group(1));
            int t = Integer.parseInt(explicit.group(2));
            if (validPair(n, t)) candidates.add(n + "/" + t + "/per");
        }
        Matcher per = INSTALLMENT_PER.matcher(raw);
        while (per.find()) {
            int t = Integer.parseInt(per.group(1));
            if (validPair(1, t)) candidates.add("1/" + t + "/per");
        }
        Matcher totalKind = INSTALLMENT_TOTAL.matcher(raw);
        while (totalKind.find()) {
            int t = Integer.parseInt(totalKind.group(1));
            if (validPair(1, t)) candidates.add("1/" + t + "/total");
        }
        if (!candidates.isEmpty()) {
            Matcher bareConflict = INSTALLMENT_BARE.matcher(raw);
            while (bareConflict.find()) {
                int n = Integer.parseInt(bareConflict.group(1));
                int t = Integer.parseInt(bareConflict.group(2));
                if (!validPair(n, t)) continue;
                boolean samePair = false;
                for (String candidate : candidates) {
                    if (candidate.startsWith(n + "/" + t + "/")) samePair = true;
                }
                if (!samePair) candidates.add(n + "/" + t + "/amb");
            }
            Matcher looseConflict = INSTALLMENT_LOOSE_X.matcher(raw);
            while (looseConflict.find()) {
                int t = Integer.parseInt(looseConflict.group(1));
                if (!validPair(1, t)) continue;
                boolean sameTotal = false;
                for (String candidate : candidates) {
                    String[] parts = candidate.split("/");
                    // "10x" só confirma total de compra nova (1/10); com
                    // parcela atual > 1 ou total diverso, conflita.
                    if ("1".equals(parts[0]) && String.valueOf(t).equals(parts[1])) sameTotal = true;
                }
                if (!sameTotal) candidates.add("1/" + t + "/amb");
            }
        }
        if (candidates.size() == 1) {
            String[] parts = candidates.iterator().next().split("/");
            int n = Integer.parseInt(parts[0]);
            int t = Integer.parseInt(parts[1]);
            String kind = parts[2];
            // "compra de R$ 1.000 em 10x de R$ 100": o valor capturado é o
            // total; o da parcela também está no texto.
            if ("per".equals(kind) && t > 1) {
                Matcher perAmount = INSTALLMENT_PER.matcher(raw);
                while (perAmount.find()) {
                    if (perAmount.group(2) == null) continue;
                    String rawOther = perAmount.group(2);
                    long other;
                    try {
                        other =
                            rawOther.contains(",")
                                ? Long.parseLong(rawOther.replace(".", "").replace(",", ""))
                                : Long.parseLong(rawOther.replace(".", "")) * 100;
                    } catch (NumberFormatException e) {
                        return new Installment(n, t, "amb", true);
                    }
                    if (other <= 0 || other == cents) continue;
                    if (Math.abs(other * t - cents) <= t) {
                        kind = "total";
                    } else {
                        // "compra de R$ 1.000 em 10x de R$ 90" não fecha:
                        // ambíguo, nunca lança 10.000 no chute
                        return new Installment(n, t, "amb", true);
                    }
                    break;
                }
            }
            return new Installment(n, t, kind, false);
        }
        if (candidates.size() > 1) {
            String[] parts = candidates.iterator().next().split("/");
            return new Installment(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]), "amb", true);
        }
        Matcher bare = INSTALLMENT_BARE.matcher(raw);
        while (bare.find()) {
            int n = Integer.parseInt(bare.group(1));
            int t = Integer.parseInt(bare.group(2));
            if (validPair(n, t)) return new Installment(n, t, "amb", true);
        }
        Matcher loose = INSTALLMENT_LOOSE_X.matcher(raw);
        if (loose.find()) {
            int t = Integer.parseInt(loose.group(1));
            if (validPair(1, t)) return new Installment(1, t, "amb", true);
        }
        return null;
    }
}

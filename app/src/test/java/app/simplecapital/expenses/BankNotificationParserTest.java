package app.simplecapital.expenses;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertFalse;

public class BankNotificationParserTest {
    private static BankNotificationParser.Parsed parse(String pkg, String raw) {
        return BankNotificationParser.parse(pkg, raw, 1_000L, 2_000L);
    }

    @Test
    public void parsesSupportedBankPurchaseAndBrazilianAmount() {
        BankNotificationParser.Parsed parsed = parse(
                "com.nu.production",
                "Compra aprovada R$ 1.234,56 no cartão"
        );

        assertEquals("nubank", parsed.bank);
        assertEquals("Compra", parsed.kind);
        assertEquals(123456L, parsed.cents);
        assertEquals("", parsed.merchant);
        assertEquals("", parsed.cardLast4);
    }

    @Test
    public void parsesCurrentNubankCreditPurchaseWithMerchantAndCard() {
        // Real notification (20/12/2026): title + text, as BankNotificationPreview joins them.
        BankNotificationParser.Parsed parsed = parse(
                "com.nu.production",
                "Compra no crédito aprovada Compra de R$ 35,00 APROVADA em VIVO LITE*VIVO EASY"
                        + " para o cartão com final 1073."
        );

        assertEquals("nubank", parsed.bank);
        assertEquals("Compra", parsed.kind);
        assertEquals(3500L, parsed.cents);
        assertEquals("VIVO LITE*VIVO EASY", parsed.merchant);
        assertEquals("1073", parsed.cardLast4);
    }

    @Test
    public void parsesPurchaseVariantsAcrossSupportedBanks() {
        BankNotificationParser.Parsed inter = parse(
                "br.com.intermedium",
                "Compra realizada com seu cartão final 4321 no valor de R$ 89,90 em MERCADO LIVRE"
        );
        assertEquals("inter", inter.bank);
        assertEquals("Compra", inter.kind);
        assertEquals(8990L, inter.cents);
        assertEquals("MERCADO LIVRE", inter.merchant);
        assertEquals("4321", inter.cardLast4);

        BankNotificationParser.Parsed c6 = parse(
                "com.c6bank.app",
                "Compra no crédito aprovada: R$ 120,00 em POSTO SHELL - cartão final 9876"
        );
        assertEquals("Compra", c6.kind);
        assertEquals(12000L, c6.cents);
        assertEquals("POSTO SHELL", c6.merchant);
        assertEquals("9876", c6.cardLast4);

        BankNotificationParser.Parsed bradesco = parse(
                "br.com.bradesco.cartoes",
                "Compra aprovada no cartão final 5555: R$ 200,00 em AMAZON BR"
        );
        assertEquals("bradesco", bradesco.bank);
        assertEquals("AMAZON BR", bradesco.merchant);
        assertEquals("5555", bradesco.cardLast4);

        BankNotificationParser.Parsed debito = parse(
                "com.nu.production",
                "Compra no débito aprovada Compra de R$ 42,50 aprovada em PADARIA CENTRAL"
                        + " para o cartão com final 1073."
        );
        assertEquals("Compra", debito.kind);
        assertEquals("PADARIA CENTRAL", debito.merchant);
        assertEquals("1073", debito.cardLast4);
    }

    @Test
    public void parsesPaymentAndPixVariantsWithCounterparty() {
        BankNotificationParser.Parsed mercadoPago = parse(
                "com.mercadopago.wallet",
                "Pagamento aprovado: você pagou R$ 59,99 para Netflix"
        );
        assertEquals("Pagamento", mercadoPago.kind);
        assertEquals(5999L, mercadoPago.cents);
        assertEquals("Netflix", mercadoPago.merchant);

        BankNotificationParser.Parsed recargaPay = parse(
                "com.recarga.recarga",
                "Pagamento realizado com sucesso: R$ 30,00 para Vivo Recarga"
        );
        assertEquals("Pagamento", recargaPay.kind);
        assertEquals(3000L, recargaPay.cents);
        assertEquals("Vivo Recarga", recargaPay.merchant);

        BankNotificationParser.Parsed pixEnviado = parse(
                "com.picpay",
                "Pix enviado de R$ 150,00 para João Pedro"
        );
        assertEquals("Pix enviado", pixEnviado.kind);
        assertEquals("João Pedro", pixEnviado.merchant);

        BankNotificationParser.Parsed pixRecebido = parse(
                "com.picpay",
                "Você recebeu um Pix de R$ 25,00 de Maria Silva"
        );
        assertEquals("Pix recebido", pixRecebido.kind);
        assertEquals(2500L, pixRecebido.cents);
        assertEquals("Maria Silva", pixRecebido.merchant);
    }

    @Test
    public void parses99PayAndInfinitePayNotices() {
        BankNotificationParser.Parsed pix99 = parse(
                "com.pay99.wallet",
                "Pix enviado de R$ 42,50 para Padaria Central"
        );
        assertEquals("99pay", pix99.bank);
        assertEquals("Pix enviado", pix99.kind);
        assertEquals(4250L, pix99.cents);
        assertEquals("Padaria Central", pix99.merchant);

        BankNotificationParser.Parsed compra99 = parse(
                "com.pay99.wallet",
                "Compra aprovada de R$ 18,90 em MERCADO LIVRE para o cartão com final 2468."
        );
        assertEquals("99pay", compra99.bank);
        assertEquals("Compra", compra99.kind);
        assertEquals("MERCADO LIVRE", compra99.merchant);
        assertEquals("2468", compra99.cardLast4);

        BankNotificationParser.Parsed venda = parse(
                "io.cloudwalk.infinitepaydash",
                "Venda aprovada de R$ 350,00 no cartão de crédito"
        );
        assertEquals("infinitepay", venda.bank);
        assertEquals("Venda recebida", venda.kind);
        assertEquals(35000L, venda.cents);

        BankNotificationParser.Parsed pixInfinite = parse(
                "io.cloudwalk.infinitepaydash",
                "Você recebeu um Pix de R$ 120,00 de Cliente Exemplo"
        );
        assertEquals("infinitepay", pixInfinite.bank);
        assertEquals("Pix recebido", pixInfinite.kind);
        assertEquals("Cliente Exemplo", pixInfinite.merchant);

        // Plausible package variants keep working.
        assertEquals("99pay", BankNotificationParser.bankForPackage("com.pay99.wallet.beta"));
        assertEquals("infinitepay", BankNotificationParser.bankForPackage("io.cloudwalk.infinitepaydash2"));
    }

    @Test
    public void parsesSamsungPayUberAnd99RideNotices() {
        // Packages checked on Google Play (com.samsung.android.spay / com.ubercab /
        // com.taxis99); the wordings are presumed, not yet validated on a device.
        BankNotificationParser.Parsed samsung = parse(
                "com.samsung.android.spay",
                "Pagamento aprovado R$ 50,00 em PADARIA CENTRAL com o cartão final 4321"
        );
        assertEquals("samsungpay", samsung.bank);
        assertEquals("Pagamento", samsung.kind);
        assertEquals(5000L, samsung.cents);
        assertEquals("PADARIA CENTRAL", samsung.merchant);
        assertEquals("4321", samsung.cardLast4);

        BankNotificationParser.Parsed samsungCompra = parse(
                "com.samsung.android.spay",
                "Compra aprovada de R$ 89,90 em MERCADO LIVRE para o cartão com final 1073."
        );
        assertEquals("Compra", samsungCompra.kind);
        assertEquals("MERCADO LIVRE", samsungCompra.merchant);
        assertEquals("1073", samsungCompra.cardLast4);

        BankNotificationParser.Parsed uber = parse(
                "com.ubercab",
                "Sua viagem custou R$ 23,45"
        );
        assertEquals("uber", uber.bank);
        assertEquals("Corrida", uber.kind);
        assertEquals(2345L, uber.cents);
        assertEquals("", uber.merchant);

        BankNotificationParser.Parsed uberPago = parse(
                "com.ubercab",
                "Você pagou R$ 31,20 pela viagem"
        );
        assertEquals("Corrida", uberPago.kind);
        assertEquals(3120L, uberPago.cents);

        BankNotificationParser.Parsed corrida99 = parse(
                "com.taxis99",
                "Corrida finalizada: R$ 18,90"
        );
        assertEquals("99", corrida99.bank);
        assertEquals("Corrida", corrida99.kind);
        assertEquals(1890L, corrida99.cents);

        BankNotificationParser.Parsed corrida99b = parse(
                "com.taxis99",
                "Sua corrida custou R$ 22,00. Obrigado por viajar com a 99."
        );
        assertEquals("Corrida", corrida99b.kind);
        assertEquals(2200L, corrida99b.cents);

        // Promo/estimate/driver noise from the same apps never becomes a suggestion.
        assertNull(parse("com.ubercab", "Ganhe R$ 10,00 de desconto na próxima viagem"));
        assertNull(parse("com.ubercab", "Sua viagem estimada em R$ 20,00 está a caminho"));
        assertNull(parse("com.taxis99", "Cupom de R$ 5,00 para sua próxima corrida"));
        assertNull(parse("com.taxis99", "Motorista a caminho, corrida a partir de R$ 12,00"));
        assertNull(parse("com.samsung.android.spay", "Você ganhou R$ 15,00 de desconto no Samsung Pay"));
    }

    @Test
    public void acceptsReceivedPixAndRejectsUnknownBank() {
        BankNotificationParser.Parsed parsed = parse(
                "com.picpay",
                "Você recebeu um Pix de R$ 25,00"
        );
        assertEquals("Pix recebido", parsed.kind);
        assertEquals(2500L, parsed.cents);
        assertEquals("", parsed.merchant);

        assertNull(parse(
                "com.example.bank",
                "Compra aprovada R$ 25,00"
        ));
    }

    @Test
    public void ignoresOtpBalanceAndLimitNotices() {
        // OTP / security code, even when it mentions the purchase it would confirm
        assertNull(parse(
                "com.nu.production",
                "Seu código de verificação é 123456 para confirmar a compra de R$ 35,00 aprovada em LOJA"
        ));
        // Balance information on its own is not a movement
        assertNull(parse(
                "br.com.intermedium",
                "Seu saldo atual é de R$ 1.000,00"
        ));
        // Approved limit/credit is not a purchase
        assertNull(parse(
                "com.mercadopago.wallet",
                "Limite aprovado de R$ 5.000,00 para você"
        ));
        // Declined in the new word order, and a scheduled payment
        assertNull(parse(
                "com.nu.production",
                "Compra no crédito não aprovada Compra de R$ 35,00 não aprovada em VIVO LITE"
                        + " para o cartão com final 1073."
        ));
        assertNull(parse(
                "com.picpay",
                "Pagamento agendado de R$ 80,00 para amanhã"
        ));
    }

    @Test
    public void ignoresDeclinedAndNonRecentNotifications() {
        assertNull(parse(
                "com.c6bank.app",
                "Compra recusada R$ 50,00"
        ));
        assertNull(BankNotificationParser.parse(
                "com.c6bank.app",
                "Compra aprovada R$ 50,00",
                2_000L - 24L * 60 * 60 * 1000 - 1,
                2_000L
        ));
        assertNull(BankNotificationParser.parse(
                "com.c6bank.app",
                "Compra aprovada R$ 50,00",
                62_001L,
                2_000L
        ));
    }

    @Test
    public void parsesCardBillPaymentAsItsOwnKind() {
        BankNotificationParser.Parsed parsed = parse(
                "com.bradesco",
                "Pagamento da fatura do cartão realizado no valor de R$ 1.234,56"
        );
        assertEquals("bradesco", parsed.bank);
        assertEquals("Pagamento de fatura", parsed.kind);
        assertEquals(123456L, parsed.cents);

        BankNotificationParser.Parsed partial = parse(
                "com.nu.production",
                "Você pagou R$ 200,00 da fatura do cartão"
        );
        assertEquals("Pagamento de fatura", partial.kind);
        assertEquals(20000L, partial.cents);

        // Bill information alone is a bill notice, never a payment (item 37).
        BankNotificationParser.Parsed notice = parse(
                "com.bradesco",
                "Sua fatura fechou em R$ 1.234,56 com vencimento em 03/01"
        );
        assertEquals("Aviso de fatura", notice.kind);
        assertEquals(123456L, notice.cents);
        assertEquals("card", notice.mode);
        assertTrue(notice.modeKnown);
    }

    @Test
    public void recognizesKindsCounterpartyAndMode() {
        // Aviso de fatura × pagamento de fatura × gasto × recebimento.
        assertEquals("Aviso de fatura", parse("com.bradesco",
                "Sua fatura fechada é de R$ 3.740,20, com vencimento em 10/01").kind);
        assertEquals("Aviso de fatura", parse("com.c6bank.app",
                "Fatura disponível: pagamento mínimo de R$ 500,00").kind);
        assertEquals("Pagamento de fatura", parse("com.bradesco",
                "Fatura do cartão paga: R$ 900,00").kind);

        // Estorno de compra aprovada é recebimento, não compra nova; sem
        // pista de conta/cartão, o modo é chute sinalizado.
        BankNotificationParser.Parsed refund = parse("com.nu.production",
                "Estorno realizado: compra aprovada de R$ 35,00 em VIVO LITE foi estornada"
                        + " para o cartão com final 1073.");
        assertEquals("Estorno/reembolso", refund.kind);
        assertEquals("1073", refund.cardLast4);
        BankNotificationParser.Parsed refundBare = parse("com.nu.production",
                "Estorno de R$ 35,00 da compra em LOJA");
        assertEquals("Estorno/reembolso", refundBare.kind);
        assertFalse(refundBare.modeKnown);

        // Salário, boleto, saque, tarifa e recarga nomeados.
        assertEquals("Salário/benefício", parse("com.bradesco",
                "Salário creditado de R$ 6.441,78 na sua conta").kind);
        assertEquals("Boleto pago", parse("com.itau",
                "Boleto pago no valor de R$ 180,00").kind);
        assertEquals("Saque", parse("br.com.bb.android",
                "Saque realizado de R$ 500,00").kind);
        assertEquals("Tarifa/encargo", parse("com.santander.app",
                "Tarifa cobrada de R$ 12,90").kind);
        assertEquals("Recarga", parse("com.picpay",
                "Recarga realizada de R$ 20,00").kind);

        // Quem mandou/recebeu rotulado, nos dois sentidos.
        BankNotificationParser.Parsed pixOut = parse("br.com.neon",
                "Pix enviado de R$ 150,00. Destinatário: João Pedro");
        assertEquals("Pix enviado", pixOut.kind);
        assertEquals("João Pedro", pixOut.merchant);
        assertEquals("account", pixOut.mode);
        assertTrue(pixOut.modeKnown);
        BankNotificationParser.Parsed pixIn = parse("br.com.sicoobnet",
                "Pix recebido de R$ 200,00. Pagador: Marina Alves");
        assertEquals("Pix recebido", pixIn.kind);
        assertEquals("Marina Alves", pixIn.merchant);

        // Conta × cartão explícito ou chute sinalizado.
        BankNotificationParser.Parsed card = parse("com.itau",
                "Compra no crédito aprovada de R$ 80,00 em LOJA");
        assertEquals("card", card.mode);
        assertTrue(card.modeKnown);
        BankNotificationParser.Parsed debit = parse("com.nu.production",
                "Compra no débito aprovada de R$ 42,50 em PADARIA para o cartão com final 1073.");
        assertEquals("account", debit.mode);
        assertTrue(debit.modeKnown);
        BankNotificationParser.Parsed bare = parse("com.nu.production",
                "Compra aprovada R$ 25,00");
        assertEquals("card", bare.mode);
        assertFalse(bare.modeKnown);
        // Carteira: cartão de banco desconhecido, sempre a conferir.
        BankNotificationParser.Parsed wallet = parse("com.google.android.apps.walletnfcrel",
                "Compra aprovada de R$ 50,00 em PADARIA com o cartão final 4321");
        assertEquals("googlewallet", wallet.bank);
        assertEquals("card", wallet.mode);
        assertFalse(wallet.modeKnown);
    }

    @Test
    public void catalogCoversInstalledDetectionPackages() {
        // Catálogo amplo (item 37): todo pacote da lista tem fonte, e as
        // fontes novas resolvem p/ o id que a tela conhece.
        assertEquals(33, BankNotificationParser.PACKAGES.length);
        for (String pkg : BankNotificationParser.PACKAGES) {
            assertFalse(pkg, BankNotificationParser.bankForPackage(pkg).isEmpty());
        }
        assertEquals("itau", BankNotificationParser.bankForPackage("com.itau"));
        assertEquals("bb", BankNotificationParser.bankForPackage("br.com.bb.android"));
        assertEquals("caixatem", BankNotificationParser.bankForPackage("br.gov.caixa.tem"));
        assertEquals("pagbank", BankNotificationParser.bankForPackage("br.com.uol.ps.myaccount"));
        assertEquals("samsungpay", BankNotificationParser.bankForPackage("com.samsung.android.spayfw"));
        assertEquals("stone", BankNotificationParser.bankForPackage("co.stone.banking.mobile.flagship"));
    }

    @Test
    public void recognizesInstallmentPurchase() {
        // Explicit current/total: the amount is the installment.
        BankNotificationParser.Parsed mid = parse(
                "br.com.bradesco.cartoes",
                "Compra aprovada no cartão final 5555: R$ 100,00 em LOJA parcela 2 de 10"
        );
        assertEquals(2, mid.installmentNumber);
        assertEquals(10, mid.installmentTotal);
        assertEquals("per", mid.installmentKind);
        assertFalse(mid.installmentAmbiguous);
        assertEquals("LOJA", mid.merchant);

        // "em 10x": the amount is the purchase total.
        BankNotificationParser.Parsed total = parse(
                "com.nu.production",
                "Compra de R$ 1.000,00 APROVADA em LOJA em 10x para o cartão com final 1073."
        );
        assertEquals(1, total.installmentNumber);
        assertEquals(10, total.installmentTotal);
        assertEquals("total", total.installmentKind);
        assertEquals("LOJA", total.merchant);

        // "10x de R$ 100": the amount is each installment.
        BankNotificationParser.Parsed per = parse(
                "com.nu.production",
                "Compra aprovada em 10x de R$ 100,00 em LOJA para o cartão com final 1073."
        );
        assertEquals("per", per.installmentKind);
        assertEquals(10000L, per.cents);

        // Total first, installment in the text: captured amount is the total.
        BankNotificationParser.Parsed both = parse(
                "com.nu.production",
                "Compra de R$ 1.000,00 aprovada em LOJA em 10x de R$ 100,00 para o cartão com final 1073."
        );
        assertEquals("total", both.installmentKind);
        assertEquals(100000L, both.cents);
    }

    @Test
    public void ambiguousInstallmentIsFlaggedNeverGuessed() {
        BankNotificationParser.Parsed bare = parse(
                "com.nu.production",
                "Compra de R$ 100,00 APROVADA em LOJA 2/10 para o cartão com final 1073."
        );
        assertEquals(2, bare.installmentNumber);
        assertEquals(10, bare.installmentTotal);
        assertEquals("amb", bare.installmentKind);
        assertTrue(bare.installmentAmbiguous);

        BankNotificationParser.Parsed loose = parse(
                "com.nu.production",
                "Compra de R$ 100,00 APROVADA em LOJA 10x para o cartão com final 1073."
        );
        assertEquals("amb", loose.installmentKind);
        assertTrue(loose.installmentAmbiguous);

        // Conflicting patterns are ambiguous, not first-wins.
        BankNotificationParser.Parsed conflict = parse(
                "com.nu.production",
                "Compra de R$ 100,00 APROVADA em LOJA parcela 2 de 10 em 12x para o cartão com final 1073."
        );
        assertEquals("amb", conflict.installmentKind);
        assertTrue(conflict.installmentAmbiguous);

        // A date is not an installment.
        BankNotificationParser.Parsed dated = parse(
                "com.nu.production",
                "Compra de R$ 100,00 APROVADA em LOJA em 02/10/2026 para o cartão com final 1073."
        );
        assertEquals(0, dated.installmentTotal);
    }

    @Test
    public void extractsPayerFromMoreWordings() {
        // Item 39: quem mandou já sugere o cliente — rótulo, "recebeu de",
        // "Pix de", "NOME enviou" e nome em minúsculas.
        assertEquals("Cliente Exemplo", parse("com.recarga.recarga",
                "Pix recebido de R$ 400,00. Remetente: Cliente Exemplo").merchant);
        assertEquals("Cliente Exemplo", parse("com.recarga.recarga",
                "Pix recebido de R$ 400,00. Origem: Cliente Exemplo").merchant);
        assertEquals("Cliente Exemplo", parse("com.picpay",
                "Pix recebido: você recebeu de Cliente Exemplo R$ 400,00 via Pix").merchant);
        assertEquals("Cliente Exemplo", parse("com.picpay",
                "Pix recebido de Cliente Exemplo no valor de R$ 400,00").merchant);
        assertEquals("Cliente Exemplo", parse("com.picpay",
                "Cliente Exemplo enviou R$ 400,00 para você. Pix recebido.").merchant);
        assertEquals("cliente exemplo", parse("com.picpay",
                "Você recebeu um pix de R$ 400,00 de cliente exemplo").merchant);
        // Genérico nunca vira nome de cliente.
        assertEquals("", parse("com.picpay",
                "Você recebeu um Pix de R$ 400,00").merchant);
    }
}

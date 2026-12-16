package app.simplecapital.expenses;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

public class BankNotificationParserTest {
    @Test
    public void parsesSupportedBankPurchaseAndBrazilianAmount() {
        BankNotificationParser.Parsed parsed = BankNotificationParser.parse(
                "com.nu.production",
                "Compra aprovada R$ 1.234,56 no cartão",
                1_000L,
                2_000L
        );

        assertEquals("nubank", parsed.bank);
        assertEquals("Compra", parsed.kind);
        assertEquals(123456L, parsed.cents);
    }

    @Test
    public void acceptsReceivedPixAndRejectsUnknownBank() {
        BankNotificationParser.Parsed parsed = BankNotificationParser.parse(
                "com.picpay",
                "Você recebeu um Pix de R$ 25,00",
                1_000L,
                2_000L
        );
        assertEquals("Pix recebido", parsed.kind);
        assertEquals(2500L, parsed.cents);

        assertNull(BankNotificationParser.parse(
                "com.example.bank",
                "Compra aprovada R$ 25,00",
                1_000L,
                2_000L
        ));
    }

    @Test
    public void ignoresDeclinedAndNonRecentNotifications() {
        assertNull(BankNotificationParser.parse(
                "com.c6bank.app",
                "Compra recusada R$ 50,00",
                1_000L,
                2_000L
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
}

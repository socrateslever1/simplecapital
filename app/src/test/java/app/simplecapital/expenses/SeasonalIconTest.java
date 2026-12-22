package app.simplecapital.expenses;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.time.Instant;

/** The launcher icon's seasons (SeasonalIcon): Santa hat 01/12–26/12 noon, gold star 28/12–02/01 noon, America/Manaus (UTC-4). */
public class SeasonalIconTest {
    private static long z(String iso) {
        return Instant.parse(iso).toEpochMilli();
    }

    @Test
    public void themesAtTheBoundaries() {
        // Manaus = UTC-4: 16:00Z = 12:00 in Manaus, 04:00Z = 00:00
        assertEquals(1, SeasonalIcon.themeAt(z("2026-12-22T13:15:00Z"))); // 22/12 morning: Natal
        assertEquals(1, SeasonalIcon.themeAt(z("2026-12-01T04:00:00Z"))); // 01/12 00:00 opens Natal
        assertEquals(0, SeasonalIcon.themeAt(z("2026-12-01T03:59:00Z"))); // 30/11 23:59 still normal
        assertEquals(1, SeasonalIcon.themeAt(z("2026-12-26T15:59:00Z"))); // 26/12 11:59 still Natal
        assertEquals(0, SeasonalIcon.themeAt(z("2026-12-26T16:00:00Z"))); // 26/12 noon back to normal
        assertEquals(0, SeasonalIcon.themeAt(z("2026-12-27T16:00:00Z"))); // 27/12 normal
        assertEquals(0, SeasonalIcon.themeAt(z("2026-12-28T03:59:00Z"))); // 27/12 23:59 still normal
        assertEquals(2, SeasonalIcon.themeAt(z("2026-12-28T04:00:00Z"))); // 28/12 00:00 opens Ano Novo
        assertEquals(2, SeasonalIcon.themeAt(z("2027-01-01T16:00:00Z"))); // 01/01 Ano Novo
        assertEquals(2, SeasonalIcon.themeAt(z("2027-01-02T15:59:00Z"))); // 02/01 11:59 still Ano Novo
        assertEquals(0, SeasonalIcon.themeAt(z("2027-01-02T16:00:00Z"))); // 02/01 noon back to normal
        assertEquals(0, SeasonalIcon.themeAt(z("2027-06-15T16:00:00Z"))); // June normal
    }

    @Test
    public void nextBoundaryIsTheNextTurn() {
        assertEquals(z("2026-12-26T16:00:00Z"), SeasonalIcon.nextBoundary(z("2026-12-22T13:15:00Z")));
        assertEquals(z("2026-12-28T04:00:00Z"), SeasonalIcon.nextBoundary(z("2026-12-26T16:00:00Z")));
        assertEquals(z("2027-01-02T16:00:00Z"), SeasonalIcon.nextBoundary(z("2026-12-31T16:00:00Z")));
        assertEquals(z("2027-12-01T04:00:00Z"), SeasonalIcon.nextBoundary(z("2027-06-15T16:00:00Z")));
        assertEquals(z("2026-12-01T04:00:00Z"), SeasonalIcon.nextBoundary(z("2026-11-30T16:00:00Z")));
    }
}

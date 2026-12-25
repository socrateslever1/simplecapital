package app.simplecapital.expenses;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import org.junit.Test;

/** The automatic-update rules (UpdateLogic): channel, newer-or-not, signature gate, progress, notes. */
public class UpdateLogicTest {
    @Test
    public void channelFollowsTheBuild() {
        assertEquals("test", UpdateLogic.channel(true));
        assertEquals("official", UpdateLogic.channel(false));
    }

    @Test
    public void versionNamesCompareNumerically() {
        assertTrue(UpdateLogic.compareVersions("1.5.10", "1.5.6") > 0);
        assertTrue(UpdateLogic.compareVersions("v1.6.0", "1.5.9") > 0);
        assertEquals(0, UpdateLogic.compareVersions("1.5.6-dev.42", "1.5.6"));
        assertTrue(UpdateLogic.compareVersions("1.5.5", "1.5.6") < 0);
        assertTrue(UpdateLogic.compareVersions("banana", "1.5.6") < 0);
        assertTrue(UpdateLogic.compareVersions("1.5.6", "banana") > 0);
    }

    @Test
    public void onlyStrictlyNewerIsOffered() {
        // by versionCode when the channel states one (the test channel counts CI builds)
        assertTrue(UpdateLogic.isNewer(43, "1.5.6-dev.43", 42, "1.5.6-dev.42"));
        assertFalse(UpdateLogic.isNewer(42, "1.5.6-dev.42", 42, "1.5.6-dev.42")); // equal: current
        assertFalse(UpdateLogic.isNewer(41, "1.5.6-dev.41", 42, "1.5.6-dev.42")); // downgrade: never
        // by version name when it doesn't (the official channel)
        assertTrue(UpdateLogic.isNewer(0, "1.5.7", 10506, "1.5.6"));
        assertFalse(UpdateLogic.isNewer(0, "1.5.6", 10506, "1.5.6"));
        assertFalse(UpdateLogic.isNewer(0, "1.5.5", 10506, "1.5.6"));
        // the .txt fallback: unknown versionCode, different commit -> fetch and let verify() decide;
        // same or already-rejected commit (-1) -> never offered again
        assertTrue(UpdateLogic.isNewer(-2, "", 42, "1.5.6-dev.42"));
        assertFalse(UpdateLogic.isNewer(-1, "", 42, "1.5.6-dev.42"));
    }

    @Test
    public void checkGateOffersTheTxtFallbackButNotTheRememberedCommit() {
        // The exact gate UpdateJob.check() applies. Regression: it once read any negative code as
        // "already current", so the test channel's .txt fallback (-2: published commit differs,
        // versionCode unknown until downloaded) was never offered or downloaded — and since no
        // metadata .json is published, the test build never notified at all.
        assertTrue(UpdateLogic.offersUpdate(-2, "", 42, "1.5.7-dev.42"));
        // -1: same commit as installed, or one already rejected by verify() — never offered again
        assertFalse(UpdateLogic.offersUpdate(-1, "", 42, "1.5.7-dev.42"));
        // the rest of the gate still follows isNewer(): newer offered, equal/downgrade not
        assertTrue(UpdateLogic.offersUpdate(43, "1.5.7-dev.43", 42, "1.5.7-dev.42"));
        assertFalse(UpdateLogic.offersUpdate(42, "1.5.7-dev.42", 42, "1.5.7-dev.42"));
        assertFalse(UpdateLogic.offersUpdate(0, "1.5.7", 10507, "1.5.7"));
    }

    @Test
    public void signatureMustMatchExactly() {
        assertTrue(UpdateLogic.sameSigners(set("aa"), set("aa")));
        assertFalse(UpdateLogic.sameSigners(set("aa"), set("bb"))); // another key: blocked
        assertFalse(UpdateLogic.sameSigners(set("aa"), set("aa", "bb")));
        assertFalse(UpdateLogic.sameSigners(set(), set()));
        assertFalse(UpdateLogic.sameSigners(set("aa"), null));
    }

    @Test
    public void certificateFingerprintMatchesInAnySpelling() {
        String cert = "cfda878dd28a3fc991ed53172351c43837f4f9675f1e2ef612878b583e910eec";
        assertTrue(UpdateLogic.certMatches(set(cert), cert.toUpperCase()));
        assertTrue(UpdateLogic.certMatches(set(cert),
                "CF:DA:87:8D:D2:8A:3F:C9:91:ED:53:17:23:51:C4:38:37:F4:F9:67:5F:1E:2E:F6:12:87:8B:58:3E:91:0E:EC"));
        assertFalse(UpdateLogic.certMatches(set(cert),
                "0000000000000000000000000000000000000000000000000000000000000000"));
        assertFalse(UpdateLogic.certMatches(set(cert), "not-a-fingerprint"));
        assertFalse(UpdateLogic.certMatches(set(), cert));
    }

    @Test
    public void manifestMustBeWholeAndFromTheSameChannel() {
        String sha = "e6039307b5174d719155cfd6bff3e7f8ce9d06fa35ccc6ab3a30f5cd1262678e";
        String cert = "0f52f4e351edadd0182017f2e51525056df22ccc7ccea85632c67bf7e1d5844b";
        assertTrue(UpdateLogic.manifestValid("official", "official", "app.simplecapital.expenses",
                "1.5.7", 10507, 1013782, sha, cert, "df76366301f35e642363329324c869dcae8b090e"));
        // the other channel's package, a missing hash, a zero code: all refused
        assertFalse(UpdateLogic.manifestValid("official", "test", "app.simplecapital.expenses.dev",
                "1.5.7-dev.87", 87, 1013782, sha, cert, "df76366"));
        assertFalse(UpdateLogic.manifestValid("test", "test", "app.simplecapital.expenses",
                "1.5.7", 10507, 1013782, sha, cert, "df76366"));
        assertFalse(UpdateLogic.manifestValid("official", "official", "app.simplecapital.expenses",
                "1.5.7", 0, 1013782, sha, cert, "df76366"));
        assertFalse(UpdateLogic.manifestValid("official", "official", "app.simplecapital.expenses",
                "1.5.7", 10507, 1013782, "", cert, "df76366"));
        assertFalse(UpdateLogic.manifestValid("official", "official", "app.simplecapital.expenses",
                "1.5.7", 10507, 1013782, sha, "not-a-cert", "df76366"));
        assertFalse(UpdateLogic.manifestValid("official", "official", "app.simplecapital.expenses",
                "1.5.7", 10507, 1013782, sha, cert, ""));
    }

    @Test
    public void progressIsAPercentOrUnknown() {
        assertEquals(-1, UpdateLogic.progress(10, 0));
        assertEquals(0, UpdateLogic.progress(0, 100));
        assertEquals(42, UpdateLogic.progress(42, 100));
        assertEquals(100, UpdateLogic.progress(100, 100));
        assertEquals(100, UpdateLogic.progress(150, 100));
    }

    @Test
    public void notesArePlainAndNameNoHost() {
        String notes = UpdateLogic.cleanNotes("## Novidades\n- **Prazo extra** nos empréstimos\n"
                + "Baixe em https://github.com/exemplo\n\n- Agrupamento por cliente");
        assertEquals("Novidades\n• Prazo extra nos empréstimos\n• Agrupamento por cliente", notes);
        assertEquals("", UpdateLogic.cleanNotes(null));
    }

    @Test
    public void detectionSurvivesAndKilledDownloadBecomesVisibleError() {
        // detected before the download: a new process still shows it (bell lit), never idle
        assertEquals("available", UpdateLogic.reconcile("available", false, false, 0, 10542, true)[0]);
        // killed mid-download / mid-verification: visible interrupted error, not eternal, not erased
        String[] down = UpdateLogic.reconcile("downloading", false, false, 0, 10542, true);
        assertEquals("error", down[0]);
        assertEquals("interrupted", down[1]);
        assertEquals("error", UpdateLogic.reconcile("verifying", false, false, 0, 10542, true)[0]);
        // while actually running, downloading stays downloading
        assertEquals("downloading", UpdateLogic.reconcile("downloading", true, false, 0, 10542, true)[0]);
        // killed while re-checking a known update: the error returns; with nothing known, idle
        assertEquals("error", UpdateLogic.reconcile("checking", false, false, 0, 10542, true)[0]);
        assertEquals("idle", UpdateLogic.reconcile("checking", false, false, 0, 10542, false)[0]);
        // staged file vanished: error; installed caught up: done; staged and newer: ready
        assertEquals("error", UpdateLogic.reconcile("ready", false, false, 10543, 10542, true)[0]);
        assertEquals("idle", UpdateLogic.reconcile("ready", false, true, 10542, 10542, true)[0]);
        assertEquals("ready", UpdateLogic.reconcile("ready", false, true, 10543, 10542, true)[0]);
        assertEquals("error", UpdateLogic.reconcile("error", false, false, 0, 10542, true)[0]);
    }

    @Test
    public void knownErrorIsKeptUntilRetryOrADifferentCandidate() {
        String sha = "e6039307b5174d719155cfd6bff3e7f8ce9d06fa35ccc6ab3a30f5cd1262678e";
        // same candidate, automatic check: keep the visible error, no silent restart
        assertTrue(UpdateLogic.keepKnownError("error", 10543, sha, "abc1234", 10543, sha, "abc1234", false));
        assertTrue(UpdateLogic.keepKnownError("signature", 10543, sha, "", 10543, sha, "", false));
        // the retry button forces a new attempt
        assertFalse(UpdateLogic.keepKnownError("error", 10543, sha, "abc1234", 10543, sha, "abc1234", true));
        // a different candidate is tried instead of keeping the old error
        assertFalse(UpdateLogic.keepKnownError("error", 10543, sha, "abc1234", 10544, sha, "def5678", false));
        assertFalse(UpdateLogic.keepKnownError("error", 10543, sha, "abc1234", 10543,
                "0000000000000000000000000000000000000000000000000000000000000000", "abc1234", false));
        // no prior error, nothing to keep
        assertFalse(UpdateLogic.keepKnownError("available", 10543, sha, "", 10543, sha, "", false));
        assertFalse(UpdateLogic.keepKnownError("current", 0, "", "", 10543, sha, "", false));
    }

    @Test
    public void errorsAreNamedByPhase() {
        assertEquals("network", UpdateLogic.errorCode("check", "server"));
        assertEquals("network", UpdateLogic.errorCode("check", null));
        assertEquals("download", UpdateLogic.errorCode("download", "server"));
        assertEquals("download", UpdateLogic.errorCode("download", null));
        assertEquals("integrity", UpdateLogic.errorCode("verify", null));
        assertEquals("integrity", UpdateLogic.errorCode("verify", "integrity"));
        assertEquals("signature", UpdateLogic.errorCode("verify", "signature"));
        assertEquals("storage", UpdateLogic.errorCode("download", "storage"));
        assertEquals("interrupted", UpdateLogic.errorCode("download", "stopped"));
        assertEquals("unavailable", UpdateLogic.errorCode("check", "unavailable"));
    }

    private static java.util.Set<String> set(String... values) {
        return values.length == 0 ? Collections.emptySet() : new HashSet<>(Arrays.asList(values));
    }
}

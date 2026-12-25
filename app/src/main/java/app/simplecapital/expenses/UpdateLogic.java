package app.simplecapital.expenses;

import java.util.Locale;
import java.util.Set;

/**
 * The update rules that need no Android: which channel a build follows, whether a candidate is really newer
 * (never a downgrade), whether its signing certificate may replace the installed one, and download progress.
 * Kept apart from UpdateJob so plain-Java tests can pin them down (app/src/test).
 */
final class UpdateLogic {
    private UpdateLogic() { }

    /** Test builds (their own package, signed with the fixed test key) follow the test channel; the signed
     *  release follows the official channel. The two never cross: different package and signature, so one
     *  could never install over the other without erasing the user's data. */
    static String channel(boolean debugBuild) {
        return debugBuild ? "test" : "official";
    }

    /** "1.5.6" / "v1.5.6" / "1.5.6-dev.42" -> {1,5,6}; anything else -> null. */
    static int[] parseVersion(String version) {
        if (version == null) return null;
        String v = version.trim().toLowerCase(Locale.ROOT);
        if (v.startsWith("v")) v = v.substring(1);
        int dash = v.indexOf('-');
        if (dash >= 0) v = v.substring(0, dash);
        String[] parts = v.split("\\.");
        if (parts.length != 3) return null;
        int[] out = new int[3];
        for (int i = 0; i < 3; i++) {
            if (parts[i].isEmpty() || parts[i].length() > 6) return null;
            for (char ch : parts[i].toCharArray()) if (ch < '0' || ch > '9') return null;
            out[i] = Integer.parseInt(parts[i]);
        }
        return out;
    }

    /** Negative/zero/positive like a comparator; an unparsable version counts as the oldest there is. */
    static int compareVersions(String a, String b) {
        int[] x = parseVersion(a), y = parseVersion(b);
        if (x == null && y == null) return 0;
        if (x == null) return -1;
        if (y == null) return 1;
        for (int i = 0; i < 3; i++) if (x[i] != y[i]) return x[i] < y[i] ? -1 : 1;
        return 0;
    }

    /** A candidate is offered only when it is strictly newer: a higher versionCode when the channel states
     *  one, else a higher version name. Equal is "already current"; lower is a downgrade and never offered.
     *  Code -2 is the test channel without a metadata file: the published commit differs from the installed
     *  one but its versionCode is unknown until the file is downloaded, so it is fetched and verify() has
     *  the final say (a build that turns out not newer is remembered by commit and never fetched again).
     *  Code -1 is that remembered/same-commit case: never offered. */
    static boolean isNewer(long candidateCode, String candidateVersion, long installedCode, String installedVersion) {
        if (candidateCode == -2) return true;
        if (candidateCode < 0) return false;
        if (candidateCode > 0) return candidateCode > installedCode;
        return compareVersions(candidateVersion, installedVersion) > 0;
    }

    /** The gate UpdateJob.check() applies to a candidate before offering/downloading it. Only code -1
     *  (same or already-rejected commit) is blocked outright; isNewer() decides the rest — in particular
     *  code -2, the test channel's .txt fallback, must pass through to be fetched and verified, never be
     *  read as "already current" just for being negative. */
    static boolean offersUpdate(long candidateCode, String candidateVersion, long installedCode, String installedVersion) {
        return candidateCode != -1 && isNewer(candidateCode, candidateVersion, installedCode, installedVersion);
    }

    /** The candidate may replace the installed app only with exactly the same signer set. An unknown or
     *  empty set on either side blocks: installing over a different signature would force an uninstall. */
    static boolean sameSigners(Set<String> installed, Set<String> candidate) {
        return installed != null && candidate != null && !installed.isEmpty() && installed.equals(candidate);
    }

    /** A certificate fingerprint from the channel ("ab:cd:…" or plain hex) matches one of the installed
     *  signers' SHA-256 fingerprints, so a differently-signed update is refused before it is downloaded. */
    static boolean certMatches(Set<String> installedCertsSha256, String candidateCertSha256) {
        if (installedCertsSha256 == null || candidateCertSha256 == null) return false;
        String want = candidateCertSha256.replace(":", "").trim().toLowerCase(Locale.ROOT);
        if (!want.matches("[0-9a-f]{64}")) return false;
        for (String cert : installedCertsSha256)
            if (cert != null && cert.replace(":", "").trim().toLowerCase(Locale.ROOT).equals(want)) return true;
        return false;
    }

    /** The only package each channel may ever offer. The channels have different
     *  packages and different signing keys, so a candidate naming the other
     *  channel's package is refused before anything is downloaded. */
    static String expectedPackage(String channel) {
        return "test".equals(channel) ? "app.simplecapital.expenses.dev" : "app.simplecapital.expenses";
    }

    /** A channel manifest is trusted only whole: right channel, right package,
     *  a strictly positive versionCode and size, a SHA-256 of the APK and of
     *  the signing certificate, and the commit it was built from. Anything
     *  missing or malformed blocks the update instead of guessing. */
    static boolean manifestValid(String channel, String manifestChannel, String applicationId,
            String versionName, long versionCode, long size, String sha256, String certSha256,
            String commit) {
        if (channel == null || !channel.equals(manifestChannel)) return false;
        if (!expectedPackage(channel).equals(applicationId)) return false;
        if (versionName == null || versionName.trim().isEmpty()) return false;
        if (versionCode <= 0 || size <= 0) return false;
        if (sha256 == null || !sha256.trim().matches("[0-9a-fA-F]{64}")) return false;
        if (certSha256 == null
                || !certSha256.replace(":", "").trim().matches("[0-9a-fA-F]{64}")) return false;
        return commit != null && commit.trim().matches("[0-9a-fA-F]{7,40}");
    }

    /** What a persisted stage means when the screen reads it back, possibly in a new process.
     *  Detection ("available") survives: the bell stays lit before any download. A download or
     *  verification left behind by a killed process becomes a visible, retryable error — never
     *  "downloading" forever and never silently idle. A staged file that vanished is an error
     *  too; a staged code the installed app has caught up with is simply done. Returns
     *  {stage, message}. */
    static String[] reconcile(String stage, boolean running, boolean stagedFile,
            long stagedCode, long installedCode, boolean hasVersion) {
        if (stage == null) stage = "idle";
        if ("ready".equals(stage) || "permission".equals(stage)) {
            if (stagedCode <= installedCode) return new String[] {"idle", ""};
            if (!stagedFile) return new String[] {"error", "integrity"};
            return new String[] {stage, ""};
        }
        if (!running && ("downloading".equals(stage) || "verifying".equals(stage)))
            return new String[] {"error", "interrupted"};
        if (!running && "checking".equals(stage))
            return hasVersion ? new String[] {"error", "interrupted"} : new String[] {"idle", ""};
        return new String[] {stage, null};
    }

    /** A known failure of the exact same candidate is kept, not silently retried, by the
     *  periodic/on-open/panel checks: the error stays visible until the user taps retry
     *  (force) or a different candidate is published. */
    static boolean keepKnownError(String priorStage, long priorCode, String priorSha, String priorCommit,
            long candCode, String candSha, String candCommit, boolean force) {
        if (force || !("error".equals(priorStage) || "signature".equals(priorStage))) return false;
        if (candCode > 0 && candCode != priorCode) return false;
        if (candSha != null && !candSha.isEmpty() && priorSha != null && !priorSha.isEmpty())
            return candSha.equalsIgnoreCase(priorSha);
        return candCommit != null && !candCommit.isEmpty() && candCommit.equals(priorCommit);
    }

    /** The simple-language error the screen names, by where the flow failed: a network failure
     *  while checking, a download that did not finish, an integrity/signature refusal while
     *  verifying. Deterministic codes pass through; anything unknown is named by its phase. */
    static String errorCode(String phase, String code) {
        if (code != null) {
            switch (code) {
                case "signature": case "package": case "integrity": case "storage":
                case "unavailable": case "permission": case "install": case "network":
                case "download": case "interrupted":
                    return code;
                case "stopped":
                    return "interrupted";
                case "downgrade":
                    return "integrity";
                default:
                    break;
            }
        }
        if ("download".equals(phase)) return "download";
        if ("verify".equals(phase)) return "integrity";
        return "network";
    }

    /** 0..100, or -1 while the total size is unknown. */
    static int progress(long done, long total) {
        if (total <= 0) return -1;
        if (done <= 0) return 0;
        if (done >= total) return 100;
        return (int) (done * 100 / total);
    }

    /** Release notes for the screen: plain lines only, no markup, no links, nothing naming the download
     *  host, capped so a long changelog can't flood the panel. */
    static String cleanNotes(String notes) {
        if (notes == null) return "";
        StringBuilder out = new StringBuilder();
        for (String raw : notes.split("\\r?\\n")) {
            String line = raw.replaceAll("^\\s*#{1,6}\\s*", "").replaceAll("^\\s*[-*]\\s+", "• ")
                    .replace("**", "").replace("`", "").trim();
            String low = line.toLowerCase(Locale.ROOT);
            if (line.isEmpty() || low.contains("github") || low.contains("http://") || low.contains("https://")
                    || low.startsWith("signing certificate") || low.startsWith("download ")
                    || low.startsWith("coming from a test build"))
                continue;
            if (out.length() + line.length() + 1 > 1200) break;
            if (out.length() > 0) out.append('\n');
            out.append(line);
        }
        return out.toString();
    }
}

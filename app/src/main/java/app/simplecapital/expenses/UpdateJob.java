package app.simplecapital.expenses;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

/**
 * Automatic updates, inside what Android allows: SimpleCapital checks on opening and every 12 hours in the
 * background, downloads a newer build by itself, verifies its size, SHA-256 (when the channel states one),
 * package and signing certificate, then notifies. Installing always ends on Android's own confirmation
 * screen — no app outside device-owner can install silently, and the panel says so.
 *
 * Two channels, never crossed (different package and signature): the signed release follows the official
 * releases; a test build follows the test channel, which publishes the newest main build with a small
 * metadata file (versionCode, size, SHA-256, signing certificate) next to the APK. A candidate signed with
 * another key, or not strictly newer, is refused — never offered as a downgrade or an uninstall-in-disguise.
 * Nothing financial and no credentials are ever sent; the requests carry only a user-agent.
 */
public final class UpdateJob extends JobService {
    private static final String OFFICIAL_API =
            "https://api.github.com/repos/socrateslever1/simplecapital/releases/latest";
    private static final String TEST_BASE =
            "https://raw.githubusercontent.com/socrateslever1/simplecapital/builds/SimpleCapital-main";
    private static final String CHANNEL = "simplecapital_updates";
    private static final int JOB_ID = 17351, NOTICE = 17352;
    private static final long MAX_APK = 64L * 1024 * 1024;
    private static final long PERIOD_MS = 12L * 60 * 60 * 1000; // background check: twice a day is plenty
    private static final long AUTO_MIN_MS = 15L * 60 * 1000; // returning to the app re-checks at most every 15 minutes
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);
    private static final AtomicBoolean INSTALLING = new AtomicBoolean(false);
    private static final AtomicBoolean STOPPED = new AtomicBoolean(false);
    private static volatile long lastStart;
    private volatile boolean stopped;

    /** A failure the screen can name: code is mapped to a translated text in bridge.js. */
    private static final class Fail extends Exception {
        final String code;
        Fail(String code) { super(code); this.code = code; }
    }

    /** What a channel offers. code/size/sha/cert are 0/null when the channel doesn't state them. */
    private static final class Candidate {
        String version = "", url = "", sha, cert, notes = "", commit = "";
        String applicationId = "", manifestChannel = "", publishedAt = "";
        long code, size;
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("simplecapital_updates", Context.MODE_PRIVATE);
    }
    private static File dir(Context c) { return new File(c.getCacheDir(), "updates"); }
    private static File staged(Context c) { return new File(dir(c), "ready.apk"); }
    private static String channel() { return UpdateLogic.channel(BuildConfig.DEBUG); }

    private static void state(Context c, String stage, String version, String message) {
        prefs(c).edit().putString("stage", stage).putString("version", version)
                .putString("message", message).apply();
    }

    /** Everything the screen shows: stage, versions, channel, progress, notes, last check, install permission. */
    static String status(Context c) {
        try {
            SharedPreferences p = prefs(c);
            String stage = p.getString("stage", "idle");
            long installed = installedCode(c);
            if (("ready".equals(stage) || "permission".equals(stage)) &&
                    (p.getLong("code", 0) <= installed || !staged(c).isFile())) stage = "idle";
            if (!RUNNING.get() && ("checking".equals(stage) || "downloading".equals(stage)
                    || "available".equals(stage))) stage = "idle"; // left behind by a killed process
            return new JSONObject()
                    .put("stage", stage)
                    .put("version", p.getString("version", ""))
                    .put("installedVersion", BuildConfig.VERSION_NAME)
                    .put("installedCode", installed)
                    .put("channel", channel())
                    .put("progress", p.getInt("progress", -1))
                    .put("notes", p.getString("notes", ""))
                    .put("lastCheck", p.getLong("lastCheck", 0))
                    .put("canInstall", Build.VERSION.SDK_INT < 26
                            || c.getPackageManager().canRequestPackageInstalls())
                    .put("message", p.getString("message", ""))
                    .toString();
        } catch (Exception e) { return "{}"; }
    }

    /** The 12-hour background check, on any network, kept across reboots; re-scheduling replaces the old
     *  15-minute job from earlier builds. Battery-not-low where Android supports asking. */
    static void schedule(Context c) {
        try {
            JobScheduler s = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (s == null) return;
            JobInfo pending = s.getPendingJob(JOB_ID);
            if (pending != null && pending.getIntervalMillis() == PERIOD_MS) return; // already armed
            JobInfo.Builder b = new JobInfo.Builder(JOB_ID, new ComponentName(c, UpdateJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .setPeriodic(PERIOD_MS, 2L * 60 * 60 * 1000);
            if (Build.VERSION.SDK_INT >= 26) b.setRequiresBatteryNotLow(true);
            s.schedule(b.build());
        } catch (RuntimeException ignored) { }
    }

    /** Opening the app re-checks at most every AUTO_MIN_MS since the last answered check.
     *  Manual=true is opening the updates panel (the bell): it checks right away, held back
     *  only by a short anti-spam since the last check started. There is still no
     *  "check for updates" button; looking at the panel is the gesture. */
    static void checkSoon(Context context, boolean manual) {
        long now = System.currentTimeMillis();
        Context c = context.getApplicationContext();
        if (manual ? now - lastStart < 10000
                : now - prefs(c).getLong("lastCheck", 0) < AUTO_MIN_MS && !staleReady(c)) return;
        if (!RUNNING.compareAndSet(false, true)) return;
        STOPPED.set(false);
        lastStart = now;
        IO.execute(() -> { try { check(c); } finally { RUNNING.set(false); } });
    }

    /** A staged update that is no longer newer (it was installed): worth one check to clear it away. */
    private static boolean staleReady(Context c) {
        try {
            SharedPreferences p = prefs(c);
            String stage = p.getString("stage", "");
            return ("ready".equals(stage) || "permission".equals(stage))
                    && p.getLong("code", 0) <= installedCode(c);
        } catch (Exception e) { return false; }
    }

    @Override public boolean onStartJob(JobParameters p) {
        if (!RUNNING.compareAndSet(false, true)) return false;
        stopped = false;
        STOPPED.set(false);
        lastStart = System.currentTimeMillis();
        IO.execute(() -> {
            try { if (!stopped) check(getApplicationContext()); }
            finally {
                RUNNING.set(false);
                if (!stopped) jobFinished(p, false);
            }
        });
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { stopped = true; STOPPED.set(true); return true; }

    private static long code(PackageInfo p) {
        return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
    }
    private static long installedCode(Context c) throws Exception {
        return code(c.getPackageManager().getPackageInfo(c.getPackageName(), 0));
    }
    private static int signingFlag() {
        return Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
    }
    private static Set<String> signers(PackageInfo p) {
        Signature[] s = Build.VERSION.SDK_INT >= 28
                ? (p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners()) : p.signatures;
        Set<String> out = new HashSet<>();
        if (s != null) for (Signature sig : s) out.add(sig.toCharsString());
        return out;
    }
    private static Set<String> certsSha256(PackageInfo p) throws Exception {
        Signature[] s = Build.VERSION.SDK_INT >= 28
                ? (p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners()) : p.signatures;
        Set<String> out = new HashSet<>();
        if (s != null) for (Signature sig : s) out.add(sha256Hex(sig.toByteArray()));
        return out;
    }
    private static String sha256Hex(byte[] data) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(data));
    }
    private static String hex(byte[] digest) {
        StringBuilder out = new StringBuilder();
        for (byte b : digest) out.append(String.format(Locale.ROOT, "%02x", b & 255));
        return out.toString();
    }

    /** The downloaded file must be this app, signed by the same key, strictly newer, and match the
     *  channel's SHA-256 when it stated one. Returns its versionCode. */
    private static long verify(Context c, File file, String expectedSha) throws Exception {
        if (!file.isFile() || file.length() <= 0 || file.length() > MAX_APK) throw new Fail("integrity");
        if (expectedSha != null && !expectedSha.isEmpty()) {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new FileInputStream(file)) {
                byte[] b = new byte[32768]; int n;
                while ((n = in.read(b)) != -1) hash.update(b, 0, n);
            }
            if (!hex(hash.digest()).equalsIgnoreCase(expectedSha)) throw new Fail("integrity");
        }
        PackageManager pm = c.getPackageManager();
        PackageInfo archive = pm.getPackageArchiveInfo(file.getAbsolutePath(), signingFlag());
        PackageInfo installed = pm.getPackageInfo(c.getPackageName(), signingFlag());
        if (archive == null || !c.getPackageName().equals(archive.packageName)) throw new Fail("package");
        if (!UpdateLogic.sameSigners(signers(installed), signers(archive))) throw new Fail("signature");
        if (code(archive) <= code(installed)) throw new Fail("downgrade");
        return code(archive);
    }

    private static HttpsURLConnection connect(String address, boolean json) throws Exception {
        URL u = new URL(address);
        for (int i = 0; i < 5; i++) {
            String host = u.getHost().toLowerCase(Locale.ROOT);
            if (!"https".equals(u.getProtocol()) || u.getUserInfo() != null || (u.getPort() != -1 && u.getPort() != 443)
                    || !(host.equals("api.github.com") || host.equals("github.com")
                    || host.equals("raw.githubusercontent.com")
                    || host.equals("release-assets.githubusercontent.com") || host.equals("objects.githubusercontent.com")))
                throw new Fail("server");
            HttpsURLConnection c = (HttpsURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "SimpleCapital-Android");
            c.setRequestProperty("Accept", json ? "application/vnd.github+json" : "application/octet-stream");
            int status = c.getResponseCode();
            if (status >= 300 && status < 400) {
                String next = c.getHeaderField("Location"); c.disconnect();
                if (next == null) throw new Fail("server");
                u = new URL(u, next);
            } else if (status == 200) return c;
            else {
                c.disconnect();
                throw new Fail(status == 404 ? "unavailable" : "server");
            }
        }
        throw new Fail("server");
    }

    private static String fetchText(String address, boolean json) throws Exception {
        HttpsURLConnection c = connect(address, json);
        try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) != -1) {
                if (out.size() + n > 1024 * 1024) throw new Fail("server");
                out.write(b, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } finally { c.disconnect(); }
    }

    /** The official channel: the latest stable signed release. None published yet -> "unavailable". */
    private static Candidate officialCandidate() throws Exception {
        JSONObject release = new JSONObject(fetchText(OFFICIAL_API, true));
        if (release.optBoolean("draft") || release.optBoolean("prerelease")) throw new Fail("unavailable");
        String tag = release.optString("tag_name");
        if (!tag.matches("v[0-9]+\\.[0-9]+\\.[0-9]+")) throw new Fail("server");
        Candidate cand = new Candidate();
        cand.version = tag.substring(1);
        cand.notes = UpdateLogic.cleanNotes(release.optString("body"));
        JSONArray assets = release.getJSONArray("assets");
        JSONObject apk = null;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject item = assets.getJSONObject(i);
            if (("SimpleCapital-" + tag + ".apk").equals(item.optString("name"))) apk = item;
        }
        if (apk == null) throw new Fail("unavailable");
        cand.url = apk.optString("browser_download_url");
        if (!cand.url.equals("https://github.com/socrateslever1/simplecapital/releases/download/"
                + tag + "/SimpleCapital-" + tag + ".apk")) throw new Fail("server");
        String digest = apk.optString("digest");
        if (!digest.matches("sha256:[0-9a-fA-F]{64}")) throw new Fail("integrity");
        cand.sha = digest.substring(7);
        cand.size = apk.optLong("size", 0);
        if (cand.size <= 0 || cand.size > MAX_APK) throw new Fail("integrity");
        // The complete manifest published beside the APK (version, code, package, URL, size,
        // hashes, commit, channel, date, changelog). When present it must agree with the
        // release asset exactly; a disagreeing manifest blocks the update, never guesses.
        // Releases before the manifest existed fall back to the asset digest above, and the
        // downloaded file is still verified whole (package, signer, newer) before offering.
        for (int i = 0; i < assets.length(); i++) {
            JSONObject item = assets.getJSONObject(i);
            if (!("SimpleCapital-" + tag + ".json").equals(item.optString("name"))) continue;
            String manifestUrl = item.optString("browser_download_url");
            if (!manifestUrl.equals("https://github.com/socrateslever1/simplecapital/releases/download/"
                    + tag + "/SimpleCapital-" + tag + ".json")) throw new Fail("server");
            JSONObject meta = new JSONObject(fetchText(manifestUrl, false));
            cand.code = meta.optLong("versionCode", 0);
            cand.cert = meta.optString("certSha256");
            cand.commit = meta.optString("commit");
            cand.applicationId = meta.optString("applicationId");
            cand.manifestChannel = meta.optString("channel");
            cand.publishedAt = meta.optString("publishedAt");
            if (!UpdateLogic.manifestValid("official", cand.manifestChannel, cand.applicationId,
                    meta.optString("versionName"), cand.code, meta.optLong("size", 0),
                    meta.optString("sha256"), cand.cert, cand.commit)
                    || !cand.version.equals(meta.optString("versionName"))
                    || !cand.url.equals(meta.optString("url"))
                    || meta.optLong("size", 0) != cand.size
                    || !cand.sha.equalsIgnoreCase(meta.optString("sha256")))
                throw new Fail("integrity");
            String changelog = UpdateLogic.cleanNotes(meta.optString("changelog"));
            if (!changelog.isEmpty()) cand.notes = changelog;
            break;
        }
        return cand;
    }

    /** The test channel: the metadata file published next to the newest main test build. Older publications
     *  have only a one-line .txt (name, commit, date): then the commit tells whether it is another build,
     *  and size/hash/signature are verified on the downloaded file itself. */
    private static Candidate testCandidate(Context c) throws Exception {
        // The one-line .txt is published in the same commit as the APK, so its commit is the
        // freshness anchor: a manifest naming any other commit is stale (an older publication
        // the channel has since replaced) and must not block or misdescribe the current APK —
        // the .txt fallback below then decides, with verification on the downloaded file.
        String txtCommit = "";
        try {
            String[] parts = fetchText(TEST_BASE + ".apk.txt", false).trim().split("\\s+");
            if (parts.length >= 2 && parts[1].matches("[0-9a-fA-F]{7,40}"))
                txtCommit = parts[1].toLowerCase(Locale.ROOT);
        } catch (Exception ignored) { }
        try {
            JSONObject meta = new JSONObject(fetchText(TEST_BASE + ".json", true));
            Candidate cand = new Candidate();
            cand.version = meta.optString("versionName");
            cand.code = meta.optLong("versionCode", 0);
            cand.size = meta.optLong("size", 0);
            cand.sha = meta.optString("sha256");
            cand.cert = meta.optString("certSha256");
            cand.commit = meta.optString("commit");
            cand.applicationId = meta.optString("applicationId");
            cand.manifestChannel = meta.optString("channel");
            cand.publishedAt = meta.optString("publishedAt");
            cand.notes = UpdateLogic.cleanNotes(meta.optString("changelog"));
            cand.url = TEST_BASE + ".apk";
            // the manifest is mandatory on this channel and trusted only whole: right
            // channel/package, hashes, commit, and the exact APK address beside it
            if (cand.size > MAX_APK
                    || !UpdateLogic.manifestValid("test", cand.manifestChannel, cand.applicationId,
                            cand.version, cand.code, cand.size, cand.sha, cand.cert, cand.commit)
                    || !cand.url.equals(meta.optString("url")))
                throw new Fail("integrity");
            if (!txtCommit.isEmpty() && !cand.commit.toLowerCase(Locale.ROOT).startsWith(txtCommit))
                throw new Fail("unavailable"); // stale manifest: fall through to the .txt candidate
            return cand;
        } catch (Fail f) {
            if (!"unavailable".equals(f.code)) throw f;
        }
        String txt = fetchText(TEST_BASE + ".apk.txt", false).trim();
        String[] parts = txt.split("\\s+");
        if (parts.length < 2 || !parts[1].matches("[0-9a-fA-F]{7,40}")) throw new Fail("unavailable");
        Candidate cand = new Candidate();
        cand.commit = parts[1].toLowerCase(Locale.ROOT);
        cand.url = TEST_BASE + ".apk";
        try { // the file's size alone, so the download can still show a percentage
            JSONObject meta = new JSONObject(fetchText("https://api.github.com/repos/socrateslever1/"
                    + "simplecapital/contents/SimpleCapital-main.apk?ref=builds", true));
            long size = meta.optLong("size", 0);
            if (size > 0 && size <= MAX_APK) cand.size = size;
        } catch (Exception ignored) { }
        String mine = BuildConfig.GIT_SHA == null ? "" : BuildConfig.GIT_SHA.toLowerCase(Locale.ROOT);
        cand.code = (!mine.isEmpty() && mine.startsWith(cand.commit))
                || cand.commit.equals(prefs(c).getString("rejectedCommit", "")) ? -1 : -2; // -2: fetch, verify decides
        return cand;
    }

    private static void download(Context c, Candidate cand, File file) throws Exception {
        HttpsURLConnection conn = connect(cand.url, false);
        long count = 0;
        int shown = -2;
        try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(file)) {
            byte[] b = new byte[32768]; int n;
            while ((n = in.read(b)) != -1) {
                if (STOPPED.get()) throw new Fail("stopped"); // Android took the job's constraints away
                count += n;
                if (count > MAX_APK || (cand.size > 0 && count > cand.size)) throw new Fail("integrity");
                out.write(b, 0, n);
                int pct = UpdateLogic.progress(count, cand.size);
                if (pct != shown) { // the panel and the notification follow along, percent by percent
                    shown = pct;
                    prefs(c).edit().putInt("progress", pct).apply();
                    notifyProgress(c, cand.version, pct);
                }
            }
            if (cand.size > 0 && count != cand.size) throw new Fail("integrity");
            out.getFD().sync();
        } finally { conn.disconnect(); }
    }

    /** A dropped connection or a half-published file is retried a few times with the
     *  partial file removed between attempts; a deterministic refusal (stopped by
     *  Android) is not. The staged file is only ever the verified one. */
    private static void downloadWithRetry(Context c, Candidate cand, File file) throws Exception {
        Exception last = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            try {
                download(c, cand, file);
                return;
            } catch (Fail f) {
                if ("stopped".equals(f.code)) throw f;
                last = f;
            } catch (Exception e) {
                last = e;
            }
            file.delete();
            if (attempt < 2) {
                try { Thread.sleep(attempt == 0 ? 2000 : 5000); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new Fail("stopped"); }
            }
        }
        throw last == null ? new Fail("server") : last;
    }

    private static void check(Context c) {
        SharedPreferences p = prefs(c);
        File tmp = new File(dir(c), "incoming.apk");
        String version = "";
        try {
            long installed = installedCode(c);
            if (p.getLong("code", 0) > 0 && p.getLong("code", 0) <= installed) {
                staged(c).delete();
                p.edit().remove("code").remove("sha").remove("notes").remove("notifiedCode").remove("stagedVersion").apply();
                NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) nm.cancel(NOTICE);
            }
            boolean ready = staged(c).isFile() && p.getLong("code", 0) > installed;
            if (!ready) state(c, "checking", "", "");
            Candidate cand = "test".equals(channel()) ? testCandidate(c) : officialCandidate();
            // Only now has the channel answered, so only now does this count as a check: a failed
            // query (no network, rate-limited, half-published) must not suppress the retry on the
            // next opening for the whole AUTO_MIN_MS window.
            p.edit().putLong("lastCheck", System.currentTimeMillis()).apply();
            version = cand.version;
            // offersUpdate, not "code < 0": -2 is the test channel without metadata (fetch, verify decides);
            // only -1 (same/rejected commit) is blocked outright
            if (!UpdateLogic.offersUpdate(cand.code, cand.version, installed, BuildConfig.VERSION_NAME)) {
                if (!ready) {
                    p.edit().putInt("progress", -1).remove("notes").apply();
                    state(c, "current", "", "");
                }
                return;
            }
            if (cand.sha != null && !cand.sha.isEmpty()
                    && cand.sha.equalsIgnoreCase(p.getString("rejectedSha", ""))) {
                state(c, "error", version, "integrity"); // this exact file already failed verification once
                return;
            }
            // A differently-signed candidate is refused before a single byte is downloaded.
            if (cand.cert != null && !cand.cert.isEmpty()) {
                PackageInfo me = c.getPackageManager().getPackageInfo(c.getPackageName(), signingFlag());
                if (!UpdateLogic.certMatches(certsSha256(me), cand.cert)) {
                    p.edit().putString("notes", cand.notes).putInt("progress", -1).apply();
                    state(c, "signature", version, "signature");
                    return;
                }
            }
            p.edit().putString("notes", cand.notes).apply();
            if (ready && cand.sha != null && cand.sha.equalsIgnoreCase(p.getString("sha", ""))) {
                verify(c, staged(c), cand.sha);
                state(c, "ready", version, "");
                notifyReady(c, version, p.getLong("code", 0));
                return;
            }
            state(c, "available", version, "");
            notifyAvailable(c, version, cand.code, cand.commit);
            if (!dir(c).isDirectory() && !dir(c).mkdirs()) throw new Fail("storage");
            p.edit().putInt("progress", cand.size > 0 ? 0 : -1).apply();
            state(c, "downloading", version, "");
            downloadWithRetry(c, cand, tmp);
            long next;
            try {
                next = verify(c, tmp, cand.sha);
            } catch (Fail f) {
                // A build that deterministically can't install here (not newer, another package, another
                // signature) is remembered by commit and by file hash, so it isn't downloaded again on
                // every check. An integrity mismatch is not remembered: it can be a half-published file.
                if ("downgrade".equals(f.code) || "package".equals(f.code) || "signature".equals(f.code)) {
                    SharedPreferences.Editor e = p.edit().putInt("progress", -1);
                    if (!cand.commit.isEmpty()) e.putString("rejectedCommit", cand.commit);
                    if (cand.sha != null && !cand.sha.isEmpty()) e.putString("rejectedSha", cand.sha);
                    e.apply();
                    if ("downgrade".equals(f.code)) { state(c, "current", "", ""); return; }
                }
                throw f;
            }
            if (!tmp.renameTo(staged(c))) throw new Fail("storage");
            p.edit().putLong("code", next).putString("sha", cand.sha == null ? "" : cand.sha)
                    .putString("stagedVersion", version).putInt("progress", 100).apply();
            state(c, "ready", version, "");
            notifyReady(c, version, next);
        } catch (Exception e) {
            String code = e instanceof Fail ? ((Fail) e).code : "server";
            try {
                verify(c, staged(c), p.getString("sha", ""));
                // the staged file may be an older ready update than the candidate that just failed:
                // name the version that would actually install
                state(c, "ready", p.getString("stagedVersion", p.getString("version", "")), "");
            } catch (Exception invalid) {
                staged(c).delete();
                NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) nm.cancel(NOTICE);
                p.edit().putInt("progress", -1).apply();
                if ("stopped".equals(code)) state(c, "idle", "", ""); // constraints lost; the job will retry
                else state(c, "signature".equals(code) ? "signature"
                        : "unavailable".equals(code) ? "unavailable" : "error", version, code);
            }
        } finally { tmp.delete(); }
    }

    private static Notification.Builder notice(Context c, String title, String text) {
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        if (nm == null || !nm.areNotificationsEnabled()) return null;
        if (Build.VERSION.SDK_INT >= 26)
            nm.createNotificationChannel(new NotificationChannel(CHANNEL,
                    c.getString(R.string.ch_updates), NotificationManager.IMPORTANCE_DEFAULT));
        Intent i = new Intent(c, MainActivity.class).putExtra("open", "updates")
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, NOTICE, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        return b.setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle(title).setContentText(text).setContentIntent(tap).setOnlyAlertOnce(true);
    }
    private static void post(Context c, Notification.Builder b) {
        if (b == null) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        try { nm.notify(NOTICE, b.build()); } catch (SecurityException ignored) { }
    }
    private static String title(Context c, String version) {
        return version == null || version.isEmpty() ? "SimpleCapital" : "SimpleCapital " + version;
    }
    /** Once per version: a newer build exists and is being fetched. */
    private static void notifyAvailable(Context c, String version, long candCode, String commit) {
        SharedPreferences p = prefs(c);
        if (candCode > 0 && p.getLong("notifiedCode", 0) == candCode) return;
        if (commit != null && !commit.isEmpty() && commit.equals(p.getString("notifiedCommit", ""))) return;
        if (candCode > 0) p.edit().putLong("notifiedCode", candCode).apply();
        if (commit != null && !commit.isEmpty()) p.edit().putString("notifiedCommit", commit).apply();
        post(c, notice(c, title(c, version), c.getString(R.string.n_update_available)));
    }
    private static void notifyProgress(Context c, String version, int pct) {
        Notification.Builder b = notice(c, title(c, version),
                c.getString(R.string.n_update_downloading, Math.max(0, pct)));
        if (b != null) post(c, b.setProgress(100, Math.max(0, pct), pct < 0).setOngoing(true));
    }
    private static void notifyReady(Context c, String version, long candCode) {
        SharedPreferences p = prefs(c);
        boolean fresh = candCode <= 0 || p.getLong("readyNotifiedCode", 0) != candCode;
        if (candCode > 0) p.edit().putLong("readyNotifiedCode", candCode).apply();
        Notification.Builder b = notice(c, title(c, version), c.getString(R.string.n_update_ready));
        if (b != null) post(c, b.setOngoing(true).setOnlyAlertOnce(!fresh));
    }

    /** Verify once more, then Android's installer — or its "allow installs from SimpleCapital" screen first. */
    static void install(Activity activity) {
        // its own gate, not RUNNING: tapping Install during a background check queues behind it on the
        // single IO thread instead of silently doing nothing
        if (!INSTALLING.compareAndSet(false, true)) return;
        Context c = activity.getApplicationContext();
        IO.execute(() -> {
            try {
                SharedPreferences p = prefs(c);
                File apk = staged(c);
                verify(c, apk, p.getString("sha", ""));
                activity.runOnUiThread(() -> {
                    if (activity.isFinishing() || activity.isDestroyed()) return;
                    try {
                        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
                            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + c.getPackageName())));
                            state(c, "permission", p.getString("stagedVersion", p.getString("version", "")), "");
                            return;
                        }
                        Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".updates", apk);
                        activity.startActivity(new Intent(Intent.ACTION_VIEW)
                                .setDataAndType(uri, "application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                    } catch (RuntimeException e) {
                        Toast.makeText(c, R.string.n_update_no_installer, Toast.LENGTH_LONG).show();
                    }
                });
            } catch (Exception e) {
                String code = e instanceof Fail ? ((Fail) e).code : "integrity";
                state(c, "signature".equals(code) ? "signature" : "error", "", code);
            } finally { INSTALLING.set(false); }
        });
    }
}

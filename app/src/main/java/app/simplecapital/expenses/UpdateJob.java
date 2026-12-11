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
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

/** Stable signed releases only; never sends financial data or credentials. */
public final class UpdateJob extends JobService {
    private static final String API = "https://api.github.com/repos/socrateslever1/simplecapital/releases/latest";
    private static final String CHANNEL = "simplecapital_updates";
    private static final int JOB_ID = 17351, NOTICE = 17352;
    private static final long MAX_APK = 64L * 1024 * 1024;
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);
    private static volatile long lastCheck;
    private volatile boolean stopped;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("simplecapital_updates", Context.MODE_PRIVATE);
    }
    private static File dir(Context c) { return new File(c.getCacheDir(), "updates"); }
    private static File staged(Context c) { return new File(dir(c), "ready.apk"); }
    private static void state(Context c, String stage, String version, String message) {
        prefs(c).edit().putString("stage", stage).putString("version", version).putString("message", message).apply();
    }
    static String status(Context c) {
        try {
            SharedPreferences p = prefs(c);
            String stage = BuildConfig.DEBUG ? "debug" : p.getString("stage", "idle");
            if (("ready".equals(stage) || "permission".equals(stage)) &&
                    (p.getLong("code", 0) <= installedCode(c) || !staged(c).isFile())) stage = "idle";
            return new JSONObject().put("stage", stage).put("version", p.getString("version", ""))
                    .put("message", p.getString("message", "")).toString();
        } catch (Exception e) { return "{}"; }
    }
    static void schedule(Context c) {
        if (BuildConfig.DEBUG) return;
        try {
            JobScheduler s = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (s != null && s.getPendingJob(JOB_ID) == null)
                s.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, UpdateJob.class))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setPersisted(true).setPeriodic(15 * 60 * 1000L).build());
        } catch (RuntimeException ignored) { }
    }
    static void checkSoon(Context context, boolean manual) {
        if (BuildConfig.DEBUG || System.currentTimeMillis() - lastCheck < (manual ? 10000 : 60000)) return;
        Context c = context.getApplicationContext();
        if (!RUNNING.compareAndSet(false, true)) return;
        IO.execute(() -> { try { check(c); } finally { RUNNING.set(false); } });
    }
    @Override public boolean onStartJob(JobParameters p) {
        if (BuildConfig.DEBUG || !RUNNING.compareAndSet(false, true)) return false;
        stopped = false;
        IO.execute(() -> {
            try { if (!stopped) check(getApplicationContext()); }
            finally {
                RUNNING.set(false);
                if (!stopped) jobFinished(p, false);
            }
        });
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { stopped = true; return true; }
    private static long code(PackageInfo p) {
        return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
    }
    private static long installedCode(Context c) throws Exception {
        return code(c.getPackageManager().getPackageInfo(c.getPackageName(), 0));
    }
    private static int signingFlag() {
        return Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
    }
    private static Set<Signature> signers(PackageInfo p) {
        Signature[] s = Build.VERSION.SDK_INT >= 28
                ? (p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners()) : p.signatures;
        return s == null ? new HashSet<>() : new HashSet<>(Arrays.asList(s));
    }
    private static long verify(Context c, File file, String expected) throws Exception {
        if (!file.isFile() || file.length() <= 0 || file.length() > MAX_APK) throw new Exception("Arquivo inválido");
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] b = new byte[32768]; int n;
            while ((n = in.read(b)) != -1) hash.update(b, 0, n);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : hash.digest()) hex.append(String.format(Locale.ROOT, "%02x", b & 255));
        if (!hex.toString().equalsIgnoreCase(expected)) throw new Exception("Integridade SHA-256 inválida");
        PackageManager pm = c.getPackageManager();
        PackageInfo archive = pm.getPackageArchiveInfo(file.getAbsolutePath(), signingFlag());
        PackageInfo installed = pm.getPackageInfo(c.getPackageName(), signingFlag());
        if (archive == null || !c.getPackageName().equals(archive.packageName)) throw new Exception("Pacote incompatível");
        Set<Signature> signatures = signers(archive);
        if (signatures.isEmpty() || !signatures.equals(signers(installed))) throw new Exception("Assinatura incompatível");
        if (code(archive) <= code(installed)) throw new Exception("Versão não é mais recente");
        return code(archive);
    }
    private static HttpsURLConnection connect(String address, boolean json) throws Exception {
        URL u = new URL(address);
        for (int i = 0; i < 5; i++) {
            String host = u.getHost().toLowerCase(Locale.ROOT);
            if (!"https".equals(u.getProtocol()) || u.getUserInfo() != null || (u.getPort() != -1 && u.getPort() != 443)
                    || !(host.equals("api.github.com") || host.equals("github.com")
                    || host.equals("release-assets.githubusercontent.com") || host.equals("objects.githubusercontent.com")))
                throw new Exception("Origem de download não permitida");
            HttpsURLConnection c = (HttpsURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(15000);
            c.setRequestProperty("User-Agent", "SimpleCapital-Android");
            c.setRequestProperty("Accept", json ? "application/vnd.github+json" : "application/octet-stream");
            int status = c.getResponseCode();
            if (status >= 300 && status < 400) {
                String next = c.getHeaderField("Location"); c.disconnect();
                if (next == null) throw new Exception("Redirecionamento inválido");
                u = new URL(u, next);
            } else if (status == 200) return c;
            else { c.disconnect(); throw new Exception("Servidor indisponível (" + status + ")"); }
        }
        throw new Exception("Muitos redirecionamentos");
    }
    private static JSONObject release() throws Exception {
        HttpsURLConnection c = connect(API, true);
        try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) != -1) {
                if (out.size() + n > 1024 * 1024) throw new Exception("Resposta muito grande");
                out.write(b, 0, n);
            }
            return new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
        } finally { c.disconnect(); }
    }
    private static void download(String url, File file, long size) throws Exception {
        HttpsURLConnection c = connect(url, false);
        long count = 0;
        try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(file)) {
            byte[] b = new byte[32768]; int n;
            while ((n = in.read(b)) != -1) {
                count += n;
                if (count > MAX_APK || count > size) throw new Exception("Tamanho inválido");
                out.write(b, 0, n);
            }
            if (count != size) throw new Exception("Download incompleto");
            out.getFD().sync();
        } finally { c.disconnect(); }
    }
    private static void check(Context c) {
        lastCheck = System.currentTimeMillis();
        File tmp = new File(dir(c), "incoming.apk");
        SharedPreferences p = prefs(c);
        String version = "";
        try {
            if (p.getLong("code", 0) > 0 && p.getLong("code", 0) <= installedCode(c)) {
                staged(c).delete(); p.edit().clear().apply();
                NotificationManager nm = (NotificationManager)c.getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) nm.cancel(NOTICE);
            }
            boolean ready = staged(c).isFile() && p.getLong("code", 0) > installedCode(c);
            if (!ready) state(c, "checking", "", "");
            JSONObject release = release();
            if (release.optBoolean("draft") || release.optBoolean("prerelease")) throw new Exception("Release ainda não oficial");
            String tag = release.optString("tag_name");
            if (!tag.matches("v[0-9]+\\.[0-9]+\\.[0-9]+")) throw new Exception("Versão inválida");
            version = tag.substring(1);
            if (version.equals(BuildConfig.VERSION_NAME)) { if (!ready) state(c, "current", "", ""); return; }
            JSONArray assets = release.getJSONArray("assets");
            JSONObject apk = null;
            for (int i = 0; i < assets.length(); i++) {
                JSONObject item = assets.getJSONObject(i);
                if (("SimpleCapital-" + tag + ".apk").equals(item.optString("name"))) apk = item;
            }
            if (apk == null) throw new Exception("APK oficial não encontrado");
            String url = apk.optString("browser_download_url");
            if (!url.equals("https://github.com/socrateslever1/simplecapital/releases/download/" + tag + "/SimpleCapital-" + tag + ".apk"))
                throw new Exception("Endereço inválido");
            String digest = apk.optString("digest");
            if (!digest.matches("sha256:[0-9a-fA-F]{64}")) throw new Exception("Publicação sem SHA-256 verificável");
            String sha = digest.substring(7);
            long size = apk.optLong("size", 0);
            if (size <= 0 || size > MAX_APK) throw new Exception("Tamanho inválido");
            if (ready && sha.equalsIgnoreCase(p.getString("sha", ""))) {
                verify(c, staged(c), sha); state(c, "ready", version, ""); notifyReady(c, version); return;
            }
            if (!dir(c).isDirectory() && !dir(c).mkdirs()) throw new Exception("Armazenamento indisponível");
            state(c, "downloading", version, "");
            download(url, tmp, size);
            long next = verify(c, tmp, sha);
            if (!tmp.renameTo(staged(c))) throw new Exception("Não foi possível preparar o instalador");
            p.edit().putLong("code", next).putString("sha", sha).putString("readyVersion", version).apply();
            state(c, "ready", version, "");
            notifyReady(c, version);
        } catch (Exception e) {
            try {
                verify(c, staged(c), p.getString("sha", ""));
                state(c, "ready", p.getString("readyVersion", ""), "");
            } catch (Exception invalid) {
                staged(c).delete();
                state(c, "error", version, e.getMessage() == null ? "Tente novamente" : e.getMessage());
            }
        } finally { tmp.delete(); }
    }
    private static void notifyReady(Context c, String version) {
        NotificationManager nm = (NotificationManager)c.getSystemService(NOTIFICATION_SERVICE);
        if (nm == null || !nm.areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= 26)
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Atualizações", NotificationManager.IMPORTANCE_DEFAULT));
        Intent i = new Intent(c, MainActivity.class).putExtra("open", "updates")
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, NOTICE, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        try {
            nm.notify(NOTICE, b.setSmallIcon(android.R.drawable.stat_sys_download_done)
                    .setContentTitle("SimpleCapital " + version).setContentText("Atualização baixada. Toque para instalar.")
                    .setContentIntent(tap).setOnlyAlertOnce(true).setOngoing(true).build());
        } catch (SecurityException ignored) { }
    }
    static void install(Activity activity) {
        if (BuildConfig.DEBUG || !RUNNING.compareAndSet(false, true)) return;
        Context c = activity.getApplicationContext();
        IO.execute(() -> {
            try {
                SharedPreferences p = prefs(c);
                File apk = staged(c);
                verify(c, apk, p.getString("sha", ""));
                activity.runOnUiThread(() -> {
                    if (activity.isFinishing() || activity.isDestroyed() || !activity.hasWindowFocus()) return;
                    try {
                        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
                            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName())));
                            state(c, "permission", p.getString("version", ""), ""); return;
                        }
                        Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".updates", apk);
                        activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                    } catch (RuntimeException e) {
                        Toast.makeText(c, "Não foi possível abrir o instalador.", Toast.LENGTH_LONG).show();
                    }
                });
            } catch (Exception e) {
                state(c, "error", "", e.getMessage() == null ? "APK inválido" : e.getMessage());
            } finally { RUNNING.set(false); }
        });
    }
}

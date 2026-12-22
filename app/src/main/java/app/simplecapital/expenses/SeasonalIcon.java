package app.simplecapital.expenses;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;

import java.util.Calendar;
import java.util.TimeZone;

/**
 * The launcher icon's seasonal dress (order of 22/12/2026: the season lives on the launcher icon,
 * never on the icons inside the app). Three activity-aliases point at MainActivity — LauncherNormal
 * (the default, so existing shortcuts keep working), LauncherNatal (SC wearing a Santa hat, from
 * 01/12 until 26/12 at noon) and LauncherAnoNovo (gold star and confetti, from 28/12 until 02/01
 * at noon), always in America/Manaus, every year. Exactly one alias is enabled at a time.
 *
 * Switching uses DONT_KILL_APP and enables the new alias before disabling the old ones, so the app
 * is never killed and there is never a moment with no launcher entry. MainActivity itself is never
 * disabled: the widget, quick add and reminders open it by explicit component, and that must keep
 * working in every season. sync() runs on opening (MainActivity.onResume), after an update, a
 * reboot or a clock/time-zone change (BootReceiver), and an inexact alarm armed for the next
 * boundary switches the icon on its own even if the app is not opened at the turn.
 */
final class SeasonalIcon {
    static final String ACTION = "app.simplecapital.expenses.SEASONAL_ICON";
    private static final String[] ALIASES = {"LauncherNormal", "LauncherNatal", "LauncherAnoNovo"};
    private static final int NORMAL = 0, NATAL = 1, ANO_NOVO = 2;
    private static final TimeZone MANAUS = TimeZone.getTimeZone("America/Manaus");

    private SeasonalIcon() { }

    /** Which alias should be enabled at {@code millis}: NATAL, ANO_NOVO or NORMAL. */
    static int themeAt(long millis) {
        Calendar c = Calendar.getInstance(MANAUS);
        c.setTimeInMillis(millis);
        int month = c.get(Calendar.MONTH) + 1, day = c.get(Calendar.DAY_OF_MONTH), hour = c.get(Calendar.HOUR_OF_DAY);
        if (month == 12 && day >= 1 && (day < 26 || (day == 26 && hour < 12))) return NATAL;
        if ((month == 12 && day >= 28) || (month == 1 && (day < 2 || (day == 2 && hour < 12)))) return ANO_NOVO;
        return NORMAL;
    }

    /** The next moment the theme changes (01/12 00:00, 26/12 12:00, 28/12 00:00 or 02/01 12:00, Manaus). */
    static long nextBoundary(long millis) {
        Calendar c = Calendar.getInstance(MANAUS);
        c.setTimeInMillis(millis);
        int year = c.get(Calendar.YEAR);
        long best = Long.MAX_VALUE;
        for (int y = year - 1; y <= year + 1; y++) {
            best = min(best, at(y, 12, 1, 0), millis);
            best = min(best, at(y, 12, 26, 12), millis);
            best = min(best, at(y, 12, 28, 0), millis);
            best = min(best, at(y, 1, 2, 12), millis);
        }
        return best;
    }

    private static long at(int year, int month, int day, int hour) {
        Calendar c = Calendar.getInstance(MANAUS);
        c.clear();
        c.set(year, month - 1, day, hour, 0, 0);
        return c.getTimeInMillis();
    }

    private static long min(long best, long candidate, long after) {
        return candidate > after && candidate < best ? candidate : best;
    }

    /** Enable the alias for today and disable the other two, then arm the alarm for the next turn. */
    static void sync(Context ctx) {
        try {
            PackageManager pm = ctx.getPackageManager();
            int want = themeAt(System.currentTimeMillis());
            String pkg = SeasonalIcon.class.getPackage().getName();
            // the new entry first: the launcher never sees zero enabled aliases
            setEnabled(pm, ctx, pkg, ALIASES[want], true);
            for (int i = 0; i < ALIASES.length; i++)
                if (i != want) setEnabled(pm, ctx, pkg, ALIASES[i], false);
        } catch (Exception ignored) {
            // a launcher icon is decoration: never let it break opening the app
        }
        schedule(ctx);
    }

    private static void setEnabled(PackageManager pm, Context ctx, String pkg, String alias, boolean on) {
        ComponentName cn = new ComponentName(ctx.getPackageName(), pkg + "." + alias);
        int state = pm.getComponentEnabledSetting(cn);
        boolean isOn = state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                || (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && alias.equals(ALIASES[NORMAL]));
        if (isOn != on)
            pm.setComponentEnabledSetting(cn,
                    on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                            : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP);
    }

    /** One inexact alarm at the next boundary; BootReceiver answers it by syncing again. */
    private static void schedule(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = new Intent(ctx, BootReceiver.class).setAction(ACTION);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, 17361, i,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            // a minute past the boundary, so the theme has certainly turned when it fires
            am.set(AlarmManager.RTC, nextBoundary(System.currentTimeMillis()) + 60_000, pi);
        } catch (Exception ignored) {
            // opening the app re-checks anyway
        }
    }
}

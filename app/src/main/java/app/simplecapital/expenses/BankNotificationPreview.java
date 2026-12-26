package app.simplecapital.expenses;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * On-demand, local-only bank notification review. No background capture, raw text,
 * database mutation, or persistent queue: only the parsed bank/kind/amount and, when the
 * notification names them, the merchant and card last digits cross to the balance review.
 * Only notifications still present in Android are examined after the user opens the
 * balance review and requests a preview.
 */
public final class BankNotificationPreview extends NotificationListenerService {
    private static volatile BankNotificationPreview connected;

    @Override public void onListenerConnected() {
        super.onListenerConnected();
        connected = this;
    }

    @Override public void onListenerDisconnected() {
        if (connected == this) connected = null;
        super.onListenerDisconnected();
    }

    @Override public void onDestroy() {
        if (connected == this) connected = null;
        super.onDestroy();
    }

    private static boolean permission(Context context) {
        String enabled = Settings.Secure.getString(context.getContentResolver(), "enabled_notification_listeners");
        if (enabled == null) return false;
        for (String flat : enabled.split(":")) {
            ComponentName name = ComponentName.unflattenFromString(flat);
            if (name != null && name.equals(new ComponentName(context, BankNotificationPreview.class))) return true;
        }
        return false;
    }

    static String preview(Context context, String banksJson) {
        JSONObject out = new JSONObject();
        JSONArray items = new JSONArray();
        try {
            boolean allowed = permission(context);
            BankNotificationPreview service = connected;
            out.put("allowed", allowed).put("connected", allowed && service != null).put("items", items);
            if (!allowed || service == null) return out.toString();
            JSONArray selected = new JSONArray(banksJson);
            Set<String> banks = new HashSet<>();
            for (int i = 0; i < Math.min(32, selected.length()); i++) banks.add(selected.optString(i, ""));
            Set<String> seen = new HashSet<>();
            StatusBarNotification[] current = service.getActiveNotifications();
            if (current == null) return out.toString();
            long now = System.currentTimeMillis();
            for (StatusBarNotification sbn : current) {
                if (items.length() >= 40) break;
                String bank = BankNotificationParser.bankForPackage(sbn.getPackageName());
                if (bank.isEmpty() || !banks.contains(bank) || !seen.add(sbn.getKey())) continue;
                Notification notification = sbn.getNotification();
                if (notification == null || (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) continue;
                Bundle extras = notification.extras;
                if (extras == null) continue;
                String raw = String.valueOf(extras.getCharSequence(Notification.EXTRA_TITLE, "")) + " " +
                        String.valueOf(extras.getCharSequence(Notification.EXTRA_BIG_TEXT,
                                extras.getCharSequence(Notification.EXTRA_TEXT, "")));
                BankNotificationParser.Parsed parsed = BankNotificationParser.parse(
                        sbn.getPackageName(), raw, sbn.getPostTime(), now);
                if (parsed == null) continue;
                JSONObject item = new JSONObject().put("bank", parsed.bank).put("kind", parsed.kind)
                        .put("cents", parsed.cents).put("merchant", parsed.merchant)
                        .put("cardLast4", parsed.cardLast4).put("at", sbn.getPostTime());
                // Parcela reconhecida (item 32): só número/total/sentido.
                if (parsed.installmentTotal >= 2) {
                    item.put("instN", parsed.installmentNumber)
                            .put("instTotal", parsed.installmentTotal)
                            .put("instKind", parsed.installmentKind)
                            .put("instAmb", parsed.installmentAmbiguous);
                }
                items.put(item);
            }
        } catch (Exception ignored) {
            // Never log bank content. A failed read does not create a transaction.
            return "{\"allowed\":false,\"connected\":false,\"items\":[]}";
        }
        return out.toString();
    }
}

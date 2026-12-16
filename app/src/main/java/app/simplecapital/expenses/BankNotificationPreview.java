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

import java.text.Normalizer;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * On-demand, local-only bank notification review. No background capture, raw text,
 * database mutation, or persistent queue. Only notifications still present in Android
 * are examined after the user opens the balance review and requests a preview.
 */
public final class BankNotificationPreview extends NotificationListenerService {
    private static volatile BankNotificationPreview connected;
    private static final Pattern AMOUNT = Pattern.compile(
            "R\\$\\s*([0-9]{1,3}(?:\\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern EXCLUDED = Pattern.compile(
            "negad|recusad|cancelad|estorn|tentativa|codigo|senha|limite|fatura fechada|vencimento|agendad");
    private static final long MAX_CENTS = 100_000_000_000L;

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

    private static String bank(String pkg) {
        switch (pkg) {
            case "com.nu.production": return "nubank";
            case "com.c6bank.app": return "c6";
            case "br.com.intermedium": return "inter";
            case "com.picpay": return "picpay";
            case "com.mercadopago.wallet": return "mercadopago";
            case "com.recarga.recarga": return "recargapay";
            case "com.bradesco":
            case "br.com.bradesco.cartoes": return "bradesco";
            default: return "";
        }
    }

    private static String normalized(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT);
    }

    private static String type(String raw) {
        String text = normalized(raw);
        if (EXCLUDED.matcher(text).find()) return "";
        if (text.matches("(?s).*(pix recebido|recebeu um pix|recebeu pix).*")) return "Pix recebido";
        if (text.matches("(?s).*(pix enviado|pix realizado|enviou um pix).*")) return "Pix enviado";
        if (text.matches("(?s).*(compra aprovada|compra realizada|compra no valor).*")) return "Compra";
        if (text.matches("(?s).*(pagamento realizado|pagamento confirmado|pagamento aprovado).*")) return "Pagamento";
        return "";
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
                String bank = bank(sbn.getPackageName());
                if (bank.isEmpty() || !banks.contains(bank) || !seen.add(sbn.getKey())) continue;
                if (sbn.getPostTime() < now - 24L * 60 * 60 * 1000 || sbn.getPostTime() > now + 60_000L) continue;
                Notification notification = sbn.getNotification();
                if (notification == null || (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) continue;
                Bundle extras = notification.extras;
                if (extras == null) continue;
                String raw = String.valueOf(extras.getCharSequence(Notification.EXTRA_TITLE, "")) + " " +
                        String.valueOf(extras.getCharSequence(Notification.EXTRA_BIG_TEXT,
                                extras.getCharSequence(Notification.EXTRA_TEXT, "")));
                String kind = type(raw);
                if (kind.isEmpty()) continue;
                Matcher match = AMOUNT.matcher(raw);
                if (!match.find()) continue;
                long cents = Long.parseLong(match.group(1).replace(".", "").replace(",", ""));
                if (cents <= 0 || cents > MAX_CENTS) continue;
                items.put(new JSONObject().put("bank", bank).put("kind", kind)
                        .put("cents", cents).put("at", sbn.getPostTime()));
            }
        } catch (Exception ignored) {
            // Never log bank content. A failed read does not create a transaction.
            return "{\"allowed\":false,\"connected\":false,\"items\":[]}";
        }
        return out.toString();
    }
}

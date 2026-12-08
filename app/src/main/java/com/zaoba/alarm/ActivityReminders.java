package com.zaoba.alarm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

final class ActivityReminders {
    static final String ACTION = "com.zaoba.alarm.ACTIVITY_REMINDER";
    static final String CHANNEL = "activity-reminders";
    private static final int REQUEST = 11;
    private static final int STAMP_LENGTH = 16;
    private static final String RULE = "!activity\t";
    private static final String SCHEDULED = "activity_at";
    private static final String LABEL = "activity_label";
    private static final String LAST = "activity_last";
    private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm", Locale.US);

    static String withoutReminders(String plan) {
        if (plan.startsWith(RULE)) return "";
        int offset = plan.indexOf("\n" + RULE);
        return offset < 0 ? plan : plan.substring(0, offset + 1);
    }

    static void reconcile(Context context) {
        SharedPreferences store = Alarms.prefs(context);
        String plan = store.getString("plan", "");
        if (plan.contains(RULE) && Alarms.exact(context)) {
            long now = System.currentTimeMillis();
            long previous = store.getLong(SCHEDULED, 0L);
            String last = store.getString(LAST, "");
            ZoneId zone = ZoneId.systemDefault();
            int separator = RULE.length() + STAMP_LENGTH;
            for (String line : plan.split("\n")) {
                if (!line.startsWith(RULE) || line.length() <= separator + 1 || line.charAt(separator) != '\t') continue;
                String stamp = line.substring(RULE.length(), separator);
                if (stamp.compareTo(last) <= 0) continue;
                long when;
                try {
                    when = Alarms.timeOf(stamp, DATE_TIME, zone);
                } catch (DateTimeException invalid) {
                    continue;
                }
                String label = line.substring(separator + 1);
                if (when <= now) {
                    if (when == previous && Alarms.isDue(when, now) && label.equals(store.getString(LABEL, ""))
                            && Alarms.hasPending(context, ACTION, REQUEST)) return;
                    continue;
                }
                try {
                    Alarms.arm(context, ACTION, REQUEST, when, stamp, label);
                    store.edit().putLong(SCHEDULED, when).putString(LABEL, label).apply();
                    return;
                } catch (SecurityException denied) {
                    break;
                }
            }
        }
        if (store.getLong(SCHEDULED, 0L) != 0L) {
            Alarms.cancel(context, ACTION, REQUEST);
            store.edit().remove(SCHEDULED).remove(LABEL).apply();
        }
    }

    static void deliver(Context context, Intent intent) {
        SharedPreferences store = Alarms.prefs(context);
        long when = intent.getLongExtra(Alarms.WHEN, 0L);
        String label = intent.getStringExtra(Alarms.LABEL);
        String stamp = intent.getStringExtra(Alarms.KEY);
        try {
            if (stamp == null || label == null || when != store.getLong(SCHEDULED, 0L)
                    || !Alarms.isDue(when, System.currentTimeMillis()) || !label.equals(store.getString(LABEL, ""))) return;
            store.edit().putString(LAST, stamp).remove(SCHEDULED).remove(LABEL).apply();
            notify(context, label, stamp);
        } finally {
            reconcile(context);
        }
    }

    private static NotificationManager manager(Context context) {
        return (NotificationManager) context.getSystemService("notification");
    }

    static void createChannel(Context context) {
        manager(context).createNotificationChannel(new NotificationChannel(CHANNEL, "课外和社团提醒", 3));
    }

    static int permissions(Context context) {
        NotificationManager manager = manager(context);
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        int bits = Alarms.exact(context) ? 1 : 0;
        if (manager.areNotificationsEnabled() && (channel == null || channel.getImportance() > 0)) bits |= 2;
        return bits;
    }

    private static void notify(Context context, String label, String stamp) {
        NotificationManager manager = manager(context);
        if (!manager.areNotificationsEnabled()) return;
        createChannel(context);
        Intent details = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent open = PendingIntent.getActivity(context, 12, details, PendingIntent.FLAG_IMMUTABLE);
        Notification notice = new Notification.Builder(context, CHANNEL)
            .setSmallIcon(RingService.ICON)
            .setContentTitle("课外活动提醒")
            .setContentText(label)
            .setStyle(new Notification.BigTextStyle().bigText(label))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setContentIntent(open)
            .setAutoCancel(true)
            .build();
        manager.notify(stamp.hashCode(), notice);
    }
}

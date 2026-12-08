package com.zaoba.alarm;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

public final class Alarms {
    static final String FIRE = "com.zaoba.alarm.FIRE";
    static final String TEST = "com.zaoba.alarm.TEST";
    static final String GUARD = "com.zaoba.alarm.GUARD";
    private static final String GUARD_RULE = "!guard\n";
    private static final String TIMED_GUARD_RULE = "!guard\t";
    static final String STOP = "com.zaoba.alarm.STOP";
    static final String LABEL = "label";
    static final String KEY = "key";
    static final String WHEN = "when";
    private static final long DELIVERY_WINDOW_MS = 60_000L;
    private static final String NO_MORNING_RULE = "!no-morning\t";
    private static final String NO_MORNING_LABEL = "无早课闹钟";
    private static final LocalTime DEFAULT_GUARD_TIME = LocalTime.of(6, 0);
    private static final LocalTime DEFAULT_NO_MORNING_TIME = LocalTime.of(10, 30);
    private static final String GUARD_AT = "guard_at";
    private static final DateTimeFormatter GUARD_STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm", Locale.US);

    static SharedPreferences prefs(Context context) {
        return context.createDeviceProtectedStorageContext().getSharedPreferences("lessons", 0);
    }

    static AlarmManager manager(Context context) {
        return (AlarmManager) context.getSystemService("alarm");
    }

    static boolean exact(Context context) {
        if (Build.VERSION.SDK_INT < 31) return true;
        return manager(context).canScheduleExactAlarms();
    }

    static String value(Context context, String name) {
        return prefs(context).getString(name, "");
    }

    private static PendingIntent pending(Context context, Intent intent, int request, int flags) {
        return PendingIntent.getBroadcast(context, request, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Intent receiverIntent(Context context, String action) {
        return new Intent(context, AlarmReceiver.class).setAction(action);
    }

    static boolean hasPending(Context context, String action, int request) {
        return pending(context, receiverIntent(context, action), request, PendingIntent.FLAG_NO_CREATE) != null;
    }

    static void cancel(Context context, String action, int request) {
        PendingIntent pending = pending(context, receiverIntent(context, action), request, PendingIntent.FLAG_NO_CREATE);
        if (pending != null) {
            manager(context).cancel(pending);
            pending.cancel();
        }
    }

    static void arm(Context context, String action, int request, long when, String key, String label) {
        Intent delivery = receiverIntent(context, action).putExtra(KEY, key).putExtra(LABEL, label).putExtra(WHEN, when);
        PendingIntent target = pending(context, delivery, request, PendingIntent.FLAG_UPDATE_CURRENT);
        Intent details = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent show = PendingIntent.getActivity(context, 3, details, PendingIntent.FLAG_IMMUTABLE);
        manager(context).setAlarmClock(new AlarmManager.AlarmClockInfo(when, show), target);
    }

    private static void clearSchedule(Context context) {
        cancel(context, FIRE, 1);
        prefs(context).edit().remove("scheduled").remove("scheduled_at").apply();
    }

    static boolean isDue(long at, long now) {
        return at <= now && at > now - DELIVERY_WINDOW_MS;
    }

    static void reconcile(Context context, boolean preserveDueAlarm) {
        SharedPreferences store = prefs(context);
        long now = System.currentTimeMillis();
        String plan = ActivityReminders.withoutReminders(store.getString("plan", ""));
        if (!exact(context) || plan.isEmpty()) {
            clearSchedule(context);
            return;
        }
        if (preserveDueAlarm && isDue(store.getLong("scheduled_at", 0L), now)) return;
        String last = store.getString("last", "");
        DateTimeFormatter format = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm", Locale.US);
        ZoneId zone = ZoneId.systemDefault();
        if (guardTime(plan) != null) plan = plan.substring(plan.indexOf('\n') + 1);
        String blocked = null;
        LocalTime wake = DEFAULT_NO_MORNING_TIME;
        if (plan.startsWith(NO_MORNING_RULE)) {
            int end = plan.indexOf('\n');
            if (end >= 0) {
                blocked = plan.substring(NO_MORNING_RULE.length(), end);
                plan = plan.substring(end + 1);
                int separator = blocked.indexOf('\t');
                if (separator >= 0) {
                    wake = readTime(blocked.substring(0, separator), wake);
                    blocked = blocked.substring(separator + 1);
                }
            }
        }
        String nextKey = "";
        String label = "";
        long nextAt = Long.MAX_VALUE;
        for (String line : plan.split("\n")) {
            if (line.length() <= 17 || line.charAt(16) != '\t') continue;
            String key = line.substring(0, 16);
            if (key.compareTo(last) <= 0) continue;
            long at = timeOf(key, format, zone);
            if (at <= now) continue;
            nextKey = key;
            label = line.substring(17);
            nextAt = at;
            break;
        }
        if (blocked != null) {
            String fixedKey = nextNoMorning(blocked, last, now, format, zone, wake);
            long fixedAt = timeOf(fixedKey, format, zone);
            if (fixedAt < nextAt) {
                nextKey = fixedKey;
                label = NO_MORNING_LABEL;
                nextAt = fixedAt;
            }
        }
        if (nextKey.isEmpty()) {
            clearSchedule(context);
            return;
        }
        try {
            arm(context, FIRE, 1, nextAt, nextKey, label);
            store.edit().putString("scheduled", nextKey).putLong("scheduled_at", nextAt).apply();
        } catch (SecurityException denied) {
            clearSchedule(context);
        }
    }

    static long timeOf(String key, DateTimeFormatter format, ZoneId zone) {
        return LocalDateTime.parse(key, format).atZone(zone).toInstant().toEpochMilli();
    }

    static String nextNoMorning(String blocked, String last, long now, DateTimeFormatter format, ZoneId zone, LocalTime wake) {
        LocalDate date = Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
        if (last.length() >= 10) {
            LocalDate lastDate = LocalDate.parse(last.substring(0, 10));
            if (lastDate.isAfter(date)) date = lastDate;
        }
        while (true) {
            String day = date.toString();
            ZonedDateTime alarm = date.atTime(wake).atZone(zone);
            String candidate = alarm.format(format);
            boolean hasMorningClass = blocked.contains("|".concat(day).concat("|"));
            if (!hasMorningClass && candidate.compareTo(last) > 0 && alarm.toInstant().toEpochMilli() > now) {
                return candidate;
            }
            date = date.plusDays(1L);
        }
    }

    static boolean save(Context context, String state, String plan) {
        SharedPreferences store = prefs(context);
        String oldPlan = ActivityReminders.withoutReminders(store.getString("plan", "")).trim();
        String newPlan = ActivityReminders.withoutReminders(plan).trim();
        if (!store.edit().putString("state", state).putString("plan", plan).commit()) return false;
        reconcile(context, oldPlan.equals(newPlan));
        ActivityReminders.reconcile(context);
        syncGuard(context);
        return true;
    }

    private static LocalTime readTime(String text, LocalTime fallback) {
        return text.matches("([01][0-9]|2[0-3]):[0-5][0-9]") ? LocalTime.parse(text) : fallback;
    }

    static LocalTime guardTime(String plan) {
        if (plan.startsWith(GUARD_RULE)) return DEFAULT_GUARD_TIME;
        if (plan.startsWith(TIMED_GUARD_RULE)) {
            int end = plan.indexOf('\n');
            if (end >= 0) return readTime(plan.substring(TIMED_GUARD_RULE.length(), end), DEFAULT_GUARD_TIME);
        }
        return null;
    }

    static long nextGuard(long now, ZoneId zone, LocalTime checkTime) {
        ZonedDateTime time = Instant.ofEpochMilli(now).atZone(zone);
        LocalDate day = time.toLocalDate();
        ZonedDateTime check = day.atTime(checkTime).atZone(zone);
        if (!check.isAfter(time)) check = day.plusDays(1L).atTime(checkTime).atZone(zone);
        return check.toInstant().toEpochMilli();
    }

    static void scheduleGuard(Context context, LocalTime checkTime) {
        long now = System.currentTimeMillis();
        ZoneId zone = ZoneId.systemDefault();
        long when = nextGuard(now, zone, checkTime);
        SharedPreferences store = prefs(context);
        long previous = store.getLong(GUARD_AT, 0L);
        // Opening the app at the check time must leave its pending delivery intact.
        if (isDue(previous, now) && nextGuard(previous - 1L, zone, checkTime) == previous
                && pending(context, receiverIntent(context, GUARD), 6, PendingIntent.FLAG_NO_CREATE) != null) return;
        Intent delivery = receiverIntent(context, GUARD).putExtra(WHEN, when);
        PendingIntent check = pending(context, delivery, 6, PendingIntent.FLAG_UPDATE_CURRENT);
        manager(context).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, check);
        store.edit().putLong(GUARD_AT, when).apply();
    }

    static void syncGuard(Context context) {
        LocalTime time = guardTime(value(context, "plan"));
        if (time == null || !exact(context)) {
            cancelGuard(context);
            return;
        }
        try {
            scheduleGuard(context, time);
        } catch (SecurityException denied) {
            cancelGuard(context);
        }
    }

    static boolean guardScheduled(Context context) {
        return prefs(context).getLong(GUARD_AT, 0L) > 0L && hasPending(context, GUARD, 6);
    }

    static void cancelGuard(Context context) {
        cancel(context, GUARD, 6);
        prefs(context).edit().remove(GUARD_AT).apply();
    }

    static boolean acceptGuard(Context context, Intent intent) {
        long planned = intent.getLongExtra(WHEN, -1L);
        SharedPreferences store = prefs(context);
        return planned > 0L && planned <= System.currentTimeMillis() && planned == store.getLong(GUARD_AT, 0L);
    }

    static void recordGuardCheck(Context context, Intent intent) {
        long planned = intent.getLongExtra(WHEN, -1L);
        String expected = Instant.ofEpochMilli(planned).atZone(ZoneId.systemDefault()).format(GUARD_STAMP);
        prefs(context).edit().remove(GUARD_AT).putString("guard_expected", expected)
            .putString("guard_check", LocalDateTime.now().format(GUARD_STAMP)).apply();
    }

    static boolean accept(Context context, Intent intent) {
        String key = intent.getStringExtra(KEY);
        if (key == null || !key.equals(value(context, "scheduled"))) return false;
        SharedPreferences store = prefs(context);
        long at = intent.getLongExtra(WHEN, -1L);
        if (at != store.getLong("scheduled_at", 0L) || !isDue(at, System.currentTimeMillis())) return false;
        store.edit().putString("last", key).remove("scheduled").remove("scheduled_at").commit();
        return true;
    }

    static boolean test(Context context) {
        if (!exact(context)) return false;
        try {
            long when = System.currentTimeMillis() + 10000L;
            arm(context, TEST, 2, when, "", "试响");
            prefs(context).edit().putLong("test_at", when).apply();
            return true;
        } catch (SecurityException denied) {
            return false;
        }
    }

    static boolean acceptTest(Context context, Intent intent) {
        SharedPreferences store = prefs(context);
        long at = intent.getLongExtra(WHEN, -1L);
        long now = System.currentTimeMillis();
        if (at != store.getLong("test_at", 0L) || at > now) return false;
        store.edit().remove("test_at").apply();
        return isDue(at, now);
    }

    static void cancelTest(Context context) {
        cancel(context, TEST, 2);
        prefs(context).edit().remove("test_at").apply();
    }

    static PendingIntent stopButton(Context context, long token) {
        Intent stop = receiverIntent(context, STOP).putExtra(WHEN, token)
            .setData(android.net.Uri.parse("zaoba:stop/" + token));
        return pending(context, stop, 4, PendingIntent.FLAG_UPDATE_CURRENT);
    }
}

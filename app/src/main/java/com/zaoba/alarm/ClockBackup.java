package com.zaoba.alarm;

import android.app.Activity;
import android.content.Intent;
import android.provider.AlarmClock;
import java.time.DateTimeException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

final class ClockBackup {
    static boolean isNextOccurrence(LocalDateTime target, LocalDateTime now) {
        LocalDateTime next = now.toLocalDate().atTime(target.toLocalTime());
        if (!next.isAfter(now)) next = next.plusDays(1L);
        return target.equals(next);
    }

    static boolean set(Activity activity, String key) {
        try {
            DateTimeFormatter format = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm", Locale.US);
            LocalDateTime target = LocalDateTime.parse(key, format);
            if (!isNextOccurrence(target, LocalDateTime.now())) return false;
            Intent request = new Intent(AlarmClock.ACTION_SET_ALARM)
                .putExtra(AlarmClock.EXTRA_HOUR, target.getHour())
                .putExtra(AlarmClock.EXTRA_MINUTES, target.getMinute())
                .putExtra(AlarmClock.EXTRA_MESSAGE, "早八闹钟备份")
                .putExtra(AlarmClock.EXTRA_SKIP_UI, false);
            return launch(activity, request);
        } catch (DateTimeException invalid) {
            return false;
        }
    }

    static boolean show(Activity activity) {
        return launch(activity, new Intent(AlarmClock.ACTION_SHOW_ALARMS));
    }

    private static boolean launch(Activity activity, Intent request) {
        try {
            activity.startActivity(request);
            return true;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }
}

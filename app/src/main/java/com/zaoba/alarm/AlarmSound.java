package com.zaoba.alarm;

import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;

final class AlarmSound {
    private static final int TYPE = RingtoneManager.TYPE_ALARM;
    private static final String URI_KEY = "alarm_sound";
    private static final String NAME_KEY = "alarm_sound_name";

    static AudioAttributes audioAttributes() {
        return new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    }

    static Uri selected(Context context) {
        String saved = Alarms.value(context, URI_KEY);
        return saved.isEmpty() ? RingtoneManager.getDefaultUri(TYPE) : Uri.parse(saved);
    }

    static String label(Context context) {
        String name = Alarms.value(context, NAME_KEY);
        return name.isEmpty() ? "跟随系统默认闹钟铃声" : name;
    }

    static Intent picker(Context context) {
        return new Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "选择闹钟铃声")
            .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, TYPE)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, RingtoneManager.getDefaultUri(TYPE))
            .putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, selected(context))
            .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
    }

    static void save(Context context, Uri uri) {
        if (RingtoneManager.getDefaultUri(TYPE).equals(uri)) {
            Alarms.prefs(context).edit().remove(URI_KEY).remove(NAME_KEY).apply();
            return;
        }
        Ringtone ringtone = RingtoneManager.getRingtone(context, uri);
        if (ringtone == null) return;
        String name;
        try {
            name = ringtone.getTitle(context);
        } finally {
            ringtone.stop();
        }
        Alarms.prefs(context).edit().putString(URI_KEY, uri.toString())
            .putString(NAME_KEY, name == null || name.isEmpty() ? "已选铃声" : name).apply();
    }
}

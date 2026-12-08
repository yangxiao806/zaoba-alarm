package com.zaoba.alarm;

import java.util.function.Consumer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;

public final class RingService extends Service {
    static final String CHANNEL = "wake";
    static final int ICON = android.R.drawable.ic_lock_idle_alarm;
    private Ringtone ringtone;
    private Vibrator vibrator;
    private Handler deadline;
    private static boolean ringing;
    private long token;
    private static final int RING_ID = 8;
    private static final int FALLBACK_ID = 10;
    private static final String ACTIVE_TOKEN = "ring_token";

    static void prepare(Context context, long token) {
        Alarms.prefs(context).edit().putLong(ACTIVE_TOKEN, token).apply();
        ((NotificationManager) context.getSystemService("notification")).cancel(FALLBACK_ID);
    }

    private static boolean current(Context context, long token) {
        return token != 0L && Alarms.prefs(context).getLong(ACTIVE_TOKEN, 0L) == token;
    }

    static void dismiss(Context context, long token) {
        if (!current(context, token)) return;
        Alarms.prefs(context).edit().remove(ACTIVE_TOKEN).apply();
        context.stopService(new Intent(context, RingService.class));
        ((NotificationManager) context.getSystemService("notification")).cancel(FALLBACK_ID);
    }

    static boolean isRinging() { return ringing; }

    static void channel(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService("notification");
        NotificationChannel channel = new NotificationChannel(CHANNEL, "课表闹钟响铃", 4);
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    private static Notification notification(Context context, long token, String label,
                                             String channelId, PendingIntent fullScreen, String weather, boolean first) {
        PendingIntent stop = Alarms.stopButton(context, token);
        String name = label == null || label.isEmpty() ? "早八闹钟" : label;
        Notification.Builder builder = new Notification.Builder(context, channelId)
            .setSmallIcon(ICON)
            .setContentTitle("点此关闭闹钟 · " + name)
            .setContentText(weather)
            .setStyle(new Notification.BigTextStyle().bigText(weather + "\n" + name))
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(stop)
            .setDeleteIntent(stop)
            .setOnlyAlertOnce(true)
            .addAction(ICON, "关闭闹钟", stop);
        if (fullScreen != null) {
            builder.setOngoing(true);
            if (first) builder.setFullScreenIntent(fullScreen, true);
            if (Build.VERSION.SDK_INT >= 31) {
                builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
            }
        } else {
            builder.setAutoCancel(true).setTimeoutAfter(300000L);
        }
        return builder.build();
    }

    static void notifyFallback(final Context context, final String label, final long token) {
        final NotificationManager manager = (NotificationManager) context.getSystemService("notification");
        if (!manager.areNotificationsEnabled() || !current(context, token)) return;
        Uri sound = AlarmSound.selected(context);
        final String channelId = "wake-fallback-" + Integer.toHexString(sound.hashCode());
        NotificationChannel channel = new NotificationChannel(channelId, "闹钟备用提醒", 4);
        channel.setSound(sound, AlarmSound.audioAttributes());
        channel.enableVibration(true);
        manager.createNotificationChannel(channel);
        final String weather = Weather.line(context);
        manager.notify(FALLBACK_ID, notification(context, token, label, channelId, null, weather, true));
        Weather.refresh(context, false, new Consumer<Boolean>() {
            @Override public void accept(Boolean ok) {
                String updated = Weather.line(context);
                if (ok && current(context, token) && !weather.equals(updated)) {
                    manager.notify(FALLBACK_ID, notification(context, token, label, channelId, null, updated, false));
                }
            }
        });
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        channel(this);
        final String label = intent.getStringExtra(Alarms.LABEL);
        final long event = intent.getLongExtra(Alarms.WHEN, 0L);
        Intent screen = new Intent(this, RingActivity.class).putExtra(Alarms.LABEL, label)
            .putExtra(Alarms.WHEN, event);
        screen.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        final PendingIntent fullScreen = PendingIntent.getActivity(this, 5, screen,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (!current(this, event) && ringing) return START_NOT_STICKY;
        final String firstWeather = Weather.line(this);
        try {
            startForeground(RING_ID, notification(this, event, label, CHANNEL, fullScreen, firstWeather, true));
        } catch (RuntimeException restricted) {
            notifyFallback(this, label, event);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!current(this, event)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        token = event;
        ringing = true;
        if (deadline != null) deadline.removeCallbacksAndMessages(null);
        else deadline = new Handler(getMainLooper());
        deadline.postDelayed(new EndRing(this), 300000L);
        if (ringtone == null) play();
        Weather.refresh(this, false, new Consumer<Boolean>() {
            @Override public void accept(Boolean ok) {
                if (!ringing || token != event || !current(RingService.this, event)) return;
                String updated = Weather.line(RingService.this);
                if (!firstWeather.equals(updated)) {
                    NotificationManager manager = (NotificationManager) getSystemService("notification");
                    manager.notify(RING_ID, notification(RingService.this, event, label, CHANNEL, fullScreen, updated, false));
                }
            }
        });
        return START_NOT_STICKY;
    }

    private void play() {
        AudioAttributes audio = AlarmSound.audioAttributes();
        vibrator = (Vibrator) getSystemService("vibrator");
        if (vibrator != null) {
            long[] pattern = { 0L, 400L, 800L, 400L, 1600L };
            vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), audio);
        }
        try {
            ringtone = RingtoneManager.getRingtone(this, AlarmSound.selected(this));
            if (ringtone != null) {
                ringtone.setAudioAttributes(audio);
                ringtone.setLooping(true);
                ringtone.play();
            }
        } catch (RuntimeException unavailable) {
            stopSound();
        }
    }

    private void stopSound() {
        if (ringtone != null) {
            ringtone.stop();
            ringtone = null;
        }
    }

    @Override public void onDestroy() {
        ringing = false;
        if (current(this, token)) Alarms.prefs(this).edit().remove(ACTIVE_TOKEN).apply();
        if (deadline != null) deadline.removeCallbacksAndMessages(null);
        stopSound();
        if (vibrator != null) vibrator.cancel();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    static final class EndRing implements Runnable {
        private final RingService service;
        EndRing(RingService service) { this.service = service; }
        @Override public void run() { service.stopSelf(); }
    }
}

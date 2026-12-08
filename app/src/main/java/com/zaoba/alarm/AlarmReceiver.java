package com.zaoba.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (Alarms.STOP.equals(action)) {
            RingService.dismiss(context, intent.getLongExtra(Alarms.WHEN, 0L));
            return;
        }
        if (Alarms.GUARD.equals(action)) {
            if (Alarms.guardTime(Alarms.value(context, "plan")) != null && Alarms.exact(context) && Alarms.acceptGuard(context, intent)) {
                Alarms.reconcile(context, true);
                Alarms.recordGuardCheck(context, intent);
                Alarms.syncGuard(context);
            }
            return;
        }
        if (Alarms.FIRE.equals(action)) {
            try {
                if (Alarms.accept(context, intent)) ring(context, intent);
            } finally {
                Alarms.reconcile(context, true);
            }
            return;
        }
        if (Alarms.TEST.equals(action)) {
            if (Alarms.acceptTest(context, intent)) ring(context, intent);
            return;
        }
        if (ActivityReminders.ACTION.equals(action)) {
            ActivityReminders.deliver(context, intent);
            return;
        }
        Alarms.reconcile(context, false);
        ActivityReminders.reconcile(context);
        Alarms.syncGuard(context);
        if ("android.intent.action.MY_PACKAGE_REPLACED".equals(action)) {
            ((android.app.NotificationManager) context.getSystemService("notification")).cancel(9);
        }
    }

    private void ring(Context context, Intent intent) {
        long token = intent.getLongExtra(Alarms.WHEN, 0L);
        RingService.prepare(context, token);
        Intent service = new Intent(context, RingService.class).putExtra(Alarms.LABEL, intent.getStringExtra(Alarms.LABEL)).putExtra(Alarms.WHEN, token);
        try {
            context.startForegroundService(service);
        } catch (RuntimeException restricted) {
            RingService.notifyFallback(context, intent.getStringExtra(Alarms.LABEL), token);
        }
    }
}

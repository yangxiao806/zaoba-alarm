package com.zaoba.alarm;

import java.util.function.Consumer;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int SCREENSHOT_REQUEST = 40;
    private static final int RINGTONE_REQUEST = 41;
    private volatile Uri screenshot;
    private WebView view;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xffa9d4cc);
        getWindow().setNavigationBarColor(0xffeef8f2);
        if (Build.VERSION.SDK_INT >= 34) {
            WindowManager.LayoutParams windowParams = getWindow().getAttributes();
            windowParams.preferredRefreshRate = 120.0f;
            getWindow().setAttributes(windowParams);
        }
        getWindow().getDecorView().setSystemUiVisibility(0x2010);
        setVolumeControlStream(4);
        RingService.channel(this);
        view = new WebView(this);
        view.setBackgroundColor(0xff94c6bf);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        view.getSettings().setBlockNetworkLoads(true);
        view.addJavascriptInterface(new Bridge(this), "AlarmApp");
        setContentView(view);
        view.loadUrl("file:///android_asset/index.html");
    }

    @Override protected void onResume() {
        super.onResume();
        Alarms.reconcile(this, true);
        ActivityReminders.reconcile(this);
        Alarms.syncGuard(this);
        if (view != null) view.evaluateJavascript("window.alarmResume && window.alarmResume()", null);
    }

    @Override public void onBackPressed() {
        view.evaluateJavascript("window.alarmBack && window.alarmBack()", null);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (result != RESULT_OK || data == null) return;
        if (request == RINGTONE_REQUEST) {
            Uri selected = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
            if (selected != null) AlarmSound.save(this, selected);
        } else if (request == SCREENSHOT_REQUEST) {
            Uri selected = data.getData();
            if (selected != null && "content".equals(selected.getScheme())) {
                screenshot = selected;
                view.evaluateJavascript("window.coursePhotoChanged && window.coursePhotoChanged(true)", null);
            }
        }
    }

    private boolean openRingtonePicker() {
        try {
            startActivityForResult(AlarmSound.picker(this), RINGTONE_REQUEST);
            return true;
        } catch (android.content.ActivityNotFoundException missing) {
            return false;
        }
    }

    private void openScreenshotPicker() {
        Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
        try {
            startActivityForResult(pick, SCREENSHOT_REQUEST);
        } catch (android.content.ActivityNotFoundException missing) {
            view.evaluateJavascript("window.coursePhotoChanged && window.coursePhotoChanged(false)", null);
        }
    }

    void forgetScreenshot() { screenshot = null; }

    void reportWeatherSearch(int id, String payload) {
        if (!isDestroyed()) view.evaluateJavascript("window.weatherSearchResult && window.weatherSearchResult("
            + id + "," + JSONObject.quote(payload) + ")", null);
    }

    void reportVision(int request, boolean success, String result) {
        if (!isDestroyed()) {
            view.evaluateJavascript("window.courseVisionResult && window.courseVisionResult("
                + request + "," + success + "," + JSONObject.quote(result) + ")", null);
        }
    }

    void showPermission(int permission) {
        Uri app = Uri.parse("package:".concat(getPackageName()));
        try {
            if (permission == 1 && Build.VERSION.SDK_INT >= 31) {
                startActivity(new Intent("android.settings.REQUEST_SCHEDULE_EXACT_ALARM", app));
            } else if (permission == 2) {
                startActivity(new Intent("android.settings.APP_NOTIFICATION_SETTINGS")
                    .putExtra("android.provider.extra.APP_PACKAGE", getPackageName()));
            } else if (permission == 3 && Build.VERSION.SDK_INT >= 34) {
                startActivity(new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", app));
            } else if (permission == 6) {
                startActivity(new Intent("android.settings.APPLICATION_DETAILS_SETTINGS", app));
            } else if (permission == 8) {
                ActivityReminders.createChannel(this);
                startActivity(new Intent("android.settings.CHANNEL_NOTIFICATION_SETTINGS")
                    .putExtra("android.provider.extra.APP_PACKAGE", getPackageName())
                    .putExtra("android.provider.extra.CHANNEL_ID", ActivityReminders.CHANNEL));
            }
        } catch (android.content.ActivityNotFoundException missing) {
            startActivity(new Intent("android.settings.APPLICATION_DETAILS_SETTINGS", app));
        }
    }

    void reportChange(int id, boolean success) {
        view.evaluateJavascript("window.alarmResult && window.alarmResult(" + id + "," + success + ")", null);
    }

    public static final class Bridge {
        private final MainActivity activity;

        Bridge(MainActivity activity) { this.activity = activity; }

        @JavascriptInterface public String load() { return Alarms.value(activity, "state"); }
        @JavascriptInterface public String scheduled() { return Alarms.value(activity, "scheduled"); }
        @JavascriptInterface public String lastFired() { return Alarms.value(activity, "last"); }
        @JavascriptInterface public boolean guardActive() { return Alarms.guardScheduled(activity); }
        @JavascriptInterface public String guardCheck() { return Alarms.value(activity, "guard_check"); }
        @JavascriptInterface public String guardExpected() { return Alarms.value(activity, "guard_expected"); }
        @JavascriptInterface public String ringtoneLabel() { return AlarmSound.label(activity); }
        @JavascriptInterface public int activityPermissions() { return ActivityReminders.permissions(activity); }

        @JavascriptInterface public int permissions() {
            int bits = 0;
            NotificationManager manager = (NotificationManager) activity.getSystemService("notification");
            if (Alarms.exact(activity)) bits |= 1;
            if (manager.areNotificationsEnabled() && manager.getNotificationChannel(RingService.CHANNEL).getImportance() > 0) bits |= 2;
            if (Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent()) bits |= 4;
            return bits;
        }

        @JavascriptInterface public void change(int id, int operation, String state, String plan) {
            activity.runOnUiThread(new AlarmChange(activity, id, operation, state, plan));
        }

        @JavascriptInterface public String weatherState() { return Weather.snapshot(activity).toString(); }

        @JavascriptInterface public boolean chooseWeatherCity(String name, String station) {
            return Weather.select(activity, name, station);
        }

        @JavascriptInterface public void searchWeatherCities(int id, String query) {
            Weather.search(activity, id, query);
        }

        @JavascriptInterface public void updateWeather(final int id, boolean force) {
            Weather.refresh(activity, force, new Consumer<Boolean>() {
                @Override public void accept(Boolean ok) {
                    if (!activity.isDestroyed()) activity.view.evaluateJavascript(
                        "window.weatherUpdated && window.weatherUpdated(" + id + "," + ok + ")", null);
                }
            });
        }

        @JavascriptInterface public int visionModel() { return TimetableVision.selected(activity).option; }

        @JavascriptInterface public void selectVisionModel(int option) { TimetableVision.select(activity, option); }

        @JavascriptInterface public boolean hasVisionKey() {
            return !TimetableVision.key(activity, TimetableVision.selected(activity)).isEmpty();
        }

        @JavascriptInterface public boolean saveVisionKey(String key) { return TimetableVision.saveKey(activity, key); }

        @JavascriptInterface public void pickScreenshot() { activity.runOnUiThread(new UiAction(activity, 4)); }

        @JavascriptInterface public void openVisionPortal() { activity.runOnUiThread(new UiAction(activity, 5)); }

        @JavascriptInterface public void forgetScreenshot() { activity.forgetScreenshot(); }

        @JavascriptInterface public boolean recognize(int request) {
            Uri image = activity.screenshot;
            VisionModel model = TimetableVision.selected(activity);
            String key = TimetableVision.key(activity, model);
            if (image == null || key.isEmpty()) return false;
            new TimetableVision(activity, request, image, model, key).start();
            return true;
        }

        @JavascriptInterface public void permission(int type) {
            activity.runOnUiThread(new UiAction(activity, type));
        }

        @JavascriptInterface public void minimize() {
            activity.runOnUiThread(new UiAction(activity, 0));
        }
    }

    static final class AlarmChange implements Runnable {
        private final MainActivity activity;
        private final int id;
        private final int operation;
        private final String state;
        private final String plan;

        AlarmChange(MainActivity activity, int id, int operation, String state, String plan) {
            this.activity = activity;
            this.id = id;
            this.operation = operation;
            this.state = state;
            this.plan = plan;
        }

        @Override public void run() {
            boolean success;
            if (operation == 1) success = Alarms.save(activity, state, plan);
            else if (operation == 2) success = Alarms.test(activity);
            else if (operation == 3) {
                Alarms.cancelTest(activity);
                success = true;
            } else if (operation == 4) success = ClockBackup.set(activity, state);
            else if (operation == 5) success = ClockBackup.show(activity);
            else if (operation == 6) success = activity.openRingtonePicker();
            else success = false;
            activity.reportChange(id, success);
        }
    }

    static final class UiAction implements Runnable {
        private final MainActivity activity;
        private final int type;

        UiAction(MainActivity activity, int type) {
            this.activity = activity;
            this.type = type;
        }

        @Override public void run() {
            if (type == 0) activity.moveTaskToBack(true);
            else if (type == 4) activity.openScreenshotPicker();
            else if (type == 5) {
                try {
                    activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(TimetableVision.selected(activity).portal)));
                } catch (android.content.ActivityNotFoundException missing) {
                    activity.view.evaluateJavascript("window.coursePortalMissing && window.coursePortalMissing()", null);
                }
            } else activity.showPermission(type);
        }
    }
}

package com.zaoba.alarm;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class RingActivity extends Activity implements View.OnClickListener, Runnable {
    private Handler check;
    private TextView lesson;
    private String lastWeather;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setShowWhenLocked(true);
        setTurnScreenOn(true);
        setVolumeControlStream(4);
        getWindow().setStatusBarColor(0xff193c31);
        getWindow().setNavigationBarColor(0xff193c31);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(1);
        layout.setGravity(17);
        layout.setPadding(36, 36, 36, 36);
        layout.setBackgroundColor(0xff193c31);

        TextView title = new TextView(this);
        title.setText("该起床了");
        title.setTextSize(42.0f);
        title.setTextColor(0xfff7fae9);
        title.setGravity(17);
        layout.addView(title);
        lesson = new TextView(this);
        lesson.setTextSize(18.0f);
        lesson.setTextColor(0xffe0edd6);
        lesson.setGravity(17);
        lesson.setPadding(0, 16, 0, 42);
        showWeather();
        layout.addView(lesson);

        Button stop = new Button(this);
        stop.setText("停止响铃");
        stop.setTextColor(0xff193c31);
        stop.setTextSize(19.0f);
        stop.setMinWidth(248);
        stop.setMinHeight(64);
        stop.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xffe6ef91));
        stop.setOnClickListener(this);
        layout.addView(stop);
        setContentView(layout);
        check = new Handler(getMainLooper());
        check.postDelayed(this, 1500L);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        lastWeather = null;
        showWeather();
    }

    private void showWeather() {
        String weather = Weather.line(this);
        if (!weather.equals(lastWeather)) {
            String label = getIntent().getStringExtra(Alarms.LABEL);
            lesson.setText((label == null ? "早八闹钟" : label) + "\n" + weather);
            lastWeather = weather;
        }
    }

    @Override public void onClick(View view) {
        RingService.dismiss(this, getIntent().getLongExtra(Alarms.WHEN, 0L));
        finish();
    }

    @Override public void onBackPressed() { onClick(null); }

    @Override public void run() {
        if (RingService.isRinging()) {
            showWeather();
            check.postDelayed(this, 750L);
        }
        else finish();
    }

    @Override protected void onDestroy() {
        check.removeCallbacksAndMessages(null);
        super.onDestroy();
    }
}

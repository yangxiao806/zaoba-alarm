"""Generate compile-time-only declarations for the Android API used by this app."""
from pathlib import Path
import sys

classes = {
"android.R": '''
public static final class drawable { public static final int ic_lock_idle_alarm = 0x0108002e; }
''',
"android.os.Build": '''
public static final class VERSION { public static int SDK_INT; }
''',
"android.os.Bundle": "",
"android.os.IBinder|interface": "",
"android.os.Parcelable|interface": "",
"android.os.Looper": "",
"android.os.Handler": "Handler(Looper l); boolean post(Runnable r); boolean postDelayed(Runnable r,long t); void removeCallbacksAndMessages(Object token);",
"android.os.VibrationEffect": "static VibrationEffect createWaveform(long[] t,int repeat);",
"android.os.Vibrator": "void vibrate(VibrationEffect effect,android.media.AudioAttributes a); void cancel();",
"android.net.Uri|implements android.os.Parcelable": "static Uri parse(String s); String getScheme();",
"android.content.ContentResolver": "",
"android.util.Size": "int getWidth(); int getHeight();",
"android.graphics.Bitmap": """
boolean compress(CompressFormat format,int quality,java.io.OutputStream output); void recycle();
public enum CompressFormat { JPEG }
""",
"android.graphics.ImageDecoder": """
static final int ALLOCATOR_SOFTWARE = 1; void setAllocator(int allocator); void setTargetSize(int w,int h);
static Source createSource(android.content.ContentResolver resolver,android.net.Uri uri);
static Bitmap decodeBitmap(Source source,OnHeaderDecodedListener listener) throws java.io.IOException;
public static class Source {}
public static class ImageInfo { public native android.util.Size getSize(); }
public interface OnHeaderDecodedListener { void onHeaderDecoded(ImageDecoder d,ImageInfo i,Source s); }
""",
"org.json.JSONException|extends Exception": "",
"org.json.JSONArray": "JSONArray(); JSONArray(String json) throws JSONException; int length(); String getString(int i) throws JSONException; int getInt(int i) throws JSONException; JSONArray put(Object value); JSONObject getJSONObject(int index) throws JSONException;",
"org.json.JSONObject": """
JSONObject(); JSONObject(String json) throws JSONException; int length(); long optLong(String k); String getString(String k) throws JSONException; int getInt(String k) throws JSONException; JSONObject optJSONObject(String k);
JSONObject put(String key,Object value) throws JSONException; JSONObject put(String key,boolean value) throws JSONException;
JSONObject put(String key,int value) throws JSONException; JSONObject put(String key,long value) throws JSONException; static String quote(String value);
JSONArray getJSONArray(String key) throws JSONException; JSONObject getJSONObject(String key) throws JSONException; String optString(String key);
""",
"android.content.ComponentName": "ComponentName(Context c,Class<?> type);",
"android.content.ActivityNotFoundException|extends RuntimeException": "",
"android.content.Context": """
static final int MODE_PRIVATE = 0; Context getApplicationContext(); ContentResolver getContentResolver(); Context createDeviceProtectedStorageContext(); SharedPreferences getSharedPreferences(String name,int mode); Object getSystemService(String name);
boolean stopService(Intent i); ComponentName startForegroundService(Intent i); void startActivity(Intent i);
String getPackageName(); android.os.Looper getMainLooper();
""",
"android.content.Intent": """
static final String ACTION_OPEN_DOCUMENT = "android.intent.action.OPEN_DOCUMENT"; static final String CATEGORY_OPENABLE = "android.intent.category.OPENABLE";
static final String ACTION_VIEW = "android.intent.action.VIEW";
Intent setData(android.net.Uri uri); Intent setType(String type); Intent addCategory(String category); android.net.Uri getData();
static final int FLAG_ACTIVITY_CLEAR_TOP = 0x04000000; static final int FLAG_ACTIVITY_NEW_TASK = 0x10000000;
Intent(Context c,Class<?> k); Intent(String a); Intent(String a,android.net.Uri u);
Intent setAction(String a); Intent putExtra(String k,String s); Intent putExtra(String k,long l);
Intent putExtra(String k,int value); Intent putExtra(String k,boolean value); Intent addFlags(int f);
Intent putExtra(String k,android.os.Parcelable value); <T extends android.os.Parcelable> T getParcelableExtra(String k);
String getStringExtra(String k); long getLongExtra(String k,long fallback); String getAction();
""",
"android.provider.AlarmClock": """
static final String ACTION_SET_ALARM = "android.intent.action.SET_ALARM";
static final String ACTION_SHOW_ALARMS = "android.intent.action.SHOW_ALARMS";
static final String EXTRA_HOUR = "android.intent.extra.alarm.HOUR"; static final String EXTRA_MINUTES = "android.intent.extra.alarm.MINUTES";
static final String EXTRA_MESSAGE = "android.intent.extra.alarm.MESSAGE"; static final String EXTRA_SKIP_UI = "android.intent.extra.alarm.SKIP_UI";
""",
"android.content.SharedPreferences|interface": """
String getString(String k,String fallback); int getInt(String k,int fallback); long getLong(String k,long fallback); Editor edit();
public interface Editor {
Editor putString(String k,String value); Editor putInt(String k,int value); Editor putLong(String k,long value); Editor remove(String k); boolean commit(); void apply();
}
""",
"android.content.BroadcastReceiver|abstract class": "abstract void onReceive(Context c,Intent i);",
"android.content.res.ColorStateList": "static ColorStateList valueOf(int c);",
"android.app.AlarmManager": """
static final int RTC_WAKEUP = 0; boolean canScheduleExactAlarms(); void cancel(PendingIntent p); void setAlarmClock(AlarmClockInfo i,PendingIntent p);
void setExactAndAllowWhileIdle(int type,long time,PendingIntent p);
public static class AlarmClockInfo { public AlarmClockInfo(long t,PendingIntent p) {} }
""",
"android.app.PendingIntent": """
static final int FLAG_IMMUTABLE = 0x04000000; static final int FLAG_UPDATE_CURRENT = 0x08000000; static final int FLAG_NO_CREATE = 0x20000000;
static PendingIntent getBroadcast(android.content.Context c,int r,android.content.Intent i,int f);
static PendingIntent getActivity(android.content.Context c,int r,android.content.Intent i,int f); void cancel();
""",
"android.app.Activity|extends android.content.Context": """
static final int RESULT_OK = -1; void startActivityForResult(android.content.Intent i,int request);
protected void onActivityResult(int request,int result,android.content.Intent data); boolean isDestroyed();
protected void onCreate(android.os.Bundle b); protected void onResume(); protected void onDestroy();
void onBackPressed(); protected void onNewIntent(android.content.Intent i); android.content.Intent getIntent();
void setIntent(android.content.Intent i); android.view.Window getWindow(); void setVolumeControlStream(int s);
void setContentView(android.view.View v); void runOnUiThread(Runnable r); boolean moveTaskToBack(boolean b);
void setShowWhenLocked(boolean b); void setTurnScreenOn(boolean b); void finish();
""",
"android.app.Service|abstract class extends android.content.Context": """
static final int START_STICKY = 1; static final int START_NOT_STICKY = 2; static final int STOP_FOREGROUND_REMOVE = 1;
abstract android.os.IBinder onBind(android.content.Intent i);
int onStartCommand(android.content.Intent i,int f,int s); void onTaskRemoved(android.content.Intent rootIntent); void onDestroy(); void stopSelf();
void startForeground(int i,Notification n); void stopForeground(int flags);
""",
"android.app.job.JobScheduler": "JobInfo getPendingJob(int id); int schedule(JobInfo job);",
"android.app.job.JobParameters": "",
"android.app.job.JobService|abstract class extends android.app.Service": """
public final native android.os.IBinder onBind(android.content.Intent i);
abstract boolean onStartJob(JobParameters p); abstract boolean onStopJob(JobParameters p); void jobFinished(JobParameters p,boolean reschedule);
""",
"android.app.job.JobInfo": """
static final int NETWORK_TYPE_ANY = 1;
public static class Builder {
public Builder(int id,android.content.ComponentName n) {}
public native Builder setRequiredNetworkType(int type); public native Builder setPeriodic(long ms);
public native Builder setPersisted(boolean b); public native JobInfo build();
}
""",
"android.app.NotificationChannel": """
NotificationChannel(String id,CharSequence name,int priority); void setSound(android.net.Uri u,android.media.AudioAttributes a);
void enableVibration(boolean v); void setLockscreenVisibility(int v); int getImportance();
""",
"android.app.NotificationManager": """
boolean areNotificationsEnabled(); boolean canUseFullScreenIntent(); NotificationChannel getNotificationChannel(String id);
void createNotificationChannel(NotificationChannel ch); void notify(int id,Notification n); void cancel(int id);
""",
"android.app.Notification": '''
static final int FOREGROUND_SERVICE_IMMEDIATE = 1; static final int VISIBILITY_PUBLIC = 1; static final int GROUP_ALERT_SUMMARY = 1; static final String CATEGORY_ALARM = "alarm"; static final String CATEGORY_REMINDER = "reminder";
public static class Style {}
public static class BigTextStyle extends Style { public native BigTextStyle bigText(CharSequence text); }
public static class Builder {
public Builder(android.content.Context c,String id) {}
public native Builder setSmallIcon(int i); public native Builder setContentTitle(CharSequence s);
public native Builder setContentText(CharSequence s); public native Builder setCategory(String s);
public native Builder setStyle(Style style); public native Builder setDeleteIntent(PendingIntent p); public native Builder setTimeoutAfter(long ms); public native Builder setForegroundServiceBehavior(int behavior);
public native Builder setOngoing(boolean b); public native Builder setAutoCancel(boolean b); public native Builder setVisibility(int i);
public native Builder setOnlyAlertOnce(boolean b); public native Builder setGroup(String g); public native Builder setGroupAlertBehavior(int i);
public native Builder setContentIntent(PendingIntent p); public native Builder setFullScreenIntent(PendingIntent p,boolean b);
public native Builder addAction(int i,CharSequence s,PendingIntent p); public native Notification build();
}
''',
"android.media.AudioAttributes": '''
static final int USAGE_ALARM = 4; static final int CONTENT_TYPE_SONIFICATION = 4;
public static class Builder {
public native Builder setUsage(int u); public native Builder setContentType(int t); public native AudioAttributes build();
}
''',
"android.media.RingtoneManager": """
static final int TYPE_ALARM = 4;
static final String ACTION_RINGTONE_PICKER = "android.intent.action.RINGTONE_PICKER";
static final String EXTRA_RINGTONE_TITLE = "android.intent.extra.ringtone.TITLE";
static final String EXTRA_RINGTONE_TYPE = "android.intent.extra.ringtone.TYPE";
static final String EXTRA_RINGTONE_SHOW_DEFAULT = "android.intent.extra.ringtone.SHOW_DEFAULT";
static final String EXTRA_RINGTONE_DEFAULT_URI = "android.intent.extra.ringtone.DEFAULT_URI";
static final String EXTRA_RINGTONE_EXISTING_URI = "android.intent.extra.ringtone.EXISTING_URI";
static final String EXTRA_RINGTONE_SHOW_SILENT = "android.intent.extra.ringtone.SHOW_SILENT";
static final String EXTRA_RINGTONE_PICKED_URI = "android.intent.extra.ringtone.PICKED_URI";
static android.net.Uri getDefaultUri(int i);
static Ringtone getRingtone(android.content.Context c,android.net.Uri uri);
""",
"android.media.Ringtone": """
String getTitle(android.content.Context c);
void setAudioAttributes(AudioAttributes a);
void setLooping(boolean looping); void play(); void stop();
""",
"android.view.WindowManager|interface": """
public static class LayoutParams { public float preferredRefreshRate; }
""",
"android.view.Window": "void setStatusBarColor(int c); void setNavigationBarColor(int c); View getDecorView(); WindowManager.LayoutParams getAttributes(); void setAttributes(WindowManager.LayoutParams attrs);",
"android.view.View": """
View(android.content.Context c); void setSystemUiVisibility(int i); void setBackgroundColor(int i);
void setPadding(int l,int t,int r,int b); void setOnClickListener(OnClickListener l); void setBackgroundTintList(android.content.res.ColorStateList c);
public interface OnClickListener { void onClick(View v); }
""",
"android.widget.LinearLayout|extends android.view.View": """
public LinearLayout(android.content.Context c) { super(c); }
void setOrientation(int o); void setGravity(int g); void addView(android.view.View v);
""",
"android.widget.TextView|extends android.view.View": """
public TextView(android.content.Context c) { super(c); }
void setText(CharSequence c); void setTextSize(float f); void setTextColor(int c); void setGravity(int c);
void setMinWidth(int n); void setMinHeight(int n);
""",
"android.widget.Button|extends TextView": "public Button(android.content.Context c) { super(c); }",
"android.webkit.JavascriptInterface|@interface": "",
"android.webkit.ValueCallback|interface": "",
"android.webkit.WebView|extends android.view.View": """
public WebView(android.content.Context c) { super(c); }
WebSettings getSettings(); void addJavascriptInterface(Object o,String n); void loadUrl(String s);
void evaluateJavascript(String s,ValueCallback c);
""",
"android.webkit.WebSettings": """
void setJavaScriptEnabled(boolean b); void setAllowFileAccess(boolean b);
void setAllowContentAccess(boolean b); void setBlockNetworkLoads(boolean b);
""",
}

for item, declarations in classes.items():
    full, _, definition = item.partition("|")
    package, _, name = full.rpartition(".")
    if not definition or definition.startswith(("extends ", "implements ")):
        definition = "class " + definition
    base, _, interfaces = definition.partition(" implements ")
    head, sep, parent = base.partition(" extends ")
    tail = " extends " + parent if sep else ""
    if interfaces:
        tail += " implements " + interfaces
    filename = Path(sys.argv[1], *package.split("."), name + ".java")
    filename.parent.mkdir(parents=True, exist_ok=True)
    lines = [f"package {package};", f"public {head} {name}{tail} {{"]
    if name == "JavascriptInterface":
        lines.insert(1, "@java.lang.annotation.Retention(java.lang.annotation.RetentionPolicy.RUNTIME)")
    depth = 0
    for row in declarations.strip().splitlines():
        row = row.strip()
        if row.startswith("public ") or depth or "}" in row:
            lines.append(row)
            depth += row.count("{") - row.count("}")
            continue
        for statement in row.split(";"):
            statement = statement.strip()
            if not statement:
                continue
            if head == "interface" or "abstract " in statement or "=" in statement:
                lines.append("public " + statement + ";")
            elif statement.startswith(("protected ", "static ")):
                level, _, body = statement.partition(" ")
                prefix = ("public static" if level == "static" else level)
                lines.append(prefix + " native " + body + ";")
            elif statement.startswith(name + "("):
                lines.append("public " + statement + " {}")
            else:
                lines.append("public native " + statement + ";")
    lines.append("}")
    filename.write_text("\n".join(lines) + "\n")

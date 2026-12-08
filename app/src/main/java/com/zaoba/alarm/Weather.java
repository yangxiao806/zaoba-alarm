package com.zaoba.alarm;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

final class Weather {
    private static final ExecutorService forecasts = Executors.newSingleThreadExecutor();
    private static final ExecutorService searches = Executors.newFixedThreadPool(2);
    private static final long REFRESH_AFTER = 30L * 60L * 1000L;
    private static final long CURRENT_WINDOW = 90L * 60L * 1000L;

    private static SharedPreferences prefs(Context c) {
        return c.createDeviceProtectedStorageContext().getSharedPreferences("weather", 0);
    }

    private static JSONObject read(String raw) throws JSONException {
        return raw.isEmpty() ? new JSONObject() : new JSONObject(raw);
    }

    static boolean select(Context c, String name, String station) {
        if (name == null || name.trim().isEmpty() || name.length() > 100 || !ChinaWeather.station(station)) return false;
        try {
            JSONObject city = new JSONObject().put("name", name.trim()).put("station", station);
            boolean saved = prefs(c).edit().putString("location", city.toString()).commit();
            if (saved) WeatherJob.schedule(c);
            return saved;
        } catch (JSONException invalid) { return false; }
    }

    static void search(final MainActivity activity, final int request, final String query) {
        searches.execute(new Runnable() {
            @Override public void run() {
                String result = "";
                try {
                    if (query != null && query.trim().length() >= 2 && query.length() <= 80) {
                        result = ChinaWeather.search(query.trim()).toString();
                    }
                } catch (Exception unavailable) { /* Empty payload means the city service could not be reached. */ }
                final String payload = result;
                activity.runOnUiThread(new Runnable() {
                    @Override public void run() { activity.reportWeatherSearch(request, payload); }
                });
            }
        });
    }

    static void refresh(Context context, final boolean force, final Consumer<Boolean> done) {
        final Context app = context.getApplicationContext();
        final String city = prefs(context).getString("location", "");
        forecasts.execute(new Runnable() {
            @Override public void run() {
                boolean ok = false;
                try {
                    ok = fetch(app, read(city).optString("station"), force);
                } catch (Exception unavailable) { /* Keep the last valid forecast. */ }
                finally {
                    final boolean success = ok;
                    if (done != null) new Handler(app.getMainLooper()).post(new Runnable() {
                        @Override public void run() { done.accept(success); }
                    });
                }
            }
        });
    }

    private static String date(long at) {
        return Instant.ofEpochMilli(at).atZone(ChinaWeather.ZONE).toLocalDate().toString();
    }

    private static boolean fetch(Context c, String station, boolean force) throws Exception {
        if (!ChinaWeather.station(station)) return false;
        SharedPreferences store = prefs(c);
        long now = System.currentTimeMillis();
        String forecastKey = "cn-forecast/" + station;
        String savedKey = "cn-saved/" + station;
        long age = now - store.getLong(savedKey, 0L);
        JSONObject previous = read(store.getString(forecastKey, ""));
        if (!force && age >= 0L && age < REFRESH_AFTER && previous.optJSONObject(date(now)) != null) return true;
        LocalDate today = LocalDate.parse(date(now));
        JSONObject response = ChinaWeather.forecast(station, today, previous);
        if (response.optJSONObject(date(System.currentTimeMillis())) == null) return false;
        store.edit().putString(forecastKey, response.toString()).putLong(savedKey, now).apply();
        try {
            JSONObject observation = ChinaWeather.observation(station, System.currentTimeMillis());
            if (!observation.optString("temp").isEmpty()) {
                store.edit().putString("cn-current/" + station, observation.toString()).apply();
            }
        } catch (Exception unavailable) { /* The daily forecast is already available. */ }
        return true;
    }

    static JSONObject snapshot(Context c) {
        JSONObject state = new JSONObject();
        try {
            SharedPreferences store = prefs(c);
            JSONObject city = read(store.getString("location", ""));
            String name = city.optString("name");
            if (name.isEmpty()) return state;
            state.put("city", name);
            String station = city.optString("station");
            long now = System.currentTimeMillis();
            if (!ChinaWeather.station(station)) {
                state.put("needsCity", true);
                return state;
            }
            JSONObject forecast = read(store.getString("cn-forecast/" + station, ""));
            JSONObject day = forecast.optJSONObject(date(now));
            if (day == null) return state;
            String low = day.optString("low");
            String high = day.optString("high");
            String range = high.isEmpty() ? "最低 " + low + "℃" : "最高 " + high + "℃";
            if (!low.isEmpty() && !high.isEmpty()) range = low + "～" + high + "℃";
            long saved = store.getLong("cn-saved/" + station, 0L);
            state.put("range", range).put("sky", day.getString("sky")).put("date", date(now));
            state.put("updated", Instant.ofEpochMilli(saved).atZone(ChinaWeather.ZONE)
                .format(DateTimeFormatter.ofPattern("MM-dd HH:mm")));
            if (now - saved > 12L * 60L * 60L * 1000L) state.put("cached", "（缓存）");
            JSONObject observation = read(store.getString("cn-current/" + station, ""));
            long at = observation.optLong("at");
            long age = now - at;
            if (age >= 0L && age <= CURRENT_WINDOW && date(at).equals(date(now))) {
                state.put("current", observation.getString("temp")).put("currentSky", observation.optString("sky"));
            }
        } catch (Exception invalid) { /* A missing entry leaves the corresponding display empty. */ }
        return state;
    }

    static String line(Context c) {
        JSONObject s = snapshot(c);
        String city = s.optString("city");
        if (city.isEmpty() || !s.optString("needsCity").isEmpty()) return "在首页选择城市即可查看天气";
        if (s.optString("range").isEmpty()) return city + " · 今日天气暂不可用";
        String current = s.optString("current");
        String now = current.isEmpty() ? "" : " · 现在 " + current;
        return city + " · " + s.optString("sky") + " " + s.optString("range") + now + s.optString("cached");
    }
}

package com.zaoba.alarm;

import java.io.IOException;
import java.net.URL;
import java.net.URLEncoder;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class ChinaWeather {
    private static final String SITE = "https://www.weather.com.cn/";
    static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final Pattern LIST = Pattern.compile("(?is)<ul\\b[^>]*\\bclass=['\"][^'\"]*\\bt\\b[^'\"]*['\"][^>]*>(.*?)</ul>");
    private static final Pattern DAY = Pattern.compile("(?is)<li\\b[^>]*>\\s*<h1[^>]*>\\s*(\\d{1,2})日[^<]*</h1>(.*?)</li>");
    private static final Pattern SKY = Pattern.compile("(?is)<p\\b[^>]*\\bclass=['\"][^'\"]*\\bwea\\b[^'\"]*['\"][^>]*>\\s*([^<]+)");
    private static final Pattern TEMPS = Pattern.compile("(?is)<p\\b[^>]*\\bclass=['\"][^'\"]*\\btem\\b[^'\"]*['\"][^>]*>(.*?)</p>");
    private static final Pattern HIGH = Pattern.compile("(?is)<span[^>]*>\\s*(-?\\d{1,2})\\s*℃?\\s*</span>");
    private static final Pattern LOW = Pattern.compile("(?is)<i[^>]*>\\s*(-?\\d{1,2})\\s*℃?\\s*</i>");
    private static final Pattern OBS_DATE = Pattern.compile("(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日");

    private static String get(String url) throws IOException {
        HttpsURLConnection conn = (HttpsURLConnection) new URL(url).openConnection();
        try {
            conn.setConnectTimeout(5500);
            conn.setReadTimeout(6500);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("Referer", SITE);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36");
            if (conn.getResponseCode() != 200) throw new IOException("China Weather response: " + conn.getResponseCode());
            return TimetableVision.readResponse(conn.getInputStream());
        } finally {
            conn.disconnect();
        }
    }

    static boolean station(String code) {
        return code != null && code.matches("[1-6][0-9]{8}");
    }

    static JSONObject search(String query) throws IOException, JSONException {
        String raw = get("https://toy1.weather.com.cn/search?cityname=" + URLEncoder.encode(query, "UTF-8")).trim();
        int start = raw.indexOf('[');
        int end = raw.lastIndexOf(']');
        if (start < 0 || end < start) throw new IOException("City directory response unavailable");
        JSONArray hits = new JSONArray(raw.substring(start, end + 1));
        JSONArray results = new JSONArray();
        for (int i = 0; i < hits.length() && results.length() < 15; i++) {
            String[] parts = hits.getJSONObject(i).optString("ref").split("~", -1);
            if (parts.length < 3 || !station(parts[0]) || parts[2].isEmpty()) continue;
            String region = "";
            for (int p = 3; p < parts.length; p++) {
                String label = parts[p].trim();
                if (label.matches("[\\p{IsHan}]{2,24}") && !label.equals(parts[2]) && !region.contains(label)) {
                    region = region.isEmpty() ? label : region + " · " + label;
                }
            }
            results.put(new JSONObject().put("station", parts[0]).put("name", parts[2]).put("region", region));
        }
        return new JSONObject().put("results", results);
    }

    static JSONObject forecast(String code, LocalDate today, JSONObject previous) throws IOException, JSONException {
        return parseForecast(get(SITE + "weather/" + code + ".shtml"), today, previous);
    }

    static JSONObject parseForecast(String html, LocalDate today, JSONObject previous) throws JSONException {
        JSONObject days = new JSONObject();
        Matcher lists = LIST.matcher(html);
        while (lists.find() && days.length() == 0) {
            Matcher rows = DAY.matcher(lists.group(1));
            LocalDate date = today.minusDays(1L);
            while (rows.find()) {
                int number = Integer.parseInt(rows.group(1));
                if (days.length() == 0 && today.getDayOfMonth() == number) date = today;
                if (date.getDayOfMonth() != number) break;
                String key = date.toString();
                date = date.plusDays(1L);
                String sky = match(SKY, rows.group(2));
                String temps = match(TEMPS, rows.group(2));
                String low = match(LOW, temps);
                String high = match(HIGH, temps);
                if (sky.isEmpty() || (low.isEmpty() && high.isEmpty())) break;
                JSONObject last = previous.optJSONObject(key);
                if (last != null) {
                    if (low.isEmpty()) low = last.optString("low");
                    if (high.isEmpty()) high = last.optString("high");
                }
                days.put(key, new JSONObject().put("low", low).put("high", high).put("sky", sky));
            }
        }
        return days;
    }

    private static String match(Pattern pattern, String value) {
        Matcher m = pattern.matcher(value);
        return m.find() ? m.group(1).trim() : "";
    }

    static JSONObject observation(String code, long now) throws IOException, JSONException {
        String response = get("https://d1.weather.com.cn/sk_2d/" + code + ".html?_=" + now);
        int start = response.indexOf('{');
        int end = response.lastIndexOf('}');
        if (start < 0 || end <= start) return new JSONObject();
        return parseObservation(new JSONObject(response.substring(start, end + 1)), code, now);
    }

    static JSONObject parseObservation(JSONObject raw, String code, long now) throws JSONException {
        JSONObject observation = new JSONObject();
        if (!code.equals(raw.optString("city"))) return observation;
        String value = raw.optString("temp");
        String time = raw.optString("time");
        if (!value.matches("-?[0-9]{1,2}([.][0-9]{1,2})?") || !time.matches("[0-2][0-9]:[0-5][0-9]")) return observation;
        LocalDate today = Instant.ofEpochMilli(now).atZone(ZONE).toLocalDate();
        Matcher date = OBS_DATE.matcher(raw.optString("date"));
        if (!date.find()) return observation;
        if (today.getMonthValue() != Integer.parseInt(date.group(1)) || today.getDayOfMonth() != Integer.parseInt(date.group(2))) return observation;
        long at = today.atTime(LocalTime.parse(time)).atZone(ZONE).toInstant().toEpochMilli();
        String weather = raw.optString("weather");
        if (!weather.matches("[\\p{IsHan}]{1,15}")) weather = "";
        return observation.put("temp", value + "℃").put("sky", weather).put("at", at);
    }
}

(function (root) {
  "use strict";

  const S = root.Schedule;
  const maxRows = 240;
  function readDemo(savedTimes) {
    const draft = parse(JSON.stringify({
      courses: [
        { name: "数据可视化（示例）", weekday: 1, period: 1, room: "示例楼 A101", time: savedTimes?.[1] || "08:00" },
        { name: "设计基础（示例）", weekday: 3, period: 3, room: "示例楼 B203", time: savedTimes?.[3] || "10:00" },
        { name: "程序设计（示例）", weekday: 5, period: 5, room: "示例楼 C305", time: savedTimes?.[5] || "14:00" }
      ],
      activities: [{ name: "摄影社（示例）", room: "示例活动室" }]
    }), savedTimes);
    for (const row of draft.rows) row.followPeriod = S.isValidTime(savedTimes?.[row.period]);
    return draft;
  }

  function wholeNumber(value, low, high) {
    const number = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
    return Number.isInteger(number) && number >= low && number <= high ? number : null;
  }

  function clock(value) {
    if (typeof value !== "string") return "";
    const raw = value.trim().replace(/：/g, ":");
    const padded = /^\d:\d\d$/.test(raw) ? "0" + raw : raw;
    return S.isValidTime(padded) ? padded : "";
  }

  function weekText(value) {
    if (value == null) return "";
    if (typeof value === "string" && value.trim()) return value.trim();
    const ranges = Array.isArray(value) ? value : [value];
    return ranges.map((part) => {
      const first = wholeNumber(part?.first, 1, 52);
      const last = wholeNumber(part?.last, 1, 52);
      const label = { all: "", odd: "单", even: "双" }[part?.repeat ?? "all"];
      if (!first || !last || first > last || label === undefined) return "?";
      return (first === last ? String(first) : first + "-" + last) + label;
    }).join("，");
  }

  const courseNameKey = (name) => name.normalize("NFKC").replace(/\s/g, "");

  function combineSplitClasses(rows) {
    const byPeriod = rows.filter((row) => row.period && row.name && row.day !== "").sort((a, b) => a.period - b.period);
    const continuations = new Set();
    for (const first of byPeriod) {
      if (continuations.has(first)) continue;
      const second = byPeriod.filter((row) => row.period === first.period + 1 && row.day === first.day
        && courseNameKey(row.name) === courseNameKey(first.name) && row.week === first.week
        && (!row.room || !first.room || row.room === first.room));
      const rooms = new Set(second.map((row) => row.room).filter(Boolean));
      if (rooms.size > 1) continue;
      if (!first.room && rooms.size) first.room = [...rooms][0];
      second.forEach((row) => continuations.add(row));
    }
    return rows.filter((row) => !continuations.has(row));
  }

  function parse(text, savedTimes) {
    const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end < start) throw new Error("识别结果格式有误，可以重新识别。");
    let decoded;
    try {
      decoded = JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      throw new Error("识别结果格式有误，可以重新识别。");
    }
    if (!Array.isArray(decoded?.courses) && !Array.isArray(decoded?.activities)) throw new Error("没有读取到课表，可以换一张清晰截图。");
    const detectedCourses = Array.isArray(decoded.courses) ? decoded.courses : [];
    const detectedActivities = Array.isArray(decoded.activities) ? decoded.activities : [];
    if (detectedCourses.length + detectedActivities.length > maxRows) throw new Error("项目太多，请分成多张截图导入。");
    const times = Object.fromEntries(Object.entries(savedTimes ?? {}).filter(([period, time]) => wholeNumber(period, 1, S.maxPeriod) && clock(time)));
    const detectedTimes = new Map();
    const addTime = (period, time) => {
      if (!period || !time) return;
      if (!detectedTimes.has(period)) detectedTimes.set(period, new Set());
      detectedTimes.get(period).add(time);
    };
    if (Array.isArray(decoded.periods)) {
      decoded.periods.slice(0, maxRows).forEach((item) => addTime(wholeNumber(item?.period, 1, S.maxPeriod), clock(item?.time)));
    }
    const rows = [];
    for (const item of detectedCourses) {
      const name = typeof item?.name === "string" ? S.cleanName(item.name) : "";
      const weekday = wholeNumber(item?.weekday, 1, 7);
      const period = wholeNumber(item?.period, 1, S.maxCourseStart);
      const room = S.cleanRoom(item?.room);
      const time = clock(item?.time);
      if (!name && weekday === null && !period && !time) continue;
      const week = weekText(item.weeks);
      addTime(period, time);
      rows.push({ name, day: weekday === null ? "" : weekday - 1, period: period || "", room, time, week, included: true });
    }
    const conflicts = new Set();
    for (const [period, found] of detectedTimes) {
      const time = [...found][0];
      if (found.size > 1 || (times[period] && time !== times[period])) {
        conflicts.add(period);
      } else if (!times[period]) {
        times[period] = time;
      }
    }
    for (const row of rows) {
      row.followPeriod = Boolean(row.period && (!row.time || times[row.period]));
    }
    const activities = detectedActivities.filter((item) => typeof item?.name === "string" && S.cleanName(item.name)).map((item) => ({
      name: S.cleanName(item.name),
      date: S.isValidDay(item.date) ? item.date : "",
      time: clock(item.time),
      room: S.cleanRoom(item.room),
      included: true
    }));
    return { rows: combineSplitClasses(rows), times, conflicts, activities, week: wholeNumber(decoded.week, 1, 52) };
  }

  function timeFor(row, times) {
    return row.followPeriod ? times[S.periodNumber(row.period)] || "" : clock(row.time);
  }

  function convert(row, times, week) {
    const name = S.cleanName(row.name);
    const day = row.day === "" ? null : wholeNumber(row.day, 0, 6);
    const period = S.courseStartNumber(row.period);
    const room = S.cleanRoom(row.room);
    const time = timeFor(row, times);
    if (!name) return { error: "缺课程名" };
    if (day === null) return { error: "缺星期" };
    if (row.followPeriod && !period) return { error: "请填写有效节次" };
    if (!S.isValidTime(time)) return { error: "缺上课时间" };
    const target = wholeNumber(week, 1, 52);
    if (!target) return { error: "请选择导入周次" };
    return { courses: [{
      name, day, time, first: target, last: target, repeat: "all",
      ...(period ? row.followPeriod ? { period } : { startPeriod: period } : {}),
      ...(room ? { room } : {})
    }] };
  }

  function sameSlot(a, b) {
    if (a.day !== b.day || courseNameKey(a.name) !== courseNameKey(b.name)) return false;
    const first = S.startPeriod(a);
    const second = S.startPeriod(b);
    return a.time === b.time || Boolean(a.period && b.period && first === second);
  }

  function mergeCourse(courses, course, newId) {
    const exact = courses.findIndex((item) => sameSlot(item, course) &&
      item.first === course.first && item.last === course.last && item.repeat === course.repeat);
    const oneWeek = course.first === course.last;
    const index = exact >= 0 ? exact : oneWeek
      ? courses.findIndex((item) => sameSlot(item, course) && S.hasWeek(item, course.first)) : -1;
    if (index < 0) {
      courses.push({ ...course, id: newId() });
      return "added";
    }
    const old = courses[index];
    const room = course.room || old.room;
    const startPeriod = S.startPeriod(old) || S.startPeriod(course);
    if (room === old.room && startPeriod === S.startPeriod(old)) return "duplicate";
    const changed = {
      ...old,
      ...(room ? { room } : {}),
      ...(!old.period && startPeriod ? { startPeriod } : {})
    };
    if (exact >= 0) courses[index] = changed;
    else {
      const week = course.first;
      const parts = [{ ...changed, seriesId: old.seriesId || old.id, first: week, last: week, repeat: "all" },
        ...S.surroundingWeeks(old, week).map((part) => ({ ...part, id: newId() }))];
      courses.splice(index, 1, ...parts);
    }
    return "updated";
  }

  function mergeActivity(activities, item, newId) {
    const sameName = (old) => old.name.normalize("NFKC") === item.name.normalize("NFKC");
    let index = activities.findIndex((old) => sameName(old) && old.date === item.date && old.time === item.time);
    if (index < 0) index = activities.findIndex((old) => sameName(old) && !old.date && !old.time);
    if (index < 0 && !item.date && !item.time && activities.some(sameName)) return false;
    if (index < 0) {
      activities.push({ id: newId(), name: item.name, date: item.date, time: item.time, room: item.room, lead: 15, enabled: false });
      return true;
    }
    const old = activities[index];
    const date = old.date || item.date;
    const time = old.time || item.time;
    const room = old.room || item.room;
    if (date === old.date && time === old.time && room === old.room) return false;
    activities[index] = { ...old, date, time, room };
    return true;
  }

  root.TimetableImport = { parse, convert, clock, timeFor, mergeCourse, mergeActivity, readDemo };
})(typeof window === "undefined" ? globalThis : window);

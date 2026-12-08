(function (root) {
  "use strict";

  const DAY = 86400000;
  const maxCourseStart = 24;
  const maxPeriod = maxCourseStart + 1;
  const defaultNoMorningTime = "10:30";
  const defaultGuardTime = "06:00";
  const weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const pad = (value) => String(value).padStart(2, "0");
  const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const timeKey = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const fromKey = (key) => {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day, 12);
  };
  const plusDays = (date, count) => {
    const next = new Date(date);
    next.setDate(date.getDate() + count);
    return next;
  };
  const weekday = (date) => (date.getDay() + 6) % 7;
  const monday = (date) => plusDays(fromKey(dateKey(date)), -weekday(date));
  const calendarDay = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
  const weekOf = (state, date) => Math.floor((calendarDay(date) - calendarDay(fromKey(state.start))) / 7) + 1;
  const weekStart = (state, week) => plusDays(fromKey(state.start), (week - 1) * 7);
  const isTermWeek = (state, week) => Number.isInteger(week) && week >= 1 && week <= state.weeks;
  const isValidDay = (key) => /^20\d\d-\d\d-\d\d$/.test(key) && dateKey(fromKey(key)) === key;
  const isValidTime = (key) => /^([01]\d|2[0-3]):[0-5]\d$/.test(key);
  const noMorningTime = (state) => isValidTime(state.noMorningTime) ? state.noMorningTime : defaultNoMorningTime;
  const guardTime = (state) => isValidTime(state.guardTime) ? state.guardTime : defaultGuardTime;
  const isValidLead = (minutes) => Number.isInteger(minutes) && minutes >= 0 && minutes <= 720;
  const firstPeriodTime = (state) => state.periodTimes?.[1] || "08:00";
  const termStartFor = (date, week) => dateKey(plusDays(monday(date), -7 * (week - 1)));
  const periodNumber = (value) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= maxPeriod ? Number(value) : null;
  const cleanName = (value) => String(value).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 50);
  const cleanRoom = (value) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 80) : "";
  const courseStartNumber = (value) => {
    const period = periodNumber(value);
    return period !== null && period <= maxCourseStart ? period : null;
  };

  function startPeriod(course, state) {
    const explicit = courseStartNumber(course.period) || courseStartNumber(course.startPeriod);
    if (explicit || !isValidTime(course.time)) return explicit;
    const matching = Object.entries(state?.periodTimes || {}).filter(([period, time]) =>
      courseStartNumber(period) && time === course.time);
    return matching.length === 1 ? Number(matching[0][0]) : null;
  }

  function lastPeriod(course, state) {
    const first = startPeriod(course, state);
    return first === null ? null : first + 1;
  }

  function periodLabel(course, state) {
    const first = startPeriod(course, state);
    return first ? `第 ${first}–${first + 1} 节` : "";
  }

  function courseEnd(state, course) {
    const end = state.periodEnds?.[lastPeriod(course, state)];
    return isValidTime(end) && end > course.time ? end : "";
  }

  function initialState(now = new Date()) {
    return { enabled: false, lead: 60, start: dateKey(monday(now)), weeks: 18, termConfirmed: false, courses: [], activities: [], exceptions: {}, periodTimes: {}, periodEnds: {}, noMorning: false, noMorningTime: defaultNoMorningTime, guard: false, guardTime: defaultGuardTime, study: { enabled: false, time: "", lead: 30 } };
  }

  function withPeriodTimes(state, periodTimes, periodEnds = state.periodEnds) {
    const courses = state.courses.map((course) => {
      const time = periodTimes[course.period];
      return isValidTime(time) && time !== course.time ? { ...course, time } : course;
    });
    return { ...state, periodTimes, periodEnds, courses };
  }

  function hasWeek(course, week) {
    return course.first <= week && week <= course.last &&
      (course.repeat === "all" || (week % 2 === 1 ? course.repeat === "odd" : course.repeat === "even"));
  }

  function surroundingWeeks(course, week) {
    const seriesId = course.seriesId || course.id;
    return [{ ...course, seriesId, last: week - 1 }, { ...course, seriesId, first: week + 1 }]
      .filter((part) => hasWeek(part, part.first) || hasWeek(part, part.first + 1));
  }

  function clearWeek(state, monday, newId) {
    const week = weekOf(state, monday);
    const courses = isTermWeek(state, week) ? state.courses.flatMap((course) => {
      if (!hasWeek(course, week)) return [course];
      return surroundingWeeks(course, week).map((part, index) => index ? { ...part, id: newId() } : part);
    }) : state.courses;
    const first = dateKey(monday);
    const last = dateKey(plusDays(monday, 6));
    const exceptions = Object.fromEntries(Object.entries(state.exceptions).filter(([date]) => date < first || date > last));
    return { ...state, courses, exceptions };
  }

  function periodsOverlap(state, a, b) {
    const first = startPeriod(a, state);
    const second = startPeriod(b, state);
    return a.time === b.time || (first && second && Math.abs(first - second) < 2)
      || (a.time < (courseEnd(state, b) || b.time) && b.time < (courseEnd(state, a) || a.time));
  }

  function syncWeek(state, week, end, newId) {
    const additions = [];
    let count = 0;
    for (let day = 0; day < 7; day++) {
      const source = plusDays(weekStart(state, week), day);
      const scheduled = state.courses.filter((course) => course.day === day);
      for (const course of occurrences(state, source)) {
        const { type, ...details } = course;
        let copy;
        for (let target = week + 1; target <= end; target++) {
          const date = dateKey(plusDays(weekStart(state, target), day));
          if (state.exceptions[date] || scheduled.some((item) => hasWeek(item, target) && periodsOverlap(state, course, item))) continue;
          if (copy?.last === target - 1) copy.last = target;
          else {
            const id = newId();
            copy = { ...details, id, day, first: target, last: target, repeat: "all", copiedFrom: week, seriesId: course.seriesId || course.id || id };
            scheduled.push(copy);
            additions.push(copy);
          }
          count++;
        }
      }
    }
    return { courses: state.courses.concat(additions), count };
  }

  function stopWeekSync(state, week) {
    const series = new Set(state.courses.filter((course) => hasWeek(course, week)).map((course) => course.seriesId || course.id));
    return state.courses.flatMap((course) => {
      if (course.last <= week || (course.copiedFrom !== week && !series.has(course.seriesId || course.id))) return [course];
      const trimmed = { ...course, last: week };
      return hasWeek(trimmed, trimmed.first) || hasWeek(trimmed, trimmed.first + 1) ? [trimmed] : [];
    });
  }

  function occurrences(state, date) {
    const override = state.exceptions[dateKey(date)];
    if (override) return override.type === "skip" ? [] : [override];
    const week = weekOf(state, date);
    if (!isTermWeek(state, week)) return [];
    const day = weekday(date);
    return state.courses.filter((course) => (
      course.day === day && hasWeek(course, week)
    )).sort((a, b) => a.time.localeCompare(b.time));
  }

  function nextClass(state, now = new Date()) {
    const today = dateKey(now);
    const time = timeKey(now);
    const termEnd = dateKey(plusDays(fromKey(state.start), state.weeks * 7 - 1));
    const last = Object.keys(state.exceptions).reduce((end, date) => isValidDay(date) && date > end ? date : end, termEnd);
    for (let date = fromKey(today); dateKey(date) <= last; date = plusDays(date, 1)) {
      const sameDay = dateKey(date) === today;
      for (const course of occurrences(state, date)) {
        const inClass = sameDay && course.time <= time && courseEnd(state, course) > time;
        if (inClass || !sameDay || course.time >= time) return { course, date, inClass };
      }
    }
    return null;
  }

  function alarmForDay(state, date) {
    const courses = occurrences(state, date);
    const course = courses[0];
    const noMorning = Boolean(state.noMorning && (!course || course.time >= "12:00"));
    if (!course && !noMorning) return null;

    const study = state.study;
    const firstPeriod = courses.some((item) => {
      const period = periodNumber(item.period);
      return period === 1 || (period === null && item.time === firstPeriodTime(state));
    });
    const earlyStudy = !noMorning && firstPeriod && study?.enabled && isValidTime(study.time) && isValidLead(study.lead);
    const time = noMorning ? noMorningTime(state) : earlyStudy ? study.time : course.time;
    const lead = noMorning ? 0 : earlyStudy ? study.lead : state.lead;
    const [hours, minutes] = time.split(":").map(Number);
    const alarm = fromKey(dateKey(date));
    alarm.setHours(hours, minutes - lead, 0, 0);
    const stamp = `${dateKey(alarm)} ${timeKey(alarm)}`;
    return { stamp, alarm, date, course, noMorning, earlyStudy: Boolean(earlyStudy), time, lead };
  }

  function entriesByDay(state, now, includeOutsideTerm) {
    const start = fromKey(state.start);
    const days = new Set(Object.keys(state.exceptions));
    for (let day = 0; day < state.weeks * 7; day++) days.add(dateKey(plusDays(start, day)));
    if (includeOutsideTerm && state.noMorning) {
      for (let day = 0; day < 7; day++) days.add(dateKey(plusDays(now, day)));
    }
    const today = calendarDay(now);
    const entries = [];
    for (const key of days) {
      if (!isValidDay(key)) continue;
      const date = fromKey(key);
      if (calendarDay(date) < today) continue;
      const entry = alarmForDay(state, date);
      if (entry) entries.push(entry);
    }
    return entries.sort((a, b) => a.stamp.localeCompare(b.stamp) || a.date - b.date);
  }

  function planned(state, now = new Date()) {
    return entriesByDay(state, now, true).filter((entry, index, entries) => entry.stamp !== entries[index - 1]?.stamp);
  }

  function isNextClockOccurrence(target, now) {
    if (target <= now) return false;
    const next = fromKey(dateKey(now));
    next.setHours(target.getHours(), target.getMinutes(), 0, 0);
    const expectedDate = next > now ? now : plusDays(now, 1);
    return dateKey(target) === dateKey(expectedDate);
  }

  function nativePlan(state, now = new Date()) {
    const reminders = activityPlan(state);
    if (!state.enabled) return reminders;
    const entries = entriesByDay(state, now, false).filter((entry) => !entry.noMorning);
    // Native code repeats the no-morning alarm outside the term too.
    const excluded = entries.map(({ date }) => dateKey(date)).join("|");
    const check = guardTime(state);
    const wake = noMorningTime(state);
    const guard = state.guard ? `!guard${check === defaultGuardTime ? "" : "\t" + check}\n` : "";
    const rule = state.noMorning ? `!no-morning\t${wake === defaultNoMorningTime ? "" : wake + "\t"}|${excluded}|\n` : "";
    return guard + rule + [...entries.map(({ stamp, course, earlyStudy }) => `${stamp}\t${earlyStudy ? "早自习 · " : ""}${course.name}`), reminders].filter(Boolean).join("\n");
  }

  function activityReminder(activity) {
    if (!isValidDay(activity.date) || !isValidTime(activity.time) || !isValidLead(activity.lead)) return null;
    const [hours, minutes] = activity.time.split(":").map(Number);
    const when = fromKey(activity.date);
    when.setHours(hours, minutes - activity.lead, 0, 0);
    return when;
  }

  function activityPlan(state) {
    const groups = new Map();
    for (const activity of state.activities || []) {
      if (!activity.enabled) continue;
      const when = activityReminder(activity);
      if (!when) continue;
      const stamp = `${dateKey(when)} ${timeKey(when)}`;
      const label = [cleanName(activity.name), `${activity.date.slice(5)} ${activity.time}`, cleanRoom(activity.room)].filter(Boolean).join(" · ");
      if (!groups.has(stamp)) groups.set(stamp, []);
      groups.get(stamp).push(label);
    }
    return [...groups.keys()].sort().map((stamp) => `!activity\t${stamp}\t${groups.get(stamp).join("  /  ")}`).join("\n");
  }

  root.Schedule = { weekdays, dateKey, timeKey, fromKey, plusDays, weekday, monday, weekOf, weekStart, isTermWeek, termStartFor, isValidDay, isValidTime, isValidLead, firstPeriodTime, cleanName, cleanRoom, maxPeriod, maxCourseStart, periodNumber, courseStartNumber, startPeriod, lastPeriod, periodLabel, courseEnd, withPeriodTimes, initialState, hasWeek, surroundingWeeks, clearWeek, syncWeek, stopWeekSync, occurrences, nextClass, noMorningTime, guardTime, alarmForDay, planned, isNextClockOccurrence, activityReminder, nativePlan };
})(typeof window === "undefined" ? globalThis : window);

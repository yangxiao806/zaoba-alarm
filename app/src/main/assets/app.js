"use strict";

const S = window.Schedule;
const android = window.AlarmApp;
const $ = (id) => document.getElementById(id);
const all = (selector) => Array.from(document.querySelectorAll(selector));
const isoDisplay = (date) => `${date.getMonth() + 1}月${date.getDate()}日`;
const longDate = (date) => `${isoDisplay(date)} ${S.weekdays[S.weekday(date)]}`;
const newCourseId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

let state = readState();
let selected = S.fromKey(S.dateKey(new Date()));
let page = "home";
let editId = null;
let activityId = null;
let calibrationDate;
let weekActionDate;
let clockBackup;
let toastTimer;
let testUntil = 0;
let sequence = 0;
let saving = false;
const pending = new Map();

function readState() {
  try {
    const data = android ? android.load() : localStorage.getItem("lesson-alarm");
    if (data) return { ...S.initialState(), ...JSON.parse(data) };
  } catch (error) {
    console.error(error);
  }
  return S.initialState();
}

window.alarmResult = (id, success) => {
  const resolve = pending.get(id);
  if (resolve) resolve(success);
};

function nativeChange(operation, serialized = "", plan = "") {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => {
      pending.delete(id);
      resolve(false);
    }, 5000);
    pending.set(id, (success) => {
      clearTimeout(timeout);
      pending.delete(id);
      resolve(success);
    });
    try {
      android.change(id, operation, serialized, plan);
    } catch (error) {
      clearTimeout(timeout);
      pending.delete(id);
      reject(error);
    }
  });
}

async function write(next = state) {
  if (saving) return false;
  saving = true;
  try {
    const plan = S.nativePlan(next);
    const serialized = JSON.stringify(next);
    if (android) {
      if (!(await nativeChange(1, serialized, plan))) {
        notify("保存失败，请再试一次");
        return false;
      }
    } else {
      localStorage.setItem("lesson-alarm", serialized);
    }
    state = next;
    return true;
  } catch (error) {
    console.error(error);
    notify("保存失败，请再试一次");
    return false;
  } finally {
    saving = false;
  }
}

function notify(message) {
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3800);
}

function node(tag, cls, value) {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (value !== undefined) item.textContent = value;
  return item;
}

function row({ date, name, subtitle, end, empty = false, click }) {
  const item = node(click ? "button" : "div", empty ? "row empty" : "row");
  if (click) {
    item.type = "button";
    item.addEventListener("click", click);
  }
  if (date) {
    const stamp = node("div", "row-day", S.weekdays[S.weekday(date)]);
    stamp.append(node("small", "", isoDisplay(date)));
    item.append(stamp);
  }
  const content = node("div", "row-content");
  content.append(node("strong", "", name));
  if (subtitle) content.append(node("small", "", subtitle));
  item.append(content);
  if (end) item.append(node("div", "row-time", end));
  if (click) item.append(node("span", "row-chevron", "›"));
  return item;
}

function nextAlarm(now, last = android?.lastFired() || "") {
  return S.planned(state, now).find((entry) => entry.alarm > now && entry.stamp > last);
}

function renderHome(now = new Date()) {
  const permissions = android ? android.permissions() : 0;
  const exact = (permissions & 1) !== 0;
  const notices = (permissions & 2) !== 0;
  const full = (permissions & 4) !== 0;
  const last = android ? android.lastFired() : "";
  const scheduled = android && exact ? android.scheduled() : "";
  const next = nextAlarm(now, last);
  $("clock-backup-open").hidden = !android || !next;
  const active = state.enabled && exact && !!next && scheduled === next.stamp;
  $("alarm-toggle").checked = state.enabled;
  $("alarm-status").textContent = active ? "已设定" : state.enabled ? next ? android ? "待设置" : "预览" : "暂无安排" : "已关闭";
  $("alarm-status").dataset.active = active;
  $("alarm-time").textContent = next ? S.timeKey(next.alarm) : "— —";
  if (next) {
    const date = S.dateKey(next.alarm) === S.dateKey(next.date) ? "" : isoDisplay(next.date) + " ";
    const subject = next.noMorning ? "上午无课，固定闹钟"
      : `${next.earlyStudy ? next.time + " 早自习 · " : ""}${next.course.time} ${next.course.name}`;
    $("alarm-detail").textContent = `${longDate(next.alarm)}响铃 · ${date}${subject}`;
  } else {
    $("alarm-detail").textContent = state.courses.length || Object.keys(state.exceptions).length ? "当前没有尚未响铃的课程" : "添加课程后显示起床时间";
  }
  $("lead-summary").textContent = next?.noMorning ? `无早课固定 ${S.timeKey(next.alarm)}`
    : next?.earlyStudy ? `早自习前 ${next.lead} 分钟` : `第一门课前 ${state.lead} 分钟`;
  const notice = $("permission-notice");
  notice.hidden = true;
  if (state.enabled && android && !exact) {
    showNotice("开启准时响铃权限", "允许「早八闹钟」设置闹钟和提醒。", "去开启", 1);
  } else if (state.enabled && android && !notices) {
    showNotice("开启闹钟通知", "允许通知后，可以从通知栏停止响铃。", "去开启", 2);
  } else if (state.enabled && android && !full) {
    showNotice("允许锁屏提醒", "开启后，手机锁屏时可显示关闭闹钟的界面。", "去设置", 3);
  } else if (state.enabled && android && next && !active) {
    showNotice("闹钟还未排入系统", "可以重新安排并确认状态。", "重新安排", 0);
  }
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const date = S.plusDays(now, i);
    const entry = S.alarmForDay(state, date);
    if (!entry) {
      rows.push(row({ date, name: state.exceptions[S.dateKey(date)]?.type === "skip" ? "临时停课" : "无课", end: "—", empty: true }));
      continue;
    }
    const { course, alarm, stamp, earlyStudy, noMorning, time } = entry;
    const alarmTime = S.dateKey(alarm) === S.dateKey(date) ? S.timeKey(alarm) : `前一天 ${S.timeKey(alarm)}`;
    rows.push(row({
      date,
      name: noMorning ? "上午无课" : course.name,
      subtitle: noMorning ? (course ? `${course.time} 上课 · ${course.name}` : "全天无课")
        : earlyStudy ? `${time} 早自习 · ${course.time} 上课` : `${course.time} 上课`,
      end: alarm > now && stamp > last ? alarmTime : "已过"
    }));
  }
  $("upcoming").replaceChildren(...rows);
}

function renderClockBackup(now) {
  clockBackup = nextAlarm(now);
  $("clock-backup-error").hidden = true;
  $("clock-backup-date").textContent = clockBackup
    ? `${longDate(clockBackup.alarm)} · ${S.timeKey(clockBackup.alarm)}` : "暂无待响闹钟";
  const exportable = clockBackup && S.isNextClockOccurrence(clockBackup.alarm, now);
  $("clock-backup-set").hidden = !exportable;
  $("clock-backup-note").textContent = exportable
    ? "打开系统时钟确认这一次闹钟。已创建的闹钟可在系统时钟中修改。"
    : "系统时钟可接收该时刻的最近一次闹钟。其他日期请在时钟中手动设置。";
}

function showNotice(title, message, action, type) {
  $("notice-title").textContent = title;
  $("notice-message").textContent = message;
  $("notice-action").textContent = action;
  $("notice-action").dataset.permission = type;
  $("permission-notice").hidden = false;
}

function renderSchedule() {
  const monday = S.monday(selected);
  const week = S.weekOf(state, selected);
  const inTerm = S.isTermWeek(state, week);
  $("week-label").textContent = inTerm
    ? `第 ${week} 周 / 共 ${state.weeks} 周`
    : `${isoDisplay(monday)}–${isoDisplay(S.plusDays(monday, 6))} · 学期外`;
  $("sync-week").disabled = !inTerm || week === state.weeks;
  const hasOverrides = S.weekdays.some((_, day) => state.exceptions[S.dateKey(S.plusDays(monday, day))]);
  $("clear-week").disabled = !hasOverrides && !(inTerm && state.courses.some((course) => S.hasWeek(course, week)));
  $("term-status-text").textContent = state.termConfirmed
    ? `第 1 周从 ${isoDisplay(S.fromKey(state.start))} 开始`
    : "教学周尚未校准";
  const days = S.weekdays.map((day, index) => {
    const date = S.plusDays(monday, index);
    const button = node("button", "", day);
    button.type = "button";
    button.setAttribute("aria-pressed", S.dateKey(date) === S.dateKey(selected));
    button.append(node("strong", "", date.getDate()), node("i", S.occurrences(state, date).length ? "" : "no-class"));
    button.addEventListener("click", () => { selected = date; renderSchedule(); });
    return button;
  });
  $("week-days").replaceChildren(...days);
  renderWeekTable(monday);
  renderClassDestination();
  $("selected-date").textContent = longDate(selected);
  const exception = state.exceptions[S.dateKey(selected)];
  const courses = S.occurrences(state, selected);
  const weekdayCourses = state.courses.some((course) => course.day === S.weekday(selected));
  const emptyMessage = weekdayCourses
    ? week < 1 || week > state.weeks
      ? "这一天在学期范围外"
      : state.termConfirmed
        ? `${S.weekdays[S.weekday(selected)]}有学期课程，第 ${week} 周无课`
        : `有${S.weekdays[S.weekday(selected)]}课程，当前按第 ${week} 周筛选`
    : "当天没有课程";
  $("day-note").textContent = exception ? exception.type === "skip" ? "已设为全天无课" : "使用当天临时安排" : courses.length ? `共 ${courses.length} 门课` : emptyMessage;
  $("day-classes").replaceChildren(...(courses.length ? courses.map((course, i) => row({
    name: course.name,
    subtitle: [
      S.cleanRoom(course.room),
      S.periodLabel(course, state),
      S.courseEnd(state, course) ? `${S.courseEnd(state, course)} 下课` : "",
      i === 0 ? "用于计算起床闹钟" : ""
    ].filter(Boolean).join(" · "),
    end: course.time,
    click: exception ? openException : () => openCourse(course)
  })) : [node("p", "empty-state", "暂无课程")]));
}

function weekActionLabel(date) {
  const week = S.weekOf(state, date);
  const range = `${isoDisplay(date)}–${isoDisplay(S.plusDays(date, 6))}`;
  return S.isTermWeek(state, week) ? `第 ${week} 周 · ${range}` : range;
}

function showImportedWeek(week) {
  if (S.weekOf(state, selected) !== week) selected = S.weekStart(state, week);
}

function openWeekSync() {
  weekActionDate = S.monday(selected);
  const week = S.weekOf(state, weekActionDate);
  const hasCourses = S.weekdays.some((_, day) => S.occurrences(state, S.plusDays(weekActionDate, day)).length);
  const trimmed = S.stopWeekSync(state, week);
  const canStop = trimmed.length !== state.courses.length || trimmed.some((course, i) => course !== state.courses[i]);
  $("sync-week-source").textContent = weekActionLabel(weekActionDate);
  $("sync-week-end").min = week + 1;
  $("sync-week-end").max = state.weeks;
  $("sync-week-end").value = state.weeks;
  $("sync-week-fields").hidden = !hasCourses;
  $("commit-week-sync").hidden = !hasCourses;
  $("stop-week-sync").hidden = !canStop;
  $("stop-week-note").hidden = !canStop;
  $("sync-week-status").textContent = "这一周没有可同步的课程。";
  $("sync-week-status").hidden = hasCourses || canStop;
  $("sync-week-dialog").showModal();
}

function openClass(course, date) {
  selected = date;
  renderSchedule();
  if (course.type === "change") openException();
  else openCourse(course);
}

function renderClassDestination(now = new Date()) {
  const destination = $("class-destination");
  const next = S.nextClass(state, now);
  destination.hidden = !next;
  if (!next) return;
  const { course, date, inClass } = next;
  const caption = node("p", "destination-time", `${inClass ? "正在上课" : "下一节课"} · ${longDate(date)} ${course.time}`);
  const title = node("strong", "", S.cleanRoom(course.room) || "教室待补充");
  const details = node("button", "destination-link", course.name + " ›");
  details.type = "button";
  details.addEventListener("click", () => openClass(course, date));
  destination.replaceChildren(caption, title, details);
}

function renderWeekTable(monday) {
  const dates = S.weekdays.map((_, day) => S.plusDays(monday, day));
  const numbered = dates.map(() => new Map());
  const timed = new Map();
  let lastPeriod = 0;
  dates.forEach((date, day) => {
    for (const course of S.occurrences(state, date)) {
      const period = S.startPeriod(course, state);
      if (period) {
        const starts = numbered[day];
        if (!starts.has(period)) starts.set(period, []);
        starts.get(period).push(course);
        lastPeriod = Math.max(lastPeriod, period + 1);
      } else {
        if (!timed.has(course.time)) timed.set(course.time, dates.map(() => []));
        timed.get(course.time)[day].push(course);
      }
    }
  });
  $("week-table-scroll").hidden = !lastPeriod && !timed.size;
  if (!lastPeriod && !timed.size) return;
  const heading = node("tr");
  heading.append(node("th", "week-slot", "节次"));
  const today = S.dateKey(new Date());
  dates.forEach((date, day) => {
    const header = node("th", "", S.weekdays[day]);
    header.scope = "col";
    header.dataset.today = S.dateKey(date) === today;
    header.append(node("small", "", `${date.getMonth() + 1}/${date.getDate()}`));
    heading.append(header);
  });
  const head = node("thead");
  head.append(heading);
  const body = node("tbody");
  const coveredThrough = dates.map(() => 0);
  const visiblePeriods = lastPeriod ? Math.max(12, lastPeriod) : 0;
  for (let period = 1; period <= visiblePeriods; period++) {
    const line = weekTableRow(String(period));
    numbered.forEach((starts, day) => {
      if (coveredThrough[day] >= period) return;
      const courses = starts.get(period) || [];
      const cell = weekTableCell(courses, dates[day]);
      if (courses.length === 1) {
        // Show a separately scheduled course if it conflicts with the second period.
        cell.rowSpan = starts.has(period + 1) ? 1 : 2;
        coveredThrough[day] = period + cell.rowSpan - 1;
      }
      line.append(cell);
    });
    body.append(line);
  }
  for (const time of [...timed.keys()].sort()) {
    const line = weekTableRow(time);
    timed.get(time).forEach((courses, day) => line.append(weekTableCell(courses, dates[day])));
    body.append(line);
  }
  $("week-table").replaceChildren(head, body);
}

function weekTableRow(text) {
  const line = node("tr");
  const label = node("th", "week-slot", text);
  label.scope = "row";
  line.append(label);
  return line;
}

function weekTableCell(courses, date) {
  const cell = node("td");
  if (!courses.length) return cell;
  const cards = node("div", "week-cell-cards");
  cards.dataset.stacked = courses.length > 1;
  for (const course of courses) {
    const button = node("button", "week-class");
    button.type = "button";
    button.dataset.tint = [...course.name].reduce((sum, char) => sum + char.codePointAt(0), 0) % 4;
    const room = S.cleanRoom(course.room) || "未填教室";
    const span = S.periodLabel(course, state) || course.time;
    button.setAttribute("aria-label", [course.name, room, span].join("，"));
    button.append(node("strong", "", course.name), node("span", "", room), node("small", "", span));
    button.addEventListener("click", () => openClass(course, date));
    cards.append(button);
  }
  cell.append(cards);
  return cell;
}

function renderStudySettings() {
  $("study-enabled").checked = state.study.enabled;
  $("study-start").value = state.study.time;
  $("study-lead").value = state.study.lead;
  $("study-rule").textContent = `当天第 1 节有课时使用。固定时间的课程按 ${S.firstPeriodTime(state)} 判定第 1 节。`;
  $("study-error").hidden = true;
}

function renderGuardStatus() {
  if (!android) return;
  const scheduled = android.guardActive?.();
  const lastCheck = android.guardCheck?.();
  const expected = android.guardExpected?.();
  let status = "后台守护已关闭";
  if (state.guard) {
    if (!state.enabled) status = "等待开启首页总闹钟";
    else if (!(android.permissions() & 1)) status = "等待开启准时响铃权限";
    else if (scheduled) status = "已安排每日 " + S.guardTime(state) + " 静默检查";
    else status = "尚未排上检查，请核对准时响铃权限";
    if (lastCheck) {
      status += ` · 最近检查于 ${lastCheck}`;
      if (expected && expected !== lastCheck) status += `（计划 ${expected}）`;
    }
  }
  $("guard-status").textContent = status;
}

function renderSettings() {
  renderStudySettings();
  $("guard-card").hidden = !android;
  $("guard-enabled").checked = Boolean(state.guard);
  $("guard-time").value = S.guardTime(state);
  renderGuardStatus();
  $("no-morning-enabled").checked = Boolean(state.noMorning);
  $("no-morning-time").value = S.noMorningTime(state);
  $("lead").value = state.lead;
  $("term-start").value = state.start;
  $("term-weeks").value = state.weeks;
  const periodCount = new Set([
    ...Object.keys(state.periodTimes).filter((period) => S.isValidTime(state.periodTimes[period])),
    ...Object.keys(state.periodEnds).filter((period) => S.isValidTime(state.periodEnds[period]))
  ]).size;
  $("period-settings-summary").textContent = periodCount ? `已设置 ${periodCount} 节的时间` : "设置每一节的开始与结束时间";
  $("open-ringtone-picker").hidden = !android;
  renderRingtoneLabel();
  $("system-actions").hidden = !android;
  $("test-alarm").disabled = !android;
  updateTest();
  all("#lead-presets button").forEach((button) => button.setAttribute("aria-pressed", Number(button.dataset.min) === state.lead));
}

function renderRingtoneLabel() {
  $("ringtone-label").textContent = android?.ringtoneLabel?.() ?? "";
}

function updateTest() {
  $("cancel-test").hidden = testUntil <= Date.now();
}

function changePage(next) {
  page = next;
  ["home", "schedule", "activities", "settings"].forEach((name) => { $(name).hidden = name !== next; });
  all("nav button").forEach((button) => {
    if (button.dataset.page === next) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (page === "home") renderHome();
  if (page === "schedule") renderSchedule();
  if (page === "activities") renderActivities();
  if (page === "settings") renderSettings();
  window.scrollTo(0, 0);
}

function renderActivities(now = new Date()) {
  const items = [...state.activities].sort((a, b) => {
    const stamp = (item) => item.date ? item.date + " " + item.time : "未安排";
    return stamp(a).localeCompare(stamp(b), "en");
  });
  const notices = android?.activityPermissions?.() ?? android?.permissions() ?? 0;
  const hasUpcoming = items.some((item) => item.enabled && S.activityReminder(item) > now);
  $("activity-notice").hidden = !android || !hasUpcoming || (notices & 3) === 3;
  const permission = notices & 1 ? 8 : 1;
  $("activity-permission").dataset.permission = permission;
  $("activity-notice-text").textContent = permission === 1 ? "请开启准时提醒权限" : "请允许课外活动通知";
  const cards = items.map((item) => {
    const reminder = S.activityReminder(item);
    const starts = item.date && item.time ? `${longDate(S.fromKey(item.date))} ${item.time}` : "时间待补充";
    const status = !item.enabled ? "提醒关闭" : reminder > now
      ? `${longDate(reminder)} ${S.timeKey(reminder)} 提醒` : "提醒时间已过";
    return row({ name: item.name, subtitle: [starts, item.room, status].filter(Boolean).join(" · "), click: () => openActivity(item) });
  });
  $("activity-list").replaceChildren(...(cards.length ? cards : [node("p", "empty-state", "暂无课外活动")]));
}

function openActivity(item) {
  activityId = item?.id ?? null;
  $("activity-title").textContent = item ? "编辑活动" : "添加活动";
  $("activity-name").value = item?.name ?? "";
  $("activity-room").value = item?.room ?? "";
  $("activity-date").value = item?.date ?? S.dateKey(new Date());
  $("activity-time").value = item?.time ?? "";
  $("activity-lead").value = item?.lead ?? 15;
  $("activity-enabled").checked = item?.enabled ?? true;
  $("activity-error").hidden = true;
  $("remove-activity").hidden = !item;
  $("activity-dialog").showModal();
}

function openCourse(course) {
  editId = course?.id ?? null;
  $("course-title").textContent = course ? "修改课程" : "添加课程";
  $("course-name").value = course?.name ?? "";
  $("course-room").value = S.cleanRoom(course?.room);
  $("course-day").value = course?.day ?? S.weekday(selected);
  $("course-time").value = course?.time ?? "08:00";
  const periodSelect = $("course-period");
  const fixed = node("option", "", "指定上课时间");
  fixed.value = "";
  const slots = Object.entries(state.periodTimes).filter(([number, time]) => S.courseStartNumber(number) && S.isValidTime(time))
    .map(([number, time]) => {
      const slot = node("option", "", `第 ${number} 节 · ${time}`);
      slot.value = number;
      return slot;
    });
  periodSelect.replaceChildren(fixed, ...slots);
  periodSelect.value = S.isValidTime(state.periodTimes[course?.period]) ? String(course.period) : "";
  $("course-start-period").value = course ? S.startPeriod(course) || "" : "";
  updateCoursePeriod();
  const viewedWeek = S.weekOf(state, selected);
  const firstWeek = S.isTermWeek(state, viewedWeek) ? viewedWeek : 1;
  $("course-first").value = course?.first ?? firstWeek;
  $("course-last").value = course?.last ?? firstWeek;
  $("course-first").max = Math.max(state.weeks, course?.first ?? 1);
  $("course-last").max = Math.max(state.weeks, course?.last ?? 1);
  $("course-repeat").value = course?.repeat ?? "all";
  $("course-error").hidden = true;
  $("remove-course").hidden = !course;
  $("course-dialog").showModal();
}

function updateCoursePeriod() {
  const mapped = state.periodTimes[$("course-period").value];
  $("course-time").disabled = S.isValidTime(mapped);
  $("course-start-period").disabled = S.isValidTime(mapped);
  if (S.isValidTime(mapped)) {
    $("course-time").value = mapped;
    $("course-start-period").value = $("course-period").value;
  }
  showCoursePeriodRange();
}

function showCoursePeriodRange() {
  const course = { startPeriod: $("course-start-period").value, time: $("course-time").value };
  const label = S.periodLabel(course, state);
  $("course-period-range").textContent = label ? `${label} · 共 2 个课时` : "每门课占 2 个课时";
}

function renderCalibrationStart() {
  const week = Number($("actual-week").value);
  $("calibrated-start").textContent = Number.isInteger(week) && week >= 1 && week <= state.weeks
    ? `第 1 周周一将设为 ${S.termStartFor(calibrationDate, week)}，共 ${state.weeks} 周。`
    : `填写 1 到 ${state.weeks} 之间的周次。`;
}

function openCalibration(date = new Date(), suggestedWeek = null) {
  calibrationDate = date;
  const guess = S.weekOf(state, calibrationDate);
  $("actual-week").max = state.weeks;
  $("actual-week").value = suggestedWeek ?? (state.termConfirmed && guess >= 1 && guess <= state.weeks ? guess : "");
  $("week-calibration-date").textContent = longDate(calibrationDate);
  renderCalibrationStart();
  $("week-calibration-dialog").showModal();
}

function appendPeriodSetting(number) {
  const slot = node("div", "period-setting");
  slot.dataset.period = number;
  const start = node("input");
  const end = node("input");
  start.type = end.type = "time";
  start.setAttribute("aria-label", `第 ${number} 节开始时间`);
  end.setAttribute("aria-label", `第 ${number} 节结束时间`);
  start.value = state.periodTimes[number] || "";
  end.value = state.periodEnds[number] || "";
  const startLabel = node("label", "", "开始");
  const endLabel = node("label", "", "结束");
  startLabel.append(start);
  endLabel.append(end);
  slot.append(node("strong", "", `第 ${number} 节`), startLabel, endLabel);
  $("period-settings-fields").append(slot);
  $("add-period-setting").hidden = number >= S.maxPeriod;
}

function openPeriodSettings() {
  const latest = Math.max(12, ...[...Object.keys(state.periodTimes), ...Object.keys(state.periodEnds)].map(S.periodNumber));
  $("period-settings-fields").replaceChildren();
  for (let period = 1; period <= latest; period++) appendPeriodSetting(period);
  $("period-settings-error").hidden = true;
  $("period-settings-dialog").showModal();
}

function openException() {
  const item = state.exceptions[S.dateKey(selected)];
  $("exception-date").textContent = longDate(selected);
  $("exception-type").value = item?.type ?? "skip";
  $("exception-name").value = item?.name ?? "";
  $("exception-room").value = S.cleanRoom(item?.room);
  $("exception-time").value = item?.time ?? S.occurrences(state, selected)[0]?.time ?? "08:00";
  $("clear-exception").hidden = !item;
  changeExceptionType();
  $("exception-dialog").showModal();
}

function changeExceptionType() {
  const change = $("exception-type").value === "change";
  $("exception-fields").hidden = !change;
  $("exception-time").required = change;
}

async function setLead(value) {
  if (!S.isValidLead(value)) {
    $("lead").value = state.lead;
    notify("请输入 0 到 720 分钟之间的整数");
    return;
  }
  if (value !== state.lead && await write({ ...state, lead: value })) notify("提前时间已更新");
  all("#lead-presets button").forEach((button) => button.setAttribute("aria-pressed", Number(button.dataset.min) === state.lead));
  $("lead").value = state.lead;
}

function refresh() {
  const now = new Date();
  $("today").textContent = longDate(now);
  if (page === "home") renderHome(now);
  if (page === "schedule") renderClassDestination(now);
  if (page === "activities") renderActivities(now);
  if (page === "settings") {
    renderRingtoneLabel();
    updateTest();
    renderGuardStatus();
  }
}

window.alarmResume = refresh;
window.alarmBack = () => {
  const dialog = document.querySelector("#atoll-dialog[open]") || document.querySelector("dialog[open]");
  if (dialog) dialog.close();
  else if (page !== "home") changePage("home");
  else if (android) android.minimize();
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
window.addEventListener("focus", refresh);
setInterval(refresh, 15000);

all("nav button").forEach((button) => button.addEventListener("click", () => changePage(button.dataset.page)));
all("[data-close]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
$("open-schedule").addEventListener("click", () => changePage("schedule"));
$("clock-backup-open").addEventListener("click", () => {
  renderClockBackup(new Date());
  $("clock-backup-dialog").showModal();
});
$("clock-show").addEventListener("click", async () => {
  if (await nativeChange(5).catch(() => false)) return;
  $("clock-backup-error").textContent = "无法打开时钟，请从手机桌面打开时钟应用。";
  $("clock-backup-error").hidden = false;
});
$("clock-backup-set").addEventListener("click", async () => {
  const now = new Date();
  const next = nextAlarm(now);
  if (!clockBackup || clockBackup.stamp !== next?.stamp || !S.isNextClockOccurrence(clockBackup.alarm, now)) {
    renderClockBackup(now);
    $("clock-backup-error").textContent = "下一次闹钟时间已更新，请重新核对。";
    $("clock-backup-error").hidden = false;
    return;
  }
  const button = $("clock-backup-set");
  button.disabled = true;
  const opened = await nativeChange(4, clockBackup.stamp).catch(() => false);
  button.disabled = false;
  if (opened) {
    $("clock-backup-dialog").close();
    return;
  }
  $("clock-backup-error").textContent = "无法提交给系统时钟，请在时钟应用里手动设置。";
  $("clock-backup-error").hidden = false;
});
$("alarm-toggle").addEventListener("change", async (event) => {
  event.target.disabled = true;
  await write({ ...state, enabled: event.target.checked });
  event.target.disabled = false;
  renderHome();
});
$("notice-action").addEventListener("click", async (event) => {
  const permission = Number(event.target.dataset.permission);
  if (permission) android.permission(permission);
  else if (await write()) renderHome();
});
$("add-course").addEventListener("click", () => openCourse());
$("add-activity").addEventListener("click", () => openActivity());
$("activity-permission").addEventListener("click", () => android?.permission(Number($("activity-permission").dataset.permission)));
$("activity-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const item = {
    id: activityId ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: S.cleanName($("activity-name").value),
    room: S.cleanRoom($("activity-room").value),
    date: $("activity-date").value,
    time: $("activity-time").value,
    lead: Number($("activity-lead").value),
    enabled: $("activity-enabled").checked
  };
  const reminder = S.activityReminder(item);
  const error = $("activity-error");
  error.hidden = true;
  if (!item.name || $("activity-lead").value === "" || !S.isValidLead(item.lead) || (item.enabled && !(reminder > new Date()))) {
    error.textContent = "请填写活动名称和提前分钟数。开启提醒时，请选一个尚未到达的提醒时间。";
    error.hidden = false;
    return;
  }
  const activities = state.activities.filter((old) => old.id !== item.id).concat(item);
  if (!await write({ ...state, activities })) return;
  $("activity-dialog").close();
  renderActivities();
  notify("活动已保存");
});
$("remove-activity").addEventListener("click", async () => {
  if (!await write({ ...state, activities: state.activities.filter((item) => item.id !== activityId) })) return;
  $("activity-dialog").close();
  renderActivities();
  notify("活动已删除");
});
$("add-exception").addEventListener("click", openException);
$("previous-week").addEventListener("click", () => { selected = S.plusDays(selected, -7); renderSchedule(); });
$("next-week").addEventListener("click", () => { selected = S.plusDays(selected, 7); renderSchedule(); });
$("current-week").addEventListener("click", () => { selected = S.fromKey(S.dateKey(new Date())); renderSchedule(); });
$("sync-week").addEventListener("click", openWeekSync);
$("sync-week-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const week = S.weekOf(state, weekActionDate);
  const end = Number($("sync-week-end").value);
  if (!S.isTermWeek(state, end) || end <= week) return;
  const { courses, count } = S.syncWeek(state, week, end, newCourseId);
  if (!count) {
    $("sync-week-status").textContent = "所选后续周没有可新增的课程。";
    $("sync-week-status").hidden = false;
    return;
  }
  if (!await write({ ...state, courses })) return;
  $("sync-week-dialog").close();
  renderSchedule();
  notify(`已复制 ${count} 条课程安排到第 ${week + 1}–${end} 周`);
});
$("stop-week-sync").addEventListener("click", async () => {
  const week = S.weekOf(state, weekActionDate);
  if (!await write({ ...state, courses: S.stopWeekSync(state, week) })) return;
  $("sync-week-dialog").close();
  renderSchedule();
  notify(`已结束第 ${week} 周课程的后续重复`);
});
$("clear-week").addEventListener("click", () => {
  weekActionDate = S.monday(selected);
  $("clear-week-source").textContent = weekActionLabel(weekActionDate);
  $("clear-week-dialog").showModal();
});
$("clear-week-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!await write(S.clearWeek(state, weekActionDate, newCourseId))) return;
  $("clear-week-dialog").close();
  renderSchedule();
  notify("已清空所选周课表");
});
$("course-period").addEventListener("change", updateCoursePeriod);
$("course-start-period").addEventListener("input", showCoursePeriodRange);
$("course-time").addEventListener("input", showCoursePeriodRange);
$("course-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = S.cleanName($("course-name").value);
  const day = Number($("course-day").value);
  const period = S.courseStartNumber($("course-period").value);
  const startPeriod = period || S.courseStartNumber($("course-start-period").value);
  const room = S.cleanRoom($("course-room").value);
  const time = $("course-time").value;
  const first = Number($("course-first").value);
  const last = Number($("course-last").value);
  if (!name || !S.isValidTime(time) || first > last) {
    $("course-error").textContent = "请填写课程名称和时间，结束周应大于或等于起始周。";
    $("course-error").hidden = false;
    return;
  }
  const id = editId ?? newCourseId();
  const previous = state.courses.find((item) => item.id === editId);
  const course = {
    ...previous,
    id, name, day, time, first, last, repeat: $("course-repeat").value,
    ...(period ? { period } : startPeriod ? { startPeriod } : {}),
    ...(room ? { room } : {})
  };
  if (!period) delete course.period;
  if (period || !startPeriod) delete course.startPeriod;
  if (!room) delete course.room;
  const courses = state.courses.filter((item) => item.id !== id).concat(course);
  if (!await write({ ...state, courses })) return;
  selected = S.plusDays(S.monday(selected), day);
  $("course-dialog").close();
  renderSchedule();
  notify("课程已保存");
});
$("remove-course").addEventListener("click", async () => {
  if (!await write({ ...state, courses: state.courses.filter((course) => course.id !== editId) })) return;
  $("course-dialog").close();
  renderSchedule();
  notify("课程已删除");
});
$("exception-type").addEventListener("change", changeExceptionType);
$("exception-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const type = $("exception-type").value;
  const room = S.cleanRoom($("exception-room").value);
  const item = type === "skip" ? { type } : { type, name: S.cleanName($("exception-name").value) || "临时课程", time: $("exception-time").value, ...(room ? { room } : {}) };
  if (type === "change" && !S.isValidTime(item.time)) return;
  if (!await write({ ...state, exceptions: { ...state.exceptions, [S.dateKey(selected)]: item } })) return;
  $("exception-dialog").close();
  renderSchedule();
  notify("当天安排已更新");
});
$("clear-exception").addEventListener("click", async () => {
  const exceptions = { ...state.exceptions };
  delete exceptions[S.dateKey(selected)];
  if (!await write({ ...state, exceptions })) return;
  $("exception-dialog").close();
  renderSchedule();
  notify("已恢复原课表");
});
$("open-app-settings").addEventListener("click", () => android.permission(6));
$("guard-enabled").addEventListener("change", async (event) => {
  const toggle = event.target;
  toggle.disabled = true;
  const saved = await write({ ...state, guard: toggle.checked });
  toggle.checked = Boolean(state.guard);
  toggle.disabled = false;
  renderGuardStatus();
  if (saved) notify(state.guard ? "已开启后台守护" : "已关闭后台守护");
});
$("no-morning-enabled").addEventListener("change", async (event) => {
  const toggle = event.target;
  toggle.disabled = true;
  const saved = await write({ ...state, noMorning: toggle.checked });
  toggle.checked = Boolean(state.noMorning);
  toggle.disabled = false;
  if (saved) notify(state.noMorning ? `无早课闹钟已开启 · ${S.noMorningTime(state)}` : "无早课闹钟已关闭");
});

function bindTimeSetting(formId, inputId, key, label) {
  $(formId).addEventListener("submit", async (event) => {
    event.preventDefault();
    const time = $(inputId).value;
    if (!S.isValidTime(time)) {
      notify("请选择有效时间");
      return;
    }
    if (await write({ ...state, [key]: time })) notify(`${label}已保存 · ${time}`);
  });
}

bindTimeSetting("guard-card", "guard-time", "guardTime", "每日检查时间");
bindTimeSetting("no-morning-settings", "no-morning-time", "noMorningTime", "无早课响铃时间");

$("study-settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const enabled = $("study-enabled").checked;
  const time = $("study-start").value;
  const minutes = $("study-lead").value;
  const lead = Number(minutes);
  const error = $("study-error");
  error.hidden = true;
  if ((enabled || time) && !S.isValidTime(time)) {
    error.textContent = "请填写早自习开始时间。";
    error.hidden = false;
    return;
  }
  if (!minutes || !S.isValidLead(lead)) {
    error.textContent = "提前分钟数请填写 0 到 720 的整数。";
    error.hidden = false;
    return;
  }
  if (!await write({ ...state, study: { enabled, time, lead } })) return;
  renderStudySettings();
  notify(enabled ? "早自习闹钟已开启" : "早自习闹钟已关闭");
});

$("lead").addEventListener("change", (event) => setLead(event.target.value === "" ? NaN : Number(event.target.value)));
all("#lead-presets button").forEach((button) => button.addEventListener("click", () => setLead(Number(button.dataset.min))));
$("save-term").addEventListener("click", async () => {
  const start = $("term-start").value;
  const weeks = Number($("term-weeks").value);
  if (!S.isValidDay(start) || S.weekday(S.fromKey(start)) !== 0 || !Number.isInteger(weeks) || weeks < 1 || weeks > 52) {
    notify("请选择第 1 周周一，并填写 1 到 52 周");
    return;
  }
  if (await write({ ...state, start, weeks, termConfirmed: true })) notify("学期日期已保存");
});
["calibrate-week", "settings-calibrate-week", "import-calibrate-week"].forEach((id) => $(id).addEventListener("click", () => openCalibration()));
$("actual-week").addEventListener("input", renderCalibrationStart);
$("week-calibration-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const week = Number($("actual-week").value);
  if (!Number.isInteger(week) || week < 1 || week > state.weeks) return;
  if (!await write({ ...state, start: S.termStartFor(calibrationDate, week), termConfirmed: true })) return;
  $("week-calibration-dialog").close();
  if (page === "settings") renderSettings();
  if (page === "schedule") renderSchedule();
  $("import-term-status").hidden = true;
  notify(`已按第 ${week} 周重新计算课表和闹钟`);
});

$("open-period-settings").addEventListener("click", openPeriodSettings);
$("add-period-setting").addEventListener("click", () => {
  const next = $("period-settings-fields").childElementCount + 1;
  if (next <= S.maxPeriod) appendPeriodSetting(next);
});
$("period-settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const times = {};
  const ends = {};
  const linked = new Set(state.courses.map((course) => course.period));
  const error = $("period-settings-error");
  error.hidden = true;
  for (const slot of $("period-settings-fields").children) {
    const period = Number(slot.dataset.period);
    const [start, end] = Array.from(slot.querySelectorAll("input"), (input) => input.value);
    if ((!start && linked.has(period)) || (start && end && end <= start)) {
      error.textContent = `请检查第 ${period} 节，结束时间应晚于开始时间，关联课程需保留开始时间。`;
      error.hidden = false;
      error.scrollIntoView({ block: "nearest" });
      return;
    }
    if (start) times[period] = start;
    if (end) ends[period] = end;
  }
  if (!await write(S.withPeriodTimes(state, times, ends))) return;
  $("period-settings-dialog").close();
  renderSettings();
  notify("节次时间已保存，关联课程的闹钟已重新计算");
});

$("open-ringtone-picker").addEventListener("click", async () => {
  if (!(await nativeChange(6).catch(() => false))) notify("手机没有可用的闹钟铃声选择器");
});
all("#system-actions button").forEach((button) => button.addEventListener("click", () => android.permission(Number(button.dataset.permission))));
$("test-alarm").addEventListener("click", async () => {
  if (!(android.permissions() & 1)) {
    android.permission(1);
    return;
  }
  if (!(await nativeChange(2))) {
    notify("试响未设置，请检查准时响铃权限");
    return;
  }
  testUntil = Date.now() + 10000;
  updateTest();
  setTimeout(updateTest, 10100);
  notify("10 秒后试响，可以先锁屏");
});
$("cancel-test").addEventListener("click", async () => {
  if (!(await nativeChange(3))) {
    notify("取消失败，请再试一次");
    return;
  }
  testUntil = 0;
  updateTest();
  notify("已取消试响");
});
refresh();

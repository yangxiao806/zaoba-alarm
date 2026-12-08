"use strict";

const V = window.TimetableImport;
const visionModels = [
  { provider: "智谱", description: "免费视觉模型，沿用已有的智谱 Key。", key: "使用智谱开放平台的「标准模型 API」Key。" },
  { provider: "智谱", description: "原版免费视觉模型。", key: "使用智谱开放平台的「标准模型 API」Key。" },
  { provider: "硅基流动", description: "另一家平台的免费视觉模型。", key: "使用硅基流动中国站的 API Key。" },
  { provider: "DeepSeek", description: "DeepSeek 官方 API 按用量计费。", key: "使用 DeepSeek 开放平台的 API Key。", paid: true }
];
let screenshotReady = false;
let recognition = null;
let recognitionBusy = false;
let visionRequest = 0;
let visionTimeout;
let fieldsByRow = [];
let importWeekChanged = false;
let importViewDate;

function scanError(message = "") {
  $("scan-error").textContent = message;
  $("scan-error").hidden = !message;
  if (message) $("scan-error").scrollIntoView({ block: "nearest" });
}

function selectedVisionModel() {
  return visionModels[android?.visionModel() ?? 0] || visionModels[0];
}

function renderScanInput() {
  const option = android?.visionModel() ?? 0;
  const model = visionModels[option] || visionModels[0];
  const ready = Boolean(android?.hasVisionKey());
  $("vision-model").value = String(option);
  $("vision-model").disabled = recognitionBusy;
  $("model-description").textContent = model.description;
  $("model-description").setAttribute("data-paid", String(Boolean(model.paid)));
  $("key-title").textContent = model.provider + " API Key";
  $("key-description").textContent = model.key;
  $("key-status").textContent = ready ? "已保存" : "未设置";
  $("key-value").placeholder = ready ? "需要更换时重新粘贴" : "粘贴你的 API Key";
  $("clear-key").hidden = !ready;
  $("recognize-screenshot").disabled = !screenshotReady || recognitionBusy;
  $("choose-screenshot").disabled = recognitionBusy || !android;
  const action = model.paid ? "识别课表（按量计费）" : "识别课表";
  $("recognize-screenshot").textContent = recognitionBusy ? "正在识别…" : action;
  $("screenshot-label").textContent = screenshotReady ? "已选中一张截图" : "尚未选择截图";
  $("scan-destination").textContent = "点击识别后，所选截图会发送给" + model.provider + "处理。";
}

function showScanner() {
  recognition = null;
  scanError();
  $("scan-review").hidden = true;
  $("scan-input").hidden = false;
  $("import-subtitle").textContent = "从相册选择一张课表截图。";
  $("vision-key").open = !android?.hasVisionKey();
  $("import-dialog").scrollTop = 0;
  renderScanInput();
}

function changeVisionKey(clear = false) {
  const field = $("key-value");
  const value = clear ? "" : field.value.trim();
  if (!clear && !value) {
    scanError("请先粘贴" + selectedVisionModel().provider + "的 API Key。");
    return;
  }
  if (!android.saveVisionKey(value)) {
    scanError("Key 格式有误或保存失败，请重新检查。");
    return;
  }
  field.value = "";
  scanError();
  renderScanInput();
  if (!clear) $("vision-key").open = false;
  notify(clear ? "已清除 API Key" : "API Key 已保存");
}

function reviewField(title, input) {
  const label = node("label", "", title);
  label.append(input);
  return label;
}

function clockField(value) {
  const input = node("input");
  input.type = "time";
  input.value = value;
  return input;
}

function buildReviewRow(row, index) {
  const card = node("article", "review-entry");
  const bar = node("div", "review-row-head");
  const checked = node("input");
  checked.type = "checkbox";
  checked.checked = row.included;
  checked.setAttribute("aria-label", "导入第 " + (index + 1) + " 条课程");
  const toggle = node("button");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  const info = node("span");
  const name = node("strong");
  const summary = node("small");
  info.append(name, summary);
  toggle.append(info, node("span", "row-chevron", "›"));
  const fields = node("div", "review-fields");
  fields.hidden = true;
  const course = node("input");
  course.value = row.name;
  course.maxLength = 50;
  const room = node("input");
  room.value = row.room;
  room.maxLength = 80;
  room.placeholder = "例如 教学楼A-201";
  const weekdays = node("select");
  ["请选择", ...S.weekdays].forEach((label, index) => {
    const option = node("option", "", label);
    option.value = index === 0 ? "" : String(index - 1);
    weekdays.append(option);
  });
  weekdays.value = row.day;
  const period = node("input");
  period.type = "number";
  period.min = "1";
  period.max = String(S.maxCourseStart);
  period.inputMode = "numeric";
  period.value = row.period;
  const time = clockField(row.time);
  time.disabled = row.followPeriod;
  const follow = node("input");
  follow.type = "checkbox";
  follow.checked = row.followPeriod;
  const followLabel = node("label", "follow-period");
  followLabel.append(follow, node("span", "", "使用节次时间表"));
  follow.addEventListener("change", () => {
    row.followPeriod = follow.checked;
    time.disabled = follow.checked;
    renderPeriods();
    refreshReview();
  });
  const placement = node("div", "two-fields");
  placement.append(reviewField("星期", weekdays), reviewField("上课时间", time));
  fields.append(reviewField("课程名", course), reviewField("教室或场地", room), placement, reviewField("第一个课时", period), followLabel);
  toggle.addEventListener("click", () => {
    fields.hidden = !fields.hidden;
    toggle.setAttribute("aria-expanded", String(!fields.hidden));
  });
  checked.addEventListener("change", () => {
    row.included = checked.checked;
    refreshReview();
  });
  for (const [input, id] of [[course, "name"], [room, "room"], [weekdays, "day"], [period, "period"], [time, "time"]]) {
    input.addEventListener("change", () => {
      row[id] = input.value;
      if (id === "period") renderPeriods();
      refreshReview();
    });
  }
  bar.append(checked, toggle);
  card.append(bar, fields);
  fieldsByRow[index] = { card, name, summary, fields, toggle };
  return card;
}

function renderPeriods() {
  const periods = new Set();
  for (const row of recognition.rows) {
    const period = S.periodNumber(row.period);
    if (row.followPeriod && period && !state.periodTimes?.[period] && (!row.time || !recognition.times[period])) {
      periods.add(period);
    }
  }
  const output = $("period-fields");
  output.replaceChildren();
  $("period-mapping").hidden = !periods.size;
  for (const period of [...periods].sort((a, b) => a - b)) {
    const input = clockField(recognition.times[period] || "");
    const label = reviewField(`第 ${period} 节` + (recognition.conflicts.has(period) ? " · 请确认" : ""), input);
    label.classList.toggle("conflict", recognition.conflicts.has(period));
    input.addEventListener("change", () => {
      recognition.times[period] = V.clock(input.value);
      recognition.conflicts.delete(period);
      label.classList.remove("conflict");
      label.firstChild.textContent = `第 ${period} 节`;
      refreshReview();
    });
    output.append(label);
  }
}

function importWeek() {
  const week = Number($("import-week").value);
  return S.isTermWeek(state, week) ? week : null;
}

function defaultImportWeek() {
  const week = S.weekOf(state, importViewDate);
  $("import-week").max = state.weeks;
  $("import-week").value = recognition.week ?? (S.isTermWeek(state, week) ? week : "");
}

function refreshReview() {
  const week = importWeek();
  $("week-default").textContent = recognition.rows.length
    ? week ? `课程仅导入第 ${week} 周（${S.dateKey(S.weekStart(state, week))} 起）。` : "请选择学期内的导入周。"
    : "";
  let count = 0;
  let todo = 0;
  recognition.rows.forEach((row, index) => {
    const { card, name, summary } = fieldsByRow[index];
    const converted = V.convert(row, recognition.times, week);
    if (row.included) {
      count++;
      if (converted.error) todo++;
    }
    card.setAttribute("aria-invalid", String(row.included && Boolean(converted.error)));
    name.textContent = row.name || "课程名待补充";
    const time = V.timeFor(row, recognition.times);
    const slot = S.periodLabel({ startPeriod: row.period });
    const heading = [S.weekdays[row.day] || "星期待确认", slot, time || "时间待确认", S.cleanRoom(row.room)].filter(Boolean);
    if (row.followPeriod && row.time && time && row.time !== time) heading.push(`截图 ${row.time}`);
    if (converted.error) heading.push(converted.error);
    summary.textContent = heading.join(" · ");
  });
  const activities = recognition.activities.filter((item) => item.included).length;
  $("review-count").textContent = `已选 ${count} 条课程` + (activities ? `、${activities} 个课外项目` : "") + (todo ? ` · ${todo} 条待补全` : "");
  $("commit-import").disabled = (count > 0 && week === null) || (!count && !activities);
}

function reviewActivity(item) {
  const row = node("label", "review-entry review-row-head");
  const checkbox = node("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.included;
  checkbox.addEventListener("change", () => {
    item.included = checkbox.checked;
    refreshReview();
  });
  const text = node("span");
  text.append(node("strong", "", item.name), node("small", "", [item.date, item.time, item.room].filter(Boolean).join(" · ") || "时间和地点待补充"));
  row.append(checkbox, text);
  return row;
}

function showReview(draft, fromDemo = false) {
  recognition = draft;
  fieldsByRow = [];
  $("scan-input").hidden = true;
  $("scan-review").hidden = false;
  $("import-subtitle").textContent = fromDemo ? "这是虚构课表，可核对后导入。" : "核对课程、教室和活动后导入。";
  $("review-title").textContent = `识别到 ${draft.rows.length} 条课程` + (draft.activities.length ? `、${draft.activities.length} 个课外项目` : "");
  $("import-term-status").hidden = state.termConfirmed;
  $("import-week-field").hidden = !draft.rows.length;
  importWeekChanged = false;
  defaultImportWeek();
  const cards = draft.rows.map(buildReviewRow);
  $("review-rows").replaceChildren(...cards);
  $("review-activity-section").hidden = !draft.activities.length;
  $("review-activities").replaceChildren(...draft.activities.map(reviewActivity));
  renderPeriods();
  refreshReview();
  $("import-dialog").scrollTop = 0;
}

async function commitImport() {
  const week = importWeek();
  if (week === null && recognition.rows.some((row) => row.included)) return;
  const courses = [...state.courses];
  const activities = [...state.activities];
  const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let added = 0;
  let updated = 0;
  let duplicates = 0;
  for (const [index, row] of recognition.rows.entries()) {
    if (!row.included) continue;
    const converted = V.convert(row, recognition.times, week);
    if (converted.error) {
      const { card, fields, toggle } = fieldsByRow[index];
      fields.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      card.scrollIntoView({ block: "center" });
      $("review-count").textContent = `第 ${index + 1} 条${converted.error}，可补全或取消勾选`;
      return;
    }
    for (const course of converted.courses) {
      const result = V.mergeCourse(courses, course, newId);
      if (result === "added") added++;
      else if (result === "updated") updated++;
      else duplicates++;
    }
  }
  let savedActivities = 0;
  for (const item of recognition.activities) {
    if (item.included && V.mergeActivity(activities, item, newId)) savedActivities++;
  }
  if (!added && !updated && !savedActivities) {
    $("review-count").textContent = recognition.activities.some((item) => item.included) ? "所选课程和活动已保存" : "所选课程已经在课表里";
    return;
  }
  $("commit-import").disabled = true;
  const periodTimes = { ...state.periodTimes };
  for (const row of recognition.rows) {
    const period = Number(row.period);
    if (row.included && row.followPeriod && recognition.times[period]) periodTimes[period] = recognition.times[period];
  }
  const saved = await write({ ...state, periodTimes, courses, activities });
  if (!saved) {
    $("commit-import").disabled = false;
    return;
  }
  $("import-dialog").close();
  if (added || updated) showImportedWeek(week);
  renderSchedule();
  notify([added ? `已添加 ${added} 条课程` : "", updated ? `已更新 ${updated} 条课程` : "", savedActivities ? `已保存 ${savedActivities} 个课外项目` : "", duplicates ? `跳过 ${duplicates} 条重复安排` : ""].filter(Boolean).join("，"));
}

window.coursePhotoChanged = (success) => {
  if (!success) {
    scanError("手机没有可用的相册选择器。");
    return;
  }
  if (!$("import-dialog").open) return;
  screenshotReady = true;
  scanError();
  renderScanInput();
};

window.coursePortalMissing = () => scanError("未找到浏览器，请在相应平台的控制台创建 API Key。");

window.courseVisionResult = (request, success, result) => {
  if (request !== visionRequest || !$("import-dialog").open) return;
  clearTimeout(visionTimeout);
  recognitionBusy = false;
  renderScanInput();
  if (!success) {
    scanError(result);
    return;
  }
  try {
    const draft = V.parse(result, state.periodTimes);
    if (!draft.rows.length && !draft.activities.length) {
      scanError("没有识别到课程或活动，请换一张清晰、完整的课表截图。");
      return;
    }
    showReview(draft);
  } catch (error) {
    scanError(error.message);
  }
};

$("open-import").addEventListener("click", () => {
  if (!android) {
    notify("请在安卓版早八闹钟中使用截图导入");
    return;
  }
  importViewDate = selected;
  $("import-dialog").showModal();
  showScanner();
});
$("import-dialog").addEventListener("close", () => {
  clearTimeout(visionTimeout);
  visionRequest++;
  recognitionBusy = false;
  screenshotReady = false;
  $("key-value").value = "";
  android?.forgetScreenshot();
});
$("vision-model").addEventListener("change", (event) => {
  android.selectVisionModel(Number(event.target.value));
  $("key-value").value = "";
  $("vision-key").open = !android.hasVisionKey();
  scanError();
  renderScanInput();
});
$("choose-screenshot").addEventListener("click", () => android.pickScreenshot());
$("open-key-portal").addEventListener("click", () => android.openVisionPortal());
$("save-key").addEventListener("click", () => changeVisionKey());
$("clear-key").addEventListener("click", () => changeVisionKey(true));
$("rescan-screenshot").addEventListener("click", showScanner);
$("load-demo-week").addEventListener("click", () => showReview(V.readDemo(state.periodTimes), true));
$("commit-import").addEventListener("click", commitImport);
$("import-week").addEventListener("input", () => {
  importWeekChanged = true;
  refreshReview();
});
$("week-calibration-dialog").addEventListener("close", () => {
  if (!$("import-dialog").open || !recognition) return;
  if (!importWeekChanged) defaultImportWeek();
  refreshReview();
});
$("recognize-screenshot").addEventListener("click", () => {
  if (!android.hasVisionKey()) {
    $("vision-key").open = true;
    scanError("先保存" + selectedVisionModel().provider + "的 API Key，再识别截图。");
    return;
  }
  scanError();
  recognitionBusy = true;
  renderScanInput();
  const request = ++visionRequest;
  if (!android.recognize(request)) {
    window.courseVisionResult(request, false, "无法开始识别，请重新选择截图。");
    return;
  }
  visionTimeout = setTimeout(() => {
    window.courseVisionResult(request, false, "等待时间较长，请检查网络后重试。");
    visionRequest++;
  }, 120000);
});

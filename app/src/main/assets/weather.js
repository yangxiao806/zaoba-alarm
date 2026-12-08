(() => {
  const api = window.AlarmApp;
  if (!api || !api.weatherState) return;
  const el = (id) => document.getElementById(id);
  const dialog = el("weather-dialog");
  const form = el("weather-search");
  const query = el("weather-query");
  const choices = el("weather-choices");
  const message = el("weather-message");
  const more = el("weather-more");
  let results = [];
  let searchId = 0;
  let refreshId = 0;
  let busy = false;
  let lastAttempt = 0;

  function read() {
    try { return JSON.parse(api.weatherState()); } catch { return {}; }
  }

  function render() {
    const s = read();
    el("open-weather").hidden = false;
    el("weather-card-title").textContent = s.city ? "今日天气 · " + s.city : "今日天气";
    el("weather-card-summary").textContent = s.needsCity ? "点此重新选择天气城市" : s.range ? s.sky + "　" + s.range
      : (s.city ? "今日预报暂不可用，点此查看" : "选择城市，响铃时也能看到天气");
    el("weather-city-label").textContent = s.city || "选择学校所在的城市";
    el("weather-reading").hidden = !s.range;
    el("weather-controls").hidden = !s.city || Boolean(s.needsCity);
    el("weather-now").textContent = s.current ? [s.current, s.currentSky].filter(Boolean).join("　") : (s.sky || "");
    el("weather-today").textContent = s.range ? "今日 " + s.range + (s.current ? " · " + s.sky : "") : "";
    el("weather-updated-at").textContent = s.updated ? s.updated + " 更新 · 当地时间" : "";
    el("weather-refresh").disabled = busy;
    return s;
  }

  function update(force) {
    const s = render();
    if (!s.city || s.needsCity || busy) return;
    busy = true;
    lastAttempt = Date.now();
    el("weather-refresh").disabled = true;
    if (form.hidden) message.textContent = "正在更新天气…";
    api.updateWeather(++refreshId, force);
  }

  window.weatherUpdated = (id, ok) => {
    if (id !== refreshId) return;
    busy = false;
    const s = render();
    if (!form.hidden) return;
    message.textContent = ok && s.range ? "" : (s.range
      ? "暂时连不上天气服务，显示上次保存的今日预报。" : "暂时取不到今日预报，请联网后刷新。");
  };

  function clean(text) {
    return text.normalize("NFKC").toLowerCase().replace(/[\s,，·、/\-]+/g, "");
  }

  function short(text) {
    return clean(text).replace(/(?:特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|自治州|自治县|地区|新区|[省市区县])(?=.)|(?:特别行政区|自治区|自治州|自治县|地区|新区|[省市区县])$/g, "");
  }

  function localSearch(text) {
    const exact = clean(text);
    const simple = short(text);
    return (window.weatherCities || []).map(([name, province, city, station]) => {
      const plain = clean(name);
      const bare = short(name);
      const full = [province, city, name].filter((piece, i, pieces) => piece && pieces.indexOf(piece) === i).join("");
      let rank = 0;
      if (exact === station || exact === plain || exact === clean(full)) rank = 5;
      else if (simple === bare || simple === short(full) || simple === short(city + name)
        || simple === short(province + name)) rank = 4;
      else if (simple.length >= 2 && (plain.startsWith(simple) || short(full).startsWith(simple))) rank = 2;
      const region = [...new Set([province, city].filter((piece) => piece && piece !== name))].join(" · ");
      return { name, station, region, rank };
    }).filter((hit) => hit.rank > 0).sort((a, b) => b.rank - a.rank).slice(0, 15);
  }

  function showSearch(initial = "") {
    ++searchId;
    form.hidden = false;
    query.value = initial;
    choices.replaceChildren();
    more.hidden = true;
    results = [];
    message.textContent = "";
    query.focus();
    if (initial) submitSearch();
  }

  el("open-weather").addEventListener("click", () => {
    const s = render();
    form.hidden = Boolean(s.city) && !s.needsCity;
    message.textContent = "";
    dialog.showModal();
    if (s.needsCity) showSearch(s.city);
    else if (!s.city) showSearch();
    else if (!s.range || Date.now() - lastAttempt > 60000) update(false);
  });
  el("weather-refresh").addEventListener("click", () => update(true));
  el("weather-switch").addEventListener("click", () => showSearch());

  function showResults() {
    choices.replaceChildren();
    for (const place of results) {
      const button = document.createElement("button");
      button.type = "button";
      const name = document.createElement("strong");
      name.textContent = place.name;
      const region = document.createElement("small");
      region.textContent = place.region || "";
      button.append(name, region);
      button.addEventListener("click", () => {
        if (!api.chooseWeatherCity(place.name, place.station)) {
          message.textContent = "保存城市失败，请重试。";
          return;
        }
        ++searchId;
        ++refreshId;
        busy = false;
        form.hidden = true;
        more.hidden = true;
        choices.replaceChildren();
        update(true);
      });
      choices.append(button);
    }
  }

  function onlineSearch() {
    const text = query.value.normalize("NFKC").trim();
    const last = text.replace(/(省|市)(?=.{2})/g, "$1 ").split(/[\s，,·/]+/).filter(Boolean).pop() || text;
    const term = last.replace(/(?:市|区|县)$/, "");
    more.hidden = true;
    message.textContent = results.length ? "正在查找更多地区…" : "正在联网查找城市…";
    api.searchWeatherCities(++searchId, term.length >= 2 ? term : last);
  }

  function submitSearch() {
    ++searchId;
    const text = query.value.trim();
    results = [];
    more.hidden = true;
    if (clean(text).length < 2) {
      showResults();
      message.textContent = "请输入至少两个字，例如「杭州」或「海淀区」。";
      return;
    }
    results = localSearch(text);
    showResults();
    if (results.length) {
      more.hidden = false;
      message.textContent = "请选择所在地区。";
    } else onlineSearch();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!e.isComposing) submitSearch();
  });
  more.addEventListener("click", onlineSearch);
  query.addEventListener("input", () => {
    ++searchId;
    results = [];
    more.hidden = true;
    choices.replaceChildren();
    message.textContent = "";
  });
  window.weatherSearchResult = (id, payload) => {
    if (id !== searchId || !dialog.open || form.hidden) return;
    let reply;
    try { reply = JSON.parse(payload); } catch { /* A network failure has no payload. */ }
    const found = (reply?.results || []).filter((p) => p.name && /^[1-6]\d{8}$/.test(p.station));
    const seen = new Set(results.map((p) => p.station));
    for (const place of found) {
      if (!seen.has(place.station)) {
        results.push(place);
        seen.add(place.station);
      }
    }
    showResults();
    message.textContent = results.length ? "请选择所在地区。" : (reply
      ? "未找到这个地名，可试试所在市或区县的名称。" : "城市服务暂不可用。可先试试搜索上一级城市。");
    more.hidden = Boolean(reply);
  };
  dialog.addEventListener("close", () => { ++searchId; });

  function resume() {
    const state = render();
    if (!document.hidden && state.city && !state.needsCity && Date.now() - lastAttempt > 30 * 60000) update(false);
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("focus", resume);
  resume();
})();

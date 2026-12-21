let esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
let highlight = (v) => esc(JSON.stringify(v, null, 2));
let hasFio = (v) => JSON.stringify(v ?? {}).includes('"fio"');
let renderInspector, renderSamples, sampleDrawer, visibleRows;
let renderRequests, reqRu, reqChip, renderReveal, renderAudit;
let renderStand, runAcceptance, runCycle, buildMatrix;
let makeLocalTransport, makeHttpTransport;
let ctx = null;

const PASSWORD = "demo1234";
const UI_KEY = "sdks.ui.v2";
const SEED_KEY = "sdks.seeded.v2";

const ACCOUNTS = [
  ["operator1", "operator", "Оператор", "var(--blue)"],
  ["lab1", "lab", "Лаборатория", "var(--cyan)"],
  ["officer1", "officer", "Уполномоченный", "var(--magenta)"],
  ["officer2", "officer", "Уполномоченный 2", "var(--magenta)"],
  ["approver1", "approver", "Согласующий", "var(--amber)"],
  ["auditor1", "auditor", "Аудитор", "var(--teal)"]
];

const SECTIONS = [
  ["samples", "Реестр проб", "◈", ["operator", "lab", "officer", "approver", "auditor"]],
  ["requests", "Заявки", "▤", ["officer", "approver"]],
  ["reveal", "Раскрытие", "◉", ["officer"]],
  ["audit", "Журнал", "≡", ["auditor"]],
  ["stand", "Стенд и приёмка", "⚙", ["operator", "lab", "officer", "approver", "auditor"]]
];

const ROLE_RU = { operator: "Оператор", lab: "Лаборатория", officer: "Уполномоченный", approver: "Согласующий", auditor: "Аудитор" };
const ROLE_COLOR = { operator: "var(--blue)", lab: "var(--cyan)", officer: "var(--magenta)", approver: "var(--amber)", auditor: "var(--teal)" };

const store = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  },
  json(key) {
    try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; }
  }
};

const prefs = store.json(UI_KEY) || {};

const state = {
  transport: null, mode: "local", session: null,
  samples: [], requests: [], audit: [],
  section: prefs.section || "samples",
  q: "", status: "all", result: "all", sort: "code", dir: "asc",
  auditQ: "", auditOutcome: "all",
  selected: new Set(), savedViews: prefs.savedViews || defaultViews(), activeView: null,
  inspector: [], openCalls: new Set(), callSeq: 0,
  fault: false, theme: prefs.theme || "vault", density: prefs.density || "comfort",
  matrix: null, scenarios: null, cycle: [], revealed: null, busy: false,
  drawerCode: null, paletteIndex: 0, paletteQuery: "", ready: false
};

function defaultViews() {
  return [
    { id: "v-all", name: "Все пробы", q: "", status: "all", result: "all", sort: "code", dir: "asc" },
    { id: "v-wait", name: "Ожидают приёма", q: "", status: "registered", result: "all", sort: "code", dir: "asc" },
    { id: "v-ready", name: "Утверждённые", q: "", status: "approved", result: "all", sort: "code", dir: "asc" },
    { id: "v-pos", name: "Положительные", q: "", status: "all", result: "positive", sort: "code", dir: "asc" }
  ];
}

function savePrefs() {
  store.set(UI_KEY, JSON.stringify({
    section: state.section, theme: state.theme, density: state.density, savedViews: state.savedViews
  }));
}

const $ = (id) => document.getElementById(id);
const date = (v) => (v ? new Date(v).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—");
const roleChip = (r) => `<span class="chip" style="--c:${ROLE_COLOR[r] || "var(--cyan)"}">${esc(ROLE_RU[r] || r)}</span>`;

function locked(title, icon, text, method, path) {
  return `
    <div class="vhead"><div><div class="kicker">доступ ограничен</div><h1>${esc(title)}</h1></div></div>
    <section class="card"><div class="locked">
      <div class="big">${icon}</div>
      <h2>Роль «${esc(ROLE_RU[state.session.role])}» не имеет доступа</h2>
      <p class="sub">${esc(text)}</p>
      <button class="btn seal" data-act="probe" data-method="${method}" data-path="${path}">Отправить запрос напрямую</button>
      <div class="note">Отсутствие кнопки — удобство, а не защита. Ядро отклонит запрос по роли, и отказ появится в сыром ответе справа.</div>
    </div></section>`;
}

async function api(method, path, body, opts = {}) {
  const res = await state.transport.request(method, path, body);
  if (!opts.quiet) {
    const entry = { id: ++state.callSeq, method, path, req: body, status: res.status, res, at: Date.now() };
    state.inspector.unshift(entry);
    if (state.inspector.length > 40) state.inspector.pop();
    state.openCalls.clear();
    state.openCalls.add(entry.id);
    renderInspectorPane();
  }
  if (res.status >= 400 && opts.toast !== false) {
    toast("error", res.body?.error?.code || "ERROR", refuseText(res.body?.error?.code));
  }
  return res;
}

function refuseText(code) {
  const map = {
    FORBIDDEN_ROLE: "Роль не имеет права на это действие.",
    FORBIDDEN_OWNER: "Действие доступно только заявителю.",
    SELF_APPROVAL: "Свою заявку согласовать нельзя.",
    BAD_TRANSITION: "Недопустимый переход по статусу.",
    ALREADY_USED: "Разрешение уже израсходовано.",
    SEAL_MISMATCH: "Пломба не совпала с зарегистрированной.",
    CONFLICT: "Конфликт: активная заявка уже существует.",
    NOT_FOUND: "Объект не найден.",
    VALIDATION: "Проверь обязательные поля.",
    UNAUTHORIZED: "Нет действующей сессии.",
    NETWORK: "Сервер недоступен."
  };
  return map[code] || "Действие отклонено ядром.";
}

function logSummary(title, sub, payload) {
  const entry = { id: ++state.callSeq, method: "PROBE", path: `${title} · ${sub}`, status: 200, res: { body: payload }, at: Date.now() };
  state.inspector.unshift(entry);
  state.openCalls.clear();
  state.openCalls.add(entry.id);
  renderInspectorPane();
}

async function loginAs(login, quiet) {
  const res = await api("POST", "/api/session", { login, password: PASSWORD }, { quiet, toast: !quiet });
  if (res.status === 200) {
    state.session = res.body;
    if (!quiet) {
      state.selected.clear();
      state.revealed = null;
      await refresh();
      render();
      toast("ok", "Вход выполнен", `${ROLE_RU[res.body.role]} · ${res.body.login}`);
    }
  }
  return res;
}

async function refresh() {
  const s = await api("GET", "/api/samples", undefined, { quiet: true, toast: false });
  state.samples = Array.isArray(s.body) ? s.body : [];
  const role = state.session?.role;
  if (role === "officer" || role === "approver") {
    const r = await api("GET", "/api/requests", undefined, { quiet: true, toast: false });
    state.requests = Array.isArray(r.body) ? r.body : [];
  } else {
    state.requests = [];
  }
  if (role === "auditor") {
    const a = await api("GET", "/api/audit", undefined, { quiet: true, toast: false });
    state.audit = Array.isArray(a.body) ? a.body : [];
  } else {
    state.audit = [];
  }
}

function setBusy(v) { state.busy = v; render(); }
function setCycle(v) { state.cycle = v; render(); }
function setRevealed(v) { state.revealed = v; }

function toast(kind, title, msg, action) {
  const host = $("toasts");
  if (!host) return;
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.innerHTML = `
    <span class="tico">${kind === "ok" ? "✓" : kind === "error" ? "⛔" : "ℹ"}</span>
    <div><b>${esc(title)}</b><div class="tmsg">${esc(msg)}</div>
    ${action ? `<div class="tact"><button class="mini" data-act="${action.act}">${esc(action.label)}</button></div>` : ""}</div>`;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(20px)";
    setTimeout(() => el.remove(), 260);
  }, action ? 8000 : 4200);
}

function renderInspectorPane() {
  const list = $("insp-list");
  const guard = $("fio-guard");
  if (!list || !guard || !ctx) return;
  list.innerHTML = renderInspector(ctx);
  const last = state.inspector[0];
  const hot = last ? hasFio(last.res?.body) : false;
  guard.className = hot ? "fio-guard hot" : "fio-guard";
  guard.innerHTML = hot
    ? "⚠ ФИО присутствует: однократное раскрытие заявителю"
    : "✓ Поля fio в ответе нет — данные не покинули доверенную зону";
}

function renderChrome() {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.dataset.density = state.density;
  $("mode-badge").textContent = state.mode === "http" ? "EXE · 127.0.0.1" : "HTML · без сервера";

  $("rolestrip").innerHTML = ACCOUNTS.map(([login, role, label, color]) => `
    <button class="rbtn" style="--rc:${color}" data-act="login" data-login="${login}" aria-pressed="${state.session?.login === login}">
      <span class="rdot"></span>${esc(label)}
    </button>`).join("");

  $("session").innerHTML = state.session
    ? `<span style="color:${ROLE_COLOR[state.session.role]}">●</span>${esc(state.session.login)} <button class="mini" data-act="logout">выйти</button>`
    : "нет сессии";

  $("rail").innerHTML = `<div class="rail-title">Разделы</div>` + SECTIONS.map(([id, label, icon, roles]) => {
    const allowed = roles.includes(state.session?.role);
    return `<a class="nlink" href="#/${id}" data-act="nav" data-id="${id}" aria-current="${state.section === id ? "page" : "false"}">
      <span class="nico">${icon}</span><span>${esc(label)}</span>${allowed ? "" : `<span class="nlock">403</span>`}</a>`;
  }).join("") + `<div class="rail-note">Главное в стенде — <b>псевдонимизация и разграничение доступа</b>. Справа видно то, что реально отдаёт ядро.</div>`;

  const resetAttr = state.mode === "http" ? 'disabled title="доступно в HTML-режиме"' : "";
  const dock = [
    `<div class="dgroup"><span class="dlabel">Тема</span><div class="seg">
      <button data-act="theme" data-v="vault" aria-pressed="${state.theme === "vault"}">Vault</button>
      <button data-act="theme" data-v="day" aria-pressed="${state.theme === "day"}">Lab</button></div></div>`,
    `<div class="dgroup"><span class="dlabel">Плотность</span><div class="seg">
      <button data-act="density" data-v="comfort" aria-pressed="${state.density === "comfort"}">Свободная</button>
      <button data-act="density" data-v="compact" aria-pressed="${state.density === "compact"}">Плотная</button></div></div>`,
    `<div class="dgroup"><span class="dlabel">Сбой аудита</span>
      <button class="sw" data-act="fault" aria-pressed="${state.fault}" aria-label="Инъекция сбоя записи аудита"></button></div>`,
    `<div class="dgroup"><span class="dlabel">Гонка</span>
      <button class="btn sm seal" data-act="parallel-any">Два раскрытия</button></div>`,
    `<div class="dgroup"><span class="dlabel">Приёмка</span>
      <button class="btn sm primary" data-act="run-ac" ${state.busy ? "disabled" : ""}>Прогнать AC</button></div>`,
    `<div class="dgroup"><span class="dlabel">Данные</span>
      <button class="btn sm" data-act="export-csv">CSV</button>
      <button class="btn sm ghost" data-act="reset" ${resetAttr}>Сброс</button></div>`,
    `<div class="dgroup"><span class="dlabel">Палитра</span><span class="kbd">Ctrl K</span></div>`
  ];
  $("dock").innerHTML = dock.join("");
}

function render() {
  if (!state.ready) return;
  renderChrome();
  if (!state.session) {
    $("main").innerHTML = `<section class="card"><div class="empty"><b>Выбери роль</b>Переключатель вверху входит под вымышленной учётной записью.</div></section>`;
    renderInspectorPane();
    return;
  }
  const map = { samples: renderSamples, requests: renderRequests, reveal: renderReveal, audit: renderAudit, stand: renderStand };
  $("main").innerHTML = (map[state.section] || renderSamples)(ctx);
  renderInspectorPane();
  savePrefs();
}

function openDrawer(code) {
  state.drawerCode = code;
  $("drawer").innerHTML = sampleDrawer(ctx, code);
  $("drawer").hidden = false;
  $("scrim").hidden = false;
}

function closeDrawer() {
  state.drawerCode = null;
  $("drawer").hidden = true;
  $("scrim").hidden = true;
}

function closeModal() {
  $("modal").hidden = true;
  $("modal").innerHTML = "";
}

function confirmReset() {
  $("modal").hidden = false;
  $("modal").innerHTML = `
    <div class="modal"><h3>Сбросить демо-данные?</h3>
    <p>Пробы, результаты, заявки и журнал будут удалены, затем создан новый вымышленный набор. Действие затрагивает только локальное хранилище браузера.</p>
    <div class="row"><button class="btn ghost" data-act="close-modal">Отмена</button>
    <button class="btn seal" data-act="reset-confirm">Сбросить и пересоздать</button></div></div>`;
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportCsv() {
  const rows = visibleRows(ctx);
  if (!rows.length) {
    toast("info", "Нечего выгружать", "В текущем виде нет строк.");
    return;
  }
  const cols = Object.keys(rows[0]);
  const line = (r) => cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(";");
  const csv = [cols.join(";")].concat(rows.map(line)).join("\n");
  download(`sdks-samples-${state.session.role}.csv`, "\uFEFF" + csv, "text/csv;charset=utf-8");
  toast("ok", "Экспорт готов", "Выгружены только поля, доступные роли.");
}

const COMMANDS = [
  { name: "Реестр проб", hint: "раздел", run: () => go("samples") },
  { name: "Заявки", hint: "раздел", run: () => go("requests") },
  { name: "Раскрытие ФИО", hint: "раздел", run: () => go("reveal") },
  { name: "Журнал действий", hint: "раздел", run: () => go("audit") },
  { name: "Стенд и приёмка", hint: "раздел", run: () => go("stand") },
  { name: "Прогнать критерии приёмки", hint: "действие", run: () => doRunAc() },
  { name: "Полный цикл на живой пробе", hint: "действие", run: () => doRunCycle() },
  { name: "Матрица видимости по ролям", hint: "действие", run: () => doCompareFirst() },
  { name: "Инъекция сбоя аудита", hint: "тумблер", run: () => toggleFault() },
  { name: "Экспорт реестра в CSV", hint: "действие", run: () => exportCsv() },
  { name: "Сменить тему", hint: "вид", run: () => setTheme(state.theme === "vault" ? "day" : "vault") },
  ...ACCOUNTS.map(([login, role, label]) => ({ name: `Войти как ${label}`, hint: login, run: () => loginAs(login) }))
];

function openPalette() {
  state.paletteQuery = "";
  state.paletteIndex = 0;
  $("palette").hidden = false;
  $("palette").innerHTML = `<div class="palette"><input id="pq" placeholder="Команда, раздел или роль…" autocomplete="off"><div class="plist" id="plist"></div></div>`;
  paintPalette();
  $("pq").focus();
}

function paintPalette() {
  const q = state.paletteQuery.toLowerCase();
  const list = COMMANDS.filter((c) => (c.name + c.hint).toLowerCase().includes(q));
  state.paletteIndex = Math.min(state.paletteIndex, Math.max(list.length - 1, 0));
  $("plist").innerHTML = list.length
    ? list.map((c, i) => `<div class="pitem ${i === state.paletteIndex ? "on" : ""}" data-act="pal-run" data-i="${COMMANDS.indexOf(c)}"><span>${esc(c.name)}</span><span class="pk">${esc(c.hint)}</span></div>`).join("")
    : `<div class="empty">Ничего не найдено</div>`;
}

function closePalette() {
  $("palette").hidden = true;
  $("palette").innerHTML = "";
}

function go(id) {
  state.section = id;
  location.hash = `#/${id}`;
  closeDrawer();
  render();
}

function setTheme(v) { state.theme = v; render(); }
function setDensity(v) { state.density = v; render(); }

async function toggleFault() {
  const next = !state.fault;
  const r = await api("POST", "/api/dev/fault", { audit_fail: next });
  state.fault = Boolean(r.body?.audit_fail);
  render();
  toast(state.fault ? "info" : "ok", `Сбой аудита ${state.fault ? "включён" : "выключен"}`,
    state.fault ? "Следующее раскрытие будет отменено вместе с записью аудита." : "Раскрытие снова выполняется штатно.");
}

async function doReveal(id) {
  const r = await api("POST", `/api/requests/${id}/reveal`, {});
  if (r.status === 200) {
    state.revealed = r.body;
    toast("ok", "ФИО раскрыто однократно", "Разрешение израсходовано, событие записано в журнал.");
  }
  await refresh();
  closeDrawer();
  render();
}

async function doParallel(id) {
  let target = id;
  if (!target) {
    if (state.session?.role !== "officer") await loginAs("officer1");
    target = state.requests.find((r) => r.status === "approved")?.id;
  }
  if (!target) {
    toast("info", "Нет активного разрешения", "Согласуй заявку или прогони полный цикл.");
    return;
  }
  const both = await Promise.all([
    api("POST", `/api/requests/${target}/reveal`, {}),
    api("POST", `/api/requests/${target}/reveal`, {})
  ]);
  const wins = both.filter((r) => r.status === 200).length;
  const codes = both.map((r) => (r.status === 200 ? "200 OK" : r.body.error?.code)).join(" / ");
  logSummary("Гонка раскрытия", `заявка #${target}`, both.map((r) => ({ status: r.status, body: r.body })));
  toast(wins === 1 ? "ok" : "error", `Успехов: ${wins}`, codes + (state.mode === "local" ? " · браузер сериализует запросы" : ""));
  await refresh();
  render();
}

async function doRunAc() {
  go("stand");
  toast("info", "Прогон приёмки", "Создаются отдельные проверочные пробы, существующие данные не расходуются.");
  state.scenarios = await runAcceptance(ctx);
  render();
  const failed = state.scenarios.rows.filter((r) => r.state === "fail").length;
  toast(failed ? "error" : "ok", failed ? `Есть провалы: ${failed}` : "Все автопроверки пройдены", "Подробности в таблице критериев.");
}

async function doRunCycle() {
  go("stand");
  await runCycle(ctx);
  render();
  toast("ok", "Полный цикл завершён", "Проба прошла все роли, ФИО раскрыто один раз, повтор отклонён.");
}

async function doCompare(code) {
  if (!code) {
    toast("info", "Выбери пробу", "Отметь строку в реестре и повтори.");
    return;
  }
  state.busy = true;
  render();
  state.matrix = await buildMatrix(ctx, code);
  state.busy = false;
  go("stand");
  toast("ok", "Матрица построена", "Пять ролей, один и тот же объект, разные наборы полей.");
}

function doCompareFirst() {
  const code = state.selected.size ? [...state.selected][0] : state.samples[0]?.code;
  return doCompare(code);
}

async function seedDemo() {
  const people = [
    "Иванов Тест Тестович", "Петрова Проба Тестовна", "Сидоров Стенд Стендович", "Кузнецова Демо Демовна",
    "Смирнов Фиктив Фиктивович", "Волкова Учебная Учебновна", "Морозов Синтетик Синтетикович", "Лебедева Модель Модельевна"
  ];
  const seals = ["SL-4101", "SL-4102", "SL-4103", "SL-4104", "SL-4105", "SL-4106", "SL-4107", "SL-4108"];
  const values = ["negative", "negative", "atypical", "positive", "negative", "invalid", "negative", "positive"];
  const reasons = {
    3: "Сверка результата с актом отбора",
    4: "Проверка соответствия протокола анализа",
    5: "Аудит цепочки хранения пробы",
    6: "Повторная сверка по запросу комиссии"
  };
  const codes = [];
  await loginAs("operator1", true);
  for (let i = 0; i < 8; i++) {
    const r = await api("POST", "/api/samples", { fio: people[i], seal: seals[i] }, { quiet: true, toast: false });
    codes.push(r.body.code);
  }
  await loginAs("lab1", true);
  for (let i = 1; i < 8; i++) {
    await api("POST", `/api/samples/${codes[i]}/accept`, { seal: seals[i] }, { quiet: true, toast: false });
  }
  for (let i = 2; i < 8; i++) {
    await api("POST", `/api/samples/${codes[i]}/result`, { value: values[i] }, { quiet: true, toast: false });
  }
  await loginAs("officer1", true);
  for (let i = 3; i < 8; i++) {
    await api("POST", `/api/samples/${codes[i]}/approve`, {}, { quiet: true, toast: false });
  }
  const ids = {};
  for (const i of [3, 4, 5, 6]) {
    const r = await api("POST", `/api/samples/${codes[i]}/requests`, { reason: reasons[i] }, { quiet: true, toast: false });
    ids[i] = r.body.id;
  }
  await loginAs("officer2", true);
  const r8 = await api("POST", `/api/samples/${codes[7]}/requests`, { reason: "Сверка с актом отбора пробы" }, { quiet: true, toast: false });
  ids[7] = r8.body.id;
  await loginAs("approver1", true);
  await api("POST", `/api/requests/${ids[4]}/decision`, { decision: "approve" }, { quiet: true, toast: false });
  await api("POST", `/api/requests/${ids[5]}/decision`, { decision: "approve" }, { quiet: true, toast: false });
  await api("POST", `/api/requests/${ids[6]}/decision`, { decision: "reject" }, { quiet: true, toast: false });
  await api("POST", `/api/requests/${ids[7]}/decision`, { decision: "approve" }, { quiet: true, toast: false });
  await loginAs("officer1", true);
  await api("POST", `/api/requests/${ids[5]}/reveal`, {}, { quiet: true, toast: false });
  logSummary("Демо-набор создан", "8 проб · 5 заявок · все статусы", { samples: codes, requests: ids });
}

function openRegister() {
  $("drawer").hidden = false;
  $("scrim").hidden = false;
  $("drawer").innerHTML = `
    <div class="drawer-h"><div><div class="kicker">оператор</div><h2>Регистрация пробы</h2></div>
    <div style="flex:1"></div><button class="mini" data-act="close-drawer">Закрыть ✕</button></div>
    <div class="drawer-b"><div class="form">
      <div class="field"><label>ФИО</label><input data-act="f-fio" placeholder="Вымышленное ФИО, не менее 5 символов"></div>
      <div class="field"><label>Пломба</label><input data-act="f-seal" placeholder="SL-0000, не менее 4 символов"></div>
      <button class="btn primary" data-act="register">Зарегистрировать</button>
      <div class="hint">Код назначает система. Он не равен пломбе и не является ключом доступа. ФИО сохранится отдельно и не вернётся в ответе.</div>
    </div>
    <div class="note warn">Ввод ФИО и просмотр ФИО — разные действия: оператор вносит значение, но в реестре его не видит.</div></div>`;
}

const val = (sel) => document.querySelector(sel)?.value ?? "";

document.addEventListener("click", async (e) => {
  if (!(e.target instanceof Element)) return;
  const t = e.target.closest("[data-act]");
  if (!t) return;
  const act = t.dataset.act;
  const stop = () => { e.preventDefault(); e.stopPropagation(); };

  if (act === "nav") { stop(); go(t.dataset.id); }
  else if (act === "login") { stop(); await loginAs(t.dataset.login); }
  else if (act === "logout") {
    stop();
    await api("DELETE", "/api/session", {});
    state.session = null;
    state.samples = [];
    state.requests = [];
    state.audit = [];
    render();
  }
  else if (act === "theme") { stop(); setTheme(t.dataset.v); }
  else if (act === "density") { stop(); setDensity(t.dataset.v); }
  else if (act === "fault") { stop(); await toggleFault(); }
  else if (act === "toggle-inspector") { stop(); $("inspector").classList.toggle("open"); }
  else if (act === "toggle-call") {
    stop();
    const id = Number(t.dataset.id);
    if (state.openCalls.has(id)) state.openCalls.delete(id); else state.openCalls.add(id);
    renderInspectorPane();
  }
  else if (act === "clear-insp") { stop(); state.inspector = []; state.openCalls.clear(); renderInspectorPane(); }
  else if (act === "copy-last") {
    stop();
    const last = state.inspector[0];
    if (!last) { toast("info", "Копировать нечего", "Выполни любое действие."); return; }
    try {
      await navigator.clipboard.writeText(JSON.stringify(last.res.body, null, 2));
      toast("ok", "Скопировано", "Сырой ответ в буфере обмена.");
    } catch {
      toast("error", "Буфер недоступен", "Выдели текст вручную.");
    }
  }
  else if (act === "sort") {
    stop();
    const k = t.dataset.key;
    state.dir = state.sort === k && state.dir === "asc" ? "desc" : "asc";
    state.sort = k;
    render();
  }
  else if (act === "sel") {
    stop();
    const c = t.dataset.code;
    if (state.selected.has(c)) state.selected.delete(c); else state.selected.add(c);
    render();
  }
  else if (act === "sel-all") {
    stop();
    const rows = visibleRows(ctx);
    const all = rows.length > 0 && rows.every((r) => state.selected.has(r.code));
    rows.forEach((r) => { if (all) state.selected.delete(r.code); else state.selected.add(r.code); });
    render();
  }
  else if (act === "clear-sel") { stop(); state.selected.clear(); render(); }
  else if (act === "open-sample") {
    if (e.target.closest("input")) return;
    stop();
    openDrawer(t.dataset.code);
  }
  else if (act === "close-drawer") { stop(); closeDrawer(); }
  else if (act === "open-register") { stop(); openRegister(); }
  else if (act === "register") {
    stop();
    const r = await api("POST", "/api/samples", { fio: val('[data-act="f-fio"]'), seal: val('[data-act="f-seal"]') });
    if (r.status === 200) {
      toast("ok", "Проба зарегистрирована", `Код ${r.body.code} · ФИО в ответе отсутствует`);
      closeDrawer();
      await refresh();
      render();
    }
  }
  else if (act === "accept") {
    stop();
    const code = t.dataset.code;
    const r = await api("POST", `/api/samples/${code}/accept`, { seal: val('[data-act="f-seal"]') });
    if (r.status === 200) {
      toast("ok", "Проба принята", "Пломба совпала, статус обновлён.");
      await refresh();
      openDrawer(code);
      render();
    }
  }
  else if (act === "result") {
    stop();
    const code = t.dataset.code;
    const r = await api("POST", `/api/samples/${code}/result`, { value: val('[data-act="f-value"]') });
    if (r.status === 200) {
      toast("ok", "Результат внесён", "Исполнитель и время зафиксированы.");
      await refresh();
      openDrawer(code);
      render();
    }
  }
  else if (act === "approve") {
    stop();
    const code = t.dataset.code;
    const r = await api("POST", `/api/samples/${code}/approve`, {});
    if (r.status === 200) {
      toast("ok", "Результат утверждён", "Утверждение не открывает ФИО — нужна заявка.");
      await refresh();
      openDrawer(code);
      render();
    }
  }
  else if (act === "create-request") {
    stop();
    const code = t.dataset.code;
    const r = await api("POST", `/api/samples/${code}/requests`, { reason: val('[data-act="f-reason"]') });
    if (r.status === 200) {
      toast("ok", "Заявка подана", "Статус «на согласовании», проба не изменилась.");
      await refresh();
      openDrawer(code);
      render();
    }
  }
  else if (act === "decide") {
    stop();
    const r = await api("POST", `/api/requests/${t.dataset.id}/decision`, { decision: t.dataset.d });
    if (r.status === 200) {
      toast("ok", "Решение принято", t.dataset.d === "approve" ? "Заявка согласована, ФИО не выдано." : "Заявка отклонена, проба не изменилась.");
      await refresh();
      render();
    }
  }
  else if (act === "reveal") { stop(); await doReveal(Number(t.dataset.id)); }
  else if (act === "parallel") { stop(); await doParallel(Number(t.dataset.id)); }
  else if (act === "parallel-any") { stop(); await doParallel(null); }
  else if (act === "probe") { stop(); await api(t.dataset.method, t.dataset.path, t.dataset.method === "GET" ? undefined : {}); }
  else if (act === "probe-pending") {
    stop();
    const p = state.requests.find((r) => r.status === "pending");
    if (p) await api("POST", `/api/requests/${p.id}/reveal`, {});
  }
  else if (act === "probe-foreign") {
    stop();
    const me = state.session.login;
    await loginAs("officer2", true);
    const list = await api("GET", "/api/requests", undefined, { quiet: true, toast: false });
    const foreign = (list.body || []).find((r) => r.status === "approved");
    await loginAs(me, true);
    if (!foreign) {
      toast("info", "Чужой согласованной заявки нет", "Прогони полный цикл или создай заявку вторым уполномоченным.");
      await refresh();
      render();
      return;
    }
    await api("POST", `/api/requests/${foreign.id}/reveal`, {});
    await refresh();
    render();
  }
  else if (act === "probe-lab") {
    stop();
    const me = state.session.login;
    const target = state.requests[0]?.id || 1;
    await loginAs("lab1", true);
    await api("POST", `/api/requests/${target}/reveal`, {});
    await loginAs(me, true);
    await refresh();
    render();
  }
  else if (act === "compare") { stop(); await doCompare([...state.selected][0]); }
  else if (act === "compare-first") { stop(); await doCompareFirst(); }
  else if (act === "matrix-json") {
    stop();
    logSummary("Матрица · сырые DTO", state.matrix.code, state.matrix.roles.map((r) => ({ role: r.role, dto: r.row })));
  }
  else if (act === "run-ac") { stop(); await doRunAc(); }
  else if (act === "run-cycle") { stop(); await doRunCycle(); }
  else if (act === "export-csv") { stop(); exportCsv(); }
  else if (act === "export-audit") {
    stop();
    download("sdks-audit.json", JSON.stringify(state.audit, null, 2), "application/json");
    toast("ok", "Журнал выгружен", "Поля ФИО в выгрузке нет.");
  }
  else if (act === "save-view") {
    stop();
    const name = `Вид ${state.savedViews.length + 1}`;
    state.savedViews.push({ id: `v${Date.now()}`, name, q: state.q, status: state.status, result: state.result, sort: state.sort, dir: state.dir });
    render();
    toast("ok", "Вид сохранён", name);
  }
  else if (act === "apply-view") {
    stop();
    const v = state.savedViews.find((x) => x.id === t.dataset.id);
    if (v) {
      state.q = v.q;
      state.status = v.status;
      state.result = v.result;
      state.sort = v.sort;
      state.dir = v.dir;
      state.activeView = v.id;
      render();
    }
  }
  else if (act === "del-view") { stop(); state.savedViews = state.savedViews.filter((x) => x.id !== t.dataset.id); render(); }
  else if (act === "reset") { stop(); confirmReset(); }
  else if (act === "close-modal") { stop(); closeModal(); }
  else if (act === "reset-confirm") {
    stop();
    closeModal();
    state.transport.reset();
    state.session = null;
    state.matrix = null;
    state.scenarios = null;
    state.cycle = [];
    state.revealed = null;
    state.selected.clear();
    await seedDemo();
    await loginAs("officer1", true);
    await refresh();
    render();
    toast("ok", "Демо-набор пересоздан", "8 проб, 5 заявок, журнал заполнен.");
  }
  else if (act === "pal-run") {
    stop();
    const c = COMMANDS[Number(t.dataset.i)];
    closePalette();
    if (c) await c.run();
  }
});

document.addEventListener("input", (e) => {
  const el = e.target;
  if (!(el instanceof Element)) return;
  if (el.id === "pq") {
    state.paletteQuery = el.value;
    state.paletteIndex = 0;
    paintPalette();
    return;
  }
  const act = el.dataset.act;
  if (act === "q" || act === "audit-q") {
    const pos = el.selectionStart;
    if (act === "q") state.q = el.value; else state.auditQ = el.value;
    render();
    const next = document.querySelector(`[data-act="${act}"]`);
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  }
});

document.addEventListener("change", (e) => {
  const el = e.target;
  if (!(el instanceof Element)) return;
  const act = el.dataset.act;
  if (act === "filter-status") { state.status = el.value; render(); }
  else if (act === "filter-result") { state.result = el.value; render(); }
  else if (act === "audit-outcome") { state.auditOutcome = el.value; render(); }
});

let dragIdx = null;
document.addEventListener("dragstart", (e) => {
  const c = e.target instanceof Element ? e.target.closest(".vchip") : null;
  if (!c) return;
  dragIdx = Number(c.dataset.idx);
  c.classList.add("drag");
  e.dataTransfer.effectAllowed = "move";
});
document.addEventListener("dragover", (e) => {
  if (e.target instanceof Element && e.target.closest(".vchip")) e.preventDefault();
});
document.addEventListener("drop", (e) => {
  const c = e.target instanceof Element ? e.target.closest(".vchip") : null;
  if (!c || dragIdx === null) return;
  e.preventDefault();
  const to = Number(c.dataset.idx);
  const [moved] = state.savedViews.splice(dragIdx, 1);
  state.savedViews.splice(to, 0, moved);
  dragIdx = null;
  render();
});
document.addEventListener("dragend", () => {
  dragIdx = null;
  document.querySelectorAll(".vchip").forEach((c) => c.classList.remove("drag"));
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (state.ready) openPalette();
    return;
  }
  if (e.key === "Escape") {
    closePalette();
    closeModal();
    closeDrawer();
    $("inspector").classList.remove("open");
    return;
  }
  if (!$("palette").hidden) {
    const items = [...document.querySelectorAll(".pitem")];
    if (e.key === "ArrowDown") {
      e.preventDefault();
      state.paletteIndex = Math.min(state.paletteIndex + 1, items.length - 1);
      paintPalette();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      state.paletteIndex = Math.max(state.paletteIndex - 1, 0);
      paintPalette();
    } else if (e.key === "Enter") {
      e.preventDefault();
      document.querySelector(".pitem.on")?.click();
    }
    return;
  }
  if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)) {
    e.preventDefault();
    const q = document.querySelector('[data-act="q"]') || document.querySelector('[data-act="audit-q"]');
    if (q) q.focus();
  }
});

$("scrim").addEventListener("click", closeDrawer);
window.addEventListener("hashchange", () => {
  const id = location.hash.replace("#/", "");
  if (SECTIONS.some((s) => s[0] === id) && id !== state.section) {
    state.section = id;
    render();
  }
});

function fatal(message) {
  $("main").innerHTML = `
    <section class="card"><div class="card-b">
      <div class="kicker">стенд не запустился</div>
      <h1 style="font-size:22px;margin-bottom:10px">Модули не загрузились</h1>
      <div class="note danger">${esc(message)}</div>
      <div class="note" style="margin-top:12px">
        Браузер запрещает ES-модули по протоколу <span class="mono">file://</span>. Запусти локальный статический сервер из корня проекта:
        <pre class="mono">cd sdks
python -m http.server 8080</pre>
        Затем открой <span class="mono">http://localhost:8080/ui/</span>. Режим одного HTML-файла собирается скриптом <span class="mono">tools/build_html.py</span> и работает без сервера.
      </div>
    </div></section>`;
}

async function loadModules() {
  const [raw, samples, requests, reveal, audit, stand, local, http] = await Promise.all([
    import("./views/rawjson.js"),
    import("./views/samples.js"),
    import("./views/requests.js"),
    import("./views/reveal.js"),
    import("./views/audit.js"),
    import("./views/stand.js"),
    import("../web/transport_local.js"),
    import("./transport_http.js")
  ]);
  esc = raw.esc;
  highlight = raw.highlight;
  hasFio = raw.hasFio;
  renderInspector = raw.render;
  renderSamples = samples.render;
  sampleDrawer = samples.drawer;
  visibleRows = samples.visibleRows;
  renderRequests = requests.render;
  reqRu = requests.reqRu;
  reqChip = requests.reqChip;
  renderReveal = reveal.render;
  renderAudit = audit.render;
  renderStand = stand.render;
  runAcceptance = stand.runAcceptance;
  runCycle = stand.runCycle;
  buildMatrix = stand.buildMatrix;
  makeLocalTransport = local.makeLocalTransport;
  makeHttpTransport = http.makeHttpTransport;
}

async function boot() {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.dataset.density = state.density;
  $("main").innerHTML = `<section class="card"><div class="empty"><b>Загрузка стенда</b>Поднимаются ядро, хранилище и вымышленный набор проб.</div></section>`;
  try {
    await loadModules();
  } catch (error) {
    fatal(String(error && error.message ? error.message : error));
    return;
  }

  ctx = {
    state, esc, highlight, date, reqRu, reqChip, roleChip,
    roleRu: (r) => ROLE_RU[r] || r,
    api, loginAs, refresh, setBusy, setCycle, setRevealed, logSummary, toast, locked
  };

  state.transport = window.SDKS_TRANSPORT === "http" ? makeHttpTransport() : makeLocalTransport();
  state.mode = state.transport.mode;
  state.ready = true;

  const hash = location.hash.replace("#/", "");
  if (SECTIONS.some((s) => s[0] === hash)) state.section = hash;
  render();

  try {
    if (state.mode === "local" && !store.get(SEED_KEY)) {
      await seedDemo();
      store.set(SEED_KEY, "1");
    }
    await loginAs("officer1", true);
    await refresh();
    render();
    if (state.mode === "local" && !store.get(`${SEED_KEY}.greeted`)) {
      toast("info", "Стенд готов", "Восемь вымышленных проб во всех статусах. Начни с раздела «Раскрытие».");
      store.set(`${SEED_KEY}.greeted`, "1");
    }
  } catch (error) {
    toast("error", "Сбой инициализации", String(error && error.message ? error.message : error));
    render();
  }
}

boot();
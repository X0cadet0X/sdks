const COLUMNS = {
  operator: [["code", "Код"], ["seal", "Пломба"], ["status", "Статус"], ["created_at", "Создана"]],
  lab: [["code", "Код"], ["seal", "Пломба"], ["status", "Статус"], ["result", "Результат"]],
  officer: [["code", "Код"], ["status", "Статус"], ["result", "Результат"], ["approved_at", "Утверждена"]],
  approver: [["code", "Код"], ["status", "Статус"]],
  auditor: [["code", "Код"], ["status", "Статус"]]
};

const SAMPLE_RU = { registered: "Зарегистрирована", accepted: "Принята", resulted: "Результат внесён", approved: "Утверждена" };
const RESULT_RU = { negative: "Отрицательный", positive: "Положительный", atypical: "Атипичный", invalid: "Недействительный" };
const SAMPLE_C = { registered: "var(--amber)", accepted: "var(--blue)", resulted: "var(--cyan)", approved: "var(--acid)" };
const RESULT_C = { negative: "var(--acid)", positive: "var(--crimson)", atypical: "var(--amber)", invalid: "var(--txt3)" };

export function sampleChip(v, esc) {
  if (!v) return '<span class="dim">—</span>';
  return '<span class="chip' + (v === "registered" ? " pulse" : "") + '" style="--c:' + SAMPLE_C[v] + '">' + esc(SAMPLE_RU[v] || v) + "</span>";
}

export function resultChip(v, esc) {
  if (!v) return '<span class="dim">—</span>';
  return '<span class="chip" style="--c:' + RESULT_C[v] + '">' + esc(RESULT_RU[v] || v) + "</span>";
}

function cell(row, key, esc) {
  const v = row[key];
  if (key === "code") return '<span class="code">' + esc(v) + "</span>";
  if (key === "seal") return '<span class="seal">' + esc(v) + "</span>";
  if (key === "status") return sampleChip(v, esc);
  if (key === "result") return resultChip(v, esc);
  if (key === "created_at" || key === "approved_at") return '<span class="mono dim">' + esc(ctxDate(v)) + "</span>";
  return esc(v ?? "—");
}

function ctxDate(v) {
  if (!v) return "—";
  const d = new Date(v);
  return isNaN(d) ? v : d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function visibleRows(ctx) {
  const { state } = ctx;
  let rows = state.samples.slice();
  const q = state.q.trim().toLowerCase();
  if (q) rows = rows.filter((r) => Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q)));
  if (state.status !== "all") rows = rows.filter((r) => r.status === state.status);
  if (state.result !== "all") rows = rows.filter((r) => (r.result || "none") === state.result);
  const dir = state.dir === "asc" ? 1 : -1;
  rows.sort((a, b) => String(a[state.sort] ?? "").localeCompare(String(b[state.sort] ?? ""), "ru") * dir);
  return rows;
}

export function render(ctx) {
  const { state, esc } = ctx;
  const role = state.session.role;
  const cols = COLUMNS[role];
  const rows = visibleRows(ctx);
  const counts = { registered: 0, accepted: 0, resulted: 0, approved: 0 };
  state.samples.forEach((s) => { counts[s.status] = (counts[s.status] || 0) + 1; });
  const allSel = rows.length > 0 && rows.every((r) => state.selected.has(r.code));

  const head =
    '<div class="vhead"><div><div class="kicker">Реестр · роль «' + esc(ctx.roleRu(role)) + '»</div>' +
    "<h1>Пробы под псевдонимом</h1>" +
    '<p class="sub">Колонки ниже — не настройка интерфейса, а точный набор полей, который ядро вернуло этой роли. Поля ФИО здесь нет ни у одной роли.</p></div>' +
    '<div class="grow"></div>' +
    (role === "operator" ? '<button class="btn primary" data-act="open-register">＋ Зарегистрировать пробу</button>' : "") +
    "</div>";

  const stats =
    '<div class="grid g3">' +
    [["Всего проб", state.samples.length], ["Зарегистрировано", counts.registered], ["Принято", counts.accepted], ["Утверждено", counts.approved]]
      .map(([l, n]) => '<div class="stat"><div class="n">' + n + '</div><div class="l">' + esc(l) + "</div></div>").join("") +
    "</div>";

  const views =
    '<div class="chips">' +
    state.savedViews.map((v, i) =>
      '<span class="vchip" draggable="true" data-view="' + esc(v.id) + '" data-idx="' + i + '" aria-pressed="' + (state.activeView === v.id) + '">' +
      '<span data-act="apply-view" data-id="' + esc(v.id) + '">' + esc(v.name) + "</span>" +
      '<span class="x" data-act="del-view" data-id="' + esc(v.id) + '" title="Удалить">×</span></span>'
    ).join("") +
    '<button class="mini" data-act="save-view">＋ Сохранить вид</button>' +
    '<span class="hint">перетаскивай чипы, чтобы поменять порядок</span>' +
    "</div>";

  const toolbar =
    '<div class="toolbar">' +
    '<div class="field"><label for="q">Поиск</label><input id="q" data-act="q" value="' + esc(state.q) + '" placeholder="код или пломба"><span class="kbd">/</span></div>' +
    '<div class="field"><label>Статус</label><select data-act="filter-status">' +
    ["all", "registered", "accepted", "resulted", "approved"].map((s) =>
      '<option value="' + s + '"' + (state.status === s ? " selected" : "") + ">" + (s === "all" ? "все" : SAMPLE_RU[s]) + "</option>").join("") +
    "</select></div>" +
    (cols.some((c) => c[0] === "result")
      ? '<div class="field"><label>Результат</label><select data-act="filter-result">' +
        ["all", "negative", "positive", "atypical", "invalid", "none"].map((s) =>
          '<option value="' + s + '"' + (state.result === s ? " selected" : "") + ">" +
          (s === "all" ? "все" : s === "none" ? "не внесён" : RESULT_RU[s]) + "</option>").join("") +
        "</select></div>"
      : "") +
    '<div class="grow"></div>' +
    '<span class="tag">' + rows.length + " из " + state.samples.length + "</span>" +
    '<button class="mini" data-act="export-csv">Экспорт CSV</button>' +
    "</div>";

  const bulk = state.selected.size
    ? '<div class="bulk"><b>' + state.selected.size + " выбрано</b>" +
      '<button class="btn sm vault" data-act="compare">Сравнить видимость по ролям</button>' +
      '<button class="btn sm ghost" data-act="clear-sel">Снять выделение</button></div>'
    : "";

  const table =
    '<div class="tbl-wrap"><table><thead><tr>' +
    '<th style="width:34px"><input type="checkbox" data-act="sel-all"' + (allSel ? " checked" : "") + ' aria-label="Выбрать все"></th>' +
    cols.map(([k, label]) =>
      '<th data-act="sort" data-key="' + k + '">' + esc(label) +
      (state.sort === k ? ' <span class="arrow">' + (state.dir === "asc" ? "↑" : "↓") + "</span>" : "") + "</th>").join("") +
    "<th></th></tr></thead><tbody>" +
    (rows.length
      ? rows.map((r, i) =>
          '<tr class="' + (state.selected.has(r.code) ? "sel" : "") + '" style="animation-delay:' + Math.min(i * 22, 300) + 'ms" data-act="open-sample" data-code="' + esc(r.code) + '">' +
          '<td><input type="checkbox" data-act="sel" data-code="' + esc(r.code) + '"' + (state.selected.has(r.code) ? " checked" : "") + ' aria-label="Выбрать ' + esc(r.code) + '"></td>' +
          cols.map(([k]) => "<td>" + cell(r, k, esc) + "</td>").join("") +
          '<td style="text-align:right"><span class="tag">карточка →</span></td></tr>').join("")
      : '<tr><td colspan="' + (cols.length + 2) + '"><div class="empty"><b>Ничего не найдено</b>Измени поиск или сбрось фильтры.</div></td></tr>') +
    "</tbody></table></div>";

  const foot =
    '<div class="card-b"><div class="note"><b>Почему колонок так мало.</b> Ответ собирается по белому списку полей роли (S-04). ' +
    "Это не скрытие через CSS: поля физически нет в JSON справа. Код пробы — идентификатор, а не разрешение доступа.</div></div>";

  return head + stats + '<section class="card">' + views + toolbar + bulk + table + foot + "</section>";
}

export function drawer(ctx, code) {
  const { state, esc } = ctx;
  const role = state.session.role;
  const row = state.samples.find((s) => s.code === code);
  if (!row) return '<div class="drawer-b"><div class="empty"><b>Проба не найдена</b>Обнови реестр.</div></div>';
  const order = ["registered", "accepted", "resulted", "approved"];
  const idx = order.indexOf(row.status);
  const req = state.requests.find((r) => r.sample_code === code);

  const timeline = order.map((s, i) =>
    '<div class="tstep ' + (i < idx ? "done" : i === idx ? "now" : "") + '"><span class="tdot"></span>' +
    "<div><div>" + esc(SAMPLE_RU[s]) + "</div>" +
    '<div class="hint">' + esc(["оператор", "лаборатория", "лаборатория", "уполномоченный"][i]) + "</div></div></div>"
  ).join('<div class="tline"></div>');

  const actions = [];
  if (role === "lab" && row.status === "registered")
    actions.push('<div class="form"><div class="field"><label>Пломба</label><input data-act="f-seal" placeholder="SL-0000"></div>' +
      '<button class="btn primary" data-act="accept" data-code="' + esc(code) + '">Принять пробу</button>' +
      '<div class="hint">Несовпадение пломбы → отказ SEAL_MISMATCH, статус не изменится.</div></div>');
  if (role === "lab" && row.status === "accepted")
    actions.push('<div class="form"><div class="field"><label>Результат</label><select data-act="f-value">' +
      ["negative", "positive", "atypical", "invalid"].map((v) => '<option value="' + v + '">' + RESULT_RU[v] + "</option>").join("") +
      '</select></div><button class="btn primary" data-act="result" data-code="' + esc(code) + '">Внести результат</button></div>');
  if (role === "officer" && row.status === "resulted")
    actions.push('<button class="btn seal" data-act="approve" data-code="' + esc(code) + '">Утвердить результат</button>');
  if (role === "officer" && row.status === "approved" && !req)
    actions.push('<div class="form"><div class="field"><label>Причина</label><textarea data-act="f-reason" placeholder="Не менее 10 символов"></textarea></div>' +
      '<button class="btn vault" data-act="create-request" data-code="' + esc(code) + '">Подать заявку на раскрытие</button>' +
      '<div class="hint">Утверждение пробы не открывает ФИО — нужна отдельная согласованная заявка.</div></div>');
  if (role === "officer" && req && req.status === "approved")
    actions.push('<button class="btn vault" data-act="reveal" data-id="' + req.id + '">Вскрыть ФИО однократно</button>');
  if (role === "operator")
    actions.push('<div class="note">Оператор вводит ФИО при регистрации, но в реестре и в ответах его не получает.</div>');
  if (!actions.length) actions.push('<div class="note">Для этой роли на данном статусе действий нет. Это не блокировка интерфейса — попытка всё равно будет отклонена ядром.</div>');

  return (
    '<div class="drawer-h"><div><div class="kicker">Карточка пробы</div><h2 class="code">' + esc(code) + "</h2></div>" +
    '<div class="grow" style="flex:1"></div><button class="mini" data-act="close-drawer">Закрыть ✕</button></div>' +
    '<div class="drawer-b">' +
    '<dl class="kv">' + Object.entries(row).map(([k, v]) =>
      "<dt>" + esc(k) + "</dt><dd>" + esc(k === "status" ? SAMPLE_RU[v] || v : k === "result" ? RESULT_RU[v] || v || "—" : v ?? "—") + "</dd>").join("") +
    "<dt>fio</dt><dd style=\"color:var(--magenta)\">отсутствует в ответе</dd></dl>" +
    '<div><div class="kicker">Цепочка статусов</div><div class="timeline">' + timeline + "</div></div>" +
    (req ? '<div class="note">Заявка по пробе: <b class="mono">#' + req.id + "</b> · " + esc(ctx.reqRu(req.status)) + "</div>" : "") +
    '<div><div class="kicker">Доступные действия</div>' + actions.join("") + "</div>" +
    '<div><div class="kicker">Сырой DTO</div><pre>' + ctx.highlight(row) + "</pre></div>" +
    "</div>"
  );
}
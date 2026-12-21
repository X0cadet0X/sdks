const ACTION_RU = {
  "sample.list": "Просмотр реестра",
  "sample.register": "Регистрация пробы",
  "sample.accept": "Приём пробы",
  "sample.result": "Внесение результата",
  "sample.approve": "Утверждение результата",
  "request.create": "Подача заявки",
  "request.list": "Просмотр заявок",
  "request.decide": "Решение по заявке",
  "request.reveal": "Раскрытие ФИО",
  "audit.read": "Просмотр журнала"
};

export function render(ctx) {
  const { state, esc } = ctx;
  if (state.session.role !== "auditor") {
    return ctx.locked("Журнал действий", "📋", "Журнал доступен только аудитору. Нажми — ядро вернёт отказ, и он появится в сыром ответе.", "GET", "/api/audit");
  }

  let rows = state.audit.slice().reverse();
  const q = state.auditQ.trim().toLowerCase();
  if (q) rows = rows.filter((r) => Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q)));
  if (state.auditOutcome !== "all") rows = rows.filter((r) => r.outcome === state.auditOutcome);

  const denied = state.audit.filter((a) => a.outcome === "denied").length;
  const reveals = state.audit.filter((a) => a.action === "request.reveal" && a.outcome === "ok").length;

  const head =
    '<div class="vhead"><div><div class="kicker">неизменяемый след</div><h1>Журнал действий</h1>' +
    '<p class="sub">Состав события фиксирован: код пробы, время, исполнитель и роль, действие, ссылка на заявку, исход. ФИО, паролей, значения результата и текста причины здесь нет.</p></div></div>';

  const stats =
    '<div class="grid g3">' +
    [["Событий", state.audit.length], ["Отказов", denied], ["Успешных раскрытий", reveals]]
      .map(([l, n]) => '<div class="stat"><div class="n">' + n + '</div><div class="l">' + esc(l) + "</div></div>").join("") +
    "</div>";

  const toolbar =
    '<div class="toolbar"><div class="field"><label>Поиск</label><input data-act="audit-q" value="' + esc(state.auditQ) + '" placeholder="код, роль, действие"></div>' +
    '<div class="field"><label>Исход</label><select data-act="audit-outcome">' +
    ["all", "ok", "denied"].map((s) => '<option value="' + s + '"' + (state.auditOutcome === s ? " selected" : "") + ">" + (s === "all" ? "все" : s === "ok" ? "успех" : "отказ") + "</option>").join("") +
    "</select></div><div class=\"grow\"></div><button class=\"mini\" data-act=\"export-audit\">Экспорт JSON</button></div>";

  const table =
    '<div class="tbl-wrap"><table><thead><tr><th>Время</th><th>Исполнитель</th><th>Роль</th><th>Действие</th><th>Проба</th><th>Заявка</th><th>Исход</th></tr></thead><tbody>' +
    (rows.length
      ? rows.map((r, i) =>
          '<tr style="animation-delay:' + Math.min(i * 14, 260) + 'ms">' +
          '<td class="mono dim">' + esc(ctx.date(r.ts)) + "</td>" +
          '<td class="mono">' + esc(r.actor_login) + "</td>" +
          "<td>" + ctx.roleChip(r.actor_role) + "</td>" +
          "<td>" + esc(ACTION_RU[r.action] || r.action) + "</td>" +
          '<td class="code">' + esc(r.sample_code || "—") + "</td>" +
          '<td class="mono dim">' + (r.request_id ? "#" + r.request_id : "—") + "</td>" +
          '<td><span class="chip" style="--c:' + (r.outcome === "ok" ? "var(--acid)" : "var(--crimson)") + '">' + (r.outcome === "ok" ? "успех" : "отказ") + "</span></td></tr>").join("")
      : '<tr><td colspan="7"><div class="empty"><b>Событий нет</b>Выполни действия в других ролях.</div></td></tr>') +
    "</tbody></table></div>";

  return head + stats + '<section class="card">' + toolbar + table +
    '<div class="card-b"><div class="note"><b>Отказы тоже журналируются.</b> Откат транзакции раскрытия не отменяет запись об отказе: они пишутся раздельно (Q-03).</div></div></section>';
}
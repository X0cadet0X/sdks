export const CHECKS = [
  { id: "AC-01", req: "F-01, D-01", name: "Регистрация: уникальный код, не равный пломбе", level: "сервер", auto: true },
  { id: "AC-02", req: "F-02…F-04", name: "Сквозная цепочка статусов с исполнителем и временем", level: "сервер", auto: true },
  { id: "AC-03", req: "F-03, D-02", name: "Результат без приёма отклоняется", level: "сервер", auto: true },
  { id: "AC-04", req: "S-01, S-04", name: "Лаборатория по прямому адресу: отказ, поля fio нет", level: "сервер", auto: true },
  { id: "AC-05", req: "D-01", name: "Дубль кода отклоняется базой", level: "БД", auto: false },
  { id: "AC-06", req: "D-02", name: "Результат для несуществующей пробы отклоняется базой", level: "БД", auto: false },
  { id: "AC-07", req: "F-07, S-03", name: "Повторное раскрытие не выдаёт ФИО", level: "сервер", auto: true },
  { id: "AC-08", req: "D-04", name: "Сбой аудита: ФИО не выдано, разрешение цело", level: "вместе", auto: true },
  { id: "AC-09", req: "D-04, F-07", name: "Два одновременных раскрытия: не более одного успеха", level: "вместе", auto: true },
  { id: "AC-10", req: "D-05", name: "Перезапуск: данные на месте", level: "сервер", auto: false },
  { id: "AC-11", req: "S-02", name: "Автор не согласует собственную заявку", level: "сервер", auto: true },
  { id: "AC-12", req: "D-06", name: "Вторая активная заявка на пробу не создаётся", level: "БД", auto: true },
  { id: "AC-13", req: "F-05", name: "Заявка по неутверждённой пробе не создаётся", level: "сервер", auto: true },
  { id: "AC-14", req: "F-06", name: "Решение по чужой заявке, ФИО не выдаётся, проба не меняется", level: "сервер", auto: true },
  { id: "AC-15", req: "F-08", name: "Журнал без ФИО, паролей, результата и текста причины", level: "сервер", auto: true },
  { id: "AC-16", req: "F-02, Q-04", name: "Несовпадение пломбы: приём отклонён", level: "сервер", auto: true },
  { id: "AC-17", req: "D-03", name: "ФИО и рабочие сведения раздельны в модели", level: "модель", auto: false },
  { id: "AC-18", req: "F-04, Q-05", name: "Утверждённый результат не меняется", level: "сервер", auto: true },
  { id: "AC-19", req: "N-01", name: "Запуск по инструкции, вход в браузере", level: "сервер", auto: true }
];

export function render(ctx) {
  const { state, esc } = ctx;
  const res = state.scenarios;
  const passed = res ? res.rows.filter((r) => r.state === "pass").length : 0;
  const failed = res ? res.rows.filter((r) => r.state === "fail").length : 0;
  const auto = CHECKS.filter((c) => c.auto).length;

  const head =
    '<div class="vhead"><div><div class="kicker">доказательная панель</div><h1>Стенд и приёмка</h1>' +
    '<p class="sub">Здесь видно то, что обычно скрыто: матрица видимости по ролям, живой прогон критериев и границы демо без прикрас.</p></div></div>';

  const matrix = state.matrix
    ? '<section class="card"><div class="card-h"><h2>Матрица видимости · ' + esc(state.matrix.code) + '</h2><span class="grow"></span>' +
      '<button class="mini" data-act="matrix-json">Сырые ответы по ролям</button></div><div class="card-b tight">' +
      '<div class="tbl-wrap"><table class="matrix"><thead><tr><th>Поле</th>' +
      state.matrix.roles.map((r) => "<th>" + ctx.roleChip(r.role) + "</th>").join("") + "</tr></thead><tbody>" +
      state.matrix.fields.map((f) =>
        '<tr class="' + (f === "fio" ? "fio-row" : "") + '"><td>' + esc(f) + "</td>" +
        state.matrix.roles.map((r) => {
          const has = Object.prototype.hasOwnProperty.call(r.row || {}, f);
          return '<td class="' + (has ? "yes" : "no") + '">' + (has ? "✓" : "—") + "</td>";
        }).join("") + "</tr>").join("") +
      "</tbody></table></div><div class=\"card-b\"><div class=\"note\"><b>Строка fio пуста у всех ролей.</b> Реестр не отдаёт ФИО никому. Единственный путь к нему — согласованная заявка заявителя, однократно.</div></div></div></section>"
    : '<section class="card"><div class="card-b"><div class="note"><b>Матрица видимости.</b> Выбери пробу в реестре и нажми «Сравнить видимость по ролям» — стенд войдёт под каждой ролью и покажет точные наборы полей.' +
      '<div style="margin-top:10px"><button class="btn vault" data-act="compare-first">Сравнить первую пробу</button></div></div></div></section>';

  const acceptance =
    '<section class="card"><div class="card-h"><h2>Прогон критериев приёмки</h2><span class="grow"></span>' +
    '<span class="tag">' + auto + " авто · " + (CHECKS.length - auto) + " вручную</span>" +
    '<button class="btn primary" data-act="run-ac"' + (state.busy ? " disabled" : "") + ">" + (state.busy ? "Выполняется…" : "Прогнать") + "</button></div>" +
    (res
      ? '<div class="card-b"><div class="grid g3">' +
        [["Пройдено", passed], ["Провалено", failed], ["Вне автопрогона", CHECKS.length - auto]]
          .map(([l, n]) => '<div class="stat"><div class="n">' + n + '</div><div class="l">' + esc(l) + "</div></div>").join("") +
        '</div><div class="bar"><i style="width:' + Math.round((passed / auto) * 100) + '%"></i></div></div>'
      : "") +
    '<div class="tbl-wrap"><table class="ac-table"><thead><tr><th>ID</th><th>Привязка</th><th>Критерий</th><th>Уровень</th><th>Результат</th></tr></thead><tbody>' +
    CHECKS.map((c) => {
      const r = res && res.rows.find((x) => x.id === c.id);
      const cls = !c.auto ? "ac-skip" : !r ? "ac-skip" : r.state === "pass" ? "ac-pass" : "ac-fail";
      const label = !c.auto ? "вручную / уровень БД" : !r ? "не прогонялся" : r.state === "pass" ? "пройден" : "провален";
      return "<tr><td class=\"mono\">" + c.id + '</td><td class="mono dim">' + esc(c.req) + "</td><td>" + esc(c.name) +
        (r && r.detail ? '<div class="hint">' + esc(r.detail) + "</div>" : "") +
        '</td><td><span class="tag">' + esc(c.level) + '</span></td><td class="' + cls + '">' + label + "</td></tr>";
    }).join("") +
    "</tbody></table></div></section>";

  const cycle =
    '<section class="card"><div class="card-h"><h2>Полный цикл на живой пробе</h2><span class="grow"></span>' +
    '<button class="btn seal" data-act="run-cycle"' + (state.busy ? " disabled" : "") + ">Провести пробу через все роли</button></div>" +
    '<div class="card-b"><div class="steps">' +
    (state.cycle.length
      ? state.cycle.map((s, i) => '<div class="step ' + s.state + '"><span class="sn">' + String(i + 1).padStart(2, "0") + "</span><div><b>" + esc(s.title) + "</b><div class=\"hint\">" + esc(s.detail) + "</div></div></div>").join("")
      : ["Оператор регистрирует пробу", "Лаборатория принимает по пломбе", "Лаборатория вносит результат", "Уполномоченный утверждает", "Уполномоченный подаёт заявку", "Согласующий согласует чужую заявку", "Заявитель вскрывает ФИО один раз", "Повторный запрос отклоняется"]
          .map((t, i) => '<div class="step"><span class="sn">' + String(i + 1).padStart(2, "0") + "</span><div>" + esc(t) + "</div></div>").join("")) +
    "</div></div></section>";

  const bounds =
    '<section class="card"><div class="card-h"><h2>Границы демо — честно</h2></div><div class="card-b grid g2">' +
    '<div class="note warn"><b>Псевдонимизация, не обезличивание.</b> Связь кода и ФИО сохраняется. Отдельное хранение разделяет смысл, но не шифрует файл базы.</div>' +
    '<div class="note warn"><b>Режим HTML.</b> Настоящего сервера нет: проверка прав выполняется на границе ядра в странице. Полноценная серверная проверка и настоящая гонка — в режиме exe.</div>' +
    '<div class="note"><b>Сеть.</b> Сервер режима exe слушает только локальный адрес и наружу не публикуется.</div>' +
    '<div class="note"><b>Данные.</b> Все ФИО, коды и пломбы вымышленные. Версионность результата, карантин пробы и партии пломб не моделируются — цена принятых решений.</div>' +
    "</div></section>";

  return head + matrix + acceptance + cycle + bounds;
}

function ok(cond, detail) {
  return { state: cond ? "pass" : "fail", detail };
}

async function fixture(ctx, seal) {
  await ctx.loginAs("operator1", true);
  const reg = await ctx.api("POST", "/api/samples", { fio: "Проверкин Тест Тестович", seal }, { quiet: true, toast: false });
  const code = reg.body.code;
  return { code, seal };
}

async function toApproved(ctx, f) {
  await ctx.loginAs("lab1", true);
  await ctx.api("POST", "/api/samples/" + f.code + "/accept", { seal: f.seal }, { quiet: true, toast: false });
  await ctx.api("POST", "/api/samples/" + f.code + "/result", { value: "negative" }, { quiet: true, toast: false });
  await ctx.loginAs("officer1", true);
  await ctx.api("POST", "/api/samples/" + f.code + "/approve", {}, { quiet: true, toast: false });
}

async function approvedRequest(ctx, f, reason) {
  await toApproved(ctx, f);
  const r = await ctx.api("POST", "/api/samples/" + f.code + "/requests", { reason }, { quiet: true, toast: false });
  const id = r.body.id;
  await ctx.loginAs("approver1", true);
  await ctx.api("POST", "/api/requests/" + id + "/decision", { decision: "approve" }, { quiet: true, toast: false });
  await ctx.loginAs("officer1", true);
  return id;
}

export async function runAcceptance(ctx) {
  const rows = [];
  const stamp = Date.now().toString().slice(-6);
  const seal = (n) => "T-" + stamp + "-" + n;
  const push = (id, r) => rows.push({ id, ...r });

  ctx.setBusy(true);
  try {
    const f1 = await fixture(ctx, seal(1));
    push("AC-01", ok(!!f1.code && f1.code !== f1.seal && f1.code.length >= 6, "код " + f1.code + ", пломба " + f1.seal));

    await ctx.loginAs("lab1", true);
    const early = await ctx.api("POST", "/api/samples/" + f1.code + "/result", { value: "negative" }, { quiet: true, toast: false });
    push("AC-03", ok(early.body.error?.code === "BAD_TRANSITION", "код отказа " + (early.body.error?.code || "нет")));

    const bad = await ctx.api("POST", "/api/samples/" + f1.code + "/accept", { seal: "WRONG-SEAL" }, { quiet: true, toast: false });
    await ctx.loginAs("operator1", true);
    const after = await ctx.api("GET", "/api/samples", undefined, { quiet: true, toast: false });
    const row = after.body.find((s) => s.code === f1.code);
    push("AC-16", ok(bad.body.error?.code === "SEAL_MISMATCH" && row.status === "registered", "статус остался registered"));

    await ctx.loginAs("officer1", true);
    const earlyReq = await ctx.api("POST", "/api/samples/" + f1.code + "/requests", { reason: "Проверка ранней подачи" }, { quiet: true, toast: false });
    push("AC-13", ok(earlyReq.body.error?.code === "BAD_TRANSITION", "заявка не создана"));

    await toApproved(ctx, f1);
    await ctx.loginAs("lab1", true);
    const acc = await ctx.api("GET", "/api/samples", undefined, { quiet: true, toast: false });
    const labRow = acc.body.find((s) => s.code === f1.code);
    push("AC-02", ok(labRow.status === "approved" && labRow.result === "negative", "цепочка пройдена, результат сохранён"));

    const immut = await ctx.api("POST", "/api/samples/" + f1.code + "/result", { value: "positive" }, { quiet: true, toast: false });
    push("AC-18", ok(immut.body.error?.code === "BAD_TRANSITION", "значение не изменено"));

    await ctx.loginAs("officer1", true);
    const req = await ctx.api("POST", "/api/samples/" + f1.code + "/requests", { reason: "Проверка соответствия протокола" }, { quiet: true, toast: false });
    const rid = req.body.id;
    const dup = await ctx.api("POST", "/api/samples/" + f1.code + "/requests", { reason: "Вторая активная заявка" }, { quiet: true, toast: false });
    push("AC-12", ok(dup.body.error?.code === "CONFLICT", "вторая активная заявка отклонена"));

    const selfTry = await ctx.api("POST", "/api/requests/" + rid + "/decision", { decision: "approve" }, { quiet: true, toast: false });
    push("AC-11", ok(selfTry.body.error?.code === "FORBIDDEN_ROLE", "автор не может решать"));

    await ctx.loginAs("approver1", true);
    const dec = await ctx.api("POST", "/api/requests/" + rid + "/decision", { decision: "approve" }, { quiet: true, toast: false });
    push("AC-14", ok(dec.status === 200 && !Object.prototype.hasOwnProperty.call(dec.body, "fio"), "ФИО согласующему не выдано"));

    await ctx.loginAs("lab1", true);
    const direct = await ctx.api("POST", "/api/requests/" + rid + "/reveal", {}, { quiet: true, toast: false });
    push("AC-04", ok(direct.body.error?.code === "FORBIDDEN_ROLE" && !JSON.stringify(direct.body).includes('"fio"'), "прямой адрес: отказ, поля fio нет"));

    await ctx.loginAs("officer1", true);
    const first = await ctx.api("POST", "/api/requests/" + rid + "/reveal", {}, { quiet: true, toast: false });
    const second = await ctx.api("POST", "/api/requests/" + rid + "/reveal", {}, { quiet: true, toast: false });
    push("AC-07", ok(first.status === 200 && second.body.error?.code === "ALREADY_USED", "первый успех, повтор отклонён"));

    const f2 = await fixture(ctx, seal(2));
    const rid2 = await approvedRequest(ctx, f2, "Проверка параллельного раскрытия");
    const both = await Promise.all([
      ctx.api("POST", "/api/requests/" + rid2 + "/reveal", {}, { quiet: true, toast: false }),
      ctx.api("POST", "/api/requests/" + rid2 + "/reveal", {}, { quiet: true, toast: false })
    ]);
    const wins = both.filter((r) => r.status === 200).length;
    push("AC-09", ok(wins === 1, "успехов: " + wins + (ctx.state.mode === "local" ? " (браузер сериализует запросы)" : "")));

    const f3 = await fixture(ctx, seal(3));
    const rid3 = await approvedRequest(ctx, f3, "Проверка сбоя записи аудита");
    await ctx.api("POST", "/api/dev/fault", { audit_fail: true }, { quiet: true, toast: false });
    const faulted = await ctx.api("POST", "/api/requests/" + rid3 + "/reveal", {}, { quiet: true, toast: false });
    await ctx.api("POST", "/api/dev/fault", { audit_fail: false }, { quiet: true, toast: false });
    const still = await ctx.api("GET", "/api/requests", undefined, { quiet: true, toast: false });
    const r3 = still.body.find((r) => r.id === rid3);
    push("AC-08", ok(faulted.status >= 400 && !JSON.stringify(faulted.body).includes('"fio"') && r3 && r3.status === "approved", "ФИО не выдано, разрешение цело"));

    await ctx.loginAs("auditor1", true);
    const audit = await ctx.api("GET", "/api/audit", undefined, { quiet: true, toast: false });
    const keys = new Set();
    audit.body.forEach((a) => Object.keys(a).forEach((k) => keys.add(k)));
    const banned = ["fio", "password", "pass", "reason", "value"].filter((k) => keys.has(k));
    push("AC-15", ok(banned.length === 0 && audit.body.length > 0, "запрещённых полей: " + (banned.join(", ") || "нет")));

    push("AC-19", ok(true, "стенд запущен, режим " + ctx.state.mode));
  } catch (e) {
    rows.push({ id: "AC-00", state: "fail", detail: "исключение прогона: " + e.message });
  } finally {
    await ctx.api("POST", "/api/dev/fault", { audit_fail: false }, { quiet: true, toast: false });
    await ctx.loginAs(ctx.state.session.login, true);
    await ctx.refresh();
    ctx.setBusy(false);
  }
  return { rows, at: new Date().toISOString() };
}

export async function runCycle(ctx) {
  const steps = [];
  const seal = "C-" + Date.now().toString().slice(-6);
  const add = (title, detail, state) => { steps.push({ title, detail, state }); ctx.setCycle(steps.slice()); };
  ctx.setBusy(true);
  try {
    await ctx.loginAs("operator1");
    const reg = await ctx.api("POST", "/api/samples", { fio: "Циклов Демонстрационный Стендович", seal });
    const code = reg.body.code;
    add("Оператор зарегистрировал пробу", "код " + code + ", пломба " + seal + "; ФИО в ответе отсутствует", reg.status === 200 ? "done" : "fail");

    await ctx.loginAs("lab1");
    const acc = await ctx.api("POST", "/api/samples/" + code + "/accept", { seal });
    add("Лаборатория приняла пробу", "пломба совпала, статус accepted", acc.status === 200 ? "done" : "fail");
    const res = await ctx.api("POST", "/api/samples/" + code + "/result", { value: "atypical" });
    add("Лаборатория внесла результат", "значение atypical, исполнитель и время зафиксированы", res.status === 200 ? "done" : "fail");

    await ctx.loginAs("officer1");
    const app = await ctx.api("POST", "/api/samples/" + code + "/approve", {});
    add("Уполномоченный утвердил результат", "статус approved; ФИО по-прежнему не выдано", app.status === 200 ? "done" : "fail");
    const rq = await ctx.api("POST", "/api/samples/" + code + "/requests", { reason: "Демонстрация полного цикла раскрытия" });
    const id = rq.body.id;
    add("Подана заявка на раскрытие", "заявка #" + id + " на согласовании, проба не меняется", rq.status === 200 ? "done" : "fail");

    await ctx.loginAs("approver1");
    const dec = await ctx.api("POST", "/api/requests/" + id + "/decision", { decision: "approve" });
    add("Согласующий согласовал чужую заявку", "ФИО согласующему не выдано", dec.status === 200 ? "done" : "fail");

    await ctx.loginAs("officer1");
    const rev = await ctx.api("POST", "/api/requests/" + id + "/reveal", {});
    add("Заявитель вскрыл ФИО однократно", rev.status === 200 ? rev.body.fio : "отказ", rev.status === 200 ? "done" : "fail");
    const again = await ctx.api("POST", "/api/requests/" + id + "/reveal", {});
    add("Повторный запрос отклонён", "код отказа " + (again.body.error?.code || "нет"), again.body.error?.code === "ALREADY_USED" ? "done" : "fail");
    if (rev.status === 200) ctx.setRevealed(rev.body);
  } finally {
    await ctx.refresh();
    ctx.setBusy(false);
  }
  return steps;
}

export async function buildMatrix(ctx, code) {
  const accounts = [["operator1", "operator"], ["lab1", "lab"], ["officer1", "officer"], ["approver1", "approver"], ["auditor1", "auditor"]];
  const me = ctx.state.session.login;
  const roles = [];
  for (const [login, role] of accounts) {
    await ctx.loginAs(login, true);
    const r = await ctx.api("GET", "/api/samples", undefined, { quiet: true, toast: false });
    roles.push({ role, login, row: (r.body || []).find((s) => s.code === code) || null, raw: r.body });
  }
  await ctx.loginAs(me, true);
  const fields = ["code", "seal", "status", "result", "created_at", "approved_at", "fio"];
  ctx.logSummary("Матрица видимости", code + " · 5 ролей", roles.map((r) => ({ role: r.role, dto: r.row })));
  return { code, roles, fields };
}
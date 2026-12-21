export function render(ctx) {
  const { state, esc } = ctx;
  if (state.session.role !== "officer") {
    return ctx.locked("Раскрытие ФИО", "🔒", "Единственная роль, которая может получить ФИО, — уполномоченный-заявитель. Проверь отказ напрямую.", "POST", "/api/requests/1/reveal");
  }

  const ready = state.requests.filter((r) => r.status === "approved");
  const used = state.requests.filter((r) => r.status === "used");
  const pending = state.requests.filter((r) => r.status === "pending");

  const head =
    '<div class="vhead"><div><div class="kicker">хранилище идентичности</div><h1>Однократное вскрытие</h1>' +
    '<p class="sub">Разрешение расходуется условным изменением статуса заявки внутри той же транзакции, что и запись аудита. Второй запрос не выдаёт данные.</p></div></div>';

  const cards = ready.length
    ? '<div class="grid g2">' + ready.map((r) =>
        '<div class="vault-card"><span class="seal-tape">SEALED</span>' +
        '<div class="kicker">заявка #' + r.id + "</div>" +
        '<div class="code" style="font-size:19px">' + esc(r.sample_code) + "</div>" +
        '<p class="vault-meta">согласована · разрешение активно</p>' +
        '<div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn vault" data-act="reveal" data-id="' + r.id + '">Вскрыть ФИО</button>' +
        '<button class="btn sm ghost" data-act="parallel" data-id="' + r.id + '">Два запроса сразу</button>' +
        "</div></div>").join("") + "</div>"
    : '<div class="card"><div class="empty"><b>Активных разрешений нет</b>Подай заявку по утверждённой пробе и получи согласование.</div></div>';

  const revealed = state.revealed
    ? '<section class="card"><div class="card-b"><div class="vault-card open">' +
      '<div class="kicker">раскрыто однократно</div>' +
      '<div class="vault-fio">' + esc(state.revealed.fio) + "</div>" +
      '<p class="vault-meta">заявка #' + state.revealed.request_id + " · использована " + esc(ctx.date(state.revealed.used_at)) + "</p>" +
      '<div style="margin-top:14px"><button class="btn sm ghost" data-act="reveal" data-id="' + state.revealed.request_id + '">Запросить повторно</button></div>' +
      "</div></div></section>"
    : "";

  const usedList = used.length
    ? '<section class="card"><div class="card-h"><h2>Израсходованные разрешения</h2></div><div class="tbl-wrap"><table><thead><tr><th>#</th><th>Проба</th><th>Использована</th><th></th></tr></thead><tbody>' +
      used.map((r) => '<tr><td class="mono">#' + r.id + '</td><td class="code">' + esc(r.sample_code) + '</td><td class="mono dim">' + esc(ctx.date(r.used_at)) +
        '</td><td style="text-align:right"><button class="btn sm ghost" data-act="reveal" data-id="' + r.id + '">Повторить запрос</button></td></tr>').join("") +
      "</tbody></table></div></section>"
    : "";

  const probes =
    '<section class="card"><div class="card-h"><h2>Проверки отказов</h2><span class="grow"></span><span class="tag">живые запросы к ядру</span></div><div class="card-b grid g2">' +
    '<div class="note"><b>Без согласования.</b> Попытка вскрыть заявку в статусе «на согласовании».' +
    '<div style="margin-top:10px"><button class="btn sm seal" data-act="probe-pending"' + (pending.length ? "" : " disabled") + ">Проверить</button></div></div>" +
    '<div class="note"><b>Чужая заявка.</b> Согласованная заявка другого уполномоченного.' +
    '<div style="margin-top:10px"><button class="btn sm seal" data-act="probe-foreign">Проверить</button></div></div>' +
    '<div class="note"><b>Прямой адрес от лаборатории.</b> Обход интерфейса: роль проверяет ядро.' +
    '<div style="margin-top:10px"><button class="btn sm seal" data-act="probe-lab">Проверить</button></div></div>' +
    '<div class="note"><b>Сбой аудита.</b> Включи тумблер внизу и вскрой разрешение: ФИО не будет выдано, заявка останется согласованной.' +
    '<div style="margin-top:10px"><span class="tag">тумблер «Сбой аудита» в панели стенда</span></div></div>' +
    "</div></section>";

  return head + cards + revealed + usedList + probes;
}
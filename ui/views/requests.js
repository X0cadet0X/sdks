const REQ_RU = { pending: "На согласовании", approved: "Согласована", rejected: "Отклонена", used: "Использована" };
const REQ_C = { pending: "var(--amber)", approved: "var(--acid)", rejected: "var(--crimson)", used: "var(--magenta)" };

export function reqRu(s) {
  return REQ_RU[s] || s;
}

export function reqChip(v, esc) {
  return '<span class="chip' + (v === "pending" ? " pulse" : "") + '" style="--c:' + REQ_C[v] + '">' + esc(REQ_RU[v] || v) + "</span>";
}

export function render(ctx) {
  const { state, esc } = ctx;
  const role = state.session.role;

  if (role !== "officer" && role !== "approver") {
    return ctx.locked("Заявки", "🗂", "Раздел доступен уполномоченному и согласующему.", "GET", "/api/requests");
  }

  const rows = state.requests;
  const head =
    '<div class="vhead"><div><div class="kicker">' + (role === "officer" ? "мои заявки" : "чужие заявки на решение") + "</div>" +
    "<h1>Заявки на раскрытие ФИО</h1>" +
    '<p class="sub">' + (role === "officer"
      ? "Причина заявки не возвращается в списке и не попадает в журнал. Раскрытие возможно только по согласованной заявке и только один раз."
      : "Согласующий видит чужие заявки и принимает решение. ФИО он не получает ни в списке, ни в ответе на решение.") +
    "</p></div></div>";

  const table =
    '<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Проба</th><th>Статус</th>' +
    (role === "approver" ? "<th>Заявитель</th>" : "") +
    "<th>Создана</th><th>Решение</th><th></th></tr></thead><tbody>" +
    (rows.length
      ? rows.map((r, i) =>
          '<tr style="animation-delay:' + Math.min(i * 26, 300) + 'ms">' +
          '<td class="mono">#' + r.id + "</td>" +
          '<td><span class="code">' + esc(r.sample_code) + "</span></td>" +
          "<td>" + reqChip(r.status, esc) + "</td>" +
          (role === "approver" ? '<td class="mono">' + esc(r.applicant_login || "—") + "</td>" : "") +
          '<td class="mono dim">' + esc(ctx.date(r.created_at)) + "</td>" +
          '<td class="mono dim">' + esc(ctx.date(r.decided_at)) + "</td>" +
          '<td style="text-align:right">' +
          (role === "approver" && r.status === "pending"
            ? '<button class="btn sm primary" data-act="decide" data-id="' + r.id + '" data-d="approve">Согласовать</button> ' +
              '<button class="btn sm ghost" data-act="decide" data-id="' + r.id + '" data-d="reject">Отклонить</button>'
            : role === "officer" && r.status === "approved"
            ? '<button class="btn sm vault" data-act="reveal" data-id="' + r.id + '">Вскрыть</button>'
            : '<span class="tag">' + esc(REQ_RU[r.status]) + "</span>") +
          "</td></tr>").join("")
      : '<tr><td colspan="7"><div class="empty"><b>Заявок нет</b>Уполномоченный подаёт заявку по утверждённой пробе.</div></td></tr>') +
    "</tbody></table></div>";

  const note =
    '<div class="card-b"><div class="note warn"><b>Разделение обязанностей.</b> Свою заявку согласовать нельзя (S-02). ' +
    "Отклонение заявки не меняет статус пробы: она остаётся утверждённой, результат сохраняется. " +
    "На одну пробу допускается не более одной активной заявки (D-06).</div></div>";

  return head + '<section class="card">' + table + note + "</section>";
}
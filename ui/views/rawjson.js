export function esc(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function highlight(value) {
  const raw = JSON.stringify(value, null, 2) ?? "null";
  const safe = raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const painted = safe.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false)\b|\bnull\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
    (m) => {
      let cls = "num";
      if (/^"/.test(m)) cls = /:$/.test(m) ? "key" : "str";
      else if (/true|false/.test(m)) cls = "bool";
      else if (/null/.test(m)) cls = "null";
      return '<span class="j-' + cls + '">' + m + "</span>";
    }
  );
  return painted.replace(/<span class="j-key">"fio"<\/span>/g, '<span class="j-fio">"fio"</span>');
}

export function hasFio(value) {
  return JSON.stringify(value ?? {}).includes('"fio"');
}

export function callCard(entry, open) {
  const cls = entry.status >= 400 || entry.status === 0 ? "s4" : "s2";
  const body = entry.res && entry.res.body;
  return (
    '<div class="call" data-call="' + entry.id + '">' +
    '<div class="call-h" data-act="toggle-call" data-id="' + entry.id + '">' +
    '<span class="m">' + esc(entry.method) + "</span>" +
    '<span class="p">' + esc(entry.path) + "</span>" +
    '<span class="st ' + cls + '">' + entry.status + "</span>" +
    "</div>" +
    (open
      ? (entry.req !== undefined && entry.method !== "GET"
          ? '<pre>' + highlight(entry.req) + "</pre>"
          : "") + '<pre>' + highlight(body) + "</pre>"
      : "") +
    "</div>"
  );
}

export function render(ctx) {
  const list = ctx.state.inspector;
  if (!list.length) {
    return '<div class="empty"><b>Пока пусто</b>Выполни любое действие — здесь появится точный ответ ядра.</div>';
  }
  return list.map((e) => callCard(e, ctx.state.openCalls.has(e.id))).join("");
}
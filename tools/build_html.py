import argparse
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENTRY = "ui/app.js"

IMPORT_RE = re.compile(r"import\s*\{([^}]*)\}\s*from\s*['\"]([^'\"]+)['\"]\s*;?", re.S)
DYNAMIC_RE = re.compile(r"\bimport\(\s*['\"]([^'\"]+)['\"]\s*\)")
EXPORT_FN_RE = re.compile(r"\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)")
EXPORT_VAR_RE = re.compile(r"\bexport\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)")
UNSUPPORTED_RE = re.compile(r"\bexport\s*(?:\{|default\b|\*)")
LEFT_EXPORT_RE = re.compile(
    r"\bexport\s+(?:async\b|function\b|const\b|let\b|var\b|class\b|default\b)|\bexport\s*[{*]"
)
STRIP_EXPORT_RE = re.compile(r"\bexport\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b)")
LINK_RE = re.compile(r"<link[^>]*href=\"style\.css\"[^>]*>")
SCRIPT_RE = re.compile(r"<script[^>]*src=\"app\.js\"[^>]*>\s*</script>")
REF_RE = re.compile(r"__(?:req|load)\(\"([^\"]+)\"\)")


class BuildError(Exception):
    pass


def module_ids():
    groups = [
        sorted((ROOT / "web").glob("*.js")),
        sorted((ROOT / "ui").glob("*.js")),
        sorted((ROOT / "ui" / "views").glob("*.js")),
    ]
    ids = []
    for group in groups:
        for path in group:
            ids.append(path.relative_to(ROOT).as_posix())
    if ENTRY not in ids:
        raise BuildError(f"не найден входной модуль {ENTRY}")
    return ids


def resolve(base, spec):
    if not spec.startswith("."):
        raise BuildError(f"внешняя зависимость не поддерживается: {spec} в {base}")
    joined = os.path.join(os.path.dirname(base), spec)
    return os.path.normpath(joined).replace(os.sep, "/")


def preflight(sources, ids):
    known = set(ids)
    problems = []
    for module_id, source in sources.items():
        specs = [spec for _, spec in IMPORT_RE.findall(source)] + DYNAMIC_RE.findall(source)
        for spec in specs:
            target = resolve(module_id, spec)
            if target not in known:
                problems.append(f"{module_id} -> {target}")
    if problems:
        raise BuildError("отсутствуют файлы модулей:\n  " + "\n  ".join(problems))


def bindings(raw):
    parts = []
    for chunk in raw.split(","):
        name = chunk.strip()
        if not name:
            continue
        if " as " in name:
            source, alias = [x.strip() for x in name.split(" as ", 1)]
            parts.append(f"{source}: {alias}")
        else:
            parts.append(name)
    return ", ".join(parts)


def transform(module_id, source):
    if UNSUPPORTED_RE.search(source):
        raise BuildError(f"{module_id}: поддерживаются только именованные export")

    def static_import(match):
        target = resolve(module_id, match.group(2))
        return f'const {{ {bindings(match.group(1))} }} = __req("{target}");'

    def dynamic_import(match):
        target = resolve(module_id, match.group(1))
        return f'__load("{target}")'

    names = EXPORT_FN_RE.findall(source) + EXPORT_VAR_RE.findall(source)
    source = IMPORT_RE.sub(static_import, source)
    source = DYNAMIC_RE.sub(dynamic_import, source)
    source = STRIP_EXPORT_RE.sub("", source)

    if LEFT_EXPORT_RE.search(source):
        raise BuildError(f"{module_id}: остался необработанный export")

    unique = list(dict.fromkeys(names))
    body = source.replace("</script", "<\\/script")
    returned = ", ".join(unique)
    return f'__def("{module_id}", function(){{\n{body}\nreturn {{ {returned} }};\n}});'


LOADER = """(function(){
  var defs = {}, cache = {}, busy = {};
  window.__def = function(id, factory){ defs[id] = factory; };
  window.__req = function(id){
    if (cache[id]) return cache[id];
    if (busy[id]) throw new Error("циклическая зависимость модуля: " + id);
    if (!defs[id]) throw new Error("модуль не найден: " + id);
    busy[id] = true;
    var ns = defs[id]();
    busy[id] = false;
    cache[id] = ns;
    return ns;
  };
  window.__load = function(id){ return Promise.resolve().then(function(){ return window.__req(id); }); };
})();"""


def build(out_path):
    ids = module_ids()
    sources = {module_id: (ROOT / module_id).read_text(encoding="utf-8") for module_id in ids}
    preflight(sources, ids)

    chunks = [transform(module_id, sources[module_id]) for module_id in ids]
    payload = "\n".join([LOADER] + chunks + [f'__req("{ENTRY}");'])

    refs = set(REF_RE.findall(payload))
    missing = sorted(refs - set(ids))
    if missing:
        raise BuildError("ссылки на отсутствующие модули: " + ", ".join(missing))
    if DYNAMIC_RE.search(payload) or IMPORT_RE.search(payload):
        raise BuildError("в сборке остались ES-импорты")

    html = (ROOT / "ui" / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "ui" / "style.css").read_text(encoding="utf-8")
    css = css.replace("</style", "<\\/style")

    if not LINK_RE.search(html):
        raise BuildError("в index.html не найден link на style.css")
    if not SCRIPT_RE.search(html):
        raise BuildError("в index.html не найден script на app.js")

    html = LINK_RE.sub(lambda _: "<style>\n" + css + "\n</style>", html, count=1)
    boot = '<script>window.SDKS_TRANSPORT="local";</script>\n<script>\n' + payload + "\n</script>"
    html = SCRIPT_RE.sub(lambda _: boot, html, count=1)

    if 'href="style.css"' in html or 'src="app.js"' in html:
        raise BuildError("в сборке остались внешние ссылки")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding="utf-8")
    return ids, len(html.encode("utf-8"))


def main():
    parser = argparse.ArgumentParser(description="Сборка одного HTML-файла стенда")
    parser.add_argument("--out", default="dist/stand.html")
    args = parser.parse_args()
    out_path = (ROOT / args.out).resolve()
    try:
        ids, size = build(out_path)
    except BuildError as error:
        print(f"СБОРКА ОСТАНОВЛЕНА: {error}")
        return 1
    print(f"модулей упаковано: {len(ids)}")
    for module_id in ids:
        print(f"  {module_id}")
    print(f"файл: {out_path}")
    print(f"размер: {size / 1024:.1f} КБ")
    print("открывается двойным кликом, сеть и сервер не требуются")
    return 0


if __name__ == "__main__":
    sys.exit(main())
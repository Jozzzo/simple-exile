"""Восхождения для страницы: портреты и веса узлов. Запускается после build-tree.py командой npm run data.

Вес узла: насколько часто его берут игроки этого восхождения. Доли лежат в scripts/usage.json: это разовый снимок
тепловых карт poe.ninja, снятый с разрешения автора сайта; сам скрипт к poe.ninja не обращается. Доли прочитаны
по цвету узлов, поэтому точны до нескольких процентов.
Если для восхождения снимка нет, вес считаем по текстам узлов самого восхождения: близость бонуса × сколько его даёт узел.
"""
import io, json, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
from bonuses import GROUP, SIDE_OF, bonuses_of

sys.stdout.reconfigure(encoding="utf-8")
SRC = "https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main/"
PUBLIC = Path(__file__).resolve().parent.parent / "public"
ART = PUBLIC / "ascendancies"
NOTABLE = 3                  # значимый узел восхождения говорит о нём больше обычного
WEAK = .2                    # бонус, который упомянут мельком, не считаем
FEATURES = 4                 # сколько бонусов предлагать, если игрок не выбрал свои
SKIP = {"Attributes", "Jewel Sockets"}   # нужны всем, а не восхождению
SCALE = 3                    # вес узла, который берут все: как у значимого узла
RARE = .03                   # реже этого узлы не считаем: там уже погрешность чтения цвета
SPELLS = {"Witch", "Sorceress", "Druid"}
DEFENCE = ("Armour", "Evasion", "Energy Shield")   # защита для Strength, Dexterity, Intelligence


def get(path):
    req = urllib.request.Request(SRC + path, headers={"User-Agent": "tree-data/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


data = json.loads(get("data.json"))
tree = json.loads((PUBLIC / "tree" / "tree.json").read_text("utf-8"))
hubs = set(tree["hubs"])
snapshot = Path(__file__).resolve().parent / "usage.json"
usage = json.loads(snapshot.read_text("utf-8"))["ascendancies"] if snapshot.exists() else {}
usable = [n["k"] in ("small", "notable") and i not in hubs for i, n in enumerate(tree["nodes"])]


def themes_of(ascendancy, parent):
    """Близость бонусов: корень из доли, чтобы второй и третий бонусы не терялись рядом с главным."""
    # Вариант восхождения (Abyssal Lich) берёт узлы основного и часть подменяет
    swaps = ascendancy.get("overridePairs") or {}
    got = {}
    for k, n in data["nodes"].items():
        if n.get("ascendancyId") != parent:
            continue
        stats = data["skillOverrides"][str(swaps[k])]["stats"] if k in swaps else n["stats"]
        for title in bonuses_of(stats):
            # Оружие выбирает игрок, поэтому за него не решаем
            if title not in SKIP and GROUP[title] != "Weapons":
                got[title] = got.get(title, 0) + (NOTABLE if n.get("isNotable") else 1)
    top = max(got.values(), default=1)
    return {t: round((v / top) ** .5, 2) for t, v in sorted(got.items(), key=lambda p: (-p[1], p[0])) if v / top >= WEAK}


def features_of(themes, cls):
    """Что собирать, если игрок не выбрал бонусы сам. Обе стороны, урон и выживаемость, должны быть."""
    picked = list(themes)[:FEATURES]
    sides = {SIDE_OF.get(t) for t in picked}
    if "survival" not in sides:
        base = [cls["base_str"], cls["base_dex"], cls["base_int"]]
        picked.append(next((t for t in themes if SIDE_OF.get(t) == "survival"), DEFENCE[base.index(max(base))]))
    if "damage" not in sides:
        picked.append(next((t for t in themes if SIDE_OF.get(t) == "damage"), "Spell Damage" if cls["name"] in SPELLS else "Attack Damage"))
    return picked


def weights_of(themes, cls):
    own = tree["classes"].get(cls["name"], {"nodes": [], "bonuses": {}})
    replaced = {i for i, _ in own["nodes"]}
    total = {}
    for b in tree["bonuses"]:
        near = themes.get(b["title"])
        if not near:
            continue
        pairs = [(i, w) for i, w in zip(b["nodes"], b["worth"]) if i not in replaced] + own["bonuses"].get(b["title"], [])
        for i, worth in pairs:
            if usable[i]:
                total[i] = total.get(i, 0) + near * worth
    return {tree["ids"][i]: round(w, 2) for i, w in sorted(total.items())}


def bonuses_for(cls):
    """Бонус -> [(узел, сколько даёт)] на дереве этого класса, без узлов характеристик и Keystone."""
    own = tree["classes"].get(cls["name"], {"nodes": [], "bonuses": {}})
    replaced = {i for i, _ in own["nodes"]}
    return {b["title"]: [(i, w) for i, w in [*((i, w) for i, w in zip(b["nodes"], b["worth"]) if i not in replaced), *own["bonuses"].get(b["title"], [])] if usable[i]]
            for b in tree["bonuses"] if b["title"] not in SKIP}


def shares_of(name):
    return {tree["ids"].index(k): p for k, p in usage[name]["nodes"].items() if p >= RARE and k in known}


known = set(tree["ids"])
# Сколько каждого бонуса набирает средний игрок восхождения
amounts = {}
for cls in data["classes"]:
    for a in cls["ascendancies"]:
        if a["name"] in usage:
            shares = shares_of(a["name"])
            amounts[a["name"]] = {t: sum(shares.get(i, 0) * w for i, w in pairs) for t, pairs in bonuses_for(cls).items()}


def played_themes(name):
    """Чем восхождение живёт: чего игроки берут много и заметно больше, чем в среднем у остальных."""
    mean = {t: sum(a[t] for a in amounts.values()) / len(amounts) for t in amounts[name]}
    score = {t: v * min(3, v / mean[t]) for t, v in amounts[name].items() if v >= 1}
    top = max(score.values())
    return {t: round((v / top) ** .5, 2) for t, v in sorted(score.items(), key=lambda p: (-p[1], p[0])) if v / top >= WEAK / 2}


def played_weights(name):
    fits = lambda i: usable[i] or tree["nodes"][i]["k"] == "jewel"
    return {tree["ids"][i]: round(p * SCALE, 2) for i, p in sorted(shares_of(name).items()) if fits(i)}


def slug(name):
    return re.sub(r"[^a-z]+", "-", name.lower()).strip("-")


result, jobs = [], {}
for cls in data["classes"]:
    parent = None
    for at, a in enumerate(cls["ascendancies"], 1):
        if not a["name"]:            # ещё не вышло
            continue
        if any(n.get("ascendancyId") == a["id"] for n in data["nodes"].values()):
            parent = a["id"]
        played = a["name"] in usage
        themes = played_themes(a["name"]) if played else themes_of(a, parent)
        if not themes:
            raise SystemExit(f"У восхождения {a['name']} не нашлось ни одного бонуса")
        weights = played_weights(a["name"]) if played else weights_of(themes, cls)
        result.append({"id": a["id"], "name": a["name"], "class": cls["name"], "image": slug(a["name"]),
                       "features": features_of(themes, cls), "themes": themes, "weights": weights})
        jobs.setdefault(cls["name"].lower(), []).append((f"class{cls['name']}:Class{at}", slug(a["name"])))


def paint(item):
    name, wanted = item
    frames = json.loads(get(f"assets/background-{name}.json"))["frames"]
    sheet = Image.open(io.BytesIO(get(f"assets/background-{name}.webp"))).convert("RGBA")
    for key, file in wanted:
        x, y, w, h = (frames[key]["frame"][k] for k in "xywh")
        art = sheet.crop((x, y, x + w, y + h))
        art.resize((800, 800), Image.LANCZOS).save(ART / f"{file}.webp", quality=80)
        # Для кнопки: крупнее фигура, без тёмных краёв
        art.crop((w * 15 // 100, h * 8 // 100, w * 85 // 100, h * 78 // 100)).resize((192, 192), Image.LANCZOS).convert("RGB").save(ART / f"{file}-small.webp", quality=80)


ART.mkdir(parents=True, exist_ok=True)
with ThreadPoolExecutor(4) as pool:
    list(pool.map(paint, jobs.items()))
(PUBLIC / "tree" / "ascendancies.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), "utf-8")
for a in result:
    print(f"{a['name']} ({a['class']}, {'снимок' if a['name'] in usage else 'по текстам'}): {len(a['weights'])} узлов, {', '.join(a['features'])}")

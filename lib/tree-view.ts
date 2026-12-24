import type { ClusterData, Edge, Rect, SolidKind, SolidNode, TreeData, TreeNode } from './tree-types';

/** Что показать в подсказке и где */
export interface Hover { title: string; lines: string[]; total?: { caption: string; lines: string[] }; action?: string; x: number; y: number }

type Point = { x: number; y: number };

interface Cluster extends Omit<ClusterData, 'nodes' | 'main' | 'symbols'> {
  k: 'cluster';
  main: SolidNode;
  members: TreeNode[];
  /** связи с остальным деревом */ outer: Edge[];
  open: boolean;
  /** подпись, длинная разбита на две строки */ label: string[];
  /** подпись над узлом, если снизу занято */ labelAbove: boolean;
  /** контур вокруг узлов ветки: основа подложки */ hull: Point[];
  /** узлы, подходящие под поиск и фильтр; null, если ничего не ищем */ hits: Set<TreeNode> | null;
  /** фильтр не оставил в ветке ни одного узла */ hidden: boolean;
}
type Target = SolidNode | Cluster;

const SPRITE = 2;                 // 1 пиксель графики GGG = 2 единицы дерева
const RING = 3742;                // диаметр центрального круга: медальоны совпадают со стартами классов
const RING_PX = 1400;
const MAX_ZOOM = 1;
const CLUSTER_R = 130;            // внешнее кольцо свёрнутой ветки
const LABEL = 64, LABEL_MIN = 13; // высота подписи: в единицах дерева и не мельче стольких пикселей
const AREA_PAD = 105;              // поля подложки вокруг узлов развёрнутой ветки
const READABLE = .3;              // масштаб, который ставим, раскрывая ветку издалека
const DIM = .4;                   // яркость того, что не подошло под поиск
const RADIUS: Record<SolidKind, number> = { small: 51, notable: 76, keystone: 109, jewel: 76 };
const DOT: Record<SolidKind, number> = { small: 34, notable: 62, keystone: 105, jewel: 58 };
const SHEETS = { skills: 'skills', frame: 'frame', mastery: 'mastery-effect-disabled', ring: 'group-background' } as const;
type Sheet = keyof typeof SHEETS;

const isSolid = (n: TreeNode): n is SolidNode => n.k in RADIUS;

/** «Evasion & Energy Shield» переносим после «&», чтобы подпись не залезала на соседей */
const twoLines = (title: string) => title.length > 14 ? title.split(/(?<=&) /) : [title];

/** Выпуклый контур вокруг точек */
function hullOf(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const a = out[out.length - 2], b = out[out.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return sorted.length < 3 ? sorted : [...half(sorted), ...half(sorted.reverse())];
}

/** Расстояние от точки до контура, внутри него 0 */
function distanceTo(hull: Point[], x: number, y: number) {
  let inside = hull.length > 2, best = Infinity;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length], dx = b.x - a.x, dy = b.y - a.y;
    if (dx * (y - a.y) - dy * (x - a.x) < 0) inside = false;
    const k = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(a.x + dx * k - x, a.y + dy * k - y));
  });
  return inside ? 0 : best;
}

/** Короткая дуга между узлами вокруг центра (cx, cy) */
function arcOf(a: TreeNode, b: TreeNode, cx: number, cy: number) {
  const from = Math.atan2(a.y - cy, a.x - cx), to = Math.atan2(b.y - cy, b.x - cx);
  const turn = ((to - from) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  return { cx, cy, radius: Math.hypot(a.x - cx, a.y - cy), from, turn };
}

/** Рисует дерево на canvas и вешает управление. */
export function createTreeView(canvas: HTMLCanvasElement, tree: TreeData, startSimple: boolean, onHover: (hover: Hover | null) => void) {
  const { nodes, edges, frames, ring } = tree;
  const ctx = canvas.getContext('2d')!;
  const solid = nodes.filter(isSolid);
  const masteries = nodes.filter(n => n.k === 'mastery');
  const starts = nodes.filter(n => n.k === 'start');
  const links = new Map<TreeNode, Edge[]>();
  for (const e of edges) for (const i of [e[0], e[1]]) {
    const list = links.get(nodes[i]);
    if (list) list.push(e); else links.set(nodes[i], [e]);
  }

  const owner = new Map<TreeNode, Cluster>();
  const clusters = tree.clusters.map(({ nodes: ids, main, symbols, ...rest }): Cluster => {
    const inside = new Set(ids);
    const cluster: Cluster = {
      ...rest, k: 'cluster', main: nodes[main] as SolidNode, open: !startSimple, label: twoLines(rest.title), labelAbove: false, hull: hullOf(ids.map(i => nodes[i])), hits: null, hidden: false,
      members: ids.map(i => nodes[i]),
      outer: edges.filter(e => inside.has(e[0]) !== inside.has(e[1])),
    };
    for (const n of [...cluster.members, ...symbols.map(i => nodes[i])]) owner.set(n, cluster);
    return cluster;
  });

  /* ---------- подписи веток ---------- */
  type Box = [left: number, top: number, right: number, bottom: number];
  const labelFont = (size: number) => `600 ${size}px "Palatino Linotype", Palatino, Georgia, serif`;
  const labelBox = (c: Cluster, size: number): Box => {
    ctx.font = labelFont(size);
    const half = Math.max(...c.label.map(line => ctx.measureText(line).width)) / 2 + size * .15, height = size * c.label.length;
    const top = c.labelAbove ? c.y - CLUSTER_R - 24 - height : c.y + CLUSTER_R + 24;
    return [c.x - half, top, c.x + half, top + height];
  };
  const overlap = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const ringBox = (c: Cluster): Box => [c.x - CLUSTER_R, c.y - CLUSTER_R, c.x + CLUSTER_R, c.y + CLUSTER_R];
  const isFree = (c: Cluster, box: Box, taken: Box[], others: Cluster[]) =>
    !taken.some(b => overlap(box, b)) && !others.some(o => o !== c && overlap(box, ringBox(o)));

  // Сторону выбираем один раз, чтобы подписи не прыгали при масштабировании
  const placed: Box[] = [];
  for (const c of clusters) {
    if (!isFree(c, labelBox(c, LABEL * 1.2), placed, clusters)) {
      c.labelAbove = true;
      if (!isFree(c, labelBox(c, LABEL * 1.2), placed, clusters)) c.labelAbove = false;
    }
    placed.push(labelBox(c, LABEL * 1.2));
  }

  /** Издалека подписи крупнее узлов: те, что не помещаются, прячем. Под курсором видна всегда. */
  function drawLabels(shown: Cluster[], alpha: number) {
    const size = Math.max(LABEL, LABEL_MIN / view.s), taken: Box[] = [];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineJoin = 'round'; ctx.lineWidth = size * .3; ctx.strokeStyle = '#07090c';
    const rank = (c: Cluster) => c === hover ? 2 : lightOf(c);   // найденным место в первую очередь
    for (const c of [...shown].sort((a, b) => rank(b) - rank(a))) {
      const box = labelBox(c, size);
      if (c !== hover && !isFree(c, box, taken, shown)) continue;
      taken.push(box);
      ctx.globalAlpha = alpha * lightOf(c);
      ctx.fillStyle = c === hover ? '#f0d391' : '#ecdcb4';
      c.label.forEach((line, i) => ctx.strokeText(line, c.x, box[1] + i * size));
      c.label.forEach((line, i) => ctx.fillText(line, c.x, box[1] + i * size));
    }
    ctx.restore();
  }

  /* ---------- поиск и фильтр ---------- */
  let kept: Set<TreeNode> | null = null;    // фильтр: остальных узлов на дереве нет
  let found: Set<TreeNode> | null = null;   // поиск: остальные узлы приглушены
  const isHidden = (n: TreeNode) => !!kept && !kept.has(n);
  const lightOf = (t: SolidNode | Cluster) =>
    !found || (t.k === 'cluster' ? t.hits?.size : found.has(t)) || t === hover ? 1 : DIM;

  /** Свёрнутая ветка, внутри которой спрятан узел */
  const foldedInto = (n: TreeNode) => { const c = owner.get(n); return c && !c.open ? c : undefined; };

  const highway = new Set<TreeNode | Cluster>(tree.roads.map(i => nodes[i]));
  /** линии, которые остаются при фильтре; null: рисуем все */
  let roads: Set<Edge> | null = null;

  /** При фильтре оставляем магистрали и кратчайшую дорогу от них к каждому видимому узлу, чтобы линии не обрывались в пустоте */
  function layRoads() {
    roads = null;
    if (!kept) return;
    type Stop = TreeNode | Cluster;
    const near = new Map<Stop, { to: Stop; edge: Edge }[]>();
    const shown = new Set<Edge>();
    const isShown = (t: Stop) => t.k === 'cluster' || kept!.has(t);
    for (const e of edges) {
      const a = foldedInto(nodes[e[0]]) ?? nodes[e[0]], b = foldedInto(nodes[e[1]]) ?? nodes[e[1]];
      if (a === b || (a.k === 'cluster' && a.hidden) || (b.k === 'cluster' && b.hidden)) continue;
      if ((highway.has(a) || isShown(a)) && (highway.has(b) || isShown(b))) shown.add(e);
      for (const [from, to] of [[a, b], [b, a]]) {
        const list = near.get(from);
        if (list) list.push({ to, edge: e }); else near.set(from, [{ to, edge: e }]);
      }
    }
    const far = new Map<Stop, number>([...highway].map(t => [t, 0]));
    const back = new Map<Stop, { from: Stop; edge: Edge }>();
    const queue = [...highway];
    for (const from of queue) for (const { to, edge } of near.get(from) ?? []) {
      const way = far.get(from)! + Math.hypot(from.x - to.x, from.y - to.y);
      if (way < (far.get(to) ?? Infinity) - .01) { far.set(to, way); back.set(to, { from, edge }); queue.push(to); }
    }
    for (const stop of near.keys()) if (isShown(stop) || stop.k === 'start') {
      for (let step = back.get(stop); step; step = back.get(step.from)) shown.add(step.edge);
    }
    roads = shown;
  }

  const extent = Math.max(...solid.map(n => Math.hypot(n.x, n.y))) + 250;
  const view = { x: 0, y: 0, s: 0 };
  const sheet: Partial<Record<Sheet, CanvasImageSource>> = {};
  const listeners = new AbortController();
  const { signal } = listeners;
  let W = 0, H = 0, fit = 0, frameId = 0;
  let hover: Target | null = null;
  let simple = startSimple;

  for (const key of Object.keys(SHEETS) as Sheet[]) {
    const img = new Image();
    img.onload = () => {
      if (signal.aborted) return;
      sheet[key] = key === 'ring' ? brightRing(img) : img;
      draw();
    };
    img.src = `/tree/${SHEETS[key]}.webp`;
  }

  /* ---------- отрисовка ---------- */
  function brightRing(img: HTMLImageElement) {   // исходный круг почти сливается с фоном, осветляем один раз
    const c = document.createElement('canvas');
    c.width = c.height = RING_PX;
    const g = c.getContext('2d')!;
    g.filter = 'brightness(2.2)';
    g.drawImage(img, ...ring, 0, 0, RING_PX, RING_PX);
    return c;
  }

  function draw() {
    if (!frameId) frameId = requestAnimationFrame(paint);
  }

  function sprite(img: CanvasImageSource | undefined, r: Rect | null | undefined, x: number, y: number) {
    if (!img || !r) return;       // у гнёзд самоцветов иконки нет, только рамка
    const w = r[2] * SPRITE, h = r[3] * SPRITE;
    ctx.drawImage(img, r[0], r[1], r[2], r[3], x - w / 2, y - h / 2, w, h);
  }

  function trace(e: Edge) {
    if (roads && !roads.has(e)) return;
    const a = nodes[e[0]], b = nodes[e[1]], foldA = foldedInto(a), foldB = foldedInto(b);
    if (foldA || foldB) {         // связь свёрнутой ветки ведёт прямо к её узлу, внутренние связи скрыты
      if (foldA === foldB) return;
      const from = foldA ?? a, to = foldB ?? b;
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      return;
    }
    ctx.moveTo(a.x, a.y);
    if (e.length === 2) { ctx.lineTo(b.x, b.y); return; }
    const { cx, cy, radius, from, turn } = arcOf(a, b, e[2], e[3]);
    ctx.arc(cx, cy, radius, from, from + turn, turn < 0);
  }

  /** Подложка развёрнутой ветки под курсором: видно её границы, клик по ней сворачивает */
  function drawArea(c: Cluster) {
    const border = Math.max(5, 1 / view.s), lit = c === hover;
    ctx.beginPath();
    c.hull.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = lit ? '#a08a58' : '#3d3625';
    ctx.lineWidth = AREA_PAD * 2;
    ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = lit ? '#1b1a17' : '#11131a';
    ctx.lineWidth = (AREA_PAD - border) * 2;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  function drawCluster(c: Cluster, near: number) {
    const s = view.s, main = c === hover ? '#f0d391' : '#a08a58', light = lightOf(c);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.fillStyle = '#07090c';
    ctx.strokeStyle = main;
    ctx.lineWidth = Math.max(7, 1.2 / s);
    ctx.beginPath(); ctx.arc(0, 0, CLUSTER_R, 0, 7); ctx.fill();
    ctx.globalAlpha = light;
    ctx.stroke();
    if (near < 1) {
      ctx.globalAlpha = (1 - near) * light;
      ctx.fillStyle = c.main.c ?? '#d8cfb8';
      ctx.beginPath(); ctx.arc(0, 0, 84, 0, 7); ctx.fill();
    }
    if (near > 0) {
      ctx.fillStyle = main;
      c.members.forEach((n, i, all) => {   // бусины на кольце: сколько узлов внутри, яркие подошли под поиск и фильтр
        ctx.globalAlpha = near * light;
        if (c.hits?.size) ctx.fillStyle = c.hits.has(n) ? '#ffe2a0' : '#4b412b';
        const a = (i / all.length) * 2 * Math.PI - Math.PI / 2;
        ctx.beginPath(); ctx.arc(Math.cos(a) * CLUSTER_R, Math.sin(a) * CLUSTER_R, 15, 0, 7); ctx.fill();
      });
      ctx.globalAlpha = near * light;
      ctx.save();
      ctx.scale(1.15, 1.15);
      sprite(sheet.skills, c.main.i, 0, 0);
      sprite(sheet.frame, frames[c === hover ? 'notableHover' : 'notable'], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function paint() {
    frameId = 0;
    const dpr = canvas.width / W, s = view.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s * dpr, 0, 0, s * dpr, (W / 2 - view.x * s) * dpr, (H / 2 - view.y * s) * dpr);
    const hw = W / 2 / s, hh = H / 2 / s;
    const seen = (n: { x: number; y: number }, m: number) => Math.abs(n.x - view.x) < hw + m && Math.abs(n.y - view.y) < hh + m;
    const near = Math.min(1, Math.max(0, (s - .075) / .05));   // 0: цветные точки, 1: иконки

    // И над узлами ветки тоже, иначе подложка мигала бы, пока курсор идёт через них
    const active = hover && (hover.k === 'cluster' ? hover : owner.get(hover));
    if (simple && active?.open) drawArea(active);
    ctx.globalAlpha = found ? DIM : 1;
    if (!kept) for (const n of masteries) if (seen(n, 260) && !(simple && foldedInto(n))) sprite(sheet.mastery, n.i, n.x, n.y);
    ctx.globalAlpha = 1;
    if (sheet.ring) ctx.drawImage(sheet.ring, -RING / 2, -RING / 2, RING, RING);

    ctx.beginPath();
    for (const e of edges) if (seen(nodes[e[0]], 1700) || seen(nodes[e[1]], 1700)) trace(e);
    ctx.lineWidth = Math.max(12, .8 / s);
    ctx.strokeStyle = '#544a35';
    ctx.globalAlpha = kept ? .4 : found ? .6 : 1;   // линии остаются, чтобы было видно место на дереве
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (hover) {
      ctx.beginPath();
      if (hover.k !== 'cluster') links.get(hover)?.forEach(trace);
      else if (!hover.open) hover.outer.forEach(trace);
      ctx.lineWidth = Math.max(14, 1.6 / s);
      ctx.strokeStyle = '#d9b466';
      ctx.stroke();
    }

    if (near < 1) {
      for (const n of solid) if (seen(n, 120) && !foldedInto(n) && !isHidden(n)) {
        ctx.globalAlpha = (1 - near) * lightOf(n);
        ctx.fillStyle = n.c ?? '#d8cfb8';
        ctx.beginPath();
        ctx.arc(n.x, n.y, DOT[n.k], 0, 7);
        ctx.fill();
      }
    }
    if (near > 0) {
      for (const n of solid) if (seen(n, 120) && !foldedInto(n) && !isHidden(n)) {
        ctx.globalAlpha = near * lightOf(n);
        sprite(sheet.skills, n.i, n.x, n.y);
        sprite(sheet.frame, frames[n === hover ? `${n.k}Hover` as const : n.k], n.x, n.y);
      }
      ctx.globalAlpha = near;
      ctx.fillStyle = '#b9a67a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 108px "Palatino Linotype", Palatino, Georgia, serif';
      for (const n of starts) (n.n ?? '').split(' / ').forEach((name, i, all) =>
        ctx.fillText(name, n.x * .7, n.y * .76 + (i - (all.length - 1) / 2) * 130));
    }
    ctx.globalAlpha = 1;
    if (simple) {
      const folded = clusters.filter(c => !c.open && !c.hidden && seen(c, 600));
      for (const c of folded) drawCluster(c, near);
      if (near > 0) drawLabels(folded, near);
    }
    if (hover && hover.k !== 'cluster' && near < 1) {
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, DOT[hover.k] + 3 / s, 0, 7);
      ctx.lineWidth = 1.5 / s;
      ctx.strokeStyle = '#f0d391';
      ctx.stroke();
    }
  }

  /* ---------- камера ---------- */
  const limit = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  function clamp() {
    view.s = limit(view.s, fit * .8, MAX_ZOOM);
    view.x = limit(view.x, -extent, extent);
    view.y = limit(view.y, -extent, extent);
  }
  function zoom(px: number, py: number, k: number) {   // точка под курсором остаётся на месте
    const wx = view.x + (px - W / 2) / view.s, wy = view.y + (py - H / 2) / view.s;
    view.s = limit(view.s * k, fit * .8, MAX_ZOOM);
    view.x = wx - (px - W / 2) / view.s;
    view.y = wy - (py - H / 2) / view.s;
    clamp();
    draw();
  }
  function resize() {
    const wasFit = !view.s || Math.abs(view.s - fit) < 1e-6, dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    fit = Math.min(W, H) / 2 / extent;
    if (wasFit) view.s = fit;
    clamp();
    point(null);
    draw();
  }

  /* ---------- наведение ---------- */
  function point(target: Target | null, x = 0, y = 0) {
    if (target !== hover) {
      hover = target;
      draw();
      if (!fingers.size) canvas.dataset.cursor = !target ? '' : target.k === 'cluster' ? 'act' : 'over';
      if (!target) onHover(null);
    }
    if (!target) return;
    if (target.k !== 'cluster') onHover({ title: target.n ?? '', lines: target.s ?? [], x, y });
    else if (target.open) onHover({ title: target.title, lines: [], action: 'Click to collapse', x, y });
    else onHover({ title: target.title, lines: target.hits ? [target.hint, `${target.hits.size} of ${target.members.length} nodes match`] : [target.hint], total: { caption: `All ${target.members.length} nodes together:`, lines: target.total }, action: 'Click to expand', x, y });
  }
  function press(target: Target | null, x: number, y: number) {
    if (target?.k !== 'cluster') { point(target, x, y); return; }
    point(null);
    target.open = !target.open;
    layRoads();
    if (target.open && view.s < READABLE * .45) {   // издалека содержимое ветки не разглядеть
      view.x = target.x;
      view.y = target.y;
      view.s = READABLE;
    }
    draw();
  }
  function pick(px: number, py: number, slack: number): Target | null {
    const x = view.x + (px - W / 2) / view.s, y = view.y + (py - H / 2) / view.s;
    let fold: Cluster | null = null, dist = Math.max(CLUSTER_R + 20, slack / view.s);
    if (simple) for (const c of clusters) if (!c.open && !c.hidden) {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < dist) { fold = c; dist = d; }
    }
    if (fold) return fold;
    let best: SolidNode | null = null;
    dist = Infinity;
    for (const n of solid) {
      if (foldedInto(n) || isHidden(n)) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < Math.max(RADIUS[n.k], slack / view.s) && d < dist) { best = n; dist = d; }
    }
    if (best || !simple) return best;
    // Мимо узлов: может быть, это подложка развёрнутой ветки
    let area: Cluster | null = null;
    dist = AREA_PAD;
    for (const c of clusters) if (c.open && !c.hidden) {
      const d = distanceTo(c.hull, x, y);
      if (d < dist) { area = c; dist = d; }
    }
    return area;
  }

  /* ---------- мышь, касания, клавиатура ---------- */
  const fingers = new Map<number, { x: number; y: number }>();
  let moved = 0;

  canvas.addEventListener('pointerdown', e => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    if (!fingers.size) moved = 0;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }, { signal });

  canvas.addEventListener('pointermove', e => {
    const p = fingers.get(e.pointerId);
    if (!p) {
      if (e.pointerType !== 'touch') point(pick(e.clientX, e.clientY, 5), e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    moved += Math.hypot(dx, dy);
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    const before = other ? Math.hypot(p.x - other.x, p.y - other.y) : 0;
    p.x = e.clientX; p.y = e.clientY;
    if (moved < 4) return;
    point(null);
    canvas.dataset.cursor = 'drag';
    const share = other ? 2 : 1;
    view.x -= dx / view.s / share;
    view.y -= dy / view.s / share;
    if (other && before) zoom((p.x + other.x) / 2, (p.y + other.y) / 2, Math.hypot(p.x - other.x, p.y - other.y) / before);
    clamp();
    draw();
  }, { signal });

  function release(e: PointerEvent) {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    canvas.dataset.cursor = '';
    if (e.type === 'pointerup' && moved < 4) press(pick(e.clientX, e.clientY, e.pointerType === 'touch' ? 14 : 5), e.clientX, e.clientY);
  }
  canvas.addEventListener('pointerup', release, { signal });
  canvas.addEventListener('pointercancel', release, { signal });
  canvas.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') point(null); }, { signal });

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? H : 1);
    zoom(e.clientX, e.clientY, Math.exp(-limit(px, -240, 240) * (e.ctrlKey ? .008 : .0018)));
    point(pick(e.clientX, e.clientY, 5), e.clientX, e.clientY);
  }, { passive: false, signal });

  canvas.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey) return;
    const step = 90 / view.s;
    switch (e.key) {
      case 'ArrowLeft': view.x -= step; break;
      case 'ArrowRight': view.x += step; break;
      case 'ArrowUp': view.y -= step; break;
      case 'ArrowDown': view.y += step; break;
      case '+': case '=': zoom(W / 2, H / 2, 1.3); break;
      case '-': zoom(W / 2, H / 2, 1 / 1.3); break;
      default: return;
    }
    e.preventDefault();
    clamp();
    point(null);
    draw();
  }, { signal });

  addEventListener('resize', resize, { signal });
  resize();

  return {
    /** keep: какие узлы оставить, find: какие выделить; null значит все */
    show(keep: Set<number> | null, find: Set<number> | null) {
      const pickNodes = (ids: Set<number> | null) => ids && new Set([...ids].map(i => nodes[i]));
      kept = pickNodes(keep);
      found = pickNodes(find);
      for (const c of clusters) {
        c.hidden = c.members.every(isHidden);
        c.hits = kept || found ? new Set(c.members.filter(n => !isHidden(n) && (!found || found.has(n)))) : null;
      }
      layRoads();
      point(null);
      draw();
    },
    setSimple(on: boolean) {
      if (on === simple) return;
      simple = on;
      point(null);
      for (const c of clusters) c.open = !on;
      layRoads();
      draw();
    },
    destroy() {
      listeners.abort();
      cancelAnimationFrame(frameId);
    },
  };
}

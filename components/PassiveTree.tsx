'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { portrait, weightsOf, type Ascendancy } from '@/lib/ascendancies';
import { createRules, EMPTY, type Build, type Mark, type Marks } from '@/lib/build';
import { classTree } from '@/lib/class-tree';
import { orderOf } from '@/lib/order';
import { createTreeView, type Hover } from '@/lib/tree-view';
import { filterNodes, findNodes } from '@/lib/tree-search';
import type { TreeData } from '@/lib/tree-types';
import AttributeMenu from './AttributeMenu';
import BuildPanel from './BuildPanel';
import Planner from './Planner';
import Rich from './Rich';
import Summary from './Summary';
import Toolbar from './Toolbar';
import Transparency from './Transparency';
import UseInGame from './UseInGame';
import styles from './PassiveTree.module.css';

const SAVED = 'simple-exile-build', SAVED_OTHERS = 'simple-exile-other-nodes', SAVED_NOW = 'simple-exile-points-now', SAVED_CLASSES = 'simple-exile-classes', SAVED_MARKS = 'simple-exile-marks', SAVED_HAND = 'simple-exile-by-hand', SAVED_AUTO = 'simple-exile-auto';
const GAP = 18, EDGE = 12;

function Tooltip({ hover }: { hover: Hover }) {
  const ref = useRef<HTMLDivElement>(null);

  // Размер известен только после отрисовки, поэтому ставим на место до показа кадра
  useLayoutEffect(() => {
    const el = ref.current!, w = el.offsetWidth, h = el.offsetHeight;
    const x = hover.x + GAP + w > innerWidth - EDGE ? hover.x - GAP - w : hover.x + GAP;
    const y = hover.y + GAP + h > innerHeight - EDGE ? hover.y - GAP - h : hover.y + GAP;
    el.style.transform = `translate(${Math.round(Math.max(EDGE, Math.min(x, innerWidth - w - EDGE)))}px, ${Math.round(Math.max(EDGE, y))}px)`;
    el.style.visibility = 'visible';
  }, [hover]);

  return (
    <div ref={ref} className={styles.tip} role="tooltip">
      <b><Rich text={hover.title} /></b>
      {hover.lines.map((line, i) => <p key={i}><Rich text={line} /></p>)}
      {hover.total && (
        <div className={styles.total}>
          <p>{hover.total.caption}</p>
          <ul>{hover.total.lines.map((line, i) => <li key={i}><Rich text={line} /></li>)}</ul>
        </div>
      )}
      {hover.action && <p className={styles.action}>{hover.action}</p>}
    </div>
  );
}

/** Часть экрана, которую не закрывают панели */
function freeArea(labels = false) {
  const area = clearArea(), side = labels ? Math.min(60, (area.right - area.left) * .1) : 0;   // поля, чтобы подписи у края не обрезались
  return { left: area.left + side, right: area.right - side, top: area.top, bottom: area.bottom - side / 3 };
}
function clearArea() {
  const own = document.querySelector('#build')?.getBoundingClientRect(), form = document.querySelector('#planner')?.getBoundingClientRect();
  // Подсказка выбора Keystone стоит то сверху, то снизу
  const bar = document.querySelector('#keystone-bar')?.getBoundingClientRect(), above = bar && bar.top < innerHeight / 2 ? bar.bottom + 12 : 0;
  if (innerWidth <= 979) return { left: 0, right: innerWidth, top: Math.max(172, above), bottom: own?.top ?? innerHeight };
  return { left: form?.right ?? 0, right: own?.left ?? innerWidth, top: Math.max(124, above), bottom: bar && !above ? bar.top : innerHeight - 30 };
}

export default function PassiveTree() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<ReturnType<typeof createTreeView> | null>(null);
  /** общее дерево, как в выгрузке */
  const [base, setTree] = useState<TreeData | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [failed, setFailed] = useState(false);
  const [simple, setSimple] = useState(true);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  /** сборка и прошлые её состояния для Undo */
  const [{ build, past }, setBuilds] = useState<{ build: Build; past: Build[] }>({ build: EMPTY, past: [] });
  const [ascendancies, setAscendancies] = useState<Ascendancy[]>([]);
  /** выбранные восхождения, не больше одного на каждый старт. У тех, кто заходил раньше, тут могут быть названия классов */
  const [classes, setClasses] = useState<string[]>([]);
  const [others, setOthers] = useState(10);   // на слайдере это 90% прозрачности
  /** идёт подбор */
  const [building, setBuilding] = useState(false);
  /** сколько очков у игрока сейчас; null: показываем сборку целиком */
  const [now, setNow] = useState<number | null>(null);
  /** итог подбора виден, пока на дереве именно эта сборка */
  const [planned, setPlanned] = useState<{ build: Build; report: string[] } | null>(null);
  /** Keystone для подбора и режим, в котором их выбирают на дереве */
  const [keystones, setKeystones] = useState<number[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [marks, setMarks] = useState<Marks>(new Map());
  /** клики берут узлы вручную; иначе ставят пометки для подбора */
  const [byHand, setByHand] = useState(false);
  /** растёт, когда пометки требуют перестроить дерево */
  const [rebuild, setRebuild] = useState(0);
  /** Деревья, которые собрал подбор: только их и можно перестраивать без спроса */
  const [auto] = useState(() => new WeakSet<Build>());
  /** узел Attribute, у которого открыто меню */
  const [asked, setAsked] = useState<{ node: number; x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => { setAsked(null); canvasRef.current?.focus({ preventScroll: true }); }, []);
  const rules = useMemo(() => base && createRules(base), [base]);
  const change = useCallback((next: (build: Build) => Build) => setBuilds(now => {
    const build = next(now.build);
    return build === now.build ? now : { build, past: [...now.past, now.build].slice(-100) };
  }), []);

  const choose = useCallback((start: number | null) => { setNow(null); change(() => ({ ...EMPTY, start })); }, [change]);

  const classOf = (start: number) => {
    const names = rules?.starts.find(s => s.index === start)?.names ?? [];
    return names.length === 1 ? names[0] : names.find(name => classes.some(c => classNamed(c) === name));
  };
  const classNamed = (pick: string) => ascendancies.find(a => a.name === pick)?.class ?? pick;
  const ascendancyOf = (start: number | null) => {
    const names = rules?.starts.find(s => s.index === start)?.names ?? [];
    return ascendancies.find(a => classes.includes(a.name) && names.includes(a.class));
  };
  const ascendancy = ascendancyOf(build.start);
  /** дерево выбранного класса: у некоторых часть узлов у старта своя */
  const tree = base && classTree(base, build.start === null ? undefined : classOf(build.start));
  function pickAscendancy(picked: Ascendancy) {
    const same = rules?.starts.find(s => s.names.includes(picked.class))?.names ?? [];
    const next = [...classes.filter(c => !same.includes(classNamed(c))), picked.name];
    setClasses(next);
    if (rules?.starts.some(s => s.index === build.start && s.names.includes(picked.class))) setPlanned(null);   // узлы сменились, итог подбора уже не про них
    try { localStorage.setItem(SAVED_CLASSES, next.join(',')); } catch { /* не запомнится, и ладно */ }
  }

  /** Клик: желанный или без пометки. Двойной клик: запрещён или без пометки; первый его клик при этом отменяется */
  const firstRef = useRef<{ node: number; was: Mark | undefined; at: number } | null>(null);
  function mark(node: number, double: boolean) {
    const first = firstRef.current, now = performance.now(), was = double && first?.node === node && now - first.at < 1000 ? first.was : marks.get(node);
    firstRef.current = double ? null : { node, was, at: now };
    const next = new Map(marks), to: Mark | undefined = double ? (was === 'ban' ? undefined : 'ban') : was ? undefined : 'want';
    if (to) next.set(node, to); else next.delete(node);
    setMarks(next);
    // Дерево уже такое, как просят: перестраивать незачем
    const fits = to === 'want' ? build.taken.has(node) : to === 'ban' ? !build.taken.has(node) : was === 'want' && !build.taken.has(node);
    if ((!fits && auto.has(build)) || building) setRebuild(n => n + 1);
  }
  const markRef = useRef(mark);
  useEffect(() => { markRef.current = mark; });

  const undo = () => setBuilds(now => now.past.length ? { build: now.past[now.past.length - 1], past: now.past.slice(0, -1) } : now);
  const goTo = (points: number) => setNow(points < order.length ? points : null);
  function dim(percent: number) {
    setOthers(percent);
    try { localStorage.setItem(SAVED_OTHERS, String(percent)); } catch { /* не запомнится, и ладно */ }
  }
  function clear() { setNow(null); change(now => ({ ...EMPTY, start: now.start })); }

  useEffect(() => {
    const abort = new AbortController();
    const load = async <T,>(file: string) => {
      const res = await fetch(`/tree/${file}`, { signal: abort.signal });
      if (!res.ok) throw new Error(`${file}: ${res.status}`);
      return res.json() as Promise<T>;
    };
    Promise.all([load<TreeData>('tree.json'), load<Ascendancy[]>('ascendancies.json')])
      .then(([data, list]) => {
        setAscendancies(list);
        let saved = null;
        try {
          saved = localStorage.getItem(SAVED);
          const light = Number(localStorage.getItem(SAVED_OTHERS));
          if (light >= 10 && light <= 100) setOthers(light);
          setClasses(localStorage.getItem(SAVED_CLASSES)?.split(',') ?? []);
          const points = localStorage.getItem(SAVED_NOW);
          if (points !== null && Number(points) >= 0) setNow(Math.floor(Number(points)));
        } catch { /* хранилище запрещено: начнём с пустой сборки */ }
        const loaded = createRules(data).unpack(saved), at = new Map(data.ids.map((id, i) => [id, i]));
        try {
          if (localStorage.getItem(SAVED_AUTO)) auto.add(loaded);
          setByHand(!!localStorage.getItem(SAVED_HAND));
          const { marks: old = {}, keystones: big = [] } = JSON.parse(localStorage.getItem(SAVED_MARKS) ?? '{}');
          setMarks(new Map(Object.entries(old).flatMap(([id, m]): [number, Mark][] => at.has(id) && (m === 'want' || m === 'ban') ? [[at.get(id)!, m]] : [])));
          setKeystones(big.flatMap((id: string) => at.get(id) ?? []));
        } catch { /* пометок нет или они испорчены: начнём без них */ }
        setBuilds({ build: loaded, past: [] });
        setTree(data);
      })
      .catch(err => {
        if (abort.signal.aborted) return;
        console.error(err);
        setFailed(true);
      });
    return () => abort.abort();
  }, [auto]);

  useEffect(() => {
    if (!base || !rules || !canvasRef.current) return;
    const view = viewRef.current = createTreeView(canvasRef.current, base, rules, true, setHover, node => change(build => rules.press(build, node)),
      (node, x, y) => setAsked({ node, x, y }),
      node => setKeystones(list => list.includes(node) ? list.filter(k => k !== node) : [...list, node]),
      (node, double) => markRef.current(node, double));
    return () => { view.destroy(); viewRef.current = null; };
  }, [base, rules, change]);
  useEffect(() => { if (tree) viewRef.current?.setNodes(tree.nodes); }, [tree]);

  const image = ascendancy ? portrait(ascendancy) : null;
  useEffect(() => viewRef.current?.setPortrait(image), [base, image]);

  const allKeystones = useMemo(() => tree && new Set(tree.nodes.flatMap((n, i) => n.k === 'keystone' ? [i] : [])), [tree]);
  const kept = useMemo(() => tree && filterNodes(tree, picked), [tree, picked]);
  const found = useMemo(() => tree && findNodes(tree, query, simple), [tree, query, simple]);
  useEffect(() => viewRef.current?.setSimple(simple), [tree, simple]);
  useEffect(() => viewRef.current?.setOthers(others / 100), [tree, others]);
  useEffect(() => viewRef.current?.setBuilding(building), [tree, building]);
  useEffect(() => viewRef.current?.setGuide(!byHand), [tree, byHand]);
  useEffect(() => viewRef.current?.setMarks(marks), [tree, marks]);
  // Порядок важен: сначала режим, потом что показывать
  useEffect(() => viewRef.current?.setKeystones(choosing ? new Set(keystones) : null), [tree, choosing, keystones]);
  useEffect(() => viewRef.current?.show(choosing ? allKeystones : kept, choosing ? null : found), [tree, choosing, allKeystones, kept, found]);
  useEffect(() => {
    if (!rules) return;
    viewRef.current?.setBuild(build);
    try { localStorage.setItem(SAVED, rules.pack(build)); if (auto.has(build)) localStorage.setItem(SAVED_AUTO, '1'); else localStorage.removeItem(SAVED_AUTO); } catch { /* сборка просто не переживёт перезагрузку */ }
  }, [rules, build, auto]);
  useEffect(() => {
    if (!base) return;
    try {
      localStorage.setItem(SAVED_MARKS, JSON.stringify({ marks: Object.fromEntries([...marks].map(([i, m]) => [base.ids[i], m])), keystones: keystones.map(i => base.ids[i]) }));
      if (byHand) localStorage.setItem(SAVED_HAND, '1'); else localStorage.removeItem(SAVED_HAND);
    } catch { /* не запомнится, и ладно */ }
  }, [base, marks, keystones, byHand]);

  const order = useMemo(() => tree ? orderOf(tree, build, ascendancy && weightsOf(tree, ascendancy)) : [], [tree, build, ascendancy]);
  /** Сколько уже взято, если показываем прокачку; всё взято значит показывать нечего */
  const step = now !== null && now < order.length ? now : null;
  useEffect(() => viewRef.current?.setStage(order, step), [tree, order, step]);
  const current = useMemo((): Build => {
    if (step === null) return build;
    const taken = new Set(order.slice(0, step));
    return { start: build.start, taken, attributes: new Map([...build.attributes].filter(([i]) => taken.has(i))) };
  }, [build, order, step]);
  useEffect(() => {
    if (!tree) return;
    try { if (now === null) localStorage.removeItem(SAVED_NOW); else localStorage.setItem(SAVED_NOW, String(now)); } catch { /* не запомнится, и ладно */ }
  }, [tree, now]);

  // Сохранённую сборку сразу показываем в свободной части экрана; дальше камерой управляет игрок
  const framed = useRef(false);
  useEffect(() => {
    if (!tree || framed.current) return;
    framed.current = true;
    if (build.taken.size) requestAnimationFrame(() => viewRef.current?.frame(build, freeArea()));
  }, [tree, build]);

  const count = kept && found ? [...found].filter(i => kept.has(i)).length : (found ?? kept)?.size;

  const className = tree && build.start !== null ? classOf(build.start) ?? tree.nodes[build.start].n ?? '' : '';
  /** На широком экране стоит в форме под Build it, на узком в My build */
  const game = (place: string) => tree && <UseInGame className={place} tree={tree} build={build} order={order} name={className} ascendancy={ascendancy} />;

  if (failed) return <p className={styles.error} role="alert">Couldn&apos;t load the tree. Refresh the page to try again.</p>;

  return (
    <>
      <canvas ref={canvasRef} className={styles.canvas} tabIndex={0} role="img" aria-label="Path of Exile 2 passive skill tree" />
      {base && tree && rules && (
        <>
        <div className={styles.left}>
        <Planner base={base} starts={rules.starts} classOf={classOf} ascendancies={ascendancies} ascendancyOf={ascendancyOf} onAscendancy={pickAscendancy} build={build} filter={picked} onStart={choose} onBusy={setBuilding} report={planned?.build === build ? planned.report : null}
          marks={marks} onClearMarks={again => { setMarks(new Map()); if (again && auto.has(build)) setRebuild(n => n + 1); }} byHand={byHand} onByHand={setByHand} rebuild={rebuild} restore={auto.has(build)}
          keystones={keystones} onKeystones={setKeystones} choosing={choosing}
          onChoosing={on => { setChoosing(on); if (on && allKeystones) requestAnimationFrame(() => viewRef.current?.frame({ ...EMPTY, taken: allKeystones }, freeArea(true))); }}
          onDone={(next, report, again) => { auto.add(next); change(() => next); setNow(null); setPlanned({ build: next, report }); if (!again) requestAnimationFrame(() => viewRef.current?.frame(next, freeArea())); }}>
          {game(styles.game)}
        </Planner>
        </div>
        <div id="build" className={styles.right}>
        <Transparency className={styles.transparency} light={others} onLight={dim} />
        <BuildPanel guide={!byHand} build={build} name={ascendancy ? `${ascendancy.name}, ${className}` : className} image={ascendancy && portrait(ascendancy, true)} now={step ?? order.length} onNow={goTo} canUndo={past.length > 0}
          others={others} onOthers={dim}
          report={planned?.build === build ? planned.report : null}
          onUndo={undo}
          onClear={clear}>
          {game(styles.gameNarrow)}
        </BuildPanel>
        <Summary guide={!byHand} tree={tree} build={current} note={step === null ? undefined : `With ${step} of ${order.length} points`} />
        </div>
        </>
      )}
      <Toolbar bonuses={tree?.bonuses ?? []} query={query} onQuery={text => { setChoosing(false); setQuery(text); }} picked={picked} onPicked={list => { setChoosing(false); setPicked(list); }}
        simple={simple} onSimple={setSimple} spent={build.taken.size} now={step ?? order.length} onNow={goTo} onUndo={past.length ? undo : undefined} onClear={build.taken.size ? clear : undefined} count={count} />
      {hover && !asked && <Tooltip hover={hover} />}
      {asked && tree && rules && (
        <AttributeMenu key={asked.node} x={asked.x} y={asked.y} plan={rules.plan(build, asked.node)} chosen={build.attributes.get(asked.node)} startName={start => classOf(start) ?? tree.nodes[start].n ?? ''} starting={build.start === null}
          onChoose={attribute => { change(build => rules.choose(build, asked.node, attribute)); closeMenu(); }}
          onRemove={() => { change(build => rules.press(build, asked.node)); closeMenu(); }}
          onClose={closeMenu} />
      )}
    </>
  );
}

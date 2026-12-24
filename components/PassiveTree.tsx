'use client';

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createTreeView, type Hover } from '@/lib/tree-view';
import { filterNodes, findNodes } from '@/lib/tree-search';
import type { TreeData } from '@/lib/tree-types';
import Toolbar from './Toolbar';
import styles from './PassiveTree.module.css';

const GAP = 18, EDGE = 12;

/** [Id|Текст] и [Текст] — разметка ключевых слов в данных GGG */
function Rich({ text }: { text: string }) {
  return text.split(/(\[[^\]]+\])/).map((part, i) =>
    part.startsWith('[') ? <em key={i}>{part.slice(1, -1).split('|').pop()}</em> : <Fragment key={i}>{part}</Fragment>);
}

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

export default function PassiveTree() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<ReturnType<typeof createTreeView> | null>(null);
  const [tree, setTree] = useState<TreeData | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [failed, setFailed] = useState(false);
  const [simple, setSimple] = useState(true);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    const abort = new AbortController();
    fetch('/tree/tree.json', { signal: abort.signal })
      .then(res => {
        if (!res.ok) throw new Error(`tree.json: ${res.status}`);
        return res.json() as Promise<TreeData>;
      })
      .then(setTree)
      .catch(err => {
        if (abort.signal.aborted) return;
        console.error(err);
        setFailed(true);
      });
    return () => abort.abort();
  }, []);

  useEffect(() => {
    if (!tree || !canvasRef.current) return;
    const view = viewRef.current = createTreeView(canvasRef.current, tree, true, setHover);
    return () => { view.destroy(); viewRef.current = null; };
  }, [tree]);

  const kept = useMemo(() => tree && filterNodes(tree, picked), [tree, picked]);
  const found = useMemo(() => tree && findNodes(tree, query, simple), [tree, query, simple]);
  useEffect(() => viewRef.current?.setSimple(simple), [tree, simple]);
  useEffect(() => viewRef.current?.show(kept, found), [tree, kept, found]);

  const count = kept && found ? [...found].filter(i => kept.has(i)).length : (found ?? kept)?.size;

  if (failed) return <p className={styles.error} role="alert">Couldn&apos;t load the tree. Refresh the page to try again.</p>;

  return (
    <>
      <canvas ref={canvasRef} className={styles.canvas} tabIndex={0} role="img" aria-label="Path of Exile 2 passive skill tree" />
      <Toolbar bonuses={tree?.bonuses ?? []} query={query} onQuery={setQuery} picked={picked} onPicked={setPicked}
        simple={simple} onSimple={setSimple} count={count} />
      {hover && <Tooltip hover={hover} />}
    </>
  );
}

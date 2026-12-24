'use client';

import { useMemo, useState } from 'react';
import type { Build } from '@/lib/build';
import { summarize } from '@/lib/summary';
import type { TreeData } from '@/lib/tree-types';
import Rich from './Rich';
import styles from './Summary.module.css';

/** Всё, что даёт сборка. На широком экране список открыт всегда, на узком по кнопке */
export default function Summary({ guide, tree, build, note }: { /** клики ставят пометки, а не берут узлы */ guide: boolean; tree: TreeData; build: Build; /** о какой части сборки речь */ note?: string }) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => summarize(tree, build), [tree, build]);
  return (
    <section id="summary" className={styles.panel} aria-label="Total bonuses" data-open={open}>
      <h2 className={styles.title}>Total bonuses{note && <small>{note}</small>}</h2>
      <button type="button" className={styles.toggle} aria-expanded={open} aria-controls="summary-list" onClick={() => setOpen(!open)}>
        <b>Total bonuses{note && <small>{note}</small>}</b><span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      <div id="summary-list" className={styles.list} tabIndex={0} role="group" aria-label="List of bonuses">
        {groups.length ? groups.map(g => (
          <div key={g.title} className={styles.group}>
            <h3>{g.title}</h3>
            <ul>{g.lines.map(line => <li key={line}><Rich text={line} /></li>)}</ul>
          </div>
        )) : <p>{guide ? 'Press Build it to get a tree.' : 'Click a node to take it with the path to it.'} Everything your nodes give adds up here.</p>}
      </div>
    </section>
  );
}

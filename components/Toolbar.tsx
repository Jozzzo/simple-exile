'use client';

import { useEffect, useRef, useState } from 'react';
import type { BonusData } from '@/lib/tree-types';
import styles from './Toolbar.module.css';

interface Props {
  bonuses: BonusData[];
  query: string;
  onQuery: (query: string) => void;
  picked: string[];
  onPicked: (picked: string[]) => void;
  simple: boolean;
  onSimple: (on: boolean) => void;
  /** сколько узлов подошло; undefined, если ничего не ищем */ count?: number;
}

export default function Toolbar({ bonuses, query, onQuery, picked, onPicked, simple, onSimple, count }: Props) {
  const [open, setOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Клик мимо панели и Escape закрывают список
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!barRef.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    addEventListener('pointerdown', away);
    addEventListener('keydown', escape);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', escape); };
  }, [open]);

  const toggle = (title: string) => onPicked(picked.includes(title) ? picked.filter(t => t !== title) : [...picked, title]);
  const groups = [...new Set(bonuses.map(b => b.group))];

  return (
    <div ref={barRef} className={styles.bar}>
      <div className={styles.row}>
        <input className={styles.search} type="search" value={query} onChange={e => onQuery(e.target.value)}
          placeholder="Search nodes" aria-label="Search nodes by name or effect" autoComplete="off" spellCheck={false} />
        <button ref={buttonRef} type="button" className={styles.button} aria-expanded={open} aria-controls="bonus-filter" onClick={() => setOpen(!open)}>
          Filter{picked.length > 0 && ` (${picked.length})`}
        </button>
        <label className={styles.switch}>
          <input type="checkbox" role="switch" checked={simple} onChange={e => onSimple(e.target.checked)} />
          Simple view
        </label>
      </div>

      {open && (
        <div id="bonus-filter" className={styles.panel}>
          <p className={styles.hint}>Show only nodes that give any of these:</p>
          {groups.map(group => (
            <fieldset key={group} className={styles.group}>
              <legend>{group}</legend>
              <div className={styles.options}>
                {bonuses.filter(b => b.group === group).map(b => (
                  <label key={b.title} className={styles.option}>
                    <input type="checkbox" checked={picked.includes(b.title)} onChange={() => toggle(b.title)} />
                    {b.title} <span>{b.nodes.length}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      <div className={styles.status}>
        {picked.map(title => (
          <button key={title} type="button" className={styles.chip} aria-label={`Remove ${title}`} onClick={() => toggle(title)}>
            {title}<span aria-hidden="true">×</span>
          </button>
        ))}
        {picked.length > 1 && <button type="button" className={styles.clear} onClick={() => onPicked([])}>Clear all</button>}
        <span role="status">{count !== undefined && <span className={styles.count}>{count ? `${count} node${count === 1 ? '' : 's'}` : 'Nothing found'}</span>}</span>
      </div>
    </div>
  );
}

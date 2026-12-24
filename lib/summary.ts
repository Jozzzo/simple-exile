import { ATTRIBUTES, sumAttributes, type Build } from './build';
import type { TreeData } from './tree-types';

export interface SummaryGroup { title: string; lines: string[] }

/** Числа, которые можно складывать: не срок и не расстояние. То же правило в scripts/build-tree.py у кластеров */
const AMOUNT = /\d+(?:\.\d+)?(?![\d.]| ?(?:seconds?|metres?)\b)/g;
/** То же число, но не внутри идентификатора разметки [Id|Текст] */
const OUTSIDE_ID = new RegExp(`(\\[[^\\]|]*\\|)|${AMOUNT.source}`, 'g');
const plain = (text: string) => text.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1');
/** В одном эффекте GGG бывает несколько строк; строка с маленькой буквы или после «up to» продолжает предыдущую */
export const linesOf = (effect: string) => effect.split(/(?<!up to)\n(?=[[A-Z0-9+-])/);
const FLAT = /^\+\d+ to (all Attributes|(Strength|Dexterity|Intelligence)( and (Strength|Dexterity|Intelligence))?)$/;

/** Все бонусы сборки: одинаковые сложены и разложены по группам фильтра */
export function summarize(tree: TreeData, build: Build): SummaryGroup[] {
  const sums = new Map<string, { line: string; sum: number; count: number; canSum: boolean }>();
  const keystones: string[] = [];
  let sockets = 0;
  for (const i of build.taken) {
    const n = tree.nodes[i];
    if (n.k === 'jewel') sockets++;
    if (n.k === 'keystone') { keystones.push(`[${n.n}]: ${(n.s ?? []).join(' ')}`); continue; }
    if (build.attributes.has(i)) continue;
    for (const line of (n.s ?? []).flatMap(linesOf)) {
      const text = plain(line);
      if (FLAT.test(text)) continue;            // характеристики считаем отдельно вместе с узлами Attribute
      const numbers = text.match(AMOUNT) ?? [];
      // more и less перемножаются, а при нескольких числах неясно, какое складывать
      const canSum = numbers.length === 1 && !/\b(more|less)\b/.test(text);
      const key = canSum ? text.replace(AMOUNT, '#') : text;
      const same = sums.get(key) ?? { line, sum: 0, count: 0, canSum };
      same.count++;
      if (canSum) same.sum += Number(numbers[0]);
      sums.set(key, same);
    }
  }

  const byGroup = new Map<string, { text: string; count: number }[]>();
  for (const { line, sum, count, canSum } of sums.values()) {
    const text = canSum ? line.replace(OUTSIDE_ID, (all, id) => id ?? String(Math.round(sum * 100) / 100)) : count > 1 ? `${line} (×${count})` : line;
    const group = tree.effects[line] ?? 'Other';
    byGroup.set(group, [...byGroup.get(group) ?? [], { text, count }]);
  }
  const attributes = sumAttributes(tree, build).flatMap((v, k) => v ? [`+${v} to [${ATTRIBUTES[k]}]`] : []);
  const order = [...new Set(tree.bonuses.map(b => b.group)), 'Other'];
  return [
    { title: 'Attributes', lines: attributes },
    { title: 'Keystones', lines: keystones.sort() },
    ...order.map(title => ({ title, lines: (byGroup.get(title) ?? []).sort((a, b) => b.count - a.count || (plain(a.text) < plain(b.text) ? -1 : 1)).map(l => l.text) })),
    { title: 'Jewels', lines: sockets ? [`${sockets} [Jewel Socket${sockets === 1 ? '' : 's'}]`] : [] },
  ].filter(g => g.lines.length);
}

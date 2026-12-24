import type { Build } from './build';
import type { TreeData } from './tree-types';

const KEYSTONE = .05;             // в конце: у них есть цена, к которой персонаж в начале не готов
const JEWEL = 1;                  // пустое гнездо полезно, только когда есть самоцвет
const PLAIN = .5;                 // узел, эффекта которого нет ни в одном бонусе
const TRAVEL = .3;                // узел Attribute: в основном дорога

/** В каком порядке брать узлы сборки: раньше те, что больше дают именно ей. weights: веса узлов для восхождения. Начало списка любой длины связано со стартом. */
export function orderOf(tree: TreeData, { start, taken }: Build, weights?: Float64Array): number[] {
  if (start === null) return [];
  const near = new Map<number, number[]>([start, ...taken].map(i => [i, []]));
  for (const [a, b] of tree.edges) if (near.has(a) && near.has(b)) { near.get(a)!.push(b); near.get(b)!.push(a); }
  for (const list of near.values()) list.sort((a, b) => a - b);   // порядок не зависит от того, как собирали

  // Тема сборки: чем больше узлов дают бонус, тем раньше он нужен
  const value = new Map<number, number>();
  const shared = tree.bonuses.map(b => b.nodes.flatMap((i, k) => taken.has(i) ? [[i, b.worth[k]]] : []));
  const most = Math.max(1, ...shared.map(list => list.length));
  for (const list of shared) for (const [i, amount] of list) value.set(i, (value.get(i) ?? 0) + amount * (1 + 2 * list.length / most));
  const hubs = new Set(tree.hubs);
  const worth = (i: number) => {
    const { k } = tree.nodes[i];
    return hubs.has(i) ? TRAVEL : k === 'keystone' ? KEYSTONE : k === 'jewel' ? JEWEL : (value.get(i) ?? PLAIN) + (weights?.[i] ?? 0);
  };

  const order: number[] = [], have = new Set([start]);
  while (order.length < taken.size) {
    // Кратчайшие дороги от того, что уже взято; из равных та, что полезнее
    const steps = new Map([...have].map(i => [i, 0])), gain = new Map([...have].map(i => [i, 0])), back = new Map<number, number>();
    const queue = [...have];
    let best = -1, rate = -1;
    for (const i of queue) {
      if (!have.has(i) && gain.get(i)! / steps.get(i)! > rate + 1e-9) { best = i; rate = gain.get(i)! / steps.get(i)!; }
      for (const j of near.get(i)!) if (!have.has(j)) {
        const step = steps.get(i)! + 1, sum = gain.get(i)! + worth(j), known = steps.get(j);
        if (known !== undefined && (known < step || gain.get(j)! >= sum)) continue;
        if (known === undefined) queue.push(j);
        steps.set(j, step); gain.set(j, sum); back.set(j, i);
      }
    }
    if (best < 0) break;            // остальное не связано со стартом, такого быть не должно
    const path: number[] = [];
    for (let i = best; !have.has(i); i = back.get(i)!) path.unshift(i);
    for (const i of path) { have.add(i); order.push(i); }
  }
  return order;
}

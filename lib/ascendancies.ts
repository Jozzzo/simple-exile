import type { TreeData } from './tree-types';

/** Запись public/tree/ascendancies.json, его собирает scripts/ascendancies.py */
export interface Ascendancy {
  /** имя у GGG, его ждёт файл .build */ id: string;
  name: string;
  class: string;
  /** имя картинки в public/ascendancies */ image: string;
  /** что собирать, если игрок не выбрал бонусы сам */ features: string[];
  /** бонус -> насколько он близок восхождению, от 0 до 1 */ themes: Record<string, number>;
  /** номер узла у GGG -> его вес для восхождения; чего нет, то 0 */ weights: Record<string, number>;
}

export const portrait = (a: Ascendancy, small = false) => `/ascendancies/${a.image}${small ? '-small' : ''}.webp`;

const cache = new WeakMap<Ascendancy, { ids: string[]; weights: Float64Array }>();

/** Веса в порядке tree.nodes. Для одного восхождения всегда один и тот же массив */
export function weightsOf(tree: TreeData, ascendancy: Ascendancy): Float64Array {
  let made = cache.get(ascendancy);
  if (made?.ids !== tree.ids) cache.set(ascendancy, made = { ids: tree.ids, weights: Float64Array.from(tree.ids, id => ascendancy.weights[id] ?? 0) });
  return made.weights;
}

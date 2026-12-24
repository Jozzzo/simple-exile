import type { Ascendancy } from './ascendancies';
import { ATTRIBUTES, type Build } from './build';
import type { TreeData } from './tree-types';

/** Файл для Build Planner в игре. Формат: https://www.pathofexile.com/developer/docs/game (Version 1, Experimental).
 *  order: в каком порядке брать узлы; игрок видит его в подсказке узла. Выбрать характеристику за игрока файл не может, только посоветовать.
 *  Узлы, которые у класса свои, тоже пишем общими именами: так сделано в примере GGG для Warrior. */
export function toGameFile(tree: TreeData, build: Build, order: number[], className: string, ascendancy?: Ascendancy) {
  const name = `Simple Exile ${(ascendancy?.name ?? className).replaceAll(' / ', ' or ')}`;
  return {
    filename: `${name}.build`,
    text: JSON.stringify({
      name,
      author: 'Simple Exile',
      link: 'https://simpleexile.mroya.dev',
      ...(ascendancy && { ascendancy: ascendancy.id }),
      description: `${order.length} passive points`,
      passives: order.map((i, step) => {
        const attribute = build.attributes.get(i);
        return { id: tree.names[i], additional_text: `Point ${step + 1} of ${order.length}${attribute === undefined ? '' : `\n${ATTRIBUTES[attribute]} +5 is recommended`}` };
      }),
    }, null, 2),
  };
}

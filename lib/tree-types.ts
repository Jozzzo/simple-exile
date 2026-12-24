/** Формат public/tree/tree.json, его собирает scripts/build-tree.py */
export type Rect = [x: number, y: number, w: number, h: number];
export type SolidKind = 'small' | 'notable' | 'keystone' | 'jewel';

export interface TreeNode {
  x: number;
  y: number;
  k: SolidKind | 'mastery' | 'start';
  /** название */ n?: string;
  /** эффекты */ s?: string[];
  /** место иконки на листе */ i?: Rect | null;
  /** цвет точки при взгляде издалека */ c?: string;
  /** Strength, Dexterity, Intelligence: прибавка узла, а у старта начальные значения класса */ a?: [number, number, number];
}
export type SolidNode = TreeNode & { k: SolidKind };

/** Индексы двух узлов; если есть ещё два числа, это центр дуги */
export type Edge = [a: number, b: number] | [a: number, b: number, cx: number, cy: number];

/** Ветка, которая в упрощённом виде сворачивается в один узел */
export interface ClusterData {
  title: string;
  hint: string;
  /** сумма эффектов всех узлов */ total: string[];
  /** символы ветки на фоне, прячутся вместе с ней */ symbols: number[];
  /** главное умение: его иконка у свёрнутого узла */ main: number;
  /** индексы узлов ветки */ nodes: number[];
  /** место свёрнутого узла */ x: number;
  y: number;
}

export type Side = 'survival' | 'damage';

/** Бонус для фильтра, список в scripts/bonuses.py */
export interface BonusData {
  title: string;
  group: string;
  /** про что бонус; пусто, если бывает и тем и другим */ side?: Side;
  /** индексы узлов, которые его дают */ nodes: number[];
  /** сколько даёт каждый из них по сравнению с типичным обычным узлом */ worth: number[];
}

/** Чем дерево класса отличается от общего: свои узлы у старта и всё, что от них зависит */
export interface ClassData {
  nodes: [node: number, own: Pick<TreeNode, 'n' | 's' | 'i' | 'c' | 'a'>][];
  /** название бонуса -> какие из этих узлов его дают и сколько */ bonuses: Record<string, [node: number, worth: number][]>;
  sides: Record<Side, number[]>;
  needs: [node: number, bonuses: string[]][];
}

export interface TreeData {
  /** номера узлов у GGG, в том же порядке, что nodes */ ids: string[];
  /** имена узлов для файла .build, в том же порядке */ names: string[];
  /** узлы только про выживаемость или только про урон */ sides: Record<Side, number[]>;
  /** узлы, полезные только вместе с одним из этих бонусов */ needs: [node: number, bonuses: string[]][];
  bonuses: BonusData[];
  /** узлы магистралей: видны при любом фильтре */ roads: number[];
  /** узлы характеристик (Attribute): по ним прокладывают маршрут */ hubs: number[];
  /** узлы шести стартовых сетей */ home: number[];
  /** строка эффекта -> группа бонусов; чего здесь нет, то Other */ effects: Record<string, string>;
  /** как выглядит узел Attribute с выбранными Strength, Dexterity, Intelligence */ attributes: { i: Rect; c: string }[];
  nodes: TreeNode[];
  /** классы, у которых часть узлов своя; у остальных дерево общее */ classes: Record<string, ClassData>;
  edges: Edge[];
  clusters: ClusterData[];
  frames: Record<SolidKind | `${SolidKind}Hover`, Rect>;
  ring: Rect;
}

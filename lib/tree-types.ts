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

/** Бонус для фильтра, список в scripts/bonuses.py */
export interface BonusData {
  title: string;
  group: string;
  /** индексы узлов, которые его дают */ nodes: number[];
}

export interface TreeData {
  bonuses: BonusData[];
  /** узлы магистралей: видны при любом фильтре */ roads: number[];
  nodes: TreeNode[];
  edges: Edge[];
  clusters: ClusterData[];
  frames: Record<SolidKind | `${SolidKind}Hover`, Rect>;
  ring: Rect;
}

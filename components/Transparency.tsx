import type { CSSProperties } from 'react';

/** Насколько приглушены узлы вне сборки, фильтра и поиска. Храним яркость, показываем прозрачность */
export default function Transparency({ className, light, onLight }: { className: string; /** яркость в процентах, от 10 до 100 */ light: number; onLight: (percent: number) => void }) {
  const value = 100 - light;
  return (
    <label className={className}>
      <span>Nodes Transparency<output>{value}%</output></span>
      <input type="range" min={0} max={90} step={5} style={{ '--at': value / 90 } as CSSProperties} value={value} aria-valuetext={`${value}%`} onChange={e => onLight(100 - Number(e.target.value))} />
    </label>
  );
}

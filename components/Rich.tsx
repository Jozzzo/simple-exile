import { Fragment } from 'react';

/** [Id|Текст] и [Текст] — разметка ключевых слов в данных GGG */
export default function Rich({ text }: { text: string }) {
  return text.split(/(\[[^\]]+\])/).map((part, i) =>
    part.startsWith('[') ? <em key={i}>{part.slice(1, -1).split('|').pop()}</em> : <Fragment key={i}>{part}</Fragment>);
}

import { parseInline } from '../lib/markdown';
import { proseBlocks } from '../lib/readingSections';
import styles from './ReadingProse.module.css';

function inline(text: string) {
  return parseInline(text).map((span, index) => {
    if (span.kind === 'strong') return <strong key={index}>{span.text}</strong>;
    if (span.kind === 'em') return <em key={index}>{span.text}</em>;
    return span.text.split(/(【[^】]+】)/g).map((part, i) =>
      i % 2 ? <strong key={i}>{part.slice(1, -1)}</strong> : part);
  });
}

export default function ReadingProse({ value }: { value: string }) {
  if (!value.trim()) return null;
  return (
    <div className={styles.prose} lang="zh-CN">
      {proseBlocks(value).map((block, i) => {
        switch (block.kind) {
          case 'heading':
            return <h4 key={i}>{inline(block.text)}</h4>;
          case 'quote':
            return <blockquote key={i}>{inline(block.lines.join('\n'))}</blockquote>;
          case 'rule':
            return <hr key={i} />;
          case 'list':
            return <ul key={i}>{block.items.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul>;
          case 'paragraph': {
            const line = block.lines.join('');
            const color = line.match(/^[🔴🟡🟢🔵]/u)?.[0];
            return <p key={i} data-tone={color}>{inline(color ? line.slice(color.length).trim() : line)}</p>;
          }
        }
      })}
    </div>
  );
}

import { parseMarkdown } from './markdown';

/** 只取完整的短段。过长或格式不符时保留原段落，让读者直接看正文。 */
export function readingLead(text: string): string {
  const blocks = parseMarkdown(text);
  const start = blocks.findIndex(b => b.kind === 'heading' && b.text === '【一句话定调】');
  if (start < 0) return '';
  const next = blocks[start + 1];
  if (next?.kind !== 'paragraph') return '';
  const sentence = next.lines.join('').replace(/\*/g, '').trim();
  return sentence.length <= 72 ? sentence : '';
}

/** 命盘本宫的数据与借星分开显示，避免把对宫的星当成本宫的星。 */
const PALACES: Record<string, string> = {
  overview: '命宫', personality: '命宫', love: '夫妻宫', career: '官禄宫',
  wealth: '财帛宫', health: '疾厄宫', family: '兄弟宫', children: '子女宫',
  move: '迁移宫', friends: '仆役宫', home: '田宅宫', spirit: '福德宫', parents: '父母宫',
};

export function chapterPalace<T extends { name: string }>(key: string, palaces: T[]) {
  return palaces.find(p => PALACES[key] === p.name ||
    (key === 'friends' && (p.name === '交友宫' || p.name === '朋友宫')));
}

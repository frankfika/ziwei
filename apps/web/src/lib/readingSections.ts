import { parseMarkdown, type MdBlock } from './markdown';
import { readingLead } from './readingLead';

export interface ReadingSection {
  title: string;
  body: string;
}

// 数据集的大标题独占一行。正文中的「本宫【贪狼】」和 ### 小标题留在段内。
const TITLE = /^[ \t]*(?:\*\*【([^】\n]+)】\*\*|#{1,2}[ \t]+(.+?))[ \t]*$/gm;

/** 只拆出总览、已有的短句和章节，不另行概括原文。 */
export function readingSections(text: string) {
  const source = text.replace(/\r\n?/g, '\n').trim();
  const headings = [...source.matchAll(TITLE)];
  const sections: ReadingSection[] = [];
  let intro = source.slice(0, headings[0]?.index).trim();
  const candidate = readingLead(source);
  let lead = '';

  headings.forEach((heading, index) => {
    const title = (heading[1] ?? heading[2]).replace(/\*\*/g, '').replace(/^【(.+)】$/, '$1')
      .replace(/^[⚠⚙]\uFE0F?\s*/u, '').trim();
    let body = source.slice(heading.index! + heading[0].length, headings[index + 1]?.index)
      .trim().replace(/(?:^|\n)---$/, '').trimEnd();
    if (index === 0 && !intro && title.endsWith('总览')) {
      intro = body;
      return;
    }
    if (title === '一句话定调' && candidate && !lead) {
      // 只有首个完整段落与短句相同时才移走它。该小节可能还有其他段落。
      const [first] = body.split(/\n[ \t]*\n/, 1);
      if (first.replace(/[\n*]/g, '').trim() === candidate) {
        lead = candidate;
        body = body.slice(first.length).trim();
      }
    }
    if (body) sections.push({ title, body });
  });

  return { lead, intro, sections };
}

/** 长段只在引号、括号和强调语句之外的完整句末换段。 */
function paragraphs(line: string): string[] {
  if (line.length < 105) return [line];
  const result: string[] = [];
  let depth = 0;
  let start = 0;
  let emphasis = false;
  for (let i = 0; i < line.length - 26; i++) {
    const char = line[i];
    if ('「『“（(【《'.includes(char)) depth++;
    if ('」』”）)】》'.includes(char)) depth = Math.max(0, depth - 1);
    if (char === '*') {
      emphasis = !emphasis;
      if (line[i + 1] === '*') i++;
    }
    if (!depth && !emphasis && i - start >= 45 && '。！？'.includes(char)) {
      result.push(line.slice(start, i + 1));
      start = i + 1;
    }
  }
  result.push(line.slice(start));
  return result;
}

/** 仅处理命盘解读专有的行首标记，不改变对话框使用的通用 Markdown 规则。 */
export function proseBlocks(value: string): MdBlock[] {
  const source = value.replace(/\r\n?/g, '\n')
    .replace(/^### [⚠✦]\uFE0F?[ \t]*/gmu, '### ')
    .replace(/[ \t]+(?=[◇◆✦⭐▶🔴🟡🟢🔵]\uFE0F?[ \t]+)/gu, '\n')
    .replace(/^[ \t]*[◇◆✦⭐▶▸]\uFE0F?[ \t]*/gmu, '- ')
    .replace(/^[ \t]*([🔴🟡🟢🔵])\uFE0F?[ \t]*/gmu, '\n$1 ')
    .replace(/^[ \t]*▍[ \t]*/gm, '### ');
  return parseMarkdown(source).flatMap((block): MdBlock[] => {
    if (block.kind !== 'paragraph') return [block];
    return paragraphs(block.lines.join('')).map(text => ({ kind: 'paragraph', lines: [text] }));
  });
}

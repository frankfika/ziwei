import type { ReadingDimension } from '@ziwei/chart-engine';
import type { ReadingSection } from './readingSections';

type Title = readonly [zh: string, en: string];
interface Topic {
  intro: string;
  main: Title;
  caution: Title;
  chart: Title;
  // 只在核心解读提到相应内容时才使用更具体的标题。
  detail?: { mentions: RegExp; title: Title };
  mood: string;
}

const topics: Record<ReadingDimension, Topic> = {
  overview: {
    intro: '命格总览', mood: 'master',
    main: ['你最突出的特点', 'Your defining traits'],
    caution: ['容易遇到的阻力', 'Possible obstacles'],
    chart: ['命盘里的主星', 'Your main stars'],
  },
  personality: {
    intro: '性格速写', mood: 'laugh',
    main: ['你的脾气和个性', 'Your temperament'],
    caution: ['性格里的盲点', 'Blind spots'],
    chart: ['性格看哪些星', 'Stars and personality'],
  },
  love: {
    intro: '感情总览', mood: 'listen',
    main: ['你和另一半', 'You and your partner'],
    caution: ['相处提醒', 'Relationship reminders'],
    chart: ['感情看哪些星', 'Stars and love'],
  },
  career: {
    intro: '事业方向', mood: 'cool',
    main: ['工作中的你', 'You at work'],
    detail: { mentions: /适合做|适合从事|宜从事|适合走|适合的工作|适合的行业/, title: ['适合哪类工作', 'Work that suits you'] },
    caution: ['职场注意事项', 'Workplace challenges'],
    chart: ['事业看哪些星', 'Career stars'],
  },
  wealth: {
    intro: '财运总览', mood: 'work',
    main: ['钱的来与去', 'Sources of income'],
    detail: { mentions: /攒|存钱|守财|留得住|留不住|守不住|积蓄|钱来钱去/, title: ['赚钱和攒钱', 'Earning and saving'] },
    caution: ['用钱时要留心', 'Money reminders'],
    chart: ['财运看哪些星', 'Stars and money'],
  },
  health: {
    intro: '健康总览', mood: 'listen',
    main: ['传统健康解读', 'Traditional views on health'],
    caution: ['健康提醒', 'Daily reminders'],
    chart: ['星盘里的健康', 'Health in the chart'],
  },
  family: {
    intro: '兄弟姐妹', mood: 'listen',
    main: ['手足之间的关系', 'Sibling relationships'],
    detail: { mentions: /互助|帮忙|帮得上|照应|扶持|助力/, title: ['手足间的照应', 'Support from siblings'] },
    caution: ['手足相处提醒', 'Getting along with siblings'],
    chart: ['兄弟宫怎么看', 'Stars and siblings'],
  },
  children: {
    intro: '亲子关系', mood: 'laugh',
    main: ['你和孩子的缘分', 'Your bond with children'],
    detail: { mentions: /孩子.{0,12}(?:个性|性格|聪明|温和|活泼)|子女.{0,12}(?:性格|个性)/, title: ['孩子的性情', 'Your child’s temperament'] },
    caution: ['亲子相处提醒', 'Parenting reminders'],
    chart: ['亲子看哪些星', 'Stars and children'],
  },
  move: {
    intro: '出门在外', mood: 'cool',
    main: ['在外发展怎么样', 'Life away from home'],
    detail: { mentions: /贵人|近贵|有人帮/, title: ['在外的贵人缘', 'Support away from home'] },
    caution: ['出行注意事项', 'Travel reminders'],
    chart: ['外出看哪些星', 'Stars and travel'],
  },
  friends: {
    intro: '人际关系', mood: 'laugh',
    main: ['你的朋友圈', 'Your circle of friends'],
    detail: { mentions: /帮得上|帮不上|帮忙|帮你|助力|得到帮助/, title: ['朋友能帮上忙吗', 'Support from friends'] },
    caution: ['交友注意事项', 'Friendship reminders'],
    chart: ['交友看哪些星', 'Stars and friendship'],
  },
  home: {
    intro: '家宅房产', mood: 'master',
    main: ['居住与置业', 'Home and property'],
    detail: { mentions: /祖产|祖业|继承|家产/, title: ['家业与传承', 'Property and inheritance'] },
    caution: ['房产方面的提醒', 'Property reminders'],
    chart: ['房产看哪些星', 'Stars and property'],
  },
  spirit: {
    intro: '内心世界', mood: 'cat',
    main: ['你在意的事', 'What matters to you'],
    detail: { mentions: /享受|享福|安逸|清闲|快乐|过得舒服/, title: ['怎样才觉得自在', 'What brings you ease'] },
    caution: ['心态上的提醒', 'Sources of worry'],
    chart: ['心境看哪些星', 'Stars and well-being'],
  },
  parents: {
    intro: '父母长辈', mood: 'master',
    main: ['你和父母', 'You and your parents'],
    detail: { mentions: /家教|管教|教育|教养|重学识/, title: ['父母和家庭教育', 'Parents and upbringing'] },
    caution: ['与长辈相处', 'Getting along with elders'],
    chart: ['看懂父母宫', 'Stars and parents'],
  },
};

type Part = 'main' | 'caution' | 'chart' | 'sources';
export interface ReadingChapter {
  kind: Part | 'intro' | 'year';
  title: string;
  mood: string;
  sections: ReadingSection[];
}

export function readingContents(
  sections: ReadingSection[], key: string, label: string, palace: string | undefined,
  yearLabel: string | undefined, lang: 'zh' | 'en',
): ReadingChapter[] {
  const zh = lang === 'zh';
  const topic = Object.hasOwn(topics, key) ? topics[key as ReadingDimension] : undefined;
  const groups: Record<Part, ReadingSection[]> = { main: [], caution: [], chart: [], sources: [] };
  for (const part of sections) {
    if (!part.body.trim()) continue;
    if (/^(核心论断|身宫)/.test(part.title)) groups.main.push(part);
    else if (/^风险提醒/.test(part.title)) groups.caution.push(part);
    else if (/^(命盘依据|经典出处)/.test(part.title)) groups.sources.push(part);
    else groups.chart.push(part);
  }

  const chapters: ReadingChapter[] = [{
    kind: 'intro', title: zh && topic ? topic.intro : label, mood: 'star', sections: [],
  }];
  function include(kind: Part, title: Title, mood: string) {
    if (groups[kind].length) chapters.push({ kind, title: title[zh ? 0 : 1], mood, sections: groups[kind] });
  }
  const core = groups.main.find(s => s.title.startsWith('核心论断'));
  const specific = topic?.detail;
  const main = specific && core && specific.mentions.test(core.body) ? specific.title : topic?.main;
  include('main', main ?? ['重点解读', 'Highlights'], topic?.mood ?? 'listen');
  include('caution', topic?.caution ?? ['要留意的事', 'What to watch for'], 'warning');
  include('chart', topic?.chart ?? [(palace || '命盘') + '详解', 'Chart details'], 'inspect');
  const classics = groups.sources.some(s => s.title.startsWith('经典出处'));
  const evidence = groups.sources.some(s => s.title.startsWith('命盘依据'));
  include('sources', [classics ? evidence ? '依据与出处' : '原文出处' : '解读依据', 'Sources'], 'name');
  if (yearLabel) {
    const year = yearLabel.match(/\d{4}/)?.[0];
    const title = zh ? (year ? year + ' 流年' : '流年概览') : (year ? 'Year ' + year : 'Annual chart');
    chapters.push({ kind: 'year', title, mood: 'seal', sections: [] });
  }
  return chapters;
}

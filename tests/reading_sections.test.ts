import assert from 'node:assert/strict';
import { DIMENSION_LABELS, READING_DIMENSIONS } from '@ziwei/chart-engine';
import { proseBlocks, readingSections } from '../apps/web/src/lib/readingSections';
import { readingContents } from '../apps/web/src/lib/readingContents';
import { plainReading } from '../apps/web/src/lib/plainReading';
import type { SuiteFn } from './harness';

export const suite: SuiteFn = async (t) => {
  await t.test('13 篇按本篇主星提供完整短文，借星也有对应的生活场景', () => {
    const stars = '紫微 天机 太阳 武曲 天同 廉贞 天府 太阴 贪狼 巨门 天相 天梁 七杀 破军'.split(' ');
    for (const key of READING_DIMENSIONS) {
      const points = new Set<string>();
      for (const star of stars) {
        const story = plainReading(key, { majorStars: [star, '天府'], borrowedStars: ['太阴'] });
        assert.ok(story, key + star);
        assert.deepEqual(story, plainReading(key, { majorStars: [], borrowedStars: [star] }));
        assert.ok(story.point.length <= 32 && story.scene.length <= 72 && story.tip.length <= 44, key + star);
        for (const sentence of Object.values(story)) {
          assert.match(sentence, /[。？！”]$/u);
          assert.doesNotMatch(sentence, /宫|四化|化禄|主星|星曜|格局|命盘|【|】|\n|\*\*/u);
          assert.ok(!stars.some(name => sentence.includes(name)));
        }
        points.add(story.point);
      }
      assert.ok(points.size >= 6, key);
    }
    assert.equal(plainReading('love', { majorStars: [] }), null);
    assert.equal(plainReading('unknown', { majorStars: ['天机'] }), null);
  });

  await t.test('感情篇先呈现相处提醒，推演和出处分别归组，不丢失或重复任何一节', () => {
    const parts = ['核心论断', '命盘推演', '三方四正联动', '四化路径分析', '年干四化', '命盘依据',
      '经典出处', '风险提醒', '针对你的命盘', '✦ 双星同宫', '主辅煞组合', '补充', '补充']
      .map((title, i) => ({ title, body: String(i) }));
    const chapters = readingContents(parts, 'love', '感情', '夫妻宫', '丁未 2027', 'zh');
    assert.deepEqual(chapters.map(c => c.title),
      ['感情总览', '你和另一半', '相处提醒', '感情看哪些星', '依据与出处', '2027 流年']);
    assert.deepEqual(chapters.flatMap(c => c.sections).sort((a, b) => Number(a.body) - Number(b.body)), parts);
    assert.deepEqual(chapters.find(c => c.kind === 'sources')?.sections, parts.slice(5, 7));
  });

  await t.test('省略不存在的提醒、流年和空组，切换主题不沿用前一篇的宫名', () => {
    const parts = [{ title: '核心论断', body: '一' }, { title: '命盘推演', body: '二' }];
    const chapters = readingContents(parts, 'career', '事业', '官禄宫', undefined, 'zh');
    assert.deepEqual(chapters.map(c => c.title), ['事业方向', '工作中的你', '事业看哪些星']);
    assert.deepEqual(readingContents([], 'overview', '命格总览', undefined, undefined, 'zh')
      .map(c => c.title), ['命格总览']);
  });

  await t.test('所有主题的开篇、重点、提醒和盘面入口独立命名，手机目录不超过七个字', () => {
    const parts = ['核心论断', '风险提醒', '命盘推演'].map(title => ({ title, body: '正文' }));
    const all = READING_DIMENSIONS.map(key =>
      readingContents(parts, key, DIMENSION_LABELS[key], undefined, undefined, 'zh'));
    for (const kind of ['intro', 'main', 'caution', 'chart']) {
      const titles = all.map(chapters => chapters.find(item => item.kind === kind)!.title);
      assert.equal(new Set(titles).size, READING_DIMENSIONS.length, kind);
      assert.ok(titles.every(title => title.length <= 7), titles.join(' '));
    }
  });

  await t.test('具体标题只取决于本篇核心论断，引用和其他小节不触发，空白提醒不出现', () => {
    const title = (key: string, body: string) => {
      const chapters = readingContents([
        { title: '核心论断', body }, { title: '风险提醒', body: '   ' },
        { title: '经典出处', body: '攒钱、贵人、帮忙、教养、祖业' },
      ], key, '测试', undefined, undefined, 'zh');
      assert.deepEqual(chapters.map(c => c.kind), ['intro', 'main', 'sources']);
      return chapters[1].title;
    };
    assert.equal(title('wealth', '收入有起伏'), '钱的来与去');
    assert.equal(title('wealth', '提到攒钱'), '赚钱和攒钱');
    assert.equal(title('friends', '朋友多'), '你的朋友圈');
    assert.equal(title('friends', '朋友能帮忙'), '朋友能帮上忙吗');
    assert.equal(title('move', '在外有贵人'), '在外的贵人缘');
    assert.equal(title('parents', '父母重视教育'), '父母和家庭教育');
    assert.equal(title('home', '谈祖业'), '家业与传承');
    assert.equal(title('unknown', '钱'), '重点解读');
  });

  await t.test('连续阅读将总览与短句各呈现一次，同节余下内容照常保留', () => {
    const text = [
      '**【事业总览】**', '第一段。', '第二段。', '**【一句话定调】**',
      '一句**要点**。', '补充说明。', '**【核心论断】**', '宫中【天机】。',
      '---', '## ⚙ 组合', '### ✦ 子标题', '接着读。',
    ].join('\r\n\r\n');
    assert.deepEqual(readingSections(text), {
      intro: '第一段。\n\n第二段。',
      lead: '一句要点。',
      sections: [
        { title: '一句话定调', body: '补充说明。' },
        { title: '核心论断', body: '宫中【天机】。' },
        { title: '组合', body: '### ✦ 子标题\n\n接着读。' },
      ],
    });
  });

  await t.test('没有总览、短句过长或内容为空时不误删正文', () => {
    assert.deepEqual(readingSections(''), { lead: '', intro: '', sections: [] });
    assert.equal(readingSections('序言。').intro, '序言。');
    const body = '长句。'.repeat(25);
    const result = readingSections('序言。\n\n**【一句话定调】**\n\n' + body);
    assert.equal(result.intro, '序言。');
    assert.equal(result.lead, '');
    assert.deepEqual(result.sections, [{ title: '一句话定调', body }]);
  });

  await t.test('命盘专用行标能拆成小标题、列表和引文，不拆词语中的间隔号', () => {
    const text = '▍**本宫·命宫**\n正文。\n◇ **甲**：一 ◇ **乙**：二\n✦ 三\n\n> 原文。';
    assert.deepEqual(proseBlocks(text), [
      { kind: 'heading', level: 3, text: '**本宫·命宫**' },
      { kind: 'paragraph', lines: ['正文。'] },
      { kind: 'list', items: ['**甲**：一', '**乙**：二', '三'] },
      { kind: 'quote', lines: ['原文。'] },
    ]);
    assert.deepEqual(proseBlocks('### ✦ 子标题'), [
      { kind: 'heading', level: 3, text: '子标题' },
    ]);
  });

  await t.test('长段只在完整句末分段，引文、括号与粗体不被切断', () => {
    const body = '开篇。'.repeat(28) + '「' + '完整引文。'.repeat(8) + '」收尾。' +
      '（说明。例子。）' + '**重点。**'.repeat(18) + '末段。'.repeat(32);
    const blocks = proseBlocks(body);
    assert.ok(blocks.length >= 2);
    assert.ok(blocks.every(b => b.kind === 'paragraph'));
    const lines = blocks.flatMap(b => b.kind === 'paragraph' ? b.lines : []);
    assert.equal(lines.join(''), body);
    for (const line of lines) {
      assert.equal(line.includes('「'), line.includes('」'));
      assert.equal(line.includes('（'), line.includes('）'));
      assert.equal((line.match(/\*\*/g)?.length ?? 0) % 2, 0);
    }
  });
};

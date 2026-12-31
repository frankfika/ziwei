import assert from 'node:assert/strict';
import { READING_DIMENSIONS } from '@ziwei/chart-engine';
import { ZiweiService } from '@ziwei/core';
import type { SuiteFn } from './harness';
import { probeData } from './fixtures/data';
import { chapterPalace, readingLead } from '../apps/web/src/lib/readingLead';
import { proseBlocks, readingSections } from '../apps/web/src/lib/readingSections';
import { parseInline } from '../apps/web/src/lib/markdown';

// 按原文顺序串回正文、引文、各级标题和列表内容。忽略排版符号，不忽略数字和文字。
function prose(value: string) {
  return proseBlocks(value).map(block => {
    if (block.kind === 'rule') return '';
    const text = block.kind === 'heading' ? block.text
      : block.kind === 'list' ? block.items.join('\n') : block.lines.join('');
    return parseInline(text).map(span => span.text).join('');
  }).join('');
}

export const suite: SuiteFn = async (t) => {
  const svc = new ZiweiService();
  const birth = { year: 1990, month: 3, day: 15, hour: 1, gender: 'male' as const };

  await t.test('同名或同文的内容按原位置保留，不全局去重或误把引文提成开场', () => {
    const text = '**【一句话定调】**\n\n> 一句原话。\n\n## 例子\n\n一句原话。\n\n## 例子\n\n再一句。';
    const { lead, sections } = readingSections(text);
    assert.equal(lead, '');
    assert.deepEqual(sections.map(s => [s.title, prose(s.body)]), [
      ['一句话定调', '一句原话。'], ['例子', '一句原话。'], ['例子', '再一句。'],
    ]);
  });

  await t.test('十三个主题读取对应的真实宫位，保留空宫和借星', () => {
    const { palaces } = svc.chart(birth);
    const expected = {
      overview: '命宫', personality: '命宫', love: '夫妻宫', career: '官禄宫',
      wealth: '财帛宫', health: '疾厄宫', family: '兄弟宫', children: '子女宫',
      move: '迁移宫', friends: '仆役宫', home: '田宅宫', spirit: '福德宫', parents: '父母宫',
    };
    for (const key of READING_DIMENSIONS) {
      const palace = chapterPalace(key, palaces);
      assert.equal(palace?.name, expected[key], key);
      assert.ok(palaces.includes(palace!), key);
    }
    assert.ok(chapterPalace('friends', palaces)?.borrowedStars?.length);
  });

  await t.test('兼容交友宫的不同名称，缺失宫位和未知主题不冒用其他数据', () => {
    for (const name of ['仆役宫', '交友宫', '朋友宫']) {
      const palaces = [{ name: '命宫' }, { name }];
      assert.equal(chapterPalace('friends', palaces), palaces[1]);
      assert.equal(chapterPalace('home', palaces), undefined);
      assert.equal(chapterPalace('unknown', palaces), undefined);
    }
  });

  const name = '完整排盘原文转为连续分节后，各主题所有文字和数字顺序不变';
  const data = probeData(svc.index);
  if (!data.indexedYears.includes(birth.year)) {
    t.skip(name, data.reason || '1990 年的索引尚未建立');
    return;
  }
  await t.test(name, () => {
    const reading = svc.reading(birth);
    assert.equal(reading.status, 'ok');
    if (reading.status !== 'ok') return;
    assert.equal(reading.dimensions.length, READING_DIMENSIONS.length);
    const clean = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');
    for (const { key, text } of reading.dimensions) {
      const { lead, intro, sections } = readingSections(text);
      assert.equal(lead, readingLead(text), key);
      const whole = text.replace(/^\*\*【[^】]+总览】\*\*/, '');
      const source = lead ? whole.replace('**【一句话定调】**', '') : whole;
      const assembled = prose(intro) + lead + sections.map(s => s.title + prose(s.body)).join('');
      assert.equal(clean(assembled), clean(source), key);
    }
  });
};

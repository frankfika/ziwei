import assert from 'node:assert/strict';
import type { SuiteFn } from './harness';
import { parseChartTopic, topicUrl } from '../apps/web/src/lib/chartTopic';

export const suite: SuiteFn = async (t) => {
  const chart = '/chart?y=1991&m=1&d=1&h=0&g=female&n=A%26B&late=1&bd=1990-12-31';
  await t.test('未建档的选题在排盘表单中保留', () => {
    for (const topic of ['career', 'wealth', 'love', 'liunian'] as const) {
      assert.equal(parseChartTopic(topic), topic);
      assert.equal(topicUrl(null, topic), `/new?topic=${topic}`);
    }
  });
  await t.test('已有档案选题保留昵称、晚子时与原生日，替换旧主题和页签', () => {
    assert.equal(topicUrl(`${chart}&topic=wealth#chart-board`, 'love'), `${chart}&topic=love`);
    assert.equal(topicUrl(`${chart}&topic=career`, 'liunian'), chart.replace('/chart?', '/report?'));
  });
  await t.test('不接受白名单以外的主题或外部跳转', () => {
    for (const raw of [undefined, 'other', 'toString', ['love'], '/account']) {
      assert.equal(parseChartTopic(raw), undefined);
    }
    assert.equal(topicUrl('https://example.com/', 'wealth'), '/new?topic=wealth');
  });
};

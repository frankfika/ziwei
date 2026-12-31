import assert from 'node:assert/strict';
import type { Tester } from './harness';
import {
  type AskThread, type ThreadsFile, appendAnswer, blankThread, matchesThread, matchingMessage, remember,
  resumeThread, threadNumbers, threadTitle, threadTopic, topicKey, RETAIN_MS,
} from '../apps/web/src/lib/askSessions';

import {
  readFile, storageKey, writeFile, restoreAskThreads, trashAskThreads, dropAskThreads,
} from '../apps/web/src/lib/askThreadStorage';

const q = (id: string, question: string, answer: string, at: number) =>
  ({ id, question, answer, at, cited: [], suspects: [] });

const legacy: AskThread = { id: 't-legacy', title: '事业', createdAt: 10, updatedAt: 30, messages: [
  q('m1', '今年适合换工作吗？', '先看现金流和岗位匹配度。', 11),
  q('m2', '要不要读在职研究生？', '取决于你的时间预算。', 12),
]};
const renamed: AskThread = { id: 't-renamed', title: '跳槽计划', createdAt: 20, updatedAt: 40, messages: [
  q('m3', '今年适合换工作吗？', '先看现金流和岗位匹配度。', 21),
]};
const archived: AskThread = { id: 't-archived', title: '休假安排', createdAt: 30, updatedAt: 50, archivedAt: 60, messages: [
  q('m4', '年假可以拆分休吗？', '一般可以分次申请。', 31),
]};
const older: AskThread = { id: 't-older', title: '事业', createdAt: 100, updatedAt: 900, messages: [
  q('m5', '今年适合换工作吗？', '先看现金流和岗位匹配度。', 101),
]};
const newer: AskThread = { id: 't-newer', title: '事业', createdAt: 200, updatedAt: 220, messages: [
  q('m6', '今年适合换工作吗？', '先看现金流和岗位匹配度。', 201),
]};

export async function suite(t: Tester) {
  await t.test('旧标题“事业”展示首问', () => {
    assert.equal(threadTitle(legacy), '今年适合换工作吗？');
  });
  await t.test('手工改名展示改名', () => {
    assert.equal(threadTitle(renamed), '跳槽计划');
  });
  await t.test('搜索命中后续问答与归档里的问题', () => {
    assert.equal(matchesThread(legacy, '在职研究生'), true);
    assert.equal(matchesThread(legacy, '时间预算'), true);
    assert.equal(matchesThread(archived, '年假'), true);
    assert.equal(matchesThread(legacy, '房贷利率'), false);
  });
  await t.test('同首问按创建时间正序编号，不受更新时间和入参顺序影响', () => {
    const numbers = threadNumbers([newer, older]);
    assert.equal(numbers.size, 2);
    assert.equal(numbers.get('t-older'), 1);
    assert.equal(numbers.get('t-newer'), 2);
  });
  await t.test('搜索定位到命中回答或问题的那一轮，优先匹配用户的原话', () => {
    const thread = { ...legacy, messages: [
      q('a', '天气不错？', '周末我想去爬山', 3),
      q('b', '爬山要准备什么？', '带水就好', 5),
      q('c', '最后一问', '随便聊聊', 6),
    ] };
    assert.equal(matchingMessage(thread, '  爬山 ')?.id, 'b');
    assert.equal(matchingMessage(thread, '周末')?.id, 'a');
    assert.equal(matchingMessage(thread, '事业'), undefined);
    assert.equal(matchingMessage(thread, ''), undefined);
  });
  const career = { label: '事业', dimension: 'career' };
  const original: ThreadsFile = {
    activeId: newer.id, threads: [older, newer, archived], trash: [{ ...renamed, deletedAt: 400 }],
  };
  await t.test('有多段同题会话时优先上次选择，换篇、重命名后仍记得原会话', () => {
    assert.equal(resumeThread(original, career)?.id, newer.id);
    const love = { ...legacy, id: 'love', title: '感情' };
    const file = remember(remember({
      ...original, threads: [...original.threads, love],
    }, newer), love);
    const changed = { ...newer, topic: career, title: '下一份工作' };
    const reopened = { ...file, threads: [older, changed, love] };
    assert.equal(resumeThread(reopened)?.id, love.id);
    assert.equal(resumeThread(reopened, career)?.id, newer.id);
    assert.equal(resumeThread(reopened, { dimension: 'wealth' }), undefined);
    assert.equal(threadTitle(changed), '下一份工作');
    assert.equal(threadTopic({ ...newer, topic: null }), null);
  });
  await t.test('空会话不写入历史，首问相同也创建独立记录，回收站保持完整', () => {
    const draft = blankThread(career);
    const empty = remember(original, draft);
    assert.equal(resumeThread(empty, career), undefined);
    assert.equal(empty.threads.length, 3);
    const file = appendAnswer(empty, draft, newer.messages[0]);
    assert.equal(file.threads.length, 4);
    assert.equal(file.threads[0].id, draft.id);
    assert.equal(file.threads[0].title, newer.messages[0].question);
    assert.deepEqual(file.trash, original.trash);
    assert.deepEqual(file.threads.slice(1), original.threads);
  });
  await t.test('回包写到请求发出时的会话，不能抢走当前选择或复活已删除的会话', () => {
    const answer = q('followup', '换个角度', '另一个回答', 2000);
    const next = appendAnswer(original, older, answer);
    assert.equal(next.activeId, newer.id);
    assert.deepEqual(next.threads[0].messages, [...older.messages, answer]);
    assert.deepEqual(next.threads[1], newer);
    assert.equal(appendAnswer(next, renamed, answer), next);
    assert.equal(appendAnswer(next, legacy, answer), next);
  });
  await t.test('旧版篇名、宫位和运限有不同入口，不按相似标题串联', () => {
    for (const [title, key] of [
      ['刚读完「事业」，能结合我的命', 'dimension:career'], ['感情', 'dimension:love'],
      ['命格总览', 'dimension:overview'], ['官禄宫', 'palace:官禄'], ['命宫', 'palace:命'],
      ['今年如何', 'time:liunian'], ['大限', 'time:daxian'], ['事业计划', 'general'],
    ]) assert.equal(topicKey(threadTopic({ ...legacy, title })), key);
  });

  await t.test('长会话继续提问保留首问，同题会话改名后仍维持原编号', () => {
    const long = { ...older, messages: Array.from({ length: 50 }, (_, i) => ({ ...older.messages[0], id: 'm' + i })) };
    const file = appendAnswer({ ...original, threads: [long, newer] }, long, q('m50', '再问', '回答', 3000));
    assert.equal(file.threads[0].messages.length, 51);
    assert.equal(file.threads[0].messages[0].id, 'm0');
    assert.equal(threadNumbers([long, { ...newer, title: '改名后' }]).get(newer.id), 2);
  });

  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map<string, string>();
  let full = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, raw: string) => {
      if (full) throw new Error('quota');
      data.set(key, raw);
    },
    removeItem: (key: string) => data.delete(key),
  } });
  try {
    await t.test('旧版单会话在对应命盘可读，读操作不修改原始数据', () => {
      data.set('ziwei_ask:test', JSON.stringify(legacy.messages));
      const file = readFile('test');
      assert.equal(file.activeId, 'legacy');
      assert.deepEqual(file.threads[0].messages, legacy.messages);
      assert.equal(data.has(storageKey('test')), false);
      assert.equal(readFile('another').threads.length, 0);
    });
    await t.test('老会话可找回，保留期内的回收站和归档不会因只读打开被改写', () => {
      const recent = { ...renamed, deletedAt: Date.now() - RETAIN_MS + 3600000 };
      writeFile('keep', { ...original, trash: [recent, { ...legacy, deletedAt: 1 }] });
      const raw = data.get(storageKey('keep'));
      const file = readFile('keep');
      assert.ok(file.threads.find(item => item.id === older.id)?.archivedAt);
      assert.ok(!file.threads.find(item => item.id === newer.id)?.archivedAt);
      assert.deepEqual(file.trash, [recent]);
      assert.equal(data.get(storageKey('keep')), raw);
    });
    await t.test('空间用满时仍保留整个原文件，包括可恢复的旧会话', () => {
      writeFile('quota', original);
      const raw = data.get(storageKey('quota'));
      full = true;
      try {
        assert.throws(() => writeFile('quota', remember(original, older)), /quota/);
        assert.equal(data.get(storageKey('quota')), raw);
      } finally { full = false; }
    });
    await t.test('重新排盘后再恢复档案，两批同题会话都保留；旧档案过期不影响新对话', () => {
      const file = { threads: [older], activeId: older.id };
      const other = { threads: [newer], activeId: newer.id };
      writeFile('recover', file);
      trashAskThreads('recover');
      writeFile('recover', other);
      restoreAskThreads('recover');
      const restored = readFile('recover');
      assert.deepEqual(restored.threads.map(t => t.id), [newer.id, older.id]);
      assert.equal(restored.activeId, newer.id);
      trashAskThreads('recover');
      writeFile('recover', file);
      dropAskThreads('recover');
      assert.deepEqual(readFile('recover').threads, [older]);
    });
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
}

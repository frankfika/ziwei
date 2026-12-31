import { DIMENSION_TEXT } from './siteCopy';

export interface AskMessage {
  id: string;
  question: string;
  answer: string;
  cited: string[];
  suspects: string[];
  model?: string;
  source?: 'user' | 'builtin';
  at: number;
}

export interface AskTopic {
  label?: string;
  dimension?: string;
  palace?: string;
  time?: 'liunian' | 'daxian';
}

export interface AskThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number;
  restoredAt?: number;
  deletedAt?: number;
  messages: AskMessage[];
  /** 旧记录缺少此字段。null 表示明确的自由提问，即使改名为「事业」也不改变语境。 */
  topic?: AskTopic | null;
}

export interface ThreadsFile {
  threads: AskThread[];
  activeId: string | null;
  trash?: AskThread[];
  /** 从一篇文章再次进入时，回到上次选择的具体会话。 */
  lastByTopic?: Record<string, string>;
}

export const RETAIN_MS = 30 * 24 * 60 * 60 * 1000;
export const DRAFT = '__draft__';

const dimensions = new Map(Object.entries(DIMENSION_TEXT).map(([key, value]) => [value.zh, key]));
dimensions.set('整体格局', 'overview');

/** 只有老版本需要识别旧标题。绝不凭标题合并记录。 */
export function threadTopic(thread: AskThread): AskTopic | null {
  if (thread.topic !== undefined) return thread.topic;
  const label = /^刚读完「([^」]+)」，能/.exec(thread.title)?.[1] ?? thread.title;
  const dimension = dimensions.get(label);
  if (dimension) return { label, dimension };
  if (label === '流年' || label === '今年如何') return { label, time: 'liunian' };
  if (label === '大限' || label === '这十年') return { label, time: 'daxian' };
  if (/^(命|兄弟|夫妻|子女|财帛|疾厄|迁移|交友|仆役|朋友|官禄|田宅|福德|父母)宫$/.test(label)) {
    return { label, palace: label.slice(0, -1) };
  }
  return null;
}

export function topicKey(topic?: AskTopic | null) {
  if (topic?.dimension) return 'dimension:' + topic.dimension;
  if (topic?.palace) return 'palace:' + topic.palace;
  if (topic?.time) return 'time:' + topic.time;
  return topic?.label ? 'label:' + topic.label : 'general';
}

export function threadTitle(thread: AskThread) {
  const first = thread.messages[0]?.question;
  // 旧版自动标题是篇名或问题的前 14 个字。只在显示时展开它。
  if (first && thread.topic === undefined && (threadTopic(thread) || first.slice(0, 14) === thread.title)) {
    return first;
  }
  return thread.title || first || '';
}

/** 同题时按创建顺序区分，续聊导致的排序变化不影响编号。 */
export function threadNumbers(threads: AskThread[]): Map<string, number> {
  const groups = new Map<string, AskThread[]>();
  for (const t of threads) {
    const title = (t.messages[0]?.question || threadTitle(t)).trim();
    const group = groups.get(title) ?? [];
    group.push(t);
    groups.set(title, group);
  }
  const result = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    group.forEach((t, i) => result.set(t.id, i + 1));
  }
  return result;
}

export function matchingMessage(thread: AskThread, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return;
  // 直接问过的那一句优先于回答中顺带提到的相同字眼。
  return thread.messages.find(m => m.question.toLowerCase().includes(q))
    ?? thread.messages.find(m => m.answer.toLowerCase().includes(q));
}

export function matchesThread(thread: AskThread, query: string) {
  const q = query.trim().toLowerCase();
  return !q || thread.title.toLowerCase().includes(q)
    || !!threadTopic(thread)?.label?.toLowerCase().includes(q) || !!matchingMessage(thread, q);
}

export function newId(prefix: string) {
  return prefix + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function blankThread(topic: AskTopic | null): AskThread {
  const now = Date.now();
  return { id: newId('t'), topic, title: '', messages: [], createdAt: now, updatedAt: now };
}

export function remember(file: ThreadsFile, thread: AskThread): ThreadsFile {
  const key = topicKey(threadTopic(thread));
  const activeId = thread.messages.length ? thread.id : DRAFT;
  if (file.activeId === activeId && file.lastByTopic?.[key] === activeId) return file;
  return { ...file, activeId, lastByTopic: { ...file.lastByTopic, [key]: activeId } };
}

/** 从文章入口恢复同主题的选择。未选择过时才用旧档案中最近的一段。 */
export function resumeThread(file: ThreadsFile, topic?: AskTopic | null) {
  const available = file.threads.filter(t => !t.archivedAt && t.messages.length);
  const active = available.find(t => t.id === file.activeId);
  if (!topic) return active;
  const key = topicKey(topic);
  const same = (t: AskThread) => topicKey(threadTopic(t)) === key;
  if (active && same(active)) return active;
  const last = file.lastByTopic?.[key];
  if (last) return available.find(t => t.id === last && same(t));
  return available.filter(same).sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

/** 回包只写到发起时的 id。其他标签页已删除的会话不能被延迟回包重新创建。 */
export function appendAnswer(file: ThreadsFile, target: AskThread, entry: AskMessage): ThreadsFile {
  const saved = file.threads.find(t => t.id === target.id);
  if (!saved && (target.messages.length || file.trash?.some(t => t.id === target.id))) return file;
  const previous = saved ?? target;
  const next: AskThread = {
    ...previous,
    topic: threadTopic(previous),
    title: threadTitle(previous) || entry.question,
    updatedAt: entry.at,
    messages: [...previous.messages, entry],
  };
  return { ...file, threads: saved
    ? file.threads.map(t => t.id === next.id ? next : t)
    : [next, ...file.threads] };
}

/** 恢复已删除的命盘时，同一张盘可能已经又有新的对话。按 id 合回两份记录。 */
export function combineFiles(current: ThreadsFile, recovered: ThreadsFile): ThreadsFile {
  const existing = new Set([...current.threads, ...(current.trash ?? [])].map(t => t.id));
  return {
    ...current,
    threads: [...current.threads, ...recovered.threads.filter(t => !existing.has(t.id))],
    trash: [...(current.trash ?? []), ...(recovered.trash ?? []).filter(t => !existing.has(t.id))],
    lastByTopic: { ...recovered.lastByTopic, ...current.lastByTopic },
  };
}

import { combineFiles, RETAIN_MS, type AskMessage, type AskThread, type ThreadsFile } from './askSessions';

export const storageKey = (identity: string) => 'ziwei_ask2:' + identity;
const legacyKey = (identity: string) => 'ziwei_ask:' + identity;
const binKey = (identity: string) => 'ziwei_ask2_bin:' + identity;

function validMessage(m: AskMessage) {
  return m && typeof m.question === 'string' && typeof m.answer === 'string';
}

function validThread(t: AskThread) {
  return t && typeof t.id === 'string' && typeof t.title === 'string'
    && Array.isArray(t.messages) && t.messages.every(validMessage);
}

function decode(raw: string): ThreadsFile {
  const f: ThreadsFile = JSON.parse(raw);
  // 无法安全读出的文件不允许被后续空记录覆盖。
  if (!Array.isArray(f?.threads) || !f.threads.every(validThread)
      || (f.trash != null && (!Array.isArray(f.trash) || !f.trash.every(validThread)))) {
    throw new Error('Unreadable conversation history');
  }
  return f;
}

/** 读旧记录时不改磁盘。归档在历史中也能直接找到。 */
export function readFile(identity: string): ThreadsFile {
  const raw = localStorage.getItem(storageKey(identity));
  if (raw !== null) {
    const file = decode(raw);
    const now = Date.now();
    const cutoff = now - RETAIN_MS;
    return {
      ...file,
      threads: file.threads.map(t =>
        !t.archivedAt && t.id !== file.activeId && Math.max(t.updatedAt, t.restoredAt ?? 0) < cutoff
          ? { ...t, archivedAt: now } : t),
      trash: (file.trash ?? []).filter(t => (t.deletedAt ?? t.updatedAt) > cutoff),
    };
  }
  // v1 单线程保留原有消息，首次真正保存时才升级。
  const legacyRaw = localStorage.getItem(legacyKey(identity));
  if (legacyRaw && !localStorage.getItem(binKey(identity))) {
    const messages: AskMessage[] = JSON.parse(legacyRaw);
    if (Array.isArray(messages) && messages.length && messages.every(validMessage)) {
      const createdAt = messages[0].at || Date.now();
      return { threads: [{
        id: 'legacy', title: messages[0].question.slice(0, 14), createdAt,
        updatedAt: messages.at(-1)?.at || createdAt, messages,
      }], activeId: 'legacy' };
    }
  }
  return { threads: [], activeId: null };
}

export function writeFile(identity: string, file: ThreadsFile) {
  // 单次原子写入。空间不足时保留原文件（包括回收站）并向界面报告。
  localStorage.setItem(storageKey(identity), JSON.stringify(file));
}

function moveFile(source: string, destination: string) {
  const raw = localStorage.getItem(source);
  if (raw === null) return;
  const other = localStorage.getItem(destination);
  const merged = other === null ? raw : JSON.stringify(combineFiles(decode(other), decode(raw)));
  localStorage.setItem(destination, merged);
  localStorage.removeItem(source);
}

/** 把一张盘连同它的全部对话移入档案回收站。 */
export function trashAskThreads(identity: string) {
  try {
    if (!localStorage.getItem(storageKey(identity)) && localStorage.getItem(legacyKey(identity))) {
      const legacy = readFile(identity);
      if (legacy.threads.length) writeFile(identity, legacy);
    }
    moveFile(storageKey(identity), binKey(identity));
  } catch { /* 写入失败，保留源文件 */ }
}

export function restoreAskThreads(identity: string) {
  try {
    moveFile(binKey(identity), storageKey(identity));
  } catch { /* 写入失败，保留源文件 */ }
}

/** 到期或彻底删除的是回收站中的档案，保留后来重新排盘产生的对话。 */
export function dropAskThreads(identity: string) {
  try {
    localStorage.removeItem(binKey(identity));
    localStorage.removeItem(legacyKey(identity));
  } catch { /* 隐私模式 */ }
}

import { useLayoutEffect, useRef, useState } from 'react';
import {
  appendAnswer, blankThread, DRAFT, newId, remember, resumeThread, threadTopic, topicKey,
  type AskMessage, type AskThread, type AskTopic, type ThreadsFile,
} from './askSessions';
import { readFile, storageKey, writeFile } from './askThreadStorage';

export { dropAskThreads, restoreAskThreads, trashAskThreads } from './askThreadStorage';
export { type AskMessage } from './askSessions';

interface View {
  file: ThreadsFile;
  /** 当前标签页的选择独立，其他标签页的消息会合进来，但不会抢走当前会话。 */
  activeId: string;
  drafts: AskThread[];
  storageFull: boolean;
}

function lookup(view: View, id?: string) {
  return view.file.threads.find(t => t.id === id) ?? view.drafts.find(t => t.id === id);
}

type Entry = AskTopic & { id: number };

/**
 * 以命盘为边界。历史只含有回答的对话，空白草稿留在当前标签页。
 * 同步更新引用，不把读写 localStorage 的副作用放进 React 的 state updater。
 */
export function useAskThread(identity: string, seed?: Entry, visible = true) {
  const [view, setView] = useState<View>({
    file: { threads: [], activeId: null }, activeId: '', drafts: [], storageFull: false,
  });
  const ref = useRef(view);
  const positions = useRef(new Map<string, string>());
  const opened = useRef<number | undefined>(undefined);
  const dirtyBase = useRef<string | null | undefined>(undefined);

  const tabKey = 'ziwei_ask_selection:' + identity;

  // 每个标签页只记会话 id，刷新也能回到自己原来那一段。草稿内容不落盘。
  function markSelected(thread: AskThread) {
    const key = topicKey(threadTopic(thread));
    positions.current.set(key, thread.id);
    positions.current.set('last', thread.id);
    try {
      const saved = Object.fromEntries(positions.current);
      if (!thread.messages.length) saved.last = saved[key] = DRAFT;
      sessionStorage.setItem(tabKey, JSON.stringify(saved));
    } catch { /* 存储受限时沿用内存位置 */ }
  }

  function publish(next: View) {
    ref.current = next;
    setView(next);
  }

  // 每次操作都合入其他标签页的最新改动。失败时仍可在本页看见刚才的回答。
  function update(change: (file: ThreadsFile) => ThreadsFile, select?: AskThread) {
    const before = ref.current;
    let file = before.file;
    let storageFull = before.storageFull;
    try {
      if (!storageFull) file = readFile(identity);
    } catch {
      storageFull = true;
    }
    let next = change(file);
    let activeId = select?.id ?? before.activeId;
    let drafts = before.drafts.filter(d => !next.threads.some(t => t.id === d.id));
    let active = next.threads.find(t => t.id === activeId) ?? drafts.find(d => d.id === activeId);
    if (!active || active.archivedAt) {
      // 删除/归档当前会话时停在同篇的新对话，不擅自切换到另一段历史。
      const old = lookup(before, before.activeId);
      active = select && !select.messages.length ? select : blankThread(old ? threadTopic(old) : null);
      activeId = active.id;
      drafts = [...drafts, active];
    }
    if (select || activeId !== before.activeId) {
      markSelected(active);
      next = remember(next, active);
    }

    if (file !== next) {
      try {
        const raw = localStorage.getItem(storageKey(identity));
        // 有未落盘的回答时，禁止用内存旧快照覆盖别的页面写入的新版本。
        if (!storageFull) dirtyBase.current = raw;
        if (raw !== dirtyBase.current) throw new Error('History changed');
        writeFile(identity, next);
        dirtyBase.current = undefined;
        storageFull = false;
      } catch {
        storageFull = true;
      }
    }
    publish({ file: next, activeId, drafts, storageFull });
    return next;
  }

  function selectThread(thread: AskThread) {
    update(file => !thread.archivedAt ? file : {
      ...file,
      threads: file.threads.map(t => t.id === thread.id ? { ...t, archivedAt: undefined, restoredAt: Date.now() } : t),
    }, thread);
  }

  function newThread(topic: AskTopic | null) {
    const draft = blankThread(topic);
    selectThread(draft);
    return draft;
  }

  useLayoutEffect(() => {
    let file: ThreadsFile = { threads: [], activeId: null };
    let storageFull = false;
    try { file = readFile(identity); } catch { storageFull = true; }
    positions.current.clear();
    try {
      const ids: Record<string, string> = JSON.parse(sessionStorage.getItem(tabKey) ?? '{}');
      for (const [key, id] of Object.entries(ids)) {
        if (id === DRAFT || file.threads.some(t => t.id === id && !t.archivedAt)) positions.current.set(key, id);
      }
    } catch { /* 首次进入或隐私模式 */ }
    opened.current = undefined;
    dirtyBase.current = undefined;
    publish({ file, activeId: '', drafts: [], storageFull });

    function refresh(event: StorageEvent) {
      if (event.key !== storageKey(identity) && event.key !== null) return;
      const local = ref.current;
      if (local.storageFull) return;
      try {
        const file = readFile(identity);
        const next = { ...local, file };
        const active = lookup(next, local.activeId);
        if (active && !active.archivedAt) publish(next);
        else {
          const previous = lookup(local, local.activeId);
          const draft = blankThread(previous ? threadTopic(previous) : null);
          positions.current.set(topicKey(draft.topic), draft.id);
          publish({ ...next, activeId: draft.id, drafts: [...local.drafts, draft] });
        }
      } catch { publish({ ...local, storageFull: true }); }
    }
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [identity]);

  // 打开面板前定位到正确会话，避免快速切篇时闪过上一段。只消费一次入口事件。
  useLayoutEffect(() => {
    if (!visible || opened.current === (seed?.id ?? 0)) return;
    opened.current = seed?.id ?? 0;
    const current = ref.current;
    if (!seed && current.activeId) return;
    const topic = seed ? { label: seed.label, dimension: seed.dimension, palace: seed.palace, time: seed.time } : null;
    const lastId = positions.current.get(topic ? topicKey(topic) : 'last');
    const last = lookup(current, lastId);
    const remembered = last && !last.archivedAt ? last : resumeThread(current.file, topic);
    const target = lastId === DRAFT || !remembered ? blankThread(topic) : remembered;
    positions.current.set(topicKey(threadTopic(target)), target.id);
    publish({ ...current, activeId: target.id, drafts: target.messages.length || last === target
      ? current.drafts : [...current.drafts, target] });
  }, [identity, visible, seed]);

  function append(target: AskThread, msg: Omit<AskMessage, 'id' | 'at'>) {
    const entry: AskMessage = { ...msg, id: newId('m'), at: Date.now() };
    const save = () => {
      const next = update(file => {
        const updated = appendAnswer(file, target, entry);
        const thread = updated.threads.find(t => t.id === target.id);
        if (!thread || thread.archivedAt || ref.current.activeId !== target.id) return updated;
        markSelected(thread);
        return remember(updated, thread);
      });
      return next.threads.find(t => t.id === target.id);
    };
    // 同源标签页同时收到回复时，串行执行读、合并、落盘。
    return navigator.locks
      ? navigator.locks.request(storageKey(identity), save)
      : Promise.resolve(save());
  }

  function renameThread(id: string, title: string) {
    if (!title.trim()) return;
    update(file => ({ ...file, threads: file.threads.map(t => t.id === id
      ? { ...t, topic: threadTopic(t), title: title.trim() } : t) }));
  }

  function setArchived(id: string, archive: boolean) {
    update(file => ({ ...file, threads: file.threads.map(t => t.id === id
      ? { ...t, archivedAt: archive ? Date.now() : undefined, restoredAt: archive ? undefined : Date.now() } : t) }));
  }

  function deleteThread(id: string) {
    update(file => {
      const thread = file.threads.find(t => t.id === id);
      if (!thread) return file;
      return {
        ...file,
        threads: file.threads.filter(t => t.id !== id),
        trash: [{ ...thread, deletedAt: Date.now() }, ...(file.trash ?? [])].slice(0, 10),
      };
    });
  }

  function restoreThread(id: string) {
    update(file => {
      const thread = file.trash?.find(t => t.id === id);
      if (!thread) return file;
      return {
        ...file,
        threads: [{ ...thread, deletedAt: undefined, archivedAt: undefined, restoredAt: Date.now() }, ...file.threads],
        trash: file.trash?.filter(t => t.id !== id),
      };
    });
  }

  function destroyThread(id: string) {
    update(file => ({ ...file, trash: file.trash?.filter(t => t.id !== id) }));
  }

  function emptyTrash() {
    update(file => ({ ...file, trash: [] }));
  }

  return {
    active: lookup(view, view.activeId), drafts: view.drafts,
    threads: view.file.threads, trash: view.file.trash ?? [], storageFull: view.storageFull,
    append, newThread, selectThread, renameThread, setArchived, deleteThread, restoreThread, destroyThread, emptyTrash,
  };
}

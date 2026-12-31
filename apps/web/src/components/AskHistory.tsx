import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLang } from '@/lib/lang';
import { CHAT_COPY } from '@/lib/chatCopy';
import { matchingMessage, matchesThread, type AskMessage, threadTitle, threadTopic, type AskThread, type AskTopic } from '@/lib/askSessions';
import type { useAskThread } from '@/lib/askThreads';
import type { Exchange } from './useAskExchange';
import styles from './AskHistory.module.css';

interface Props {
  history: ReturnType<typeof useAskThread>;
  sessions: AskThread[];
  exchanges: Record<string, Exchange>;
  numbers: Map<string, number>;
  topicLabel: (topic: AskTopic | null) => string | undefined;
  subjectName?: string;
  onOpen: (thread: AskThread, match?: AskMessage) => void;
  onNew: (from?: AskThread, message?: AskMessage) => void;
  onDelete: (id: string, title: string) => void;
  onBack: () => void;
  sheetExtra?: ReactNode;
  deepThinkChip: ReactNode;
}

function dateLabel(timestamp: number, lang: 'zh' | 'en') {
  const d = new Date(timestamp);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const year = d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '/';
  const day = now.toDateString() === d.toDateString() ? CHAT_COPY[lang].today
    : yesterday.toDateString() === d.toDateString() ? CHAT_COPY[lang].yesterday
    : year + (d.getMonth() + 1) + '/' + d.getDate();
  return day + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function preview(thread: AskThread, query: string, hit?: AskMessage) {
  const q = query.toLowerCase().trim();
  const last = thread.messages.at(-1);
  let text = last && last.question !== threadTitle(thread) ? last.question : last?.answer ?? '';
  if (hit) {
    const match = hit.question.toLowerCase().includes(q) ? hit.question : hit.answer;
    const start = Math.max(0, match.toLowerCase().indexOf(q) - 8);
    text = match === threadTitle(thread) ? hit.answer : (start ? '…' : '') + match.slice(start);
  }
  return text.slice(0, 130).replace(/[#>*_\x60]/g, '').replace(/\s+/g, ' ').trim();
}

export default function AskHistory({
  history, sessions, exchanges, numbers, topicLabel, subjectName, onOpen, onNew, onDelete,
  onBack, sheetExtra, deepThinkChip,
}: Props) {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const copy = CHAT_COPY[lang];
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'archive' | 'trash'>('all');
  const [menu, setMenu] = useState('');
  const [rename, setRename] = useState('');
  const back = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const trash = tab === 'trash';
  const archived = sessions.filter(t => t.archivedAt);
  const rows = (trash ? [...history.trash].sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
    : tab === 'archive' ? archived : sessions).filter(t => matchesThread(t, query));
  const title = copy.manageAria;

  useEffect(() => { back.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
    setMenu('');
    setRename('');
  }, [query, tab]);

  function toggle(id: string) {
    setRename('');
    setMenu(menu === id ? '' : id);
  }

  return (
    <div className={styles.sheet} role="dialog" aria-label={title} data-chat-history
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (menu) toggle('');
        else if (query) setQuery('');
        else onBack();
      }}>
      <header className={styles.top}>
        <button ref={back} type="button" className={styles.back} onClick={onBack}
          aria-label={zh ? '返回对话' : 'Back to chat'} data-history-back>
          <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m14 5-7 7 7 7"/>
          </svg>
        </button>
        <h3>{title}</h3>
        <button type="button" className={styles.start} onClick={() => onNew()}>
          <span aria-hidden="true">＋</span>{copy.newChatTitle}
        </button>
      </header>
      <div className={styles.tools}>
        <label className={styles.search}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="10" cy="10" r="7"/><path d="m16 16 5 5"/>
          </svg>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder={zh ? '搜问题、回答或标题' : 'Search chat history'}
            aria-label={zh ? '搜索历史对话' : 'Search chats'} />
        </label>
        {(archived.length > 0 || history.trash.length > 0 || tab !== 'all') && (
          <div className={styles.tabs}>
            <button type="button" aria-pressed={tab === 'all'} onClick={() => setTab('all')}>
              {zh ? '全部' : 'All'} {sessions.length}
            </button>
            {(archived.length > 0 || tab === 'archive') && (
              <button type="button" aria-pressed={tab === 'archive'} onClick={() => setTab('archive')}>
                {zh ? '已归档' : 'Archived'} {archived.length}
              </button>
            )}
            {(history.trash.length > 0 || trash) && (
              <button type="button" aria-pressed={trash} onClick={() => setTab('trash')}>
                {zh ? '回收站' : 'Trash'} {history.trash.length}
              </button>
            )}
          </div>
        )}
      </div>
      <div className={styles.scroll} ref={list}>
        <div className={styles.note}>
          {trash ? <>
            <span>{zh ? '保留最近 10 段，30 天内可恢复' : 'Last 10 chats, up to 30 days'}</span>
            {history.trash.length > 0 && <button type="button" onClick={() => {
              if (window.confirm(copy.emptyTrashConfirm)) history.emptyTrash();
            }}>{copy.emptyTrash}</button>}
          </> : <>
            <span>{subjectName || copy.currentChart}</span>
            <span>{zh ? '仅存于此浏览器' : 'This browser only'}</span>
          </>}
        </div>
        {history.storageFull && <p className={styles.warning} role="alert">{copy.storageFull}</p>}
        {!rows.length && (
          <div className={styles.empty} role="status">
            <span className="reaction" data-mood={query ? 'inspect' : 'listen'} aria-hidden="true" />
            {query.trim() ? (zh ? '没找到，换个词试试？' : 'No matches. Try another word.')
              : tab !== 'all' ? (zh ? '这里暂时是空的' : 'Nothing here yet.')
              : zh ? '问完第一句，对话就会留在这里。' : 'Your chats will appear here after your first reply.'}
          </div>
        )}
        <ul className={styles.list}>
          {rows.map(t => {
            const current = t.id === history.active?.id;
            const title = threadTitle(t);
            const number = numbers.get(t.id);
            const exchange = exchanges[t.id];
            const busy = !!exchange?.pendingQuestion;
            const topic = topicLabel(threadTopic(t));
            const draft = exchange?.question?.trim();
            const hit = matchingMessage(t, query);
            const snippet = hit ? preview(t, query, hit) : exchange?.pendingQuestion || draft || preview(t, query);
            const label = busy ? (zh ? '回答中' : 'Replying')
              : !t.messages.length ? (exchange?.transient ? (zh ? '未完成' : 'Unfinished') : (zh ? '草稿' : 'Draft'))
              : t.archivedAt && !trash ? (zh ? '已归档' : 'Archived') : draft && !trash ? (zh ? '草稿' : 'Draft') : '';
            const fields = (
              <>
                <span className={styles.meta}>
                  {current && <b>{zh ? '当前' : 'Current'}</b>}
                  {topic && <strong>{topic}</strong>}
                  {label && <em>{label}</em>}
                  {t.messages.length > 0 && <span>{zh ? t.messages.length + ' 问' : copy.msgCount(t.messages.length)}</span>}
                  <time>{dateLabel((trash ? t.deletedAt : undefined) ?? t.updatedAt, lang)}</time>
                </span>
                <span className={styles.title}>
                  <span>{title}</span>
                  {number && <b>{zh ? '第 ' + number + ' 段' : '#' + number}</b>}
                </span>
                {snippet && snippet !== title && <span className={styles.detail}>{snippet}</span>}
              </>
            );
            return (
              <li key={t.id} data-current={current || undefined} data-history-item>
                <div className={styles.row}>
                  {trash ? <div className={styles.open}>{fields}</div> : (
                    <button type="button" className={styles.open} onClick={() => onOpen(t, hit)}
                      aria-current={current || undefined} data-open-chat>{fields}</button>
                  )}
                  {t.messages.length > 0 && !busy && (
                    <button type="button" className={styles.more} aria-expanded={menu === t.id}
                      aria-label={copy.threadActions + ' · ' + title + (number ? ' ' + number : '')}
                      data-chat-actions onClick={() => toggle(t.id)}>⋯</button>
                  )}
                </div>
                {trash && (
                  <button type="button" onClick={() => { history.restoreThread(t.id); toggle(''); setTab('all'); }}
                    className={styles.restore}>{copy.restoreThread}</button>
                )}
                {menu === t.id && (rename === t.id ? (
                  <form className={styles.edit} onSubmit={e => {
                    e.preventDefault();
                    const name = String(new FormData(e.currentTarget).get('title') ?? '').trim();
                    if (!name) return;
                    history.renameThread(t.id, name);
                    toggle('');
                  }}>
                    <input type="text" name="title" aria-label={copy.renameThreadPrompt} autoFocus
                      defaultValue={title} onFocus={e => e.target.select()} required />
                    <button type="submit">{zh ? '保存' : 'Save'}</button>
                    <button type="button" onClick={() => toggle('')}>{zh ? '取消' : 'Cancel'}</button>
                  </form>
                ) : (
                  <div className={styles.actions}>
                    {trash ? (
                      <button type="button" onClick={() => {
                        if (window.confirm(copy.deleteThreadConfirm)) history.destroyThread(t.id);
                        toggle('');
                      }}>{copy.destroyThread}</button>
                    ) : <>
                      <button type="button" onClick={() => onNew(t, hit)}>
                        {hit ? (zh ? '单独问' : 'Ask separately') : (zh ? '用首问新开' : 'Reuse first question')}
                      </button>
                      <button type="button" onClick={() => setRename(t.id)}>{copy.renameThread}</button>
                      <button type="button" onClick={() => { history.setArchived(t.id, !t.archivedAt); toggle(''); }}>
                        {t.archivedAt ? copy.unarchiveThread : copy.archiveThread}
                      </button>
                      <button type="button" onClick={() => { onDelete(t.id, title); toggle(''); }}>{copy.deleteThread}</button>
                    </>}
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
        {sheetExtra}
      </div>
      <footer className={styles.footer}>{deepThinkChip}</footer>
    </div>
  );
}

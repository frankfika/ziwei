'use client';

/**
 * 命盘追问面板（会话式）。
 *
 * 设计要点：
 *  · 问答按线程保存：每张盘的对话存在本机 localStorage，下次打开还在，
 *    后续问题会带上前面对话作为语境（服务端只把上文当语境，引用仍以盘面+原文为准）；
 *  · 每条回答都带**原文引用**（维度名）与机械自检结论，越界内容醒目标出 ——
 *    宁可让用户看见「这条可能超出了你的盘面」，也不静默糊过去；
 *  · provider 未配置 / 样本库未覆盖，**原样显示服务端给的说明**，不自己编措辞。
 */

import { Fragment, useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode, type SetStateAction } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/lang';
import { CHAT_COPY } from '@/lib/chatCopy';
import { threadTitle, threadTopic, threadNumbers, topicKey, type AskThread, type AskTopic } from '@/lib/askSessions';
import { useAskExchange } from './useAskExchange';
import AskHistory from './AskHistory';
import { chartKey } from '@/lib/history';
import { useAskThread, type AskMessage } from '@/lib/askThreads';
import { DURATION, motionStyle, preferredScrollBehavior } from '@/lib/motion';
import Markdown from './Markdown';
import ReadingProse from './ReadingProse';
import { askPrompts } from '@/lib/askPrompts';
import { DIMENSION_EN } from '@/lib/readingCopy';
import chat from './Conversation.module.css';
import { useDictation } from './useDictation';
import answerStyles from './AskAnswer.module.css';
import MiniChart from './MiniChart';
import QuotaWall from './QuotaWall';
import { getChatChart, type ChatChartPayload } from '@/app/chat-chart-action';

export interface AskPanelProps {
  year: number;
  month: number;
  day: number;
  hour: number;
  gender: 'male' | 'female';
  /** 样本库未覆盖时为 false —— 此时不展示追问入口 */
  available: boolean;
  /** provider 是否已配置；未配置时仍可提交，服务端会返回明确指引 */
  providerConfigured?: boolean;
  /**
   * 页内追问种子（从解读维度/宫格「就此追问」进来）。
   * 点选建议或主动发送才会发起请求。
   */
  seed?: AskSeed;
  /** 意图芯片：替代默认推荐追问（首页对话主壳用） */
  quickPrompts?: AskQuickPrompt[];
  /** 嵌入模式（首页对话）：去掉「命盘追问」折叠头，芯片条固定在输入区上方 */
  bare?: boolean;
  /** 这张盘的显示名：空态里点名「围绕 XX 的盘提问」，别让用户猜是哪张盘 */
  subjectName?: string;
  /** 对话内嵌命盘：回答后就地渲染迷你盘，不跳走 */
  embedChart?: boolean;
  /** 追问面板内返回当前命盘的链接 */
  chartHref?: string;
  /** AI 是否就绪：会话头 ⚙ 上的红点提示 */
  aiReady?: boolean;
  /** 点 ⚙ 打开 AI 设置（面板由宿主页渲染） */
  onOpenConfig?: () => void;
  onDismiss?: () => void;
  visible?: boolean;
  /** 对话抽屉里宿主页的部分：档案切换 / 新建档案 / 合盘 / AI 状态 / 语言 */
  sheetExtra?: ReactNode;
}

export interface AskSeed extends AskTopic {
  id: number;
  question?: string;
}

export interface AskQuickPrompt {
  label: string;
  /** 英文界面下的话题显示名 */
  labelEn?: string;
  question: string;
  dimension?: string;
  /** 时间层焦点：流年（今年）/ 大限（这十年） */
  time?: 'liunian' | 'daxian';
  /** 空态大卡片用的一句话说明（比 question 短） */
  hint?: string;
  /** hint 的英文版 */
  hintEn?: string;
  /** 是否进空态大卡片（首页第一次进来时给「点哪儿」的提示） */
  featured?: boolean;
}

const PRESETS = [
  '这份命盘在职业方向上有什么特点？',
  '我的感情运势在原文里是怎么说的？',
  '财运方面，原文给了哪些倾向？',
];

/** 推荐追问 chip：低反光冷玉，不用高彩紫底 */
const CHIP_CLASS =
  'max-w-full min-h-9 whitespace-normal rounded-full border border-line bg-surface-2 px-3 py-2 text-left text-2xs leading-snug text-ink-2 transition-colors hover:border-ink-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu';

/** 对话线程里的日期分隔线：今天 / 昨天 / M月D日（跨年带年份） */
function daySepLabel(ts: number, lang: string, day: { today: string; yesterday: string }): string {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return day.today;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return day.yesterday;
  if (lang === 'en') {
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
    });
  }
  return d.getFullYear() !== now.getFullYear()
    ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
    : `${d.getMonth() + 1}月${d.getDate()}日`;
}

/** 「问」标记：冷玉小方（深底 + 紫字，无高饱和紫底） */
const ASK_MARK_CLASS =
  'mr-1.5 inline-flex min-w-6 items-center justify-center rounded-sm bg-surface px-1.5 py-0.5 text-2xs text-zhu';

/** 依据和模型来源按需展开，给回答正文留出空间。 */
function AnswerAvatar({
  cited,
  model,
  source,
}: {
  cited?: string[];
  model?: string;
  source?: 'user' | 'builtin';
}) {
  const [lang] = useLang();
  const copy = CHAT_COPY[lang];
  const references = cited?.join(lang === 'en' ? ', ' : '、');
  return (
    <div className={answerStyles.author}>
      <div>
        <span className="actor w-11" data-pose="master" aria-hidden="true" />
        {lang === 'zh' ? '紫微大师' : copy.botName}
      </div>
      {(references || model) && (
        <details>
          <summary>
            {lang === 'en' ? 'Details' : references ? '解读依据' : '回答信息'}
          </summary>
          {references && <p>{copy.citedLabel}{references}</p>}
          {model && (
            <p>
              {model}
              {source === 'user' && copy.sourceUser}
              {source === 'builtin' && copy.sourceBuiltin}
            </p>
          )}
        </details>
      )}
    </div>
  );
}

/** 流式输出和归档消息共用段落、字号和行宽，完成时正文不跳动。 */
function AnswerBody({ text, folded, streaming }: { text: string; folded?: boolean; streaming?: boolean }) {
  return (
    <div
      className={answerStyles.body}
      data-folded={folded || undefined}
      data-ask-answer={streaming ? undefined : ''}
      aria-busy={streaming}
    >
      <ReadingProse value={text} />
    </div>
  );
}

/** 等待时只展示进度，不把模型的思考文本送入页面。 */
function ThinkingBlock({ thinking }: { thinking: boolean }) {
  const [lang] = useLang();
  return (
    <p className={answerStyles.waiting} role="status">
      <span className="reaction w-14" data-mood={thinking ? 'inspect' : 'listen'} aria-hidden="true" />
      {lang === 'zh'
        ? (thinking ? '大师正捋着胡子琢磨呢' : '让我瞧瞧你的命盘')
        : (thinking ? 'Thinking it through' : 'Checking your chart')}
      <span className={answerStyles.dots} aria-hidden="true"><i /><i /><i /></span>
    </p>
  );
}

function MessageMeta({ message }: { message: AskMessage }) {
  const [lang] = useLang();
  const copy = CHAT_COPY[lang];
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-2xs text-ink-2">
      <span className={ASK_MARK_CLASS}>{copy.answerMarkGlyph}</span>
      <span>
        {new Date(message.at).toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN', {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </span>
      {message.cited && message.cited.length > 0 && (
        <>
          <span aria-hidden="true">·</span>
          <span>{copy.citedLabel}{message.cited.join('、')}</span>
        </>
      )}
      {message.model && (
        <>
          <span aria-hidden="true">·</span>
          <span>
            {message.model}
            {message.source === 'user' && copy.sourceUser}
            {message.source === 'builtin' && copy.sourceBuiltin}
          </span>
        </>
      )}
    </div>
  );
}

function MessageVerification({ suspects = [], isLatest }: { suspects: string[]; isLatest: boolean }) {
  const [lang] = useLang();
  const copy = CHAT_COPY[lang];
  if (suspects.length > 0) {
    return (
      <div
        className="mt-4 rounded-lg border border-hua-ke/40 bg-surface-2 px-4 py-3"
        {...(isLatest ? { 'data-ask-verification': 'warn' } : {})}
        role="alert"
      >
        <p className="text-xs font-medium text-hua-ke">
          {copy.overreachNotice}
        </p>
        <ul className="mt-1.5 space-y-0.5 text-2xs text-ink-2">
          {suspects.map((s) => (
            <li key={s}>· {s}</li>
          ))}
        </ul>
      </div>
    );
  }
  // 自检通过时不打扰用户；保留 data 钩子供端到端校验
  return isLatest ? <span className="sr-only" data-ask-verification="clean" /> : null;
}

export default function AskPanel({
  year,
  month,
  day,
  hour,
  gender,
  available,
  providerConfigured = true,
  seed,
  quickPrompts,
  bare = false,
  subjectName,
  embedChart = false,
  chartHref,
  aiReady = true,
  onOpenConfig,
  onDismiss,
  visible = true,
  sheetExtra,
}: AskPanelProps) {
  const identity = chartKey({ year, month, day, hour, gender });
  const history = useAskThread(identity, seed, visible);
  const { active: activeThread, threads, storageFull, deleteThread, restoreThread } = history;
  const activeId = activeThread?.id ?? '';
  const messages = activeThread?.messages ?? [];
  const [deepThink, setDeepThink] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [lastQuestion, setLastQuestion] = useState<{ id: string; text: string } | null>(null);
  const historyButton = useRef<HTMLButtonElement>(null);
  /** 界面语言：界面骨架走 chatCopy；问句发给模型仍用中文（数据集是中文原文） */
  const [lang] = useLang();
  const copy = CHAT_COPY[lang];
  /** 推荐/意图芯片统一成 { label, question, dimension? } */
  const presets: AskQuickPrompt[] =
    quickPrompts ?? PRESETS.map((p) => ({ label: p, question: p }));
  const labelOf = (p: AskQuickPrompt) => (lang === 'en' && p.labelEn ? p.labelEn : p.label);
  const { exchanges, edit, send } = useAskExchange({ year, month, day, hour, gender }, history.append, deepThink, copy);
  const { question = '', transient, stream, pendingQuestion, queuedText, topic } = exchanges[activeId] ?? {};
  const pending = Boolean(pendingQuestion);
  const setQuestion = (value: SetStateAction<string>) => edit(activeId, value);
  const focus = topic ?? (activeThread ? threadTopic(activeThread) : null);
  const saved = threads.filter(t => t.messages.length > 0);
  const drafts = history.drafts.flatMap(t => {
    const exchange = exchanges[t.id];
    const title = exchange?.pendingQuestion || exchange?.question?.trim()
      || (exchange?.transient && 'retryQuestion' in exchange.transient && exchange.transient.retryQuestion);
    return title ? [{ ...t, title, topic: exchange.topic ?? t.topic, updatedAt: exchange.updatedAt ?? t.updatedAt }] : [];
  });
  const sessions = [...saved, ...drafts].sort((a, b) => b.updatedAt - a.updatedAt);
  const numbers = threadNumbers([...sessions, ...history.trash]);
  const number = numbers.get(activeId);

  // ── 长会话：渐进渲染 ──────────────────────────────────────
  /** 首屏只渲染最近 N 条，顶部「显示更早」按页往前翻（长会话不全量进 DOM） */
  const PAGE = 15;
  const [showCount, setShowCount] = useState(PAGE);
  // 搜到较早的问答也可以直达，只额外渲染从目标到最新一条的内容。
  const [hit, setHit] = useState<{ thread: string; message: string } | null>(null);
  const hitId = hit?.thread === activeId ? hit.message : undefined;
  const locate = useRef(false);
  useLayoutEffect(() => {
    const index = hitId ? messages.findIndex(m => m.id === hitId) : -1;
    locate.current = index >= 0;
    stickRef.current = !locate.current;
    setShowJump(false);
    setShowCount(index >= 0 ? Math.max(PAGE, messages.length - index) : PAGE);
    setFoldedOpen(new Set(hitId ? [hitId] : []));
  }, [activeId, hit]);
  const earlierCount = Math.max(0, messages.length - showCount);
  const shownMessages = messages.slice(-showCount);
  /** 点「显示更早」时记住滚动位置，prepend 后还原（不然视线被顶飞） */
  const prependAnchorRef = useRef<{ height: number; top: number } | null>(null);
  const showEarlier = () => {
    const el = scrollRef.current;
    if (el) prependAnchorRef.current = { height: el.scrollHeight, top: el.scrollTop };
    setShowCount((c) => c + PAGE);
  };
  useEffect(() => {
    const el = scrollRef.current;
    const anchor = prependAnchorRef.current;
    if (!el || !anchor) return;
    prependAnchorRef.current = null;
    el.scrollTop = anchor.top + (el.scrollHeight - anchor.height);
  }, [showCount]);

  /** 非最新的长回答默认折叠（>600 字）：长会话回看不用滚过所有长文 */
  const FOLD_CHARS = 600;
  const [foldedOpen, setFoldedOpen] = useState<Set<string>>(new Set());
  const toggleFold = (id: string) =>
    setFoldedOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** 「回到底部」：上翻超过一屏后浮出，流式期间不跟滚时尤其需要 */
  const [showJump, setShowJump] = useState(false);
  const jumpToBottom = () => {
    stickRef.current = true;
    setShowJump(false);
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: preferredScrollBehavior() });
  };

  /** 删除对话后的撤销 toast（回收站里还有，一键恢复） */
  const [undoToast, setUndoToast] = useState<{ id: string; title: string } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!undoToast) return;
    undoTimerRef.current = setTimeout(() => setUndoToast(null), 5000);
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, [undoToast]);

  /** 删除 = 进回收站 + 撤销提示（不再直接物理删除） */
  const handleDeleteThread = (id: string, title: string) => {
    deleteThread(id);
    setUndoToast({ id, title });
  };

  function hideHistory() {
    setSheetOpen(false);
    if (window.location.hash === '#chat-history') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  function closeHistory() {
    hideHistory();
    requestAnimationFrame(() => historyButton.current?.focus({ preventScroll: true }));
  }

  function handleSelectThread(thread: AskThread, match?: AskMessage) {
    setHit(match ? { thread: thread.id, message: match.id } : null);
    history.selectThread(thread);
    setUndoToast(null);
    closeHistory();
  }

  // 再问相同问题时只复制文字。由用户确认发送，新会话的上文始终为空。
  function handleNewThread(from?: AskThread, message = from?.messages[0]) {
    setHit(null);
    const draft = history.newThread(from ? threadTopic(from) : seed ? focus : null);
    if (message) edit(draft.id, message.question);
    const previous = pendingQuestion || messages.at(-1)?.question;
    setLastQuestion(!from && previous ? { id: draft.id, text: previous } : null);
    hideHistory();
    setUndoToast(null);
    if (!window.matchMedia('(pointer: coarse)').matches) {
      requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
    }
  }

  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    try { setDeepThink(localStorage.getItem('ziwei.deepThink') === '1'); } catch { /* 隐私模式 */ }
  }, []);
  const toggleDeepThink = () => {
    setDeepThink(!deepThink);
    try { localStorage.setItem('ziwei.deepThink', deepThink ? '0' : '1'); } catch { /* 只在本页生效 */ }
  };
  const resultId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastMessageRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<HTMLDivElement>(null);
  /** 聊天滚动容器：流式输出时跟滚用 */
  const scrollRef = useRef<HTMLDivElement>(null);
  /** 对话内嵌盘：服务端算好后缓存，展开时渲染 */
  const [miniChart, setMiniChart] = useState<ChatChartPayload | null>(null);
  const [chartLayer, setChartLayer] = useState<'natal' | 'liunian'>('natal');
  /** 展开了迷你盘的消息 id */
  const [chartOpenFor, setChartOpenFor] = useState<string | null>(null);

  const zh = lang === 'zh';
  function topicLabel(topic?: AskTopic | null) {
    if (zh || !topic) return topic?.label;
    return DIMENSION_EN[topic.dimension ?? ''] ?? presets.find(p => p.label === topic.label)?.labelEn ?? topic.label;
  }
  const heading = topicLabel(focus) || subjectName || (zh ? '问大师' : 'Ask');
  const voice = useDictation(zh, bare && visible && !sheetOpen
    ? JSON.stringify([identity, activeId, focus?.label, seed?.id]) : null, transcript => {
    setQuestion(draft => draft + (draft && !zh ? ' ' : '') + transcript);
  });
  const reuse = lastQuestion?.id === activeId && !question && !voice.active ? lastQuestion.text : '';
  const micLabel = voice.active ? (zh ? '结束听写' : 'Stop dictation') : (zh ? '语音输入' : 'Dictate');
  const tooLong = question.length > 2000;
  const inputText = voice.preview ? question + (!zh && question ? ' ' : '') + voice.preview : question;


  // 键盘出现后也给正文留出空间，长草稿在输入框内滚动。
  useEffect(() => {
    const el = textareaRef.current;
    if (!visible || !el) return;
    function resize() {
      if (!el || !el.clientWidth) return;
      const maxHeight = Math.min(116, Math.max(44, (window.visualViewport?.height ?? innerHeight) * .23));
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, maxHeight) + 'px';
      el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
    }
    const frame = requestAnimationFrame(resize);
    window.visualViewport?.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.visualViewport?.removeEventListener('resize', resize);
    };
  }, [inputText, visible, expanded, activeId]);

  useEffect(() => {
    function expandFromHash() {
      if (!onDismiss && window.location.hash === '#chat-history') {
        setSheetOpen(true);
        return;
      }
      if (window.location.hash !== '#ask-panel') return;
      setExpanded(true);
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
    expandFromHash();
    window.addEventListener('hashchange', expandFromHash);
    return () => window.removeEventListener('hashchange', expandFromHash);
  }, []);

  // 对话内嵌盘：需要时才去服务端取（懒加载，不阻塞对话）
  useEffect(() => {
    if (!embedChart || miniChart) return;
    let cancelled = false;
    void getChatChart(year, month, day, hour, gender).then((c) => {
      if (!cancelled) setMiniChart(c);
    });
    return () => {
      cancelled = true;
    };
  }, [embedChart, miniChart, year, month, day, hour, gender]);

  useEffect(() => {
    if (!visible) setSheetOpen(false);
  }, [visible]);

  // 一次只跟到当前提问的开头。长回复生成时，读者可以停在第一段。
  const stickRef = useRef(true);
  const latestId = messages.at(-1)?.id;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !visible) return;
    const onScroll = () => {
      const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
      stickRef.current = gap < 40;
      setShowJump(gap > 240);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [bare, visible, !!activeId]);

  useEffect(() => {
    if (!visible) return;
    const frame = requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      const match = locate.current && el.querySelector<HTMLElement>('[data-search-hit]');
      if (match) {
        el.scrollTop += match.getBoundingClientRect().top - el.getBoundingClientRect().top - 16;
        locate.current = false;
        setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
        return;
      }
      const turn = pendingRef.current ?? lastMessageRef.current;
      if (transient) el.scrollTop = el.scrollHeight;
      if (!turn || transient) {
        setShowJump(false);
        return;
      }
      const top = el.scrollTop + turn.getBoundingClientRect().top - el.getBoundingClientRect().top - 16;
      if (stickRef.current) el.scrollTop = Math.min(top, el.scrollHeight);
      setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
    });
    return () => cancelAnimationFrame(frame);
  }, [activeId, hit, pendingQuestion, latestId, stream, transient, visible]);

  function submit(q: string, chip?: AskTopic) {
    if (!q.trim() || !activeThread) return;
    if (voice.active) voice.cancel();
    else voice.clear();
    stickRef.current = true;
    if (hit) setHit(null);
    setExpanded(true);
    // 话题只决定模型参考哪一篇。新建、续聊、切换由会话 id 决定。
    const topic = chip && !messages.length
      ? { label: chip.label, dimension: chip.dimension, time: chip.time, palace: chip.palace }
      : focus;
    if (lastQuestion?.id === activeId) setLastQuestion(null);
    void send({ ...activeThread, topic }, q);
  }

  if (!available || !activeThread) return null;

  // 深度思考开关：低频设置，收在对话抽屉里
  const deepThinkChip = (
    <button
      type="button"
      onClick={toggleDeepThink}
      aria-pressed={deepThink}
      title={copy.deepThinkTitle}
      className="inline-flex items-center gap-1.5 text-2xs text-ink-2 transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
    >
      {deepThink ? copy.deepThinkOn : copy.deepThinkOff}
    </button>
  );

  return (
    <div
      className={bare ? 'flex min-h-0 flex-1 flex-col print:hidden' : 'print:hidden'}
      id="ask-panel"
    >
      {!bare && (
      <div className="mb-5 border-b border-line pb-3">
        <h2>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-controls="ask-panel-content"
            className="flex w-full items-center justify-between gap-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-zhu"
          >
            <span>
              <span className="block text-sm tracking-[0.2em] text-ink">
                {copy.askPanelTitle}
                {messages.length > 0 && (
                  <span className="ml-2 text-2xs font-normal tracking-normal text-ink-2">
                    {copy.savedChats(messages.length)}
                  </span>
                )}
              </span>
              <span className="mt-1 block text-2xs font-normal text-ink-2">
                {copy.localOnly}
              </span>
            </span>
            <span className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-line px-3 py-1.5 text-2xs text-ink-2">
              {expanded ? copy.collapse : copy.expand}
            </span>
          </button>
        </h2>
        {!expanded && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-2xs font-medium text-ink-2">{copy.recommendedTitle}</span>
            {presets.slice(0, 2).map((p) => (
              <button
                key={p.question}
                type="button"
                onClick={() =>
                submit(
                  p.question,
                  p.dimension || p.time ? { dimension: p.dimension, time: p.time } : undefined,
                )
              }
                disabled={pending}
                className={CHIP_CLASS}
              >
                {labelOf(p)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                window.requestAnimationFrame(() => textareaRef.current?.focus());
              }}
              aria-label={copy.moreAskAria}
              className="inline-flex min-h-9 items-center rounded-full border border-line bg-surface px-3 py-2 text-2xs text-ink-2 transition-colors hover:border-ink-3 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
            >
              {copy.moreRecommended}
            </button>
          </div>
        )}
      </div>
      )}

      <div
        id="ask-panel-content"
        hidden={!bare && !expanded}
        className={bare ? chat.stage : 'panel relative p-5 sm:p-6'}
      >
        {!providerConfigured && !bare && (
          <div
            className="mb-5 rounded-lg border border-lineSoft bg-surface-2 px-4 py-3"
            data-ask-provider="not-configured"
            role="status"
          >
            <p className="text-xs leading-relaxed text-ink-2">
              {copy.askUnavailable}
            </p>
          </div>
        )}

        {sheetOpen && (
          <AskHistory
            history={history} sessions={sessions} exchanges={exchanges} numbers={numbers}
            onOpen={handleSelectThread} onNew={handleNewThread} onDelete={handleDeleteThread}
            onBack={closeHistory} subjectName={subjectName} topicLabel={topicLabel}
            sheetExtra={sheetExtra} deepThinkChip={deepThinkChip}
          />
        )}
        <div className={bare ? chat.pane : undefined} inert={sheetOpen || undefined}>
        {storageFull && <p className={chat.warning} role="alert">{copy.storageFull}</p>}
        {bare && (
          <div className={chat.bar}>
            <button type="button" ref={historyButton} className={chat.history} onClick={() => setSheetOpen(true)}
              aria-haspopup="dialog" aria-expanded={sheetOpen} aria-label={copy.manageAria} data-ask-history>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 4v6h6M3.4 10A9 9 0 1 1 4 16M12 7v5l3 2"/>
              </svg>
              {zh ? '历史' : 'History'}
              {sessions.length > 0 && <span>{sessions.length}</span>}
            </button>
            <button className={chat.newChat} type="button" onClick={() => handleNewThread()} data-new-chat>
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M10 3v14M3 10h14"/>
              </svg>
              {copy.newChatTitle}
            </button>
            {showJump && (
              <button type="button" onClick={jumpToBottom} aria-label={copy.backToBottom}
                title={copy.backToBottom} className={chat.icon}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 3v13m-6-6 6 6 6-6M5 21h14"/>
                </svg>
              </button>
            )}
            {chartHref && <Link href={chartHref}>{copy.chartLink}</Link>}
            {onOpenConfig && (
              <button type="button" onClick={onOpenConfig} aria-label={copy.aiSettings}
                title={copy.openAiSettingsTitle} className={chat.icon}>
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.6"/><circle cx="15" cy="17" r="2.6"/>
                </svg>
                {!aiReady && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-danger" />}
              </button>
            )}
            {onDismiss && (
              <button className={chat.icon} type="button" onClick={onDismiss} aria-label={copy.closeAskAria} data-dismiss-ask>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true"><path d="m5 5 14 14M5 19 19 5"/></svg>
              </button>
            )}

          </div>
        )}
        {bare && (messages.length > 0 || pending) && (
          <div className={chat.sessionLine} data-current-chat>
            <b>{heading}</b>
            <span>{threadTitle(activeThread) || pendingQuestion}</span>
            {number && <strong>{zh ? '第 ' + number + ' 段' : '#' + number}</strong>}
          </div>
        )}

        {/* 对话线程 */}
        <div
          id={resultId}
          ref={bare ? scrollRef : undefined}
          aria-live="polite"
          aria-busy={pending}
          className={bare ? chat.feed : undefined}
          data-ask-feed
        >
          {messages.length === 0 && !pending && !transient && bare && (
            <div className={chat.welcome} data-typing={question.trim() ? true : undefined} data-ask-welcome>
              <div className={chat.greeting}>
                <span className="reaction" data-mood="listen" aria-hidden="true" />
                <div>
                  <div className={chat.context}>
                    <span>{heading}</span>
                    {reuse && (
                      <button type="button" data-reuse-question onClick={() => { setQuestion(reuse); textareaRef.current?.focus(); }}>
                        {zh ? '带入上一问' : 'Reuse question'}
                      </button>
                    )}
                  </div>
                  <h3 lang={lang}>{zh ? '你说，我听着呢！' : 'What’s on your mind?'}</h3>
                </div>
              </div>
              {!question.trim() && (focus
                ? askPrompts({ ...focus, question: topicKey(seed) === topicKey(focus) ? seed?.question : undefined }, lang).map(question => ({ question, send: () => submit(question) }))
                : presets.filter(p => !quickPrompts || p.featured).slice(0, 3).map(p => {
                    const prompt = zh ? p.question.split('？')[0] + '？' : p.hintEn ?? labelOf(p);
                    return { question: prompt, send: () => submit(prompt, p) };
                  })
              ).map(({question: prompt, send}) => (
                <button key={prompt} type="button" className={chat.prompt} data-ask-prompt
                  onClick={send} aria-label={copy.send + ' · ' + prompt}>
                  {prompt}
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 12h15m-6-6 6 6-6 6"/>
                  </svg>
                </button>
              ))}
              {!aiReady && onOpenConfig && (
                <button className={chat.noAI} type="button" onClick={onOpenConfig}>
                  {zh ? '请先设置 AI，再开始对话' : 'Set up AI to start a conversation'}
                </button>
              )}
            </div>
          )}
          {messages.length === 0 && !pending && !transient && !bare && (
            <div role="status">
              <p className="text-xs leading-relaxed text-ink-2">
                {copy.askAround}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {presets.slice(0, 2).map((p) => (
                  <button
                    key={p.question}
                    type="button"
                    onClick={() =>
                submit(
                  p.question,
                  p.dimension || p.time ? { dimension: p.dimension, time: p.time } : undefined,
                )
              }
                    disabled={pending}
                    className={CHIP_CLASS}
                  >
                    {labelOf(p)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-5">
            {/* 长会话：更早的消息按页往前翻，不全量进 DOM */}
            {earlierCount > 0 && (
              <p className="text-center">
                <button
                  type="button"
                  onClick={showEarlier}
                  className="inline-flex min-h-9 items-center rounded-full border border-line bg-surface px-4 py-1.5 text-2xs text-ink-2 transition-colors hover:border-ink-3 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
                >
                  {copy.showEarlier(Math.min(PAGE, earlierCount))}
                </button>
              </p>
            )}
            {shownMessages.map((m, mi) => {
              const isLatest = m.id === latestId;
              /* 跨天分隔：与上一条（已显示的）不在同一天时插一条日期线 */
              const prevAt = mi > 0 ? shownMessages[mi - 1].at : null;
              const msgDay = new Date(m.at).toDateString();
              const daySep =
                prevAt === null || new Date(prevAt).toDateString() !== msgDay
                  ? daySepLabel(m.at, lang, copy)
                  : null;
              /* 非最新的长回答默认折叠 */
              const foldable = !isLatest && m.answer.length > FOLD_CHARS;
              const folded = foldable && !foldedOpen.has(m.id);
              const foldToggle = foldable ? (
                <button
                  type="button"
                  onClick={() => toggleFold(m.id)}
                  aria-expanded={!folded}
                  className={bare ? answerStyles.action : 'mt-1.5 text-2xs text-ink-2 underline underline-offset-2 transition-colors hover:text-zhu focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu'}
                >
                  {folded ? copy.expandAnswer : copy.collapseAnswer}
                </button>
              ) : null;
              const sepEl = daySep && (!bare || mi > 0) ? (
                <p
                  key={`sep-${m.id}`}
                  className="pt-2 text-center text-xs text-ink-2"
                  aria-hidden="true"
                >
                  — {daySep} —
                </p>
              ) : null;
              if (bare) {
                return (
                  <Fragment key={m.id}>
                    {sepEl}
                    <div
                      ref={isLatest ? lastMessageRef : undefined}
                      data-search-hit={m.id === hitId || undefined}
                      className={`${answerStyles.turn} font-sans`}
                      {...(isLatest ? { 'data-ask-state': 'ok' } : {})}
                    >
                      <div className={answerStyles.questionRow}>
                        {messages.length > 1 && (
                          <button type="button" data-ask-separately onClick={() => handleNewThread(activeThread, m)}
                            title={zh ? '只带这句到新对话，确认后发送' : 'Copy just this question into a new chat'}>
                            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M3 16v-3a6 6 0 0 1 6-6h7m-4-4 4 4-4 4" />
                            </svg>
                            {zh ? '单独问' : 'New chat'}
                          </button>
                        )}
                        <p className={answerStyles.question}>{m.question}</p>
                      </div>
                      <div className={answerStyles.answer}>
                        <AnswerAvatar cited={m.cited} model={m.model} source={m.source} />
                        <AnswerBody text={m.answer} folded={folded} />
                        {foldToggle}
                        <MessageVerification suspects={m.suspects} isLatest={isLatest} />
                      </div>
                      {embedChart && miniChart && (
                        chartOpenFor === m.id ? (
                          <div className="mt-3">
                            <MiniChart chart={miniChart} layer={chartLayer} onLayerChange={setChartLayer} />
                            <button
                              type="button"
                              onClick={() => setChartOpenFor(null)}
                              className={answerStyles.action}
                              aria-expanded="true"
                            >
                              {copy.collapseChart}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setChartOpenFor(m.id);
                              setChartLayer('natal');
                            }}
                            className={answerStyles.action}
                            aria-expanded="false"
                          >
                            {copy.viewChartInChat}
                          </button>
                        )
                      )}
                    </div>
                  </Fragment>
                );
              }
              return (
                <Fragment key={m.id}>
                  {sepEl}
                  <div
                    ref={isLatest ? lastMessageRef : undefined}
                    className="rounded-xl border border-line bg-surface-2 px-4 py-4"
                    {...(isLatest ? { 'data-ask-state': 'ok' } : {})}
                  >
                  <p className="text-xs font-medium text-ink">
                    <span className={ASK_MARK_CLASS}>问</span>
                    {m.question}
                  </p>
                  <div className="mt-3 border-t border-lineSoft pt-3">
                    <MessageMeta message={m} />
                    <div className={folded ? 'relative max-h-44 overflow-hidden' : undefined}>
                      <div
                        className="text-sm leading-[1.95] text-ink-2 [&_p:first-of-type]:mt-0"
                        data-ask-answer=""
                      >
                        <Markdown text={m.answer} />
                      </div>
                      {folded && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-surface-2 to-transparent"
                        />
                      )}
                    </div>
                    {foldToggle}
                    <MessageVerification suspects={m.suspects} isLatest={isLatest} />

                    {/* 对话内嵌盘：回答后就地展开，不跳走 */}
                    {embedChart && miniChart && (
                      <div className="mt-3 border-t border-lineSoft pt-3">
                        {chartOpenFor === m.id ? (
                          <>
                            <MiniChart
                              chart={miniChart}
                              layer={chartLayer}
                              onLayerChange={setChartLayer}
                            />
                            <button
                              type="button"
                              onClick={() => setChartOpenFor(null)}
                              className="mt-2 inline-flex min-h-8 items-center rounded-full border border-line bg-surface px-2.5 py-1 text-2xs leading-none text-ink-2 transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
                            >
                              {copy.collapseChart}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setChartOpenFor(m.id);
                              setChartLayer('natal');
                            }}
                            className="inline-flex min-h-8 items-center rounded-full border border-line bg-surface px-2.5 py-1 text-2xs leading-none text-ink-2 transition-colors hover:border-ink-3 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
                          >
                            {copy.viewChartInChat}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  </div>
                </Fragment>
              );
            })}
          </div>

          {pending && pendingQuestion && (
            <div
              ref={pendingRef}
              data-first-wait={!messages.length && !stream?.text ? true : undefined}
              className={`font-sans ${answerStyles.turn} ${messages.length ? 'mt-5' : ''}`}
              style={motionStyle(DURATION.sanfang)}
            >
              <p className={answerStyles.question}>{pendingQuestion}</p>
              {stream?.text ? (
                <div className={answerStyles.answer}>
                  <span className="sr-only" role="status">{copy.verifying}</span>
                  <AnswerAvatar />
                  <AnswerBody text={stream.text} streaming />
                </div>
              ) : (
                <ThinkingBlock thinking={Boolean(stream?.thinking)} />
              )}
            </div>
          )}

          {transient && (
            transient.kind === 'quota-exceeded' ? (
              <div className="mt-5">
                <QuotaWall
                  limit={transient.limit}
                  packs={transient.packs}
                  checkout={transient.checkout}
                  loggedIn={transient.loggedIn}
                  survey={transient.survey}
                />
              </div>
            ) : (
              <div
                className={chat.failure}
                data-ask-state={transient.kind === 'local-error' ? 'error' : transient.kind}
                role={transient.kind === 'local-error' || transient.kind === 'error' ? 'alert' : 'status'}
              >
                {'retryQuestion' in transient && <p className={answerStyles.question}>{transient.retryQuestion}</p>}
                <div className={chat.problem}>
                  <span className="reaction w-14" data-mood="dizzy" aria-hidden="true" />
                  <p>{transient.message}</p>
                </div>
                {(transient.kind === 'local-error' || transient.kind === 'error') && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => submit(transient.retryQuestion)}
                      disabled={pending}
                      className="rounded-lg border border-zhu/25 bg-surface px-3 py-2 text-xs text-zhu transition-colors hover:bg-zhu-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
                    >
                      {copy.retry}
                    </button>
                    {!aiReady && onOpenConfig && (
                      <button
                        type="button"
                        onClick={onOpenConfig}
                        className="rounded-lg bg-zhu px-3 py-2 text-xs text-white transition-colors hover:bg-zhu-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
                      >
                        {copy.aiSettings}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {bare ? (
          <div className={chat.composer}>
            {(tooLong || voice.status) && <div className={chat.dictation} role="status">
              <span>{tooLong ? (zh ? '问题超过 2000 字，精简后再发送。' : 'Shorten your question to 2,000 characters.') : voice.status}</span>
              {voice.active && <button type="button" onClick={voice.cancel}>{zh ? '取消' : 'Cancel'}</button>}
            </div>}
            <div className={chat.input}>
              <textarea
                ref={textareaRef}
                id="ask-question"
                aria-label={zh ? '输入你的问题' : 'Your question'}
                value={inputText}
                readOnly={voice.active}
                onChange={e => { voice.clear(); setQuestion(e.target.value); }}
                onKeyDown={e => {
                  if (tooLong || voice.active || e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
                    e.preventDefault();
                    submit(question);
                  }
                }}
                rows={1}
                maxLength={2000}
                placeholder={voice.active ? (zh ? '请说话…' : 'Speak now…') : pending ? (zh ? '可以先写好下一句…' : 'Write your next question…')
                  : messages.length ? (zh ? '接着问大师…' : 'Ask a follow-up…')
                  : zh ? '写下你想问的事…' : 'Ask your own question…'}
              />
              <button type="button" className={chat.mic} onClick={voice.toggle} aria-label={micLabel}
                title={micLabel} aria-pressed={voice.active} data-dictate disabled={voice.stopping || (!voice.active && question.length >= 2000)}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {voice.active ? <rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/> : <>
                    <rect x="9" y="2" width="6" height="13" rx="3"/>
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6"/>
                  </>}
                </svg>
              </button>
              <button type="button" onClick={() => submit(question)} data-send-question
                disabled={tooLong || voice.active || !question.trim() || !!queuedText}
                aria-label={pending ? copy.sendQueueTitle : copy.send} title={pending ? copy.sendQueueTitle : copy.send}>
                <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 20V4M5 11l7-7 7 7"/>
                </svg>
              </button>
            </div>
            {queuedText && (
              <p className="mt-1.5 truncate text-sm text-zhu" role="status">
                {copy.queued(queuedText)}
              </p>
            )}
          </div>
        ) : (
        <>
        <div className="mt-6 border-t border-line pt-5">
          <label htmlFor="ask-question" className="field-label">
            {copy.yourQuestion}
          </label>
          <textarea
            ref={textareaRef}
            id="ask-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                submit(question);
              }
            }}
            rows={3}
            maxLength={2000}
            placeholder={
              pending
                ? copy.placeholderPending
                : messages.length > 0
                  ? copy.placeholderContinue
                  : copy.exampleCareer
            }
            className="field-input resize-y leading-relaxed"
            aria-describedby="ask-submit-hint"
          />

          {/* 空态里已有 2 枚推荐 chip，有对话后才在这里再列全部推荐，避免重复 */}
          {messages.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  key={p.question}
                  type="button"
                  onClick={() =>
                submit(
                  p.question,
                  p.dimension || p.time ? { dimension: p.dimension, time: p.time } : undefined,
                )
              }
                  disabled={pending}
                  className={CHIP_CLASS}
                >
                  {labelOf(p)}
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleDeepThink}
              aria-pressed={deepThink}
              title={copy.deepThinkTitle}
              className={
                CHIP_CLASS +
                (deepThink ? ' border-zhu/50 text-ink' : ' border-line text-ink-2 opacity-70')
              }
            >
              {deepThink ? copy.deepThinkOn : copy.deepThinkOff}
            </button>
          </div>

          <button
            type="button"
            onClick={() => submit(question)}
            disabled={pending || !question.trim()}
            aria-busy={pending || undefined}
            aria-describedby="ask-submit-hint"
            className="btn-primary mt-4 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
          >
            {pending ? copy.verifying : copy.followUp}
          </button>
          <p id="ask-submit-hint" className="mt-2 text-2xs text-ink-2">
            {pending
              ? copy.hintVerifying
              : messages.length > 0
                ? copy.hintContinue
                : copy.hintFirst}
          </p>
        </div>

        {messages.length > 0 && (
          <div className="mt-4 flex justify-end border-t border-lineSoft pt-3">
            <button
              type="button"
              onClick={() => {
                if (activeThread) handleDeleteThread(activeThread.id, threadTitle(activeThread));
              }}
              className="inline-flex min-h-9 items-center rounded-lg px-3 py-2 text-2xs text-ink-2 transition-colors hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
            >
              {copy.nonBareDelete}
            </button>
          </div>
        )}
        </>
        )}
        </div>
        {/* 删除对话的撤销条：回收站里还有，一键恢复 */}
        {undoToast && (
          <div
            role="status"
            className={chat.toast}
          >
            <span className="max-w-48 truncate">{copy.deletedToast(undoToast.title)}</span>
            <button
              type="button"
              onClick={() => {
                restoreThread(undoToast.id);
                setUndoToast(null);
              }}
              className="shrink-0 font-medium text-white underline underline-offset-2 transition-colors hover:text-zhu-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {copy.undo}
            </button>
          </div>
        )}

      </div>

      {!bare && (
        <p className="mt-3 text-2xs leading-relaxed text-ink-2">
          {copy.disclaimerShort}
        </p>
      )}
    </div>
  );
}

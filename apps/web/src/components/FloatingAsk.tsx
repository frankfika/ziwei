'use client';

/**
 * 在当前页面打开命盘问答。
 *
 * 任何页面唤起；「就此追问」等入口派发 `ziwei:ask` 自定义事件，
 * 这里监听并就地打开面板、带入话题，用户不离开当前内容。
 * 盘的来源：事件带的生辰（盘页/首页最精确）> 最近档案（localStorage）。
 * AI 配置入口内置：自己填 provider / key / 模型，存本机。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import AskPanel, { type AskSeed } from './AskPanel';
import AiConfigPanel from './AiConfigPanel';
import { readUserConfig } from '@/lib/aiConfig';
import { chartKey, detailLabel, displayName, useHistory } from '@/lib/history';
import { resolveForm } from '@/lib/birth';
import { INTENT_CHIPS } from '@/lib/topicChips';
import { useLang } from '@/lib/lang';
import styles from './Conversation.module.css';
import { CHAT_COPY } from '@/lib/chatCopy';

/** 「就此追问」事件的载荷：问句 + 焦点 + 可选的盘 */
export interface ZiweiAskEventDetail {
  question: string;
  label?: string;
  dimension?: string;
  palace?: string;
  time?: 'liunian' | 'daxian';
  birth?: { year: number; month: number; day: number; hour: number; gender: 'male' | 'female' };
}

/** 全局派发一个追问事件（供宫格/解读维度/中宫入口调用） */
export function dispatchZiweiAsk(detail: ZiweiAskEventDetail): void {
  window.dispatchEvent(new CustomEvent<ZiweiAskEventDetail>('ziwei:ask', { detail }));
}

type PanelBirth = { year: number; month: number; day: number; hour: number; gender: 'male' | 'female' };

/** 命盘页的盘以当前 URL 为准（不猜历史档案 —— 看着 B 的盘聊 A 的盘是最糟的错指引） */
function birthFromUrl(): PanelBirth | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  const year = Number(q.get('y'));
  const month = Number(q.get('m'));
  const day = Number(q.get('d'));
  const hour = Number(q.get('h'));
  const gender = q.get('g');
  if (
    !Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) ||
    !Number.isInteger(hour) || hour < 0 || hour > 11 ||
    (gender !== 'male' && gender !== 'female')
  ) return null;
  return { year, month, day, hour, gender };
}

export default function FloatingAsk({
  serverAiReady = false,
  serverModel,
}: {
  serverAiReady?: boolean;
  /** 服务端内置 AI 的模型名（展示用，不含密钥） */
  serverModel?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [seed, setSeed] = useState<AskSeed | null>(null);
  const entryNumber = useRef(0);
  const [eventBirth, setEventBirth] = useState<PanelBirth | null>(null);
  /** 点开那一刻从 URL 读到的盘（命盘页）；非命盘页为 null */
  const [urlBirth, setUrlBirth] = useState<PanelBirth | null>(null);
  const { history } = useHistory();
  const [userAi, setUserAi] = useState(false);
  // 额度相关文案：中英可切；额度上限以服务端为准（可能被 env 覆盖）
  const [lang] = useLang();
  const chat = CHAT_COPY[lang];

  // 打开面板时刷新 AI 配置状态（设置完回来不用刷新）
  useEffect(() => {
    if (open) setUserAi(!!readUserConfig());
  }, [open, showConfig]);

  // 内置 AI（服务端默认）或自配 Key 任一可用即可对话
  const aiConfigured = serverAiReady || userAi;

  // 监听全局追问事件，打开当前盘的草稿。
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<ZiweiAskEventDetail>).detail;
      if (!detail?.question && !detail?.birth) return;
      setEventBirth(detail.birth ?? null);
      setStarted(true);
      setSeed(detail.question ? {
        id: ++entryNumber.current,
        question: detail.question,
        label: detail.label,
        ...(detail.dimension ? { dimension: detail.dimension } : {}),
        ...(detail.palace ? { palace: detail.palace } : {}),
        ...(detail.time ? { time: detail.time } : {}),
      } : null);
      setOpen(true);
      setShowConfig(false);
    };
    window.addEventListener('ziwei:ask', handler);
    return () => window.removeEventListener('ziwei:ask', handler);
  }, []);

  // 盘的解析：事件带的生辰 > 当前页 URL 的盘（命盘页）> 最近档案（其余页面）
  const fallback = useMemo<PanelBirth | null>(() => {
    const entry = history[0];
    if (!entry) return null;
    const r = resolveForm(entry.form);
    if (!r.ok || !r.resolved) return null;
    return {
      year: r.resolved.year,
      month: r.resolved.month,
      day: r.resolved.day,
      hour: r.resolved.hour,
      gender: entry.form.gender,
    };
  }, [history]);

  const birth = eventBirth ?? urlBirth ?? fallback;
  const identity = birth
    ? `${birth.year}-${birth.month}-${birth.day}-${birth.hour}-${birth.gender}`
    : 'none';

  /** 盘主名：档案里认这张盘（认不到就空）—— 会话头要让人知道在聊谁 */
  const subjectName = useMemo(() => {
    if (!birth) return '';
    const key = chartKey(birth);
    const entry = history.find((e) => {
      const r = resolveForm(e.form);
      if (!r.ok || !r.resolved) return false;
      return chartKey({ ...r.resolved, gender: e.form.gender }) === key;
    });
    return entry ? displayName(entry) || detailLabel(entry.form) : '';
  }, [birth, history]);

  const close = useCallback(() => {
    dialog.current?.close();
    setOpen(false);
    setShowConfig(false);
  }, []);

  // 软键盘会缩小 visualViewport，iOS 还会平移它。只调整面板，不滚动背后的文章。
  useEffect(() => {
    const panel = dialog.current;
    if (!open || !panel) return;
    const viewport = window.visualViewport;
    const fit = () => {
      if (!viewport) return;
      panel.style.setProperty('--visible-height', viewport.height + 'px');
      panel.style.setProperty('--keyboard', Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + 'px');
    };
    fit();
    panel.showModal();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
    };
  }, [open]);

  useEffect(() => {
    close();
    setStarted(false);
    setEventBirth(null);
    setUrlBirth(null);
  }, [pathname, close]);

  // 首页有独立的对话入口，悬浮球只出现在其余页面；排盘表单页也要让位，别压住表单
  if (pathname === '/' || pathname === '/new') return null;

  const onChartPage = pathname.startsWith('/chart');
  const position = 'self-center shrink-0 my-2 mb-[max(8px,env(safe-area-inset-bottom,0px))] px-3 gap-2 rounded-full text-sm font-medium md:fixed md:mb-0 md:px-0 md:bottom-6 md:right-6';

  return (
    <>
      {/* 其他手机页面让按钮独占一行，长表单或正文都不会被盖住。 */}
      {!open && !onChartPage && (pathname === '/report' || !!fallback) && (
        <button
          type="button"
          onClick={() => {
            // 手动点开：以当前页为准（命盘页 = URL 里的盘），清掉上一次事件的盘
            setEventBirth(null);
            setSeed(null);
            setStarted(true);
            setUrlBirth(pathname === '/report' ? birthFromUrl() : null);
            setOpen(true);
          }}
          aria-label={chat.openAskAria}
          data-floating-ask-toggle
          className={`z-50 flex h-11 md:h-12 md:w-12 items-center justify-center rounded-full border-2 border-ink bg-amber-200 shadow-[2px_3px_0_#281e15] transition-transform hover:scale-105 ${position}`}
        >
          <span aria-hidden="true" data-charm="robot" className="charm w-10 -rotate-6" />
          <span className="max-w-[55vw] truncate md:hidden">{pathname !== '/report' && subjectName ? `${chat.askPanelTitle} · ${subjectName}` : chat.askPanelTitle}</span>
        </button>
      )}

      {/* 同页收起后保留输入和正在接收的回复。 */}
      {started && (
        <dialog
          ref={dialog}
          onCancel={(event) => {
            event.preventDefault();
            const back = event.currentTarget.querySelector<HTMLButtonElement>('[data-history-back]');
            if (showConfig) setShowConfig(false);
            else if (back) back.click();
            else close();
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom) close();
          }}
          aria-label={chat.askPanelTitle}
          data-floating-ask-panel
          className={styles.sheet}
        >
          {showConfig && (
            <div className={styles.settings}>
              <AiConfigPanel onClose={() => setShowConfig(false)}
                serverAiReady={serverAiReady} serverModel={serverModel} />
            </div>
          )}
          {birth ? (
            <div className={styles.inner} hidden={showConfig}>
              <AskPanel
                key={identity}
                year={birth.year}
                month={birth.month}
                day={birth.day}
                hour={birth.hour}
                gender={birth.gender}
                available
                seed={seed ?? undefined}
                quickPrompts={INTENT_CHIPS}
                {...(subjectName ? { subjectName } : {})}
                {...(birth && !onChartPage
                  ? {
                      chartHref: `/chart?y=${birth.year}&m=${birth.month}&d=${birth.day}&h=${birth.hour}&g=${birth.gender}`,
                    }
                  : {})}
                bare
                visible={open && !showConfig}
                aiReady={aiConfigured}
                onOpenConfig={() => setShowConfig(true)}
                onDismiss={close}
              />
            </div>
          ) : (
            <div className="m-auto p-6 text-center">
              <p>{chat.noProfileHint}</p>
              <button className="btn-primary mt-3" type="button" onClick={close}>{chat.closeAskAria}</button>
            </div>
          )}
        </dialog>
      )}
    </>
  );
}

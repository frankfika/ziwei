import { useRef, useState, type SetStateAction } from 'react';
import { readUserConfig } from '@/lib/aiConfig';
import { streamAsk, type AskStreamDone } from '@/lib/askStream';
import { threadTopic, type AskThread, type AskTopic } from '@/lib/askSessions';
import type { useAskThread } from '@/lib/askThreads';
import type { ChatCopy } from '@/lib/chatCopy';

type Transient =
  | { kind: 'not-covered' | 'not-configured'; message: string }
  | { kind: 'error' | 'local-error'; message: string; retryQuestion: string }
  | {
      kind: 'quota-exceeded';
      message: string;
      limit: number;
      loggedIn: boolean;
      packs: { id: string; asks: number; priceCny: number; priceUsd: number }[];
      checkout: string;
      survey: boolean;
    };

export interface Exchange {
  question?: string;
  pendingQuestion?: string;
  queuedText?: string;
  stream?: { text: string; thinking: boolean };
  transient?: Transient;
  topic?: AskTopic | null;
  updatedAt?: number;
}

interface Birth {
  year: number;
  month: number;
  day: number;
  hour: number;
  gender: string;
}

function requestBody(birth: Birth, target: AskThread, text: string, deepThink: boolean) {
  const fd = new FormData();
  fd.set('question', text);
  for (const [key, value] of Object.entries(birth)) fd.set(key, String(value));
  const uai = readUserConfig();
  if (uai) {
    fd.set('ai_kind', uai.kind);
    if (uai.baseUrl) fd.set('ai_base_url', uai.baseUrl);
    fd.set('ai_key', uai.apiKey);
    fd.set('ai_model', uai.model);
    fd.set('ai_max_tokens', String(uai.maxTokens));
  }
  const topic = threadTopic(target);
  if (topic?.dimension) fd.set('dimension', topic.dimension);
  if (topic?.palace) fd.set('palace', topic.palace);
  if (topic?.time) {
    fd.set('time', topic.time);
    if (topic.time === 'liunian') fd.set('targetYear', String(new Date().getFullYear()));
  }
  fd.set('turns', JSON.stringify(target.messages.slice(-6).map(({ question, answer }) => ({ question, answer }))));
  fd.set('thinking', deepThink ? 'enabled' : 'disabled');
  return fd;
}

/** 同一张盘可以同时等待多段回复。输入、排队、错误和流式文字只跟随发起的会话。 */
export function useAskExchange(
  birth: Birth, append: ReturnType<typeof useAskThread>['append'], deepThink: boolean, copy: ChatCopy,
) {
  const [exchanges, setExchanges] = useState<Record<string, Exchange>>({});
  const running = useRef(new Map<string, { queued?: string }>());

  function patch(id: string, change: (prev: Exchange) => Partial<Exchange>) {
    setExchanges(all => {
      const prev = all[id] ?? {};
      return { ...all, [id]: { ...prev, ...change(prev) } };
    });
  }

  function edit(id: string, value: SetStateAction<string>) {
    const updatedAt = Date.now();
    patch(id, prev => ({
      question: typeof value === 'string' ? value : value(prev.question ?? ''), updatedAt,
    }));
  }

  async function send(target: AskThread, question: string) {
    const text = question.trim();
    if (!text) return;
    const id = target.id;
    const current = running.current.get(id);
    if (current) {
      if (!current.queued) {
        current.queued = text;
        patch(id, () => ({ queuedText: text, question: '' }));
      }
      return;
    }

    const request: { queued?: string } = {};
    running.current.set(id, request);
    const updatedAt = Date.now();
    patch(id, prev => ({
      pendingQuestion: text, updatedAt, topic: threadTopic(target), transient: undefined,
      question: question === prev.question ? '' : prev.question,
    }));

    let done: AskStreamDone | undefined;
    let transient: Transient | undefined;
    let saved: AskThread | undefined;
    try {
      await streamAsk(requestBody(birth, target, text, deepThink), {
        onDelta: delta => patch(id, prev => ({ stream: { text: (prev.stream?.text ?? '') + delta, thinking: false } })),
        onThinking: () => patch(id, prev => ({ stream: prev.stream ?? { text: '', thinking: true } })),
        onDone: result => { done = result; },
        onNotCovered: message => { transient = { kind: 'not-covered', message }; },
        onError: message => { transient = { kind: 'error', message, retryQuestion: text }; },
        onQuotaExceeded: p => {
          transient = {
            kind: 'quota-exceeded', message: p.message, limit: p.limit, loggedIn: p.loggedIn,
            packs: p.packEntry.packs, checkout: p.packEntry.checkout, survey: p.survey,
          };
        },
      });
      if (done?.answer.trim()) {
        const v = done.verification;
        saved = await append(target, {
          question: text, answer: done.answer, cited: done.cited, model: done.model, source: done.source,
          suspects: [
            ...v.suspectStars.map(s => copy.suspectStar(s)),
            ...v.suspectPalaces.map(s => copy.suspectPalace(s)),
            ...v.suspectPlacements.map(s => copy.suspectPlacement(s)),
          ],
        });
        transient = undefined;
      } else if (!transient) {
        transient = { kind: 'error', message: copy.emptyAnswer, retryQuestion: text };
      }
    } catch {
      transient = { kind: 'local-error', message: copy.requestFailed, retryQuestion: text };
    } finally {
      running.current.delete(id);
      const queued = request.queued;
      const followUp = saved && !saved.archivedAt && queued;
      patch(id, prev => ({
        pendingQuestion: undefined, queuedText: undefined, stream: undefined, transient,
        question: !followUp && queued ? [queued, prev.question].filter(Boolean).join('\n') : prev.question,
      }));
      // 必须把刚落库的那条回答交给下一轮，切换会话不会改变排队目标。
      if (saved && followUp) void send(saved, followUp);
    }
  }

  return { exchanges, edit, send };
}

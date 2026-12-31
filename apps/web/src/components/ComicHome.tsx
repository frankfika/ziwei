'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useLang } from '@/lib/lang';
import { chartUrl, shortLabel, type HistoryEntry } from '@/lib/history';
import { topicUrl, type ChartTopic } from '@/lib/chartTopic';
import ErrorAlert from './ErrorAlert';
import DailyDraw from './DailyDraw';
import styles from './ComicHome.module.css';

const topics: { key: ChartTopic; zh: [string, string]; en: [string, string] }[] = [
  { key: 'wealth', zh: ['问财运', '钱都跑哪儿了？'], en: ['Money', 'Where did it go?'] },
  { key: 'love', zh: ['问感情', '桃花啥时候开？'], en: ['Love', 'Any sparks?'] },
  { key: 'career', zh: ['问事业', '该不该换工作？'], en: ['Career', 'Time to switch?'] },
  { key: 'liunian', zh: ['看流年', '今年运气咋样？'], en: ['This year', 'What lies ahead?'] },
];

// 漫画对白是预写的笑话，独立于命盘和智能问答。每一对是一问一答。
const jokes = {
  zh: [
    ['大师，我今年', <>能<em>暴富</em>吗？</>],
    ['财运线没见着，', <>倒有根<em>充电线</em>！</>],
    ['大师，我啥时', <>能<em>脱单</em>啊？</>],
    ['先把蓝牙的', <><em>配对</em>打开！</>],
    ['大师，我会被', <><em>取代</em>吗？</>],
    ['你先松手，', <>我去问问<em>你</em>。</>],
    ['大师，我今年', <><em>运气</em>咋样？</>],
    ['满格！前提是', <>你别忘了<em>充电</em>。</>],
  ],
  en: [
    ['Master, will I', <>get <em>rich</em> this year?</>],
    ['Your only line', <>is a <em>power cord!</em></>],
    ['Master, will I', <>find <em>love</em> soon?</>],
    ['First, turn on', <><em>pairing</em> mode!</>],
    ['Master, will I', <>be <em>replaced?</em></>],
    ['Hold on. I was', <>going to ask <em>you!</em></>],
    ['Master, how’s my', <><em>luck</em> this year?</>],
    ['At 100% if you', <>stay <em>charged!</em></>],
  ],
};

function BrushArrow() {
  return (
    <svg width="32" height="22" viewBox="0 0 32 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 11q13-1 27 .1M19 2.8q4 3.4 10.5 8.3Q24 14 19 19" />
    </svg>
  );
}

/** 对话框的指向随移动端竖排变换，内容用真文字，以便切语言和读屏。 */
function Balloon() {
  return (
    <svg className={styles.balloon} viewBox="0 0 500 280" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <filter id="dry-ink" x="-5%" width="110%" y="-5%" height="110%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency=".24" numOctaves="3" result="grain" />
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="3" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
      </defs>
      <g filter="url(#dry-ink)" stroke="currentColor" fill="#fffdf5" strokeWidth="5.3" strokeLinejoin="round">
        <path className={styles.wide} d="M420 225 Q356 277 197 270 C70 265 3 231 6 140 C8 46 81 8 234 7 C367 4 462 28 465 133 Q466 162 449 193 L482 232 Z" />
        <path className={styles.narrow} d="M175 242 Q68 243 31 196 Q-5 152 11 97 Q36 7 239 8 C386 5 489 22 493 123 Q495 240 255 243 L231 243 L153 286Z" strokeWidth="6" />
      </g>
    </svg>
  );
}

function ComicStrip({ line, next }: { line: number; next: () => void }) {
  const [lang] = useLang();
  const isAnswer = line % 2 === 1;
  const prompt = isAnswer
    ? lang === 'zh' ? '换个问题' : 'Another joke'
    : lang === 'zh' ? '听大师怎么说' : 'Hear his reply';
  const [first, last] = jokes[lang][line];
  return (
    <>
      <div className={styles.speech} data-answer={isAnswer}>
        <Balloon />
        <svg className={styles.rays} viewBox="0 0 74 64" aria-hidden="true">
          <path fill="currentColor" d="M57 36Q34-2 44 1Q51-3 57 36M39 47Q1 25 8 19Q17 14 39 47M29 60Q-2 62 1 54Q6 49 29 60Z"/>
        </svg>
        <div className={styles.words}>
          <h1 aria-live="polite" aria-atomic="true">
            <span className="sr-only">{isAnswer ? (lang === 'zh' ? '大师说' : 'Master') : (lang === 'zh' ? '小机器人问' : 'Robot')}</span>
            <span className={styles.line} key={line}>{first}<br />{last}</span>
          </h1>
          <button type="button" className={styles.reply} onClick={next}>
            {prompt}
            <svg width="21" height="16" viewBox="0 0 24 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" aria-hidden="true">
              <path d="M2 3q5 10 19 4m-6-5 7 5-5 7" />
            </svg>
          </button>
        </div>
      </div>
      <div className={styles.scene} aria-hidden="true" onClick={next}>
        <Image unoptimized preload src="/stand.webp" width={1320} height={880}
          data-show={!isAnswer} alt="" />
        <Image unoptimized loading="eager" fetchPriority="low" src="/punchline.webp" width={1320} height={880}
          data-show={isAnswer} alt="" />
      </div>
    </>
  );
}

export default function ComicHome({ profile, history, onPick, errorText }: {
  profile: HistoryEntry | null;
  history: HistoryEntry[];
  onPick: (id: string) => void;
  errorText: string;
}) {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const chart = profile && chartUrl(profile.form);
  const [line, setLine] = useState(0);
  // 笑话的下半格接到同一话题，和下面四个直接入口共用同一条路径。
  const follow = line % 2 === 1 ? topics[Math.floor(line / 2)] : null;
  const start = profile ? '/?view=chat' : '/new';
  const label = profile ? (zh ? '接着聊' : 'Resume chat') : (zh ? '开始排盘' : 'Cast my chart');
  return (
    <div className={styles.home} lang={lang}>
      {errorText && <ErrorAlert>{errorText}</ErrorAlert>}
      <section className={styles.hero}>
        <ComicStrip line={line} next={() => setLine((n) => (n + 1) % jokes[lang].length)} />
        <div className={styles.actions}>
          <Link className={styles.primary} href={follow ? topicUrl(chart, follow.key) : start} prefetch={false}>
            {follow ? (zh ? '我也' + follow.zh[0] : follow.key === 'liunian' ? 'My year' : 'My ' + follow.en[0].toLowerCase()) : label}
            <BrushArrow />
          </Link>
          <DailyDraw />
        </div>
        {profile && (
          <div className={styles.profile}>
            <label><span>{zh ? '当前星盘' : 'Chart'}</span>
              <select value={profile.id} onChange={(event) => onPick(event.target.value)}>
                {history.map((p) => <option key={p.id} value={p.id}>{shortLabel(p)}</option>)}
              </select>
            </label>
            <Link href="/?view=chat#chat-history" data-home-history prefetch={false}>{zh ? '历史对话' : 'History'}</Link>
            {chart && <Link href={chart}>{zh ? '看命盘' : 'View'}</Link>}
            <Link href="/new">{zh ? '＋ 新排盘' : '+ New'}</Link>
          </div>
        )}
      </section>
      <section className={styles.topics}>
        <h2>{zh ? '今天想问点啥？' : 'What’s on your mind?'}</h2>
        <div className={styles.options}>
          {topics.map((topic) => (
            <Link key={topic.key} href={topicUrl(chart, topic.key)} className={styles.topic} data-topic={topic.key} prefetch={false}>
              <span className="charm" data-charm={topic.key} aria-hidden="true" />
              <span>
                <strong>{topic[lang][0]}</strong>
                <small>{topic[lang][1]}</small>
              </span>
              <BrushArrow />
            </Link>
          ))}
        </div>
      </section>
      <footer className={styles.note}>
        {zh ? '紫微斗数 · 仅供娱乐，人生还得自己做主' : 'Ziwei astrology for fun. Your choices are yours.'}
      </footer>
    </div>
  );
}

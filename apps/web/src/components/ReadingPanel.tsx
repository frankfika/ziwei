'use client';

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import Image from 'next/image';
import { plainReading } from '@/lib/plainReading';
import Link from 'next/link';
import type { ChartFortuneLayer, ChartPalace } from '@ziwei/chart-engine';
import { useLang } from '@/lib/lang';
import { readingContents } from '@/lib/readingContents';
import { READING_COPY, DIMENSION_EN } from '@/lib/readingCopy';
import { readingSections } from '@/lib/readingSections';
import { chapterPalace } from '@/lib/readingLead';
import type { ChartCitationNotice, ChartReadingDimension } from './ChartTabBar';
import ReadingProse from './ReadingProse';
import { LiuNianCard } from './FortuneCard';
import styles from './ReadingPanel.module.css';

const poses: Record<string, string> = {
  personality: 'cool', love: 'love', wealth: 'money', career: 'work', health: 'sleep',
  family: 'laugh', children: 'cat', home: 'cat', friends: 'listen', spirit: 'sleep',
  parents: 'listen', move: 'travel',
};

function reaction(title: string, index: number) {
  if (/提醒|注意|风险/.test(title)) return 'warning';
  if (/经典|出处|依据/.test(title)) return 'inspect';
  if (/针对|建议/.test(title)) return 'listen';
  if (/推演|论断|分析/.test(title)) return index === 0 ? 'inspect' : 'name';
  return ['inspect', 'dizzy', 'master', 'name', 'listen', 'star'][index % 6];
}

function Sticker({ mood }: { mood: string }) {
  return ['star', 'master', 'name', 'seal'].includes(mood)
    ? <span className="actor" data-pose={mood} aria-hidden="true" />
    : <span className="reaction" data-mood={mood} aria-hidden="true" />;
}

function Caret() {
  return <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>;
}

/** 阅读和看盘各有一个切换入口。问答始终指向眼前这张盘。 */
export function ReaderDock({ onSwitch, onContents, onAsk }: {
  onSwitch: () => void;
  onContents?: () => void;
  onAsk?: () => void;
}) {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const reading = !!onContents;
  return (
    <div className={styles.dock} lang={lang}>
      <div>
        <button id={reading ? 'chart-tab' : 'reading-tab'} type="button" onClick={onSwitch}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {reading
              ? <path d="M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 9h18M3 15h18M9 3v18m6-18v18"/>
              : <path d="M12 6q-4-3-10-1v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14"/>}
          </svg>
          {reading ? (zh ? '命盘' : 'Chart') : (zh ? '看解读' : 'Reading')}
        </button>
        {onContents && <button type="button" className={styles.contentsButton} onClick={onContents} aria-haspopup="dialog" data-contents>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5"/></svg>
          {zh ? '目录' : 'Contents'}
        </button>}
        {onAsk && <button type="button" className={styles.ask} onClick={onAsk} data-floating-ask-toggle aria-haspopup="dialog">
          <Sticker mood="listen" />{zh ? '问大师' : 'Ask the master'}
        </button>}
      </div>
    </div>
  );
}

interface Props {
  selectedKey?: string;
  visible: boolean;
  dimensions: ChartReadingDimension[];
  palaces: ChartPalace[];
  name?: string;
  profile: ReactNode;
  share: ReactNode;
  citationNotice?: ChartCitationNotice;
  onSelect: (key: string) => void;
  onChart: () => void;
  onAsk: (dimension: ChartReadingDimension) => void;
  liunian: ChartFortuneLayer | null;
  onAskTime: (time: 'liunian' | 'daxian') => void;
  reportUrl?: string;
}

export default function ReadingPanel({
  selectedKey, visible, dimensions, palaces, name, profile, share, onSelect, onChart, onAsk,
  liunian, onAskTime, reportUrl, citationNotice,
}: Props) {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const copy = READING_COPY[lang];
  const current = dimensions.find(d => d.key === selectedKey) ?? dimensions[0];
  const { key, label, text } = current;
  const { lead, intro, sections } = useMemo(() => readingSections(text), [text]);
  const palace = chapterPalace(key, palaces);
  const story = text.trim() ? plainReading(key, palace) : null;
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const showDetails = !!opened[key];
  const stars = palace?.majorStars.length ? palace.majorStars.join('、')
    : palace?.borrowedStars?.length
      ? (zh ? '借对宫' : 'Borrowed · ') + palace.borrowedStars.join('、')
      : zh ? '无主星' : 'No major stars';

  const [expanded, setExpanded] = useState(false);
  const [section, setSection] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const offsets = useRef<Record<string, number>>({});
  const analysis = useRef<HTMLDivElement>(null);
  const disclosure = useRef<HTMLButtonElement>(null);
  const headings = useRef<(HTMLElement | null)[]>([]);
  const nav = useRef<HTMLElement>(null);
  const contents = useRef<HTMLDialogElement>(null);
  const personal = useRef<HTMLDialogElement>(null);
  const items = useMemo(() => readingContents(
    sections, key, zh ? label : DIMENSION_EN[key] ?? label, palace?.name, liunian?.label, lang,
  ), [sections, key, zh, label, palace?.name, liunian?.label, lang]);
  const chapterTitle = zh ? (key === 'overview' ? '命格总览目录' : label + '篇目录') : 'Contents';
  // 文末的多个短节可能滚到同一位置，点击时保留实际选项，手动滚动后恢复自动定位。
  const destination = useRef<{ index: number; top: number } | null>(null);
  const mode = poses[key];
  const activeIndex = dimensions.indexOf(current);

  // 按主题记住垂直位置。容器隐藏后 scrollTop 会变成 0，不能覆盖原来的位置。
  function updatePosition() {
    const el = scroll.current;
    if (!el?.clientHeight) return;
    offsets.current[key] = el.scrollTop;
    const distance = el.scrollHeight - el.clientHeight;
    el.style.setProperty('--progress', String(distance > 0 ? el.scrollTop / distance : 0));
    if (analysis.current?.hidden) {
      setSection(0);
      return;
    }
    const top = el.getBoundingClientRect().top + 28;
    let currentSection = 0;
    for (let i = 1; i < items.length; i++) {
      const heading = i === 1 ? disclosure.current : headings.current[i];
      if (!heading || heading.getBoundingClientRect().top > top) break;
      currentSection = i;
    }
    if (destination.current && Math.abs(destination.current.top - el.scrollTop) < 1) {
      currentSection = destination.current.index;
    } else {
      destination.current = null;
      if (distance > 1 && el.scrollTop >= distance - 1) currentSection = items.length - 1;
    }
    setSection(currentSection);
  }

  useLayoutEffect(() => {
    const el = scroll.current;
    if (!visible || !el) return;
    destination.current = null;
    el.scrollTop = offsets.current[key] ?? 0;
    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    observer.observe(el);
    observer.observe(el.querySelector('article')!);
    return () => observer.disconnect();
  }, [visible, key, items, showDetails]);

  function jump(index: number) {
    contents.current?.close();
    setExpanded(false);
    // 目录可以直接进入折叠起来的原文，先布局再测量标题位置。
    if (index > 0 && !showDetails) flushSync(() => setOpened(prev => ({ ...prev, [key]: true })));
    const el = scroll.current;
    const target = headings.current[index];
    if (!el || !target) return;
    const top = index === 0 ? 0 : target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 12;
    el.scrollTop = top;
    destination.current = { index, top: el.scrollTop };
    updatePosition();
    target.focus({ preventScroll: true });
  }

  function toggleDetails() {
    if (showDetails) {
      offsets.current[key] = 0;
      setOpened(prev => ({ ...prev, [key]: false }));
    } else {
      flushSync(() => setOpened(prev => ({ ...prev, [key]: true })));
      // 直接展开时保留收起按钮，目录跳转时才对齐章节标题。
      const el = scroll.current;
      const trigger = disclosure.current;
      if (el && trigger) el.scrollTop += trigger.getBoundingClientRect().top - el.getBoundingClientRect().top - 6;
    }
  }

  function choose(next: string) {
    setExpanded(false);
    if (next === key) jump(0);
    else onSelect(next);
  }

  function navigateTopics(event: KeyboardEvent) {
    if (event.key === 'Escape') { setExpanded(false); return; }
    const i = event.key === 'Home' ? 0 : event.key === 'End' ? dimensions.length - 1
      : event.key === 'ArrowRight' ? (activeIndex + 1) % dimensions.length
        : event.key === 'ArrowLeft' ? (activeIndex + dimensions.length - 1) % dimensions.length : -1;
    if (i < 0) return;
    event.preventDefault();
    choose(dimensions[i].key);
    requestAnimationFrame(() => nav.current?.querySelector<HTMLButtonElement>('[aria-selected=true]')?.focus());
  }

  function openContents() {
    const dialog = contents.current;
    if (!dialog) return;
    dialog.showModal();
    const current = dialog.querySelector<HTMLButtonElement>('[aria-current]');
    current?.focus({ preventScroll: true });
    current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  const original = (
    <div className={styles.subsection}>
      {palace && <p className={styles.stars} data-star-cue>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 1 2.9 7 7.6.7-5.7 5.2 1.8 7.4-6.6-4-6.6 4L7.2 14 1.5 8.7 9.1 8Z" fill="#ffca49" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round"/></svg>
        {palace.name} · {stars}
      </p>}
      {lead && <p className={styles.originalLead}>{lead}</p>}
      {intro && <ReadingProse value={intro} />}
    </div>
  );

  const list = (
    <nav aria-label={chapterTitle} className={styles.toc} lang={lang}>
      {items.map(({ title, mood, kind }, index) => (
        <button type="button" data-section-link={index} key={kind} aria-current={section === index ? 'location' : undefined}
          aria-controls={'chapter-' + kind} onClick={() => jump(index)}>
          <Sticker mood={kind === 'intro' ? mode ?? 'star' : mood} />
          <span>{title}</span>
          {section === index
            ? <small aria-hidden="true">{zh ? '在读' : 'Here'}</small>
            : <Caret />}
        </button>
      ))}
    </nav>
  );

  return (
    <>
      <div className={styles.topics} data-expanded={expanded} lang={lang}>
        <nav ref={nav} id="reading-dimensions" role="tablist" aria-label={copy.dimsAria} onKeyDown={navigateTopics}>
          {dimensions.map((d, i) => {
            const active = key === d.key;
            // 窄屏始终看得到选中的主题；较远的主题在展开时按原顺序显示。
            const primary = i < 4 || (i === 4 && activeIndex < 5) || active;
            return (
              <button type="button" key={d.key} id={'reading-tab-' + d.key} role="tab" data-primary={primary}
                aria-selected={active} aria-controls="reading-panel-active" tabIndex={active ? 0 : -1}
                onClick={() => choose(d.key)}>
                {zh ? (d.key === 'overview' ? '总览' : d.label) : (d.key === 'overview' ? 'Overview' : DIMENSION_EN[d.key] ?? d.label)}
              </button>
            );
          })}
        </nav>
        <button className={styles.all} type="button" onClick={() => setExpanded(!expanded)}
          aria-label={zh ? (expanded ? '收起话题' : '全部话题') : (expanded ? 'Fewer topics' : 'All topics')}
          aria-expanded={expanded} aria-controls="reading-dimensions"><Caret /></button>
      </div>
      <div className={styles.scroll} data-reading-scroll ref={scroll} onScroll={updatePosition}>
        <div className={styles.track} aria-hidden="true" />
        <div className={styles.layout}>
          <article id="reading-panel-active" role="tabpanel" aria-labelledby={'reading-tab-' + key}
            className={styles.article} key={key} tabIndex={0}>
            <header id="chapter-intro" ref={el => { headings.current[0] = el; }} tabIndex={-1}>
              <div className={styles.heading} data-duo={!mode}>
                <div>
                  <button className={styles.profile} onClick={() => personal.current?.showModal()} type="button" aria-haspopup="dialog" data-profile>
                    <span>{name || (zh ? '我' : 'My')}</span>{zh ? '的星盘' : name ? ' · Chart' : ' chart'}<Caret />
                  </button>
                  <h1 lang={lang}>{items[0].title}</h1>
                </div>
                {mode ? <Sticker mood={mode} /> :
                  <Image unoptimized loading="eager" src="/reading-duo.webp" width={840} height={560} alt="" />}
              </div>
              {story && <p data-lead className={styles.lead}>{story.point}</p>}
            </header>
            {story && <div className={styles.quick} data-plain-reading>
              <p>{story.scene}</p>
              <div className={styles.tip}>
                <Sticker mood="master" />
                <div>
                  <strong>{zh ? '不妨试试' : 'Try this'}</strong>
                  <p>{story.tip}</p>
                </div>
              </div>
            </div>}
            {!text.trim() && <p>{copy.dimEmpty}</p>}
            {(!!text.trim() || items.length > 1) && <button type="button" className={styles.more} ref={disclosure}
              aria-expanded={showDetails} aria-controls="reading-analysis" onClick={toggleDetails}>
              <Sticker mood="inspect" />
              {showDetails ? (zh ? '收起专业分析' : 'Hide analysis') : (zh ? '展开专业分析' : 'Show analysis')}
              <Caret />
            </button>}
            <div id="reading-analysis" ref={analysis} className={styles.analysis} hidden={!showDetails}>
              {items[1]?.kind !== 'main' && original}
              {items.slice(1).map(({ title, mood, kind, sections: parts }, i) => (
                <section key={kind} className={styles.part} data-section={i + 1} aria-labelledby={'chapter-' + kind}>
                  <h2 id={'chapter-' + kind} ref={el => { headings.current[i + 1] = el; }} tabIndex={-1}>
                    <Sticker mood={mood} />
                    <span>{title}</span>
                  </h2>
                  {kind === 'main' && original}
                  {parts.map((part, n) => (
                    <div key={n} className={styles.subsection}>
                      {!(zh && part.title === '风险提醒') && (
                        <h3>
                          {kind === 'chart' && <Sticker mood={reaction(part.title, n)} />}
                          {zh && part.title === '命盘推演' && palace && part.body.includes('本宫主星')
                            ? palace.name + '的主星' : part.title}
                        </h3>
                      )}
                      <ReadingProse value={part.body} />
                    </div>
                  ))}
                  {kind === 'year' && liunian && <div className={styles.fortune}>
                    <LiuNianCard liunian={liunian} palaces={palaces} onAsk={() => onAskTime('liunian')} />
                    {reportUrl && <Link href={reportUrl}>{zh ? '看全年月历' : 'Annual calendar'} →</Link>}
                  </div>}
                </section>
              ))}

              {citationNotice && citationNotice.totalCitations > 0 && (
                <p className={styles.notice}>
                  {citationNotice.mode === 'full' ? copy.citationFull(citationNotice.totalCitations) : copy.citationDegraded(citationNotice.totalCitations)}
                  {' '}<Link href="/about">{copy.about}</Link>
                </p>
              )}
            </div>
            <footer className={styles.foot}>
              {showDetails && <button type="button" onClick={() => jump(0)}>{zh ? '回到开头' : 'Back to top'} ↑</button>}
              {share}
            </footer>
          </article>
          <aside className={styles.side}>
            <h2 lang={lang}>{chapterTitle}</h2>
            {list}
          </aside>
        </div>
      </div>
      {visible && <ReaderDock onSwitch={onChart} onContents={openContents} onAsk={() => onAsk(current)} />}
      <dialog className={`${styles.sheet} ${styles.directory}`} ref={contents} aria-labelledby="toc-title"
        onClick={e => { if (e.target === e.currentTarget) contents.current?.close(); }}>
        <div>
          <header><h2 id="toc-title" lang={lang}>{chapterTitle}</h2>
            <button type="button" aria-label={zh ? '关闭' : 'Close'} onClick={() => contents.current?.close()}>
              <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="m5 5 14 14M5 19 19 5" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" /></svg>
            </button>
          </header>
          {list}
        </div>
      </dialog>
      <dialog className={styles.sheet} ref={personal} aria-label={zh ? '星盘详情' : 'Chart details'}
        onClick={e => { if (e.target === e.currentTarget) personal.current?.close(); }}>
        <div>
          <header><h2>{zh ? '星盘详情' : 'Chart details'}</h2>
            <button type="button" aria-label={zh ? '关闭' : 'Close'} onClick={() => personal.current?.close()}>×</button>
          </header>
          <div className={styles.details}>{profile}{share}</div>
        </div>
      </dialog>
    </>
  );
}

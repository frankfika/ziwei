'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { ChartFortuneLayer, ChartPalace } from '@ziwei/chart-engine';
import ChartBoard from './ChartBoard';
import ReadingPanel, { ReaderDock } from './ReadingPanel';
import { dispatchZiweiAsk } from './FloatingAsk';
import NotCoveredNotice from './NotCoveredNotice';
import ChartShareButton, {
  SUMMARY_CHIP_CLASS,
  type ChartShareButtonProps,
} from './ChartShareButton';
import type { ChartCenterInfo, CurrentDaXianInfo } from './CenterPanel';
import type { CitationMode } from '@/lib/citations';
import type { ReadingTopic } from '@/lib/chartTopic';
import { useLang } from '@/lib/lang';
import { CHART_COPY } from '@/lib/chartCopy';

/** 追问使用悬浮面板，不占用底部标签。 */
export type ChartTabKey = 'chart' | 'reading';

/** 解读维度（与 ReadingPanel 的入参同形，不依赖对方文件导出的类型名） */
export interface ChartReadingDimension {
  key: string;
  label: string;
  text: string;
  chars: number;
}

/** 引文声明 */
export interface ChartCitationNotice {
  mode: CitationMode;
  modeLabel: string;
  totalCitations: number;
  redactedDims: number;
}

export interface ChartTabsProps {
  initialTopic?: ReadingTopic;
  openReading?: boolean;
  palaces: ChartPalace[];
  center: ChartCenterInfo;
  /** 流年运限层（今年，引擎 liuNianLayer 输出） */
  liunian?: ChartFortuneLayer | null;
  /** 流年 5 年层（前年~后年，可选年份） */
  liunianYears?: Array<ChartFortuneLayer & { year?: number }>;
  /** 大限运限层（引擎 daXianLayer 输出） */
  daXian?: ChartFortuneLayer | null;
  /** 12 个流月层（引擎 liuYueLayer 输出，服务端算好） */
  liuyueMonths?: ChartFortuneLayer[];
  /** 年度报告页链接 */
  reportUrl?: string;
  /** 当前大限摘要 */
  currentDaXian?: CurrentDaXianInfo | null;
  reading: {
    ok: boolean;
    dimensions?: ChartReadingDimension[];
    totalChars: number;
    citationNotice?: ChartCitationNotice;
    notCovered?: { message: string; availableYears: number[] };
  };
  ask: {
    year: number;
    month: number;
    day: number;
    hour: number;
    gender: 'male' | 'female';
    available: boolean;
    providerConfigured?: boolean;
  };
  /** 摘要行左侧内容（服务端渲染：生辰 + 晚子时标记） */
  summary: ReactNode;
  /** 「详情」折叠面板内容（服务端渲染：排盘日 / 时辰范围 / 真太阳时 / 入口链接） */
  details: ReactNode;
  /** 分享按钮参数 */
  share: ChartShareButtonProps;
}

export default function ChartTabs({
  initialTopic,
  openReading,
  palaces,
  center,
  liunian = null,
  liunianYears,
  daXian = null,
  liuyueMonths,
  reportUrl,
  currentDaXian = null,
  reading,
  ask,
  summary,
  details,
  share,
}: ChartTabsProps) {
  const [lang] = useLang();
  const copy = CHART_COPY[lang];
  const defaultTab = initialTopic || openReading ? 'reading' : 'chart';
  const [tab, setTab] = useState<ChartTabKey>(defaultTab);
  const [chapter, setChapter] = useState(initialTopic as string | undefined);
  const dimensions = reading.dimensions ?? [];

  /** 追问一律走机器人（不跳转），这里派发事件带上当前盘 */
  const askEventBirth = {
    year: ask.year,
    month: ask.month,
    day: ask.day,
    hour: ask.hour,
    gender: ask.gender,
  };

  const seedFromDimension = (dim: { key: string; label: string }) => {
    dispatchZiweiAsk({
      question: copy.askDimensionSeed(dim.label),
      dimension: dim.key,
      label: dim.label,
      birth: askEventBirth,
    });
  };

  const seedFromPalace = (palaceName: string) => {
    dispatchZiweiAsk({
      question: copy.askPalaceSeed(palaceName),
      label: palaceName,
      palace: palaceName.replace(/宫$/, ''),
      birth: askEventBirth,
    });
  };

  /** 中宫「就这步运追问」：时间层种子 */
  const seedFromTime = (time: 'liunian' | 'daxian') => {
    dispatchZiweiAsk({
      question: time === 'liunian' ? copy.askYearSeed : copy.askLimitSeed,
      time,
      label: time === 'liunian' ? '流年' : '大限',
      birth: askEventBirth,
    });
  };

  // 分享链接可直达阅读主题。切换视图不增加一层浏览器返回记录。
  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash;
      if (hash === '#chart-board') {
        setTab('chart');
      } else if (hash === '#reading' || hash.startsWith('#reading-')) {
        setTab('reading');
        const requested = dimensions.find(d => hash === '#reading-' + d.key);
        if (requested) setChapter(requested.key);
      } else setTab(defaultTab);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [defaultTab, reading.dimensions]);

  function selectTab(next: ChartTabKey, key = chapter) {
    setTab(next);
    if (next === 'reading') setChapter(key);
    const hash = next === 'chart' ? '#chart-board' : key ? '#reading-' + key : '#reading';
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }

  const profile = (
    <div className="relative z-20 flex h-14 shrink-0 items-center gap-2">
      <div className="min-w-0 flex-1 truncate text-xs text-ink">{summary}</div>
      <details className="relative shrink-0">
        <summary className={SUMMARY_CHIP_CLASS}>{copy.detailsChip}</summary>
        <div className="absolute right-0 top-full z-30 mt-1.5 w-60 rounded-xl border border-line bg-surface-2 p-3 shadow-lg">
          {details}
        </div>
      </details>
      <ChartShareButton {...share} />
    </div>
  );

  const chartOpen = tab === 'chart';
  const askFromBoard = () => dispatchZiweiAsk({question: '', birth: askEventBirth});
  return (
    <>
      <section id="chart-board" aria-label={copy.tabChart} hidden={!chartOpen}
        className={chartOpen ? 'mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col px-2 md:px-6 print:block' : 'hidden print:block'}>
        {profile}
        <ChartBoard
          palaces={palaces}
          center={center}
          liunian={liunian}
          liunianYears={liunianYears}
          daXian={daXian}
          liuyueMonths={liuyueMonths}
          reportUrl={reportUrl}
          daXianInfo={currentDaXian}
          onNavigateTab={(t) => t === 'ask' ? askFromBoard() : selectTab('reading')}
          {...(reading.ok ? { onAskPalace: seedFromPalace, onAskTime: seedFromTime } : {})}
        />
        {chartOpen && <ReaderDock onSwitch={() => selectTab('reading')} onAsk={reading.ok ? askFromBoard : undefined} />}
      </section>
      <section id="reading" aria-label={copy.tabReading} hidden={chartOpen}
        className={chartOpen ? 'hidden print:block' : 'flex min-h-0 flex-1 flex-col print:block'}>
        {reading.ok && dimensions.length ? (
          <ReadingPanel
            selectedKey={chapter}
            onSelect={(key) => selectTab('reading', key)}
            onChart={() => selectTab('chart')}
            visible={!chartOpen}
            dimensions={dimensions}
            palaces={palaces}
            name={share.name}
            profile={<>{summary}{details}</>}
            share={<ChartShareButton {...share} />}
            citationNotice={reading.citationNotice}
            onAsk={seedFromDimension}
            onAskTime={seedFromTime}
            liunian={liunian}
            reportUrl={reportUrl}
          />
        ) : (
          <div className="mx-auto w-full max-w-2xl overflow-auto px-4">
            {profile}
            {reading.notCovered ? (
              <NotCoveredNotice
                topic={initialTopic}
                onViewChart={() => selectTab('chart')}
                message={reading.notCovered.message}
                availableYears={reading.notCovered.availableYears}
              />
            ) : (
              <button className="min-h-11" type="button" onClick={() => selectTab('chart')}>{copy.tabChart}</button>
            )}
          </div>
        )}
      </section>
    </>
  );
}

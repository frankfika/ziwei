'use client';

/**
 * 年度运势报告的界面层（客户端）—— 语言切换要靠 useLang，
 * 数据（盘面事实、星曜名、宫名）由服务端算好传进来。
 */

import { usePageSwipe } from './usePageSwipe';
import { useState } from 'react';
import Link from 'next/link';
import { SHICHEN_NAMES } from '@/lib/birth';
import { useLang } from '@/lib/lang';
import { READING_COPY } from '@/lib/readingCopy';
import { palaceLabel } from '@/lib/chartCopy';
import { preferredScrollBehavior } from '@/lib/motion';
import styles from './ReportView.module.css';

export interface ReportData {
  name: string;
  birth: { year: number; month: number; day: number; hour: number; gender: 'male' | 'female' };
  nowYear: number;
  /** 流年干支（数据原文） */
  ganzhi: string;
  /** 流年命宫所落本命宫 */
  liunianMing: { name: string; branchName: string; majorStars: string[] } | null;
  /** 流年四化：落本命宫 + 即流年宫 */
  sihua: Array<{
    label: string;
    star: string;
    natalName: string;
    natalBranch: string;
    liunianPalace: string | null;
  }>;
  /** 流年十二宫落位 */
  placements: Array<{ name: string; natalName: string; natalBranch: string; stars: string[] }>;
  /** 当前大限 */
  daxian: {
    startAge: number;
    endAge: number;
    palaceName: string;
    stemName: string;
    sihua: { lu: string; quan: string; ke: string; ji: string } | null;
  } | null;
  /** 大限层是否可用（决定要不要出现那段说明） */
  daxianNote: boolean;
  /** 命格总览原文节选 */
  overview: { text: string; chars: number } | null;
  /** 各月流月命宫 */
  liuyue: Array<{ label: string; palace: string }>;
  chartUrl: string;
  shareUrl: string;
}

/** 报告页打不开时的提示（参数不全 / 排盘失败） */
export function ReportInvalid({
  kind,
  message,
}: {
  kind: 'params' | 'error';
  message?: string;
}) {
  const [lang] = useLang();
  const copy = READING_COPY[lang];
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-8">
      <div className="panel mx-auto max-w-lg p-8 text-center">
        <h1 className="text-lg tracking-wide text-ink">{copy.reportInvalidTitle}</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-2" role="alert">
          {kind === 'params' ? copy.reportInvalidParams : message ?? copy.reportInvalidFailed}
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-zhu px-5 py-2.5 text-sm text-white transition-colors hover:bg-zhu-deep"
        >
          {copy.reportInvalidHome}
        </Link>
      </div>
    </div>
  );
}

/** 复制报告链接（自带中英反馈） */
function CopyLink({ path, label, copiedLabel }: { path: string; label: string; copiedLabel: string }) {
  const [lang] = useLang();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
    window.setTimeout(() => setStatus('idle'), 2600);
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-live="polite"
      className="min-h-11 underline underline-offset-2"
    >
      {status === 'failed'
        ? (lang === 'zh' ? '请从地址栏复制链接' : 'Copy the link from the address bar')
        : status === 'copied' ? copiedLabel : label}
    </button>
  );
}

// 聊天式小问题独立于盘面计算与原文，不把问题当作流月预测。
const prompts: Record<string, [string, string]> = {
  命: ['给这个月的自己取个外号，叫啥？', 'What nickname would you give yourself this month?'],
  兄弟: ['小时候一起闯祸的人，最近好吗？', 'How’s your childhood partner in crime?'],
  夫妻: ['哪句心里话，值得当面说？', 'What would you like to say face to face?'],
  子女: ['小时候最爱玩的游戏，还会玩吗？', 'Remember how to play your favorite childhood game?'],
  财帛: ['哪笔小钱花得最开心？', 'Which tiny purchase made you happiest?'],
  疾厄: ['你给手机充电，给自己充了吗？', 'You charged your phone. How about yourself?'],
  迁移: ['坐到终点站，能看见什么？', 'What would you find at the last stop?'],
  交友: ['火锅多一双筷子，想叫谁来？', 'An extra seat at dinner. Who gets it?'],
  官禄: ['如果能换一天班，想试试谁的工作？', 'Whose job would you try for one day?'],
  田宅: ['家里哪个角落最适合发呆？', 'Where’s the best daydreaming spot at home?'],
  福德: ['白捡半天假，你打算怎么过？', 'A free afternoon! How would you spend it?'],
  父母: ['长辈年轻时，有啥故事还没听过？', 'Which family story have you yet to hear?'],
};

function LunarCalendar({ data }: { data: ReportData }) {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const [index, setIndex] = useState(0);
  const turn = (step: number) => setIndex((i) => (i + step + data.liuyue.length) % data.liuyue.length);
  const swipe = usePageSwipe(turn);
  const month = data.liuyue[index];
  if (!month) return null;

  // 流月给的是本命宫的简称，主星应按本命宫名查找，不能按流年宫名查找。
  const natal = data.placements.find((p) => p.natalName === `${month.palace}宫`);
  const question = prompts[['朋友', '仆役'].includes(month.palace) ? '交友' : month.palace]?.[zh ? 0 : 1];
  const monthLabel = (i: number) => zh ? `农历${data.liuyue[i].label}` : `Lunar month ${i + 1}`;

  return (
    <section className={styles.calendar} data-report="calendar" aria-label={zh ? '翻翻农历' : 'Lunar calendar'}>
      <div className={styles.ribbon}>
        <button type="button" data-month-prev aria-label={zh ? '上个月' : 'Previous month'} onClick={() => turn(-1)}>
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M16 4 7 12l9 8" />
          </svg>
        </button>
        <h2>{monthLabel(index)}</h2>
        <button type="button" data-month-next aria-label={zh ? '下个月' : 'Next month'} onClick={() => turn(1)}>
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m8 4 9 8-9 8" />
          </svg>
        </button>
      </div>
      <div
        className={styles.page}
        aria-live="polite"
        aria-atomic="true"
        data-month-result={index + 1}
        {...swipe}
      >
        <div key={index} className={styles.leaf}>
          <span className="sr-only">{monthLabel(index)}</span>
          {natal ? (
            <>
              <p className="font-medium">
                {zh ? '流月命宫落在' : 'Monthly life palace in'}{' '}
                <strong>{palaceLabel(natal.natalName, lang)}</strong>
              </p>
              <p className="text-sm text-ink-2">
                {natal.stars.length
                  ? `${zh ? '本命主星' : 'Natal stars'} · ${natal.stars.join('、')}`
                  : (zh ? '本宫没有主星' : 'No major stars here')}
              </p>
              {question && (
                <div className={styles.prompt}>
                  <span className="actor w-16 sm:w-20" data-pose="master" aria-hidden="true" />
                  <p>{question}</p>
                </div>
              )}
            </>
          ) : <p>{zh ? '这页暂时空着，翻翻别的月份吧。' : 'No data for this page. Try a different month.'}</p>}
        </div>
      </div>
      <div className={styles.months} role="group" aria-label={zh ? '选择农历月份' : 'Choose a lunar month'}>
        {data.liuyue.map(({ label }, i) => (
          <button
            key={label}
            type="button"
            data-month={i + 1}
            aria-pressed={i === index}
            aria-label={monthLabel(i)}
            onClick={() => setIndex(i)}
          >
            {zh ? label : i + 1}
          </button>
        ))}
      </div>
    </section>
  );
}

export default function ReportView({ data }: { data: ReportData }) {
  const [lang] = useLang();
  const copy = READING_COPY[lang];
  const { name, birth, nowYear, ganzhi } = data;
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={styles.report} lang={lang}>
      {/* 头 */}
      <header className="mb-3 text-center">
        <h1 className="flex items-center justify-center gap-2">
          <span className="charm w-10" data-charm="liunian" aria-hidden="true" />
          {copy.reportTitle}
        </h1>
        <p className="mt-1 break-words text-base font-medium text-ink">
          {name ? `${name} · ` : ''}
          {copy.yearGanzhi(nowYear, ganzhi)}
        </p>
        <p className="mt-1 text-xs text-ink-2">
          {copy.birthDate(birth.year, birth.month, birth.day)} ·{' '}
          {copy.shichen(SHICHEN_NAMES[birth.hour])} · {copy.gender(birth.gender)}
        </p>
      </header>

      {/* 流年命宫 */}
      <section className={styles.annual} data-report="liunian-ming">
        <span className="actor w-16 sm:w-24" data-pose="star" aria-hidden="true" />
        <div>
          <h2 className="inline font-semibold">{copy.liunianMing} </h2>
          <span className="text-sm">
            {copy.liunianMingPrefix}{' '}
            <span className="font-semibold text-zhu">{data.liunianMing?.name ?? '—'}</span>
            {data.liunianMing && copy.parens(data.liunianMing.branchName)}
            {data.liunianMing && data.liunianMing.majorStars.length > 0 && (
              <span className="block text-ink-2">
                {copy.natalStars}
                {data.liunianMing.majorStars.join('、')}
              </span>
            )}
          </span>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">{copy.liunianMingNote}</p>
        </div>
      </section>

      <LunarCalendar data={data} />
      <button
        type="button"
        className={styles.toggle}
        data-report-toggle
        aria-controls="report-details"
        aria-expanded={expanded}
        onClick={({ currentTarget }) => {
          setExpanded(!expanded);
          if (!expanded) requestAnimationFrame(() => {
            currentTarget.scrollIntoView({ block: 'start', behavior: preferredScrollBehavior() });
          });
        }}
      >
        {lang === 'zh'
          ? (expanded ? '收起年度详解' : '展开全年月历和详解')
          : (expanded ? 'Close annual details' : 'All months & annual details')}
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m5 9 7 7 7-7" />
        </svg>
      </button>
      <div id="report-details" className={expanded ? 'mt-5' : 'hidden print:block'}>
        {/* 各月流月速览 */}
        <section className="mb-6" data-report="liuyue">
          <h2 className="mb-3 text-base font-semibold text-ink">
            {copy.liuyueTitle(nowYear)}
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {data.liuyue.map(({ label, palace }) => (
              <span
                key={label}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-2xs text-ink-2"
              >
                {copy.liuyueItem(label, palace)}
              </span>
            ))}
          </div>
        </section>

        {/* 流年四化 */}
        <section className="mb-6" data-report="sihua">
          <h2 className="mb-3 text-base font-semibold text-ink">{copy.sihuaTitle}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.sihua.map(({ label, star, natalName, natalBranch, liunianPalace }) => (
              <div key={label} className="rounded-xl border border-line bg-surface p-4">
                <p className="text-sm font-semibold text-ink">{copy.sihuaRow(label, star)}</p>
                <p className="mt-1 text-2xs leading-relaxed text-ink-2">
                  {copy.sihuaPlace(natalName, natalBranch, liunianPalace)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 流年十二宫落位 */}
        <section className="mb-6" data-report="placements">
          <h2 className="mb-3 text-base font-semibold text-ink">
            {copy.placementsTitle}
          </h2>
          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full text-left text-xs">
              <tbody>
                {data.placements.map((p, i) => (
                  <tr key={p.name} className={i % 2 === 0 ? 'bg-surface' : 'bg-paper'}>
                    <th scope="row" className="w-24 px-3 py-2 font-medium text-ink">{p.name}</th>
                    <td className="px-3 py-2 text-ink-2">
                      {copy.placementsCell(p.natalName, p.natalBranch)}
                    </td>
                    <td className="px-3 py-2 text-ink-3">
                      {p.stars.length > 0 ? p.stars.join('、') : copy.emptyPalace}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 当前大限 */}
        {data.daxian && (
          <section className="panel-ritual mb-6 p-5" data-report="daxian">
            <h2 className="mb-2 text-base font-semibold text-ink">
              {copy.daxianTitle(data.daxian.startAge, data.daxian.endAge)}
            </h2>
            <p className="text-sm text-ink">
              {copy.daxianMing(data.daxian.palaceName, data.daxian.stemName)}
            </p>
            {data.daxian.sihua && (
              <p className="mt-1 text-2xs leading-relaxed text-ink-2">
                {copy.daxianSihua(
                  data.daxian.sihua.lu,
                  data.daxian.sihua.quan,
                  data.daxian.sihua.ke,
                  data.daxian.sihua.ji,
                )}
              </p>
            )}
            {data.daxianNote && (
              <p className="mt-1 text-2xs leading-relaxed text-ink-3">{copy.daxianNote}</p>
            )}
          </section>
        )}

        {/* 命格总览（数据集原文节选） */}
        {data.overview && (
          <section className="mb-6" data-report="overview">
            <h2 className="mb-3 text-base font-semibold text-ink">
              {lang === 'en' ? copy.overviewTitleEn : copy.overviewTitleZh}
            </h2>
            <div className="max-w-[40rem] whitespace-pre-wrap text-sm leading-[1.95] text-ink-2">
              {data.overview.text}
            </div>
            <p className="mt-2 text-2xs text-ink-3">
              {copy.overviewChars(data.overview.chars)}{' '}
              <Link
                href={`${data.chartUrl}#reading`}
                className="underline underline-offset-2 hover:text-zhu"
              >
                {copy.overviewLink}
              </Link>
              {copy.period}
            </p>
          </section>
        )}
      </div>
      <div className="my-2 flex flex-wrap items-center justify-center gap-x-5 text-sm text-zhu print:hidden">
        <Link href={data.chartUrl} className="inline-flex min-h-11 items-center underline underline-offset-2">
          {copy.viewFullChart}
        </Link>
        <CopyLink path={data.shareUrl} label={copy.copyLink} copiedLabel={copy.linkCopied} />
      </div>

      <p className="border-t border-lineSoft pt-4 text-2xs leading-relaxed text-ink-3">
        {copy.reportFooter}{' '}
        <Link href="/about" className="underline underline-offset-2 hover:text-zhu">
          {copy.about}
        </Link>
        {copy.reportFooterEnd}
      </p>
    </div>
  );
}

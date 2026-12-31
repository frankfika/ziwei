'use client';

import { useRef, useState } from 'react';
import { useLang } from '@/lib/lang';
import styles from './ComicHome.module.css';

const slips = [
  { mood: 'cat', zh: ['宜偷闲', '发呆不是死机，是在后台更新。'], en: ['Daydream', 'You haven’t frozen. You’re updating in the background.'] },
  { mood: 'listen', zh: ['宜开口', '心里排练八百遍，不如先发一句「在吗」。'], en: ['Say hello', 'One little “hi” beats eight hundred rehearsals.'] },
  { mood: 'travel', zh: ['宜散步', '出门走走，看看今天的云捏成了什么。'], en: ['Take a walk', 'Go see what shapes the clouds have been making today.'] },
  { mood: 'sleep', zh: ['宜早睡', '今晚的事交给枕头，明早听它汇报。'], en: ['Sleep early', 'Delegate tonight’s problems to your pillow. Check in tomorrow.'] },
  { mood: 'work', zh: ['宜动笔', '灵感也怕生。你先写两行，它就敢出来了。'], en: ['Start a draft', 'Ideas get shy too. Write two lines to coax them out.'] },
  { mood: 'cool', zh: ['宜夸人', '看谁顺眼就夸一句。镜子里那位也算。'], en: ['Give praise', 'Compliment someone you like. The one in the mirror counts.'] },
  { mood: 'sleep', zh: ['宜关机', '抽十分钟不看手机，让它也想想你。'], en: ['Unplug', 'Give your phone ten minutes to miss you.'] },
  { mood: 'travel', zh: ['宜绕路', '换条路回家，给偶遇留个路口。'], en: ['Take a detour', 'Take a new route home and leave a corner for chance.'] },
  { mood: 'laugh', zh: ['宜收工', '今天的电量，记得给自己留两格。'], en: ['Clock out', 'Save two bars of battery for yourself today.'] },
  { mood: 'love', zh: ['宜见面', '把「改天约」翻翻面，背后写着「就今天」。'], en: ['Meet up', 'Flip “sometime” over. It says “today” on the back.'] },
  { mood: 'inspect', zh: ['宜尝鲜', '给菜单上那个没点过的家伙一次机会。'], en: ['Try a first', 'Give that dish you’ve never ordered a chance.'] },
  { mood: 'cat', zh: ['宜放手', '先松开鼠标，伸个懒腰。别的事慢慢来。'], en: ['Let go', 'Start with the mouse. Stretch. The rest can wait.'] },
];

const storageKey = 'ziwei_daily_draw';

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function readDraw() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved?.date === today() && Number.isInteger(saved.index) && slips[saved.index]) return saved.index as number;
  } catch { /* 隐私模式仍可抽签 */ }
  return null;
}

export default function DailyDraw() {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const deck = useRef<number[]>([]);
  const fallback = useRef<{ date: string; index: number } | null>(null);

  function open() {
    setPicked(readDraw() ?? (fallback.current?.date === today() ? fallback.current.index : null));
    setCopied(false);
    const choices = slips.map((_, i) => i);
    deck.current = Array.from({ length: 3 }, () => choices.splice(Math.floor(Math.random() * choices.length), 1)[0]);
    dialog.current?.showModal();
  }

  function draw(position: number) {
    const index = readDraw() ?? deck.current[position];
    fallback.current = { date: today(), index };
    try {
      localStorage.setItem(storageKey, JSON.stringify(fallback.current));
    } catch { /* 无法写入时保留本次页面里的签 */ }
    setPicked(index);
  }

  const result = picked === null ? null : slips[picked][lang];
  const title = zh ? '今日一签' : 'Daily draw';

  async function copySlip() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText([title, ...result].join(' · '));
      setCopied(true);
    } catch {
      // 部分手机浏览器禁用了剪贴板，可直接长按选取签文。
      const text = dialog.current?.querySelector('article');
      if (text) window.getSelection()?.selectAllChildren(text);
    }
  }

  return (
    <>
      <button className={styles.draw} onClick={open} type="button" aria-haspopup="dialog">
        <span className="charm" data-charm="sticks" aria-hidden="true" />
        {title}
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="draw-title"
        onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
        <div className={styles.sheet}>
          <button type="button" className={styles.close} aria-label={zh ? '关闭' : 'Close'} onClick={() => dialog.current?.close()}>×</button>
          {picked === null ? (
            <span key="sticks" className="charm" data-charm="sticks" aria-hidden="true" />
          ) : (
            <span key="slip" className="reaction" data-mood={slips[picked].mood} aria-hidden="true" />
          )}
          <h2 id="draw-title">{title}</h2>
          {result ? (
            <div aria-live="polite" role="status">
              <article className={styles.result}>
                <strong>{result[0]}</strong>
                <p>{result[1]}</p>
              </article>
              <p className={styles.hint}>{zh ? '今天再来，还是这支签。明天再试试！' : 'Yours for the day. Come back tomorrow for a new one!'}</p>
              <button type="button" className={styles.primary} onClick={copySlip}>
                {copied ? (zh ? '签文已复制' : 'Copied!') : (zh ? '复制签文' : 'Copy slip')}
              </button>
            </div>
          ) : (
            <>
              <p>{zh ? '凭直觉，挑一支吧！' : 'Trust your gut. Pick a stick!'}</p>
              <div className={styles.sticks}>
                {['壹','贰','叁'].map((number, i) =>
                  <button type="button" key={number} onClick={() => draw(i)}
                    aria-label={zh ? `抽第${i+1}支签` : `Draw stick ${i+1}`}>
                    {zh ? number : i+1}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

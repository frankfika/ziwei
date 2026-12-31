'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLang } from '@/lib/lang';
import { CHAT_COPY } from '@/lib/chatCopy';
import LangToggle from './LangToggle';
import styles from './SiteHeader.module.css';

const links = [
  {
    href: '/new#history-heading', zh: '我的星册', en: 'My charts',
    icon: <><path d="M2 5q5-2 10 1q5-3 10-1v15q-6-2-10 0q-4-2-10 0ZM12 6v14" /><path d="m5 9 4 .5M5 13l4 .5m6-4 4-.5m-4 4.5 4-.5" strokeWidth="1.4" /></>,
  },
  {
    href: '/synastry', zh: '双人合盘', en: 'Synastry',
    icon: <><path d="M11 15 8 17Q-1 10 2 6q3-4 7 0q3-4 6 0" /><path d="M16 20q-9-7-6-10q2-3 6 0q4-4 6 0q2 4-6 10Z" /></>,
  },
  {
    href: '/about', zh: '关于', en: 'About',
    icon: <><path d="M21.5 12c0 13-19.5 12.7-19.2.2C2.5-.6 22-.5 21.5 12Z"/><path d="M9 9c0-4 7-4 6-.1-.4 1.8-3.4 2.2-3 4.2m0 3.2v.4" /></>,
  },
];

export default function NavLinks() {
  const pathname = usePathname();
  const [lang] = useLang();
  return (
    <nav className={styles.nav} aria-label={CHAT_COPY[lang].navAria} lang={lang}>
      {links.map(({ href, icon, ...label }) => {
        // 同页打开星册用原生锚点，保留已输入的生辰和选题。
        const local = pathname === '/new' && href.startsWith('/new#');
        const Anchor = local ? 'a' : Link;
        return (
          <Anchor key={href} href={local ? '#history-heading' : href} aria-label={label[lang]} title={label[lang]}
            aria-current={href === pathname ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
            <span>{label[lang]}</span>
          </Anchor>
        );
      })}
      <LangToggle className={styles.language} />
    </nav>
  );
}

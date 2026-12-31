'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import NavLinks from './NavLinks';
import { useLang } from '@/lib/lang';
import styles from './SiteHeader.module.css';

export function SiteHeader() {
  const [lang] = useLang();
  const onHome = usePathname() === '/';
  return (
    <header className={`${styles.header} print:hidden`} data-home={onHome}>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand} lang={lang}>
          <span className="charm" data-charm="robot" aria-hidden="true" />
          {lang === 'en' ? 'Ziwei Assistant' : '紫微助手'}
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}

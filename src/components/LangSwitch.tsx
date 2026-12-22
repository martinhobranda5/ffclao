'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LANGS, type Lang } from '@/lib/i18n';

/** Troca /pt por /en (e vice-versa) mantendo a página onde o utilizador está. */
export default function LangSwitch({ lang }: { lang: Lang }) {
  const pathname = usePathname() || `/${lang}`;
  const rest = pathname.split('/').slice(2).join('/');
  return (
    <div className="flex shrink-0 overflow-hidden rounded-sm border border-line" role="group" aria-label="Idioma / Language">
      {LANGS.map((l) => (
        <Link
          key={l}
          href={`/${l}${rest ? `/${rest}` : ''}`}
          hrefLang={l}
          aria-current={l === lang ? 'true' : undefined}
          className={`px-2.5 py-1.5 font-label text-sm font-bold tracking-wider ${l === lang ? 'bg-violet text-white' : 'text-muted hover:text-fg'}`}
        >
          {l.toUpperCase()}
        </Link>
      ))}
    </div>
  );
}

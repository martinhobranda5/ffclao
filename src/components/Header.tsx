import Image from 'next/image';
import Link from 'next/link';
import type { Dict } from '@/lib/dictionaries/pt';
import type { Lang } from '@/lib/i18n';
import type { Viewer } from '@/lib/auth';
import { logout } from '@/app/[lang]/account/actions';
import LangSwitch from './LangSwitch';

export default function Header({ lang, t, viewer }: { lang: Lang; t: Dict; viewer: Viewer | null }) {
  const links = [
    { href: `/${lang}`, label: t.nav.home },
    { href: `/${lang}/tournaments`, label: t.nav.tournaments },
    { href: `/${lang}/rankings`, label: t.nav.rankings },
    { href: `/${lang}/teams`, label: t.nav.teams },
    { href: `/${lang}/players`, label: t.nav.players },
    { href: `/${lang}/news`, label: t.site.news },
  ];
  const navClass = 'rounded-md px-3 py-2 font-label text-[0.95rem] font-bold uppercase tracking-widest text-muted hover:bg-surface2 hover:text-fg';

  const logoutForm = (
    <form action={logout}>
      <input type="hidden" name="lang" value={lang} />
      <button type="submit" className="btn btn-ghost btn-sm">{t.nav.logout}</button>
    </form>
  );

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
      <div className="wrap relative flex h-16 items-center gap-3">
        <Link href={`/${lang}`} className="flex items-center gap-2.5 font-display text-xl font-extrabold italic tracking-wide" aria-label="FFCLAO">
          <Image src="/logo.png" width={38} height={38} alt="" className="rounded-full" priority />
          <span>FFCL<b className="text-violet">AO</b></span>
        </Link>

        <nav className="ml-4 hidden gap-1 md:flex" aria-label="Principal">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={navClass}>{l.label}</Link>
          ))}
        </nav>

        <span className="flex-1" />
        <LangSwitch lang={lang} />

        <div className="hidden items-center gap-2 md:flex">
          {viewer ? (
            <>
              {viewer.isStaff && <Link href={`/${lang}/admin`} className="btn btn-ghost btn-sm">{t.nav.admin}</Link>}
              <Link href={`/${lang}/account`} className="btn btn-ghost btn-sm">{viewer.profile?.nickname ?? t.nav.account}</Link>
              {logoutForm}
            </>
          ) : (
            <>
              <Link href={`/${lang}/account/login`} className="btn btn-ghost btn-sm">{t.nav.login}</Link>
              <Link href={`/${lang}/account/register`} className="btn btn-sm">{t.nav.register}</Link>
            </>
          )}
        </div>

        <details className="group md:hidden">
          <summary
            className="grid h-10 w-10 cursor-pointer list-none place-items-center rounded-md border border-line [&::-webkit-details-marker]:hidden"
            aria-label={t.nav.menu}
          >
            <span className="relative block h-0.5 w-[18px] bg-fg before:absolute before:-top-1.5 before:block before:h-0.5 before:w-[18px] before:bg-fg before:content-[''] after:absolute after:top-1.5 after:block after:h-0.5 after:w-[18px] after:bg-fg after:content-['']" />
          </summary>
          <div className="absolute inset-x-0 top-full border-b border-line bg-bg px-4 pb-4 pt-2 shadow-xl">
            <nav className="grid" aria-label="Menu">
              {links.map((l) => (
                <Link key={l.href} href={l.href} className={navClass}>{l.label}</Link>
              ))}
              {viewer ? (
                <>
                  <Link href={`/${lang}/account`} className={navClass}>{t.nav.account}</Link>
                  <Link href={`/${lang}/account/teams`} className={navClass}>{t.nav.myTeams}</Link>
                  {viewer.isStaff && <Link href={`/${lang}/admin`} className={navClass}>{t.nav.admin}</Link>}
                </>
              ) : (
                <>
                  <Link href={`/${lang}/account/login`} className={navClass}>{t.nav.login}</Link>
                  <Link href={`/${lang}/account/register`} className={navClass}>{t.nav.register}</Link>
                </>
              )}
            </nav>
            {viewer && <div className="mt-3">{logoutForm}</div>}
          </div>
        </details>
      </div>
    </header>
  );
}

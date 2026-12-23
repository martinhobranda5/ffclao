import Image from 'next/image';
import Link from 'next/link';
import { createPublicClient } from '@/lib/supabase/public';
import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import { fmtDate } from '@/lib/queries';
import type { Announcement, Banner, Sponsor, Tournament } from '@/lib/types';
import { Empty, TournamentCard } from '@/components/ui';

export default async function Home({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const supabase = createPublicClient();

  const nowIso = new Date().toISOString();
  const [feat, nextQ, bn, an, sp] = await Promise.all([
    supabase.from('tournaments').select('*').eq('is_featured', true).neq('status', 'draft').neq('status', 'cancelled').order('starts_at', { ascending: true, nullsFirst: false }).limit(3),
    supabase.from('tournaments').select('*').in('status', ['registration_open', 'ongoing', 'registration_closed']).order('starts_at', { ascending: true, nullsFirst: false }).limit(1),
    supabase.from('banners').select('*').eq('active', true).in('locale', ['all', lang]).order('sort_order').order('created_at', { ascending: false }).limit(8),
    supabase.from('announcements').select('*').eq('published', true).in('locale', ['all', lang]).order('pinned', { ascending: false }).order('published_at', { ascending: false }).limit(4),
    supabase.from('sponsors').select('*').eq('active', true).order('tier').order('sort_order'),
  ]);
  const featured = ((feat.data ?? []) as Tournament[]);
  const next = ((nextQ.data ?? []) as Tournament[])[0];
  const banners = ((bn.data ?? []) as Banner[]).filter((b) => (!b.starts_at || b.starts_at <= nowIso) && (!b.ends_at || b.ends_at >= nowIso));
  const posts = (an.data ?? []) as Announcement[];
  const sponsors = (sp.data ?? []) as Sponsor[];
  const shown = featured.length ? featured : next ? [next] : [];

  const quick = [
    { href: `/${lang}/rankings`, title: t.home.quickRankings, text: t.home.quickRankingsText },
    { href: `/${lang}/teams`, title: t.home.quickTeams, text: t.home.quickTeamsText },
    { href: `/${lang}/players`, title: t.home.quickPlayers, text: t.home.quickPlayersText },
  ];

  return (
    <div className="grid gap-14">
      <section className="relative grid gap-8 pt-2 md:grid-cols-[1.25fr_0.75fr] md:items-end">
        <div>
          <span className="label rise">{t.home.kicker}</span>
          <h1 className="rise mt-2.5" style={{ '--d': '80ms' } as React.CSSProperties}>
            {t.home.titleA} <em className="text-violet">{t.home.titleB}</em>
          </h1>
          <p className="muted rise mb-6 mt-4 max-w-[46ch] text-lg" style={{ '--d': '160ms' } as React.CSSProperties}>{t.home.lead}</p>
          <div className="rise flex flex-wrap gap-3" style={{ '--d': '240ms' } as React.CSSProperties}>
            <Link href={`/${lang}/account/teams`} className="btn">{t.home.ctaTeam}</Link>
            <Link href={`/${lang}/tournaments`} className="btn btn-ghost">{t.home.ctaTour}</Link>
          </div>
        </div>
        <div className="slash-in relative" style={{ '--d': '200ms' } as React.CSSProperties}>
          {next ? (
            <Link href={`/${lang}/tournaments/${next.slug}`} className="card block !p-0 hover:!translate-y-0" style={{ '--bc': 'var(--color-violet)' } as React.CSSProperties}>
              <div className="flex items-center gap-4 border-b border-line p-4">
                <Image src="/logo.png" width={56} height={56} alt="" className="size-14 shrink-0" />
                <div className="min-w-0">
                  <span className="label">{t.home.next}</span>
                  <b className="block truncate text-lg">{next.name}</b>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-px bg-line text-sm">
                <div className="bg-surface p-3"><dt className="label">{t.modes[next.mode]}</dt><dd className="num font-bold">{fmtDate(next.starts_at, lang)}</dd></div>
                <div className="bg-surface p-3"><dt className="label">{t.common.seeAll}</dt><dd className="font-bold text-violet-soft">&rarr;</dd></div>
              </dl>
            </Link>
          ) : (
            <div className="card flex items-center gap-4">
              <Image src="/logo.png" width={64} height={64} alt="FFCLAO, Free Fire Competitive League AO" className="size-16 shrink-0" priority />
              <b className="font-display text-xl italic">FFCLAO</b>
            </div>
          )}
        </div>
      </section>

      {banners.length > 0 && (
        <section aria-label={t.site.bannerNav} className="-mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
          {banners.map((b) => {
            const inner = (
              <div
                className="relative flex min-h-40 flex-col justify-end gap-1 overflow-hidden rounded-xl border border-line bg-surface2 p-5"
                style={b.image_url ? { backgroundImage: `linear-gradient(to top, rgba(7,6,12,.92), rgba(7,6,12,.25)), url(${b.image_url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
              >
                <h3 className="text-2xl">{b.title}</h3>
                {b.subtitle && <p className="muted max-w-[52ch]">{b.subtitle}</p>}
                {b.link_url && <span className="btn btn-sm mt-2 w-fit">{b.cta_label || t.site.learnMore}</span>}
              </div>
            );
            return (
              <div key={b.id} className="w-[min(88vw,32rem)] shrink-0 snap-start">
                {b.link_url ? <Link href={b.link_url} className="block">{inner}</Link> : inner}
              </div>
            );
          })}
        </section>
      )}

      {posts.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3>{t.site.announcements}</h3>
            <Link href={`/${lang}/news`} className="btn btn-ghost btn-sm">{t.common.seeAll}</Link>
          </div>
          <ul className="stack">
            {posts.map((p) => (
              <li key={p.id} className="card">
                <div className="flex flex-wrap items-center gap-2">
                  {p.pinned && <span className="pill pill-violet">{t.site.pinned}</span>}
                  <span className="label">{p.kind === 'news' ? t.site.kindNews : t.site.kindAnn} · {fmtDate(p.published_at, lang)}</span>
                </div>
                <h3 className="mt-1 text-xl">{p.title}</h3>
                <p className="muted mt-1 line-clamp-3 whitespace-pre-line">{p.body}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <span className="label">{featured.length ? t.site.featured : t.home.next}</span>
        <div className="grid-cards mt-3">
          {shown.length ? shown.map((x) => <TournamentCard key={x.id} tournament={x} lang={lang} t={t} />) : <Empty>{t.home.noNext}</Empty>}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {quick.map((q) => (
          <Link key={q.href} href={q.href} className="card transition-colors hover:border-violet-soft hover:bg-surface2">
            <h3>{q.title}</h3>
            <p className="muted">{q.text}</p>
          </Link>
        ))}
      </section>

      {sponsors.length > 0 && (
        <section>
          <span className="label">{t.site.sponsors}</span>
          <ul className="mt-3 flex flex-wrap items-center gap-3">
            {sponsors.map((sx) => {
              const body = sx.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sx.logo_url} alt={sx.name} className={sx.tier === 'main' ? 'h-14' : 'h-9'} />
              ) : (
                <b className={sx.tier === 'main' ? 'text-xl' : ''}>{sx.name}</b>
              );
              return (
                <li key={sx.id} className="card flex items-center justify-center !py-3">
                  {sx.link_url ? <a href={sx.link_url} target="_blank" rel="noopener noreferrer sponsored" aria-label={sx.name}>{body}</a> : body}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

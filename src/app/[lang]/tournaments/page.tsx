import Link from 'next/link';
import type { Metadata } from 'next';
import { createPublicClient } from '@/lib/supabase/public';
import { getDict } from '@/lib/i18n';
import { first, getLang, type Params, type SearchParams } from '@/lib/page';
import { MODES, type Tournament } from '@/lib/types';
import { Empty, PageHead, TournamentCard } from '@/components/ui';

export const metadata: Metadata = { title: 'Campeonatos' };

const STATUS_FILTERS = ['registration_open', 'ongoing', 'finished'] as const;

export default async function TournamentsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const lang = await getLang(params);
  const sp = await searchParams;
  const t = getDict(lang);
  const mode = first(sp.mode);
  const status = first(sp.status);
  const supabase = createPublicClient();

  let q = supabase.from('tournaments').select('*').neq('status', 'draft').order('starts_at', { ascending: false, nullsFirst: true });
  if (mode && (MODES as readonly string[]).includes(mode)) q = q.eq('mode', mode);
  if (status && (STATUS_FILTERS as readonly string[]).includes(status)) q = q.eq('status', status);
  const { data } = await q;
  const list = (data ?? []) as Tournament[];

  const counts = new Map<string, number>();
  if (list.length) {
    const { data: regs } = await supabase.from('registrations').select('tournament_id').eq('status', 'approved').in('tournament_id', list.map((x) => x.id));
    for (const r of (regs ?? []) as { tournament_id: string }[]) counts.set(r.tournament_id, (counts.get(r.tournament_id) ?? 0) + 1);
  }

  const href = (over: { mode?: string | null; status?: string | null }) => {
    const m = over.mode === undefined ? mode : over.mode;
    const s = over.status === undefined ? status : over.status;
    const qs = new URLSearchParams();
    if (m) qs.set('mode', m);
    if (s) qs.set('status', s);
    const str = qs.toString();
    return `/${lang}/tournaments${str ? `?${str}` : ''}`;
  };

  return (
    <div className="grid gap-6">
      <PageHead label={t.nav.tournaments} title={t.tournaments.title} lead={t.tournaments.lead} />

      <div className="grid gap-3">
        <nav className="tabs" aria-label={t.tournaments.mode}>
          <Link href={href({ mode: null })} className="tab" aria-current={!mode}>{t.common.all}</Link>
          {MODES.map((m) => (
            <Link key={m} href={href({ mode: m })} className="tab" aria-current={mode === m}>{t.modes[m]}</Link>
          ))}
        </nav>
        <nav className="tabs" aria-label={t.common.status}>
          <Link href={href({ status: null })} className="tab" aria-current={!status}>{t.common.all}</Link>
          {STATUS_FILTERS.map((s) => (
            <Link key={s} href={href({ status: s })} className="tab" aria-current={status === s}>{t.tStatus[s]}</Link>
          ))}
        </nav>
      </div>

      {list.length === 0 ? (
        <Empty>{t.tournaments.empty}</Empty>
      ) : (
        <div className="grid-cards">
          {list.map((x) => <TournamentCard key={x.id} tournament={x} lang={lang} t={t} entrants={counts.get(x.id) ?? 0} />)}
        </div>
      )}
    </div>
  );
}

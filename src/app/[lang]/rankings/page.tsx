import Link from 'next/link';
import type { Metadata } from 'next';
import { createPublicClient } from '@/lib/supabase/public';
import { getDict } from '@/lib/i18n';
import { first, getLang, type Params, type SearchParams } from '@/lib/page';
import { currentSeason, entrantNames } from '@/lib/queries';
import { MODES, REGIONS, type RankingRow, type Season } from '@/lib/types';
import { Empty, PageHead } from '@/components/ui';

export const metadata: Metadata = { title: 'Rankings' };

export default async function RankingsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const lang = await getLang(params);
  const sp = await searchParams;
  const t = getDict(lang);
  const supabase = createPublicClient();

  const { data: seasonRows } = await supabase.from('seasons').select('*').order('starts_on', { ascending: false });
  const seasons = (seasonRows ?? []) as Season[];
  const current = (await currentSeason(supabase)) ?? seasons[0];

  const modeP = first(sp.mode);
  const mode = (MODES as readonly string[]).includes(modeP ?? '') ? (modeP as (typeof MODES)[number]) : '4x4';
  const regionP = first(sp.region);
  const region = (REGIONS as readonly string[]).includes(regionP ?? '') ? (regionP as (typeof REGIONS)[number]) : 'angola';
  const season = seasons.find((s) => s.id === first(sp.season)) ?? current;
  const type: 'teams' | 'players' = mode === '1x1' ? 'players' : first(sp.type) === 'players' ? 'players' : 'teams';

  let rows: RankingRow[] = [];
  if (season) {
    const { data } = await supabase
      .from('rankings')
      .select('*')
      .eq('season_id', season.id).eq('mode', mode).eq('region', region).eq('entity_type', type === 'teams' ? 'team' : 'player')
      .order('position').limit(100);
    rows = (data ?? []) as RankingRow[];
  }
  const names = await entrantNames(
    supabase,
    rows.map((r) => (type === 'teams' ? { team_id: r.entity_id } : { player_id: r.entity_id })),
  );
  const nameOf = (id: string) => (type === 'teams' ? names.teams.get(id)?.name : names.players.get(id)?.nickname) ?? '—';
  const tagOf = (id: string) => (type === 'teams' ? names.teams.get(id)?.tag : undefined);

  const href = (o: { mode?: string; region?: string; type?: string; season?: string }) => {
    const qs = new URLSearchParams({
      mode: o.mode ?? mode, region: o.region ?? region, type: o.type ?? type, ...(season ? { season: o.season ?? season.id } : {}),
    });
    return `/${lang}/rankings?${qs.toString()}`;
  };

  return (
    <div className="grid gap-6">
      <PageHead label={t.nav.rankings} title={t.rankings.title} lead={t.rankings.lead} />

      <div className="grid gap-3">
        <nav className="tabs" aria-label={t.rankings.mode}>
          {MODES.map((m) => <Link key={m} href={href({ mode: m })} className="tab" aria-current={mode === m}>{t.modes[m]}</Link>)}
        </nav>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <nav className="tabs" aria-label={t.rankings.region}>
            {REGIONS.map((r) => <Link key={r} href={href({ region: r })} className="tab" aria-current={region === r}>{t.regions[r]}</Link>)}
          </nav>
          {mode !== '1x1' && (
            <nav className="tabs" aria-label={t.rankings.type}>
              <Link href={href({ type: 'teams' })} className="tab" aria-current={type === 'teams'}>{t.rankings.teams}</Link>
              <Link href={href({ type: 'players' })} className="tab" aria-current={type === 'players'}>{t.rankings.players}</Link>
            </nav>
          )}
          {seasons.length > 1 && (
            <nav className="tabs" aria-label={t.rankings.season}>
              {seasons.map((s) => <Link key={s.id} href={href({ season: s.id })} className="tab" aria-current={season?.id === s.id}>{s.name}</Link>)}
            </nav>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-baseline gap-3">
        <h3 className="uppercase">{t.modes[mode]} · {type === 'teams' ? t.rankings.teams : t.rankings.players}</h3>
        <span className="muted">{season?.name} · {t.regions[region]}</span>
      </div>
      {mode === '1x1' && <p className="muted -mt-3 text-sm">{t.rankings.soloNote}</p>}

      {rows.length === 0 ? (
        <Empty>{t.rankings.empty}</Empty>
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>{t.rankings.pos}</th><th>{t.rankings.name}</th>
                <th className="r">{t.rankings.wins}</th><th className="r">{t.rankings.kills}</th><th className="r">{t.rankings.matches}</th><th className="r">{t.rankings.points}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.entity_id} className={r.position === 1 ? 'first' : ''}>
                  <td className="num font-display font-extrabold italic text-muted">{r.position}</td>
                  <td>
                    {type === 'teams' ? (
                      <Link href={`/${lang}/teams/${r.entity_id}`} className="font-semibold hover:text-violet-soft">{nameOf(r.entity_id)}</Link>
                    ) : (
                      <span className="font-semibold">{nameOf(r.entity_id)}</span>
                    )}{' '}
                    {tagOf(r.entity_id) && <span className="muted text-sm">[{tagOf(r.entity_id)}]</span>}
                  </td>
                  <td className="r num">{r.wins}</td>
                  <td className="r num">{r.kills}</td>
                  <td className="r num">{r.matches_played}</td>
                  <td className="r num font-display text-lg font-extrabold italic">{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

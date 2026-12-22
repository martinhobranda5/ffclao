import Link from 'next/link';
import Trophy from '@/components/Trophy';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import { currentSeason, fmtDate, nicknames } from '@/lib/queries';
import { MODES, type RankingRow, type Team, type TeamMember, type Tournament } from '@/lib/types';
import { Empty, PageHead } from '@/components/ui';

export default async function TeamPage({ params }: { params: Params<{ id: string }> }) {
  const lang = await getLang(params);
  const { id } = await params;
  const t = getDict(lang);
  const supabase = await createClient();

  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: team } = await supabase.from('teams').select('*').eq('id', id).maybeSingle();
  if (!team) notFound();
  const x = team as Team;

  const { data: mem } = await supabase.from('team_members').select('*').eq('team_id', id).order('joined_at');
  const members = (mem ?? []) as TeamMember[];
  const names = await nicknames(supabase, members.map((m) => m.player_id));

  const season = await currentSeason(supabase);
  const { data: rk } = season
    ? await supabase.from('rankings').select('*').eq('season_id', season.id).eq('region', 'angola').eq('entity_type', 'team').eq('entity_id', id)
    : { data: [] };
  const ranks = (rk ?? []) as RankingRow[];

  // Histórico, estatísticas e troféus
  const { data: regRows } = await supabase.from('registrations').select('id, tournament_id').eq('team_id', id).eq('status', 'approved');
  const regs = (regRows ?? []) as { id: string; tournament_id: string }[];
  const regIds = regs.map((r) => r.id);
  const tIds = [...new Set(regs.map((r) => r.tournament_id))];
  const [{ data: tRows }, { data: stRows }, { data: chRows }] = await Promise.all([
    tIds.length ? supabase.from('tournaments').select('*').in('id', tIds) : Promise.resolve({ data: [] }),
    regIds.length ? supabase.from('tournament_standings').select('*').in('registration_id', regIds) : Promise.resolve({ data: [] }),
    regIds.length ? supabase.from('tournament_champions').select('tournament_id, registration_id').in('registration_id', regIds) : Promise.resolve({ data: [] }),
  ]);
  const tours = new Map(((tRows ?? []) as Tournament[]).map((x2) => [x2.id, x2]));
  const standings = (stRows ?? []) as { tournament_id: string; position: number; points: number; wins: number; kills: number; matches_played: number }[];
  const champs = new Set(((chRows ?? []) as { tournament_id: string }[]).map((c) => c.tournament_id));
  const history = [...tours.values()].sort((a, b) => (b.starts_at ?? '').localeCompare(a.starts_at ?? ''));
  const sum = (k: 'wins' | 'kills' | 'matches_played') => standings.reduce((acc, r) => acc + r[k], 0);
  const stat = (label: string, value: number) => (
    <div className="stat"><dt>{label}</dt><dd className="num">{value}</dd></div>
  );

  return (
    <div className="grid gap-8">
      <div className="flex items-center gap-4">
        {x.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={x.logo_url} alt={x.name} width={96} height={96} className="size-24 rounded-xl border border-line object-cover" />
        ) : (
          <div className="avatar !size-24 !text-3xl" aria-hidden="true">{x.tag.slice(0, 2)}</div>
        )}
        <span className="muted">{x.country}</span>
      </div>
      <PageHead label={`[${x.tag}]`} title={x.name}>
        <Link href={`/${lang}/teams`} className="btn btn-ghost btn-sm">{t.common.back}</Link>
      </PageHead>

      <section>
        <h3 className="mb-3">{t.site.stats}</h3>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat(t.site.titles, champs.size)}
          {stat(t.site.matchesPlayed, sum('matches_played'))}
          {stat(t.site.wins, sum('wins'))}
          {stat(t.site.kills, sum('kills'))}
        </dl>
      </section>

      <section className="grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="mb-3">{t.teams.roster}</h3>
          <ul className="stack">
            {members.map((m) => (
              <li key={m.player_id} className="card flex items-center justify-between gap-2">
                <b>{names.get(m.player_id) ?? '—'}</b>
                <span className={`pill ${m.role === 'captain' ? 'pill-violet' : ''}`}>{m.role === 'captain' ? t.teams.captain : t.teams.player}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-3">{t.nav.rankings} · {season?.name}</h3>
          {ranks.length === 0 ? (
            <Empty>{t.rankings.empty}</Empty>
          ) : (
            <div className="tablewrap">
              <table>
                <thead>
                  <tr><th>{t.rankings.mode}</th><th className="r">{t.rankings.pos}</th><th className="r">{t.rankings.wins}</th><th className="r">{t.rankings.points}</th></tr>
                </thead>
                <tbody>
                  {MODES.filter((m) => ranks.some((r) => r.mode === m)).map((m) => {
                    const r = ranks.find((rr) => rr.mode === m)!;
                    return (
                      <tr key={m}>
                        <td>{t.modes[m]}</td>
                        <td className="r num">{r.position}</td>
                        <td className="r num">{r.wins}</td>
                        <td className="r num font-bold">{r.points}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section>
        <h3 className="mb-3">{t.site.trophies}</h3>
        {champs.size === 0 ? (
          <Empty>{t.site.noTrophies}</Empty>
        ) : (
          <ul className="grid-cards">
            {[...champs].map((tid) => tours.get(tid)).filter((x2): x2 is Tournament => !!x2).map((tr) => (
              <li key={tr.id} className="card">
                <Trophy size={34} className="mb-1" />
                <b><Link href={`/${lang}/tournaments/${tr.slug}`} className="hover:text-violet-soft">{tr.name}</Link></b>
                <div className="muted text-sm">{t.site.champion} · {t.modes[tr.mode]} · {fmtDate(tr.starts_at, lang)}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-3">{t.site.history}</h3>
        {history.length === 0 ? (
          <Empty>{t.site.noHistory}</Empty>
        ) : (
          <div className="tablewrap">
            <table>
              <thead><tr><th>{t.tournaments.title}</th><th>{t.rankings.mode}</th><th>{t.common.date}</th><th className="r">{t.site.position}</th></tr></thead>
              <tbody>
                {history.map((tr) => {
                  const st = standings.find((r) => r.tournament_id === tr.id);
                  return (
                    <tr key={tr.id}>
                      <td><Link href={`/${lang}/tournaments/${tr.slug}`} className="hover:text-violet-soft">{tr.name}</Link></td>
                      <td>{t.modes[tr.mode]}</td>
                      <td>{fmtDate(tr.starts_at, lang)}</td>
                      <td className="r num">{champs.has(tr.id) ? t.site.champion : st ? `${st.position}.º` : t.tStatus[tr.status]}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

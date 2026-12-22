import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { getLang, type Params } from '@/lib/page';
import { entrantNames, fmtDate, kz, nicknames } from '@/lib/queries';
import type { Match, MatchResult, Payment, Registration, Team, TeamMember, Tournament } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import AutoRefresh from '@/components/AutoRefresh';
import Bracket from '@/components/Bracket';
import { loadBracket } from '@/lib/bracket';
import { Empty, PageHead, StatusPill } from '@/components/ui';
import { registerSolo, registerTeam, submitPayment, withdrawRegistration } from '../actions';

export async function generateMetadata({ params }: { params: Params<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from('tournaments').select('name').eq('slug', slug).maybeSingle();
  return { title: data?.name ?? 'Campeonato' };
}

export default async function TournamentPage({ params }: { params: Params<{ slug: string }> }) {
  const lang = await getLang(params);
  const { slug } = await params;
  const t = getDict(lang);
  const supabase = await createClient();
  const viewer = await getViewer();

  const { data } = await supabase.from('tournaments').select('*').eq('slug', slug).maybeSingle();
  if (!data) notFound();
  const x = data as Tournament;

  // Inscrições aprovadas (públicas)
  const { data: aprRows } = await supabase
    .from('registrations').select('id, team_id, player_id').eq('tournament_id', x.id).eq('status', 'approved');
  const approved = (aprRows ?? []) as Pick<Registration, 'id' | 'team_id' | 'player_id'>[];
  const names = await entrantNames(supabase, approved);
  const entrantName = (r: Pick<Registration, 'team_id' | 'player_id'>) =>
    (r.team_id ? names.teams.get(r.team_id)?.name : r.player_id ? names.players.get(r.player_id)?.nickname : null) ?? '—';

  // A minha inscrição e as minhas equipas
  let myReg: Registration | null = null;
  let myPayments: Payment[] = [];
  let captainTeams: { team: Team; members: { id: string; nickname: string }[] }[] = [];
  if (viewer) {
    const { data: rm } = await supabase
      .from('registration_members').select('registration_id').eq('tournament_id', x.id).eq('player_id', viewer.id).eq('active', true);
    const rid = (rm as { registration_id: string }[] | null)?.[0]?.registration_id;
    if (rid) {
      const [{ data: reg }, { data: pays }] = await Promise.all([
        supabase.from('registrations').select('*').eq('id', rid).maybeSingle(),
        supabase.from('payments').select('*').eq('registration_id', rid).order('created_at', { ascending: false }),
      ]);
      myReg = (reg as Registration | null) ?? null;
      myPayments = (pays ?? []) as Payment[];
    }
    if (!myReg && x.mode !== '1x1' && x.status === 'registration_open') {
      const { data: caps } = await supabase.from('team_members').select('team_id').eq('player_id', viewer.id).eq('role', 'captain');
      const teamIds = ((caps ?? []) as { team_id: string }[]).map((c) => c.team_id);
      if (teamIds.length) {
        const [{ data: tRows }, { data: mRows }] = await Promise.all([
          supabase.from('teams').select('*').in('id', teamIds),
          supabase.from('team_members').select('*').in('team_id', teamIds).order('joined_at'),
        ]);
        const members = (mRows ?? []) as TeamMember[];
        const nick = await nicknames(supabase, members.map((m) => m.player_id));
        captainTeams = ((tRows ?? []) as Team[]).map((team) => ({
          team,
          members: members.filter((m) => m.team_id === team.id).map((m) => ({ id: m.player_id, nickname: nick.get(m.player_id) ?? '—' })),
        }));
      }
    }
  }

  // Partidas, resultados publicados e salas
  const { data: msRows } = await supabase.from('matches').select('*').eq('tournament_id', x.id).order('round').order('match_no');
  const matches = (msRows ?? []) as Match[];
  const published = matches.filter((m) => m.results_published_at);
  const { data: resRows } = published.length
    ? await supabase.from('match_results').select('*').in('match_id', published.map((m) => m.id)).order('placement')
    : { data: [] };
  const results = (resRows ?? []) as MatchResult[];
  const regIds = [...new Set(results.map((r) => r.registration_id))];
  const { data: regRows } = regIds.length ? await supabase.from('registrations').select('id, team_id, player_id').in('id', regIds) : { data: [] };
  const resNames = await entrantNames(supabase, (regRows ?? []) as Registration[]);
  const regById = new Map(((regRows ?? []) as Pick<Registration, 'id' | 'team_id' | 'player_id'>[]).map((r) => [r.id, r]));
  const nameOfReg = (id: string) => {
    const r = regById.get(id);
    if (!r) return '—';
    return (r.team_id ? resNames.teams.get(r.team_id)?.name : r.player_id ? resNames.players.get(r.player_id)?.nickname : null) ?? '—';
  };
  const { data: roomRows } = viewer && matches.length
    ? await supabase.from('match_rooms').select('*').in('match_id', matches.map((m) => m.id))
    : { data: [] };
  const rooms = (roomRows ?? []) as { match_id: string; room_id: string | null; room_password: string | null }[];

  // Quadro (eliminação) ou classificação (pontos)
  const isBracket = x.format === 'bracket';
  const bracket = isBracket ? await loadBracket(supabase, x.id, t, lang) : null;
  let standings: { registration_id: string; team_id: string | null; player_id: string | null; points: number; wins: number; kills: number; matches_played: number; position: number }[] = [];
  let stNames: Awaited<ReturnType<typeof entrantNames>> | null = null;
  if (!isBracket) {
    const { data: st } = await supabase.from('tournament_standings').select('*').eq('tournament_id', x.id).order('position');
    standings = (st ?? []) as typeof standings;
    stNames = standings.length ? await entrantNames(supabase, standings) : null;
  }
  const calendar = isBracket
    ? (bracket?.raw ?? []).filter((m) => m.scheduled_at && !m.is_bye).map((m) => ({
        id: m.id, at: m.scheduled_at as string,
        title: `${bracket?.rounds.find((r) => r.round === m.round)?.label ?? ''} · ${m.a_reg ? bracket?.names.get(m.a_reg) : t.site.tbd} ${t.site.vs} ${m.b_reg ? bracket?.names.get(m.b_reg) : t.site.tbd}`,
      }))
    : matches.filter((m) => m.scheduled_at && m.status !== 'cancelled').map((m) => ({
        id: m.id, at: m.scheduled_at as string, title: `${t.tournaments.round} ${m.round} · ${t.tournaments.match} ${m.match_no}${m.map_name ? ` · ${m.map_name}` : ''}`,
      }));
  calendar.sort((a, b) => a.at.localeCompare(b.at));

  const sizeHint = x.team_size_min === x.team_size_max
    ? `${t.tournaments.rosterHint} ${x.team_size_max} ${t.tournaments.players}`
    : `${t.tournaments.rosterHintRange} ${x.team_size_min} – ${x.team_size_max} ${t.tournaments.players}`;
  const entryActive = myReg && !['rejected', 'withdrawn'].includes(myReg.status);
  const canWithdraw = entryActive && ['registration_open', 'registration_closed'].includes(x.status);
  const needsPayment = entryActive && x.entry_fee_kz > 0 && ['unpaid', 'proof_submitted'].includes(myReg!.payment_status);
  const hidden = (extra: Record<string, string>) => (
    <>
      <input type="hidden" name="lang" value={lang} />
      {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );

  return (
    <div className="grid gap-10">
      {x.status === 'ongoing' && <AutoRefresh />}
      <PageHead label={`${t.modes[x.mode]} · ${t.regions[x.region]} · ${isBracket ? t.site.formatBracket : t.site.formatPoints}`} title={x.name}>
        <StatusPill status={x.status} label={t.tStatus[x.status]} />
      </PageHead>

      <section className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="grid content-start gap-6">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="stat"><dt>{t.tournaments.starts}</dt><dd className="!text-base">{fmtDate(x.starts_at, lang)}</dd></div>
            <div className="stat"><dt>{t.tournaments.slots}</dt><dd className="num">{x.max_entries ?? '∞'}</dd></div>
            <div className="stat"><dt>{t.tournaments.fee}</dt><dd>{x.entry_fee_kz ? kz(x.entry_fee_kz) : t.common.free}</dd></div>
            <div className="stat"><dt>{t.tournaments.prize}</dt><dd>{x.prize_pool_kz ? kz(x.prize_pool_kz) : '—'}</dd></div>
          </dl>
          {x.registration_closes_at && x.status === 'registration_open' && (
            <p className="muted text-sm">{t.tournaments.closes}: <b className="text-fg">{fmtDate(x.registration_closes_at, lang)}</b></p>
          )}
          {x.description && <p className="max-w-[65ch] whitespace-pre-line">{x.description}</p>}
          {x.rules && (
            <div>
              <h3 className="mb-2">{t.tournaments.rules}</h3>
              <p className="muted max-w-[65ch] whitespace-pre-line">{x.rules}</p>
            </div>
          )}
        </div>

        <div className="card grid content-start gap-4">
          {entryActive && myReg ? (
            <>
              <h3>{t.tournaments.yourEntry}</h3>
              <div className="flex flex-wrap gap-2">
                <StatusPill status={myReg.status} label={t.rStatus[myReg.status]} />
                {myReg.payment_status !== 'not_required' && <StatusPill status={myReg.payment_status} label={t.pStatus[myReg.payment_status]} />}
              </div>
              {myReg.review_note && <p className="muted text-sm">{myReg.review_note}</p>}

              {needsPayment && (
                <div className="grid gap-3 border-t border-line pt-4">
                  <h3 className="text-base">{t.tournaments.paymentTitle}</h3>
                  <p className="muted text-sm">{t.tournaments.paymentHint}</p>
                  <ActionForm action={submitPayment} submit={t.tournaments.submitPayment}>
                    {hidden({ registration_id: myReg.id })}
                    <div className="field">
                      <label htmlFor="amount">{t.tournaments.amount} ({t.common.kz})</label>
                      <input id="amount" name="amount" type="number" min={1} defaultValue={x.entry_fee_kz} required className="input" />
                    </div>
                    <div className="field">
                      <label htmlFor="method">{t.tournaments.method}</label>
                      <select id="method" name="method" className="input">
                        {Object.entries(t.methods).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="reference">{t.tournaments.reference}</label>
                      <input id="reference" name="reference" className="input" />
                    </div>
                    <div className="field">
                      <label htmlFor="proof_url">{t.tournaments.proofUrl}</label>
                      <input id="proof_url" name="proof_url" type="url" className="input" />
                    </div>
                  </ActionForm>
                </div>
              )}

              {myPayments.length > 0 && (
                <div className="grid gap-2 border-t border-line pt-4">
                  <h3 className="text-base">{t.tournaments.payments}</h3>
                  {myPayments.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="num">{kz(p.amount_kz)} · {t.methods[p.method] ?? p.method}</span>
                      <StatusPill status={p.status === 'confirmed' ? 'confirmed' : p.status === 'pending' ? 'pending' : p.status} label={t.payRec[p.status]} />
                    </div>
                  ))}
                </div>
              )}

              {canWithdraw && (
                <ActionForm action={withdrawRegistration} submit={t.tournaments.withdraw} variant="danger" small>
                  {hidden({ registration_id: myReg.id })}
                </ActionForm>
              )}
            </>
          ) : x.status !== 'registration_open' ? (
            <p className="muted">{t.tournaments.closed}</p>
          ) : !viewer ? (
            <Link href={`/${lang}/account/login?next=${encodeURIComponent(`/${lang}/tournaments/${slug}`)}`} className="btn">
              {t.tournaments.loginToRegister}
            </Link>
          ) : x.mode === '1x1' ? (
            <>
              <h3>{t.tournaments.register}</h3>
              <ActionForm action={registerSolo} submit={t.tournaments.register}>
                {hidden({ tournament_id: x.id })}
              </ActionForm>
            </>
          ) : captainTeams.length === 0 ? (
            <>
              <p className="muted">{t.tournaments.noCaptainTeam}</p>
              <Link href={`/${lang}/account/teams`} className="btn btn-ghost btn-sm w-fit">{t.tournaments.createTeamFirst}</Link>
            </>
          ) : (
            <>
              <h3>{t.tournaments.registerTeam}</h3>
              {captainTeams.map(({ team, members }) => (
                <ActionForm key={team.id} action={registerTeam} submit={`${t.tournaments.registerTeam}: ${team.name}`}>
                  {hidden({ tournament_id: x.id, team_id: team.id })}
                  <fieldset className="grid gap-2">
                    <legend className="field-label mb-1 font-label text-sm font-bold uppercase tracking-widest text-muted">
                      {team.name} · {t.tournaments.chooseRoster}
                    </legend>
                    {members.map((m, i) => (
                      <label key={m.id} className="check">
                        <input type="checkbox" name="players" value={m.id} defaultChecked={i < (x.team_size_max ?? 4)} />
                        <span>{m.nickname}</span>
                      </label>
                    ))}
                    <p className="muted text-sm">{sizeHint}</p>
                  </fieldset>
                </ActionForm>
              ))}
            </>
          )}
        </div>
      </section>

      <section>
        <h3 className="mb-3">{t.tournaments.approvedEntrants} <span className="muted text-base num">({approved.length})</span></h3>
        {approved.length === 0 ? (
          <Empty>{t.common.none}</Empty>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {approved.map((r) => (
              <li key={r.id} className="pill pill-ok">
                {r.team_id ? <Link href={`/${lang}/teams/${r.team_id}`} className="hover:underline">{entrantName(r)}</Link> : entrantName(r)}
              </li>
            ))}
          </ul>
        )}
      </section>

      {isBracket && (
        <section className="grid gap-3">
          <h3>{t.site.bracket}</h3>
          {bracket && bracket.rounds.length > 0 ? (
            <>
              <Bracket
                rounds={bracket.rounds}
                labels={{ bye: t.site.bye, tbd: t.site.tbd, followPath: t.site.followPath, final: t.site.final, champion: t.site.champion, tagline: t.site.tagline }}
              />
              <p className="muted text-sm">{t.site.followPath} · {t.site.live}</p>
            </>
          ) : (
            <Empty>{t.site.noBracket}</Empty>
          )}
        </section>
      )}

      {!isBracket && standings.length > 0 && stNames && (
        <section className="grid gap-3">
          <h3>{t.site.standings}</h3>
          <div className="tablewrap">
            <table>
              <thead>
                <tr><th>{t.rankings.pos}</th><th>{t.tournaments.entry}</th><th className="r">{t.site.matchesPlayed}</th><th className="r">{t.site.wins}</th><th className="r">{t.tournaments.kills}</th><th className="r">{t.tournaments.points}</th></tr>
              </thead>
              <tbody>
                {standings.map((s) => (
                  <tr key={s.registration_id} className={s.position === 1 ? 'first' : ''}>
                    <td className="num">{s.position}</td>
                    <td>
                      {s.team_id ? (
                        <Link href={`/${lang}/teams/${s.team_id}`} className="hover:text-violet-soft">{stNames.teams.get(s.team_id)?.name ?? '—'}</Link>
                      ) : (stNames.players.get(s.player_id ?? '')?.nickname ?? '—')}
                    </td>
                    <td className="r num">{s.matches_played}</td>
                    <td className="r num">{s.wins}</td>
                    <td className="r num">{s.kills}</td>
                    <td className="r num font-bold">{s.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="grid gap-3">
        <h3>{t.site.calendar}</h3>
        {calendar.length === 0 ? (
          <Empty>{t.site.noCalendar}</Empty>
        ) : (
          <ul className="stack">
            {calendar.map((c) => (
              <li key={c.id} className="card flex flex-wrap items-center justify-between gap-2 py-3">
                <span>{c.title}</span>
                <b className="num">{fmtDate(c.at, lang)}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      {rooms.length > 0 && (
        <section>
          <h3 className="mb-3">{t.tournaments.room}</h3>
          <div className="grid-cards">
            {rooms.map((r) => {
              const m = matches.find((mm) => mm.id === r.match_id);
              return (
                <div key={r.match_id} className="card">
                  <div className="label">{t.tournaments.round} {m?.round} · {t.tournaments.match} {m?.match_no}</div>
                  <dl className="mt-2 grid gap-1">
                    <div>{t.tournaments.roomId}: <b className="num">{r.room_id ?? '—'}</b></div>
                    <div>{t.tournaments.roomPassword}: <b className="num">{r.room_password ?? '—'}</b></div>
                  </dl>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!isBracket && <section className="grid gap-4">
        <h3>{t.tournaments.results}</h3>
        {published.length === 0 ? (
          <Empty>{t.tournaments.noResults}</Empty>
        ) : (
          published.map((m) => (
            <div key={m.id}>
              <div className="label mb-2">{t.tournaments.round} {m.round} · {t.tournaments.match} {m.match_no}{m.map_name ? ` · ${m.map_name}` : ''}</div>
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr><th>{t.rankings.pos}</th><th>{t.tournaments.entry}</th><th className="r">{t.tournaments.kills}</th><th className="r">{t.tournaments.points}</th></tr>
                  </thead>
                  <tbody>
                    {results.filter((r) => r.match_id === m.id).map((r) => (
                      <tr key={r.registration_id} className={r.placement === 1 ? 'first' : ''}>
                        <td className="num">{r.placement}</td>
                        <td>{nameOfReg(r.registration_id)}</td>
                        <td className="r num">{r.kills}</td>
                        <td className="r num font-bold">{r.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </section>}
    </div>
  );
}

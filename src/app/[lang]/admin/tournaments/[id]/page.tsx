import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { getLang, type Params } from '@/lib/page';
import { entrantNames, fmtDate, kz, nicknames } from '@/lib/queries';
import { TOURNAMENT_STATUSES, type Match, type MatchResult, type Registration, type RegistrationMember, type Tournament } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead, StatusPill } from '@/components/ui';
import { loadBracket } from '@/lib/bracket';
import {
  generateBracket, reportBracket, resetBracket, scheduleBracket, setFeatured,
  cancelMatch, createMatch, finishTournament, publishResults, saveResults, saveRoom, setTournamentStatus, unpublishResults,
} from '../../actions';

interface Stat { match_id: string; registration_id: string; player_id: string; kills: number }

export default async function ManageTournament({ params }: { params: Params<{ id: string }> }) {
  const lang = await getLang(params);
  const { id } = await params;
  const t = getDict(lang);
  const viewer = await getViewer();
  const supabase = await createClient();

  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data } = await supabase.from('tournaments').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const x = data as Tournament;

  const { data: rRows } = await supabase.from('registrations').select('*').eq('tournament_id', id).eq('status', 'approved');
  const regs = (rRows ?? []) as Registration[];
  const regIds = regs.map((r) => r.id);
  const { data: mRows } = regIds.length ? await supabase.from('registration_members').select('*').in('registration_id', regIds) : { data: [] };
  const members = (mRows ?? []) as RegistrationMember[];
  const names = await entrantNames(supabase, regs);
  const nick = await nicknames(supabase, members.map((m) => m.player_id));
  const regName = (r: Registration) => (r.team_id ? names.teams.get(r.team_id)?.name : r.player_id ? names.players.get(r.player_id)?.nickname : null) ?? '—';

  const { data: msRows } = await supabase.from('matches').select('*').eq('tournament_id', id).order('round').order('match_no');
  const matches = (msRows ?? []) as Match[];
  const mids = matches.map((m) => m.id);
  const [{ data: roomRows }, { data: resRows }, { data: statRows }] = await Promise.all([
    mids.length ? supabase.from('match_rooms').select('*').in('match_id', mids) : Promise.resolve({ data: [] }),
    mids.length ? supabase.from('match_results').select('*').in('match_id', mids) : Promise.resolve({ data: [] }),
    mids.length ? supabase.from('match_player_stats').select('*').in('match_id', mids) : Promise.resolve({ data: [] }),
  ]);
  const rooms = new Map(((roomRows ?? []) as { match_id: string; room_id: string | null; room_password: string | null }[]).map((r) => [r.match_id, r]));
  const results = (resRows ?? []) as MatchResult[];
  const stats = (statRows ?? []) as Stat[];

  const isBracket = x.format === 'bracket';
  const bracket = isBracket ? await loadBracket(supabase, id, t, lang) : null;
  const nameOf = (reg: string | null) => (reg ? bracket?.names.get(reg) ?? '—' : t.site.tbd);

  const hid = (extra: Record<string, string>) => (
    <>
      <input type="hidden" name="lang" value={lang} />
      {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );

  return (
    <div className="grid gap-8">
      <PageHead label={`${t.modes[x.mode]} · ${t.regions[x.region]}`} title={x.name}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={x.status} label={t.tStatus[x.status]} />
          <Link href={`/${lang}/tournaments/${x.slug}`} className="btn btn-ghost btn-sm">{t.admin.details}</Link>
          <Link href={`/${lang}/admin/tournaments`} className="btn btn-ghost btn-sm">{t.common.back}</Link>
        </div>
      </PageHead>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="card grid content-start gap-3">
          <dl className="muted grid gap-1 text-[0.95rem]">
            <div>{t.tournaments.starts}: <b className="text-fg">{fmtDate(x.starts_at, lang)}</b></div>
            <div>{t.tournaments.fee}: <b className="text-fg">{x.entry_fee_kz ? kz(x.entry_fee_kz) : t.common.free}</b></div>
            <div>{t.tournaments.slots}: <b className="text-fg num">{x.max_entries ?? '∞'}</b> · <b className="text-fg num">{regs.length}</b> {t.admin.entrants}</div>
          </dl>
        </div>
        <div className="card grid content-start gap-4">
          <ActionForm action={setTournamentStatus} submit={t.admin.setStatus} inline>
            {hid({ tournament_id: x.id })}
            <div className="field">
              <label htmlFor="status">{t.common.status}</label>
              <select id="status" name="status" defaultValue={x.status} className="input">
                {TOURNAMENT_STATUSES.map((s) => <option key={s} value={s}>{t.tStatus[s]}</option>)}
              </select>
            </div>
          </ActionForm>
          <ActionForm action={setFeatured} submit={`${t.site.featuredF}: ${x.is_featured ? '✓' : '✗'}`} variant="ghost" small>
            {hid({ tournament_id: x.id, value: String(!x.is_featured) })}
          </ActionForm>
          {x.status === 'ongoing' && (
            <ActionForm action={finishTournament} submit={t.admin.finish} variant="ghost" small>
              {hid({ tournament_id: x.id })}
            </ActionForm>
          )}
        </div>
      </section>

      {isBracket && bracket && (
        <section className="grid gap-4">
          <h3>{t.site.bracket}</h3>
          {bracket.raw.length === 0 ? (
            <div className="card grid gap-3">
              <p className="muted max-w-[60ch]">{t.site.bracketHint}</p>
              <ActionForm action={generateBracket} submit={t.site.generate} small>{hid({ tournament_id: x.id })}</ActionForm>
            </div>
          ) : (
            <>
              {bracket.rounds.map((r) => (
                <div key={r.round} className="grid gap-2">
                  <div className="label">{r.label}</div>
                  {r.matches.filter((m) => !m.isBye).map((m) => (
                    <article key={m.id} className="card grid gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <b>{nameOf(m.a?.reg ?? null)} <span className="muted font-normal">{t.site.vs}</span> {nameOf(m.b?.reg ?? null)}</b>
                        <span className={`pill ${m.status === 'completed' ? 'pill-ok' : m.status === 'ready' ? 'pill-violet' : ''}`}>
                          {m.status === 'completed' ? t.site.completed : m.status === 'ready' ? t.site.ready : t.site.tbd}
                        </span>
                      </div>
                      {m.status !== 'pending' && (
                        <ActionForm action={reportBracket} submit={t.site.saveScore} small inline>
                          {hid({ match_id: m.id })}
                          <div className="field">
                            <label htmlFor={`a-${m.id}`}>{t.site.scoreA}</label>
                            <input id={`a-${m.id}`} name="a_score" type="number" min={0} defaultValue={m.aScore ?? ''} required className="input w-24" />
                          </div>
                          <div className="field">
                            <label htmlFor={`b-${m.id}`}>{t.site.scoreB}</label>
                            <input id={`b-${m.id}`} name="b_score" type="number" min={0} defaultValue={m.bScore ?? ''} required className="input w-24" />
                          </div>
                        </ActionForm>
                      )}
                      <ActionForm action={scheduleBracket} submit={t.site.scheduleAt} variant="ghost" small inline>
                        {hid({ match_id: m.id })}
                        <div className="field">
                          <label htmlFor={`at-${m.id}`}>{t.admin.schedule}</label>
                          <input id={`at-${m.id}`} name="at" type="datetime-local" className="input" />
                        </div>
                        {m.when && <span className="muted text-sm">{m.when}</span>}
                      </ActionForm>
                    </article>
                  ))}
                </div>
              ))}
              {viewer?.isAdmin && x.status !== 'finished' && (
                <ActionForm action={resetBracket} submit={t.site.resetBracket} variant="danger" small>{hid({ tournament_id: x.id })}</ActionForm>
              )}
            </>
          )}
        </section>
      )}

      {!isBracket && (<>
      <section className="grid gap-4">
        <h3>{t.admin.matches}</h3>

        {matches.length === 0 && <Empty>{t.common.none}</Empty>}
        {matches.map((m) => {
          const published = !!m.results_published_at;
          const mres = results.filter((r) => r.match_id === m.id).sort((a, b) => a.placement - b.placement);
          const room = rooms.get(m.id);
          return (
            <article key={m.id} className="card grid gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="label">{t.admin.round} {m.round} · {t.tournaments.match} {m.match_no}</div>
                  <div className="muted text-sm">{m.map_name ?? '—'} · {fmtDate(m.scheduled_at, lang)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`pill ${published ? 'pill-ok' : m.status === 'cancelled' ? 'pill-bad' : 'pill-warn'}`}>
                    {published ? t.admin.published : m.status === 'cancelled' ? t.tStatus.cancelled : t.admin.draftResults}
                  </span>
                  {!published && m.status !== 'cancelled' && (
                    <ActionForm action={cancelMatch} submit={t.common.cancel} variant="danger" small inline>{hid({ match_id: m.id })}</ActionForm>
                  )}
                </div>
              </div>

              <ActionForm action={saveRoom} submit={t.common.save} variant="ghost" small inline>
                {hid({ match_id: m.id })}
                <div className="field">
                  <label htmlFor={`room-${m.id}`}>{t.admin.roomId}</label>
                  <input id={`room-${m.id}`} name="room_id" defaultValue={room?.room_id ?? ''} className="input" />
                </div>
                <div className="field">
                  <label htmlFor={`pw-${m.id}`}>{t.admin.roomPassword}</label>
                  <input id={`pw-${m.id}`} name="room_password" defaultValue={room?.room_password ?? ''} className="input" />
                </div>
              </ActionForm>

              {m.status !== 'cancelled' && (published ? (
                <div className="grid gap-3">
                  <div className="tablewrap">
                    <table>
                      <thead><tr><th>{t.rankings.pos}</th><th>{t.tournaments.entry}</th><th className="r">{t.tournaments.kills}</th><th className="r">{t.tournaments.points}</th></tr></thead>
                      <tbody>
                        {mres.map((r) => (
                          <tr key={r.registration_id}>
                            <td className="num">{r.placement}</td>
                            <td>{regName(regs.find((g) => g.id === r.registration_id) ?? ({} as Registration))}</td>
                            <td className="r num">{r.kills}</td>
                            <td className="r num font-bold">{r.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {viewer?.isAdmin && x.status !== 'finished' && (
                    <ActionForm action={unpublishResults} submit={t.admin.unpublish} variant="danger" small>{hid({ match_id: m.id })}</ActionForm>
                  )}
                </div>
              ) : regs.length === 0 ? (
                <Empty>{t.admin.noApproved}</Empty>
              ) : (
                <div className="grid gap-4">
                  <ActionForm action={saveResults} submit={t.admin.saveResults}>
                    {hid({ match_id: m.id })}
                    <div className="grid gap-3 md:grid-cols-2">
                      {regs.map((r) => {
                        const res = mres.find((q) => q.registration_id === r.id);
                        const roster = members.filter((mm) => mm.registration_id === r.id);
                        return (
                          <fieldset key={r.id} className="grid gap-2 rounded-lg border border-line p-3">
                            <legend className="px-1 font-semibold">{regName(r)}</legend>
                            <input type="hidden" name="reg" value={r.id} />
                            <div className="field">
                              <label htmlFor={`pl-${m.id}-${r.id}`}>{t.admin.placement}</label>
                              <input id={`pl-${m.id}-${r.id}`} name={`placement_${r.id}`} type="number" min={1} defaultValue={res?.placement ?? ''} className="input" />
                            </div>
                            {roster.map((mm) => {
                              const k = stats.find((s) => s.match_id === m.id && s.registration_id === r.id && s.player_id === mm.player_id)?.kills ?? 0;
                              return (
                                <div key={mm.player_id} className="field">
                                  <input type="hidden" name={`player_${r.id}`} value={mm.player_id} />
                                  <label htmlFor={`k-${m.id}-${r.id}-${mm.player_id}`}>{t.admin.killsOf} {nick.get(mm.player_id) ?? '—'}</label>
                                  <input id={`k-${m.id}-${r.id}-${mm.player_id}`} name={`kills_${r.id}_${mm.player_id}`} type="number" min={0} defaultValue={k} className="input" />
                                </div>
                              );
                            })}
                          </fieldset>
                        );
                      })}
                    </div>
                  </ActionForm>
                  {mres.length > 0 && (
                    <ActionForm action={publishResults} submit={t.admin.publish} variant="ghost">{hid({ match_id: m.id })}</ActionForm>
                  )}
                </div>
              ))}
            </article>
          );
        })}
      </section>

      <section className="card">
        <h3 className="mb-3">{t.admin.newMatch}</h3>
        <ActionForm action={createMatch} submit={t.common.create}>
          {hid({ tournament_id: x.id })}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="field">
              <label htmlFor="round">{t.admin.round}</label>
              <input id="round" name="round" type="number" min={1} defaultValue={1} required className="input" />
            </div>
            <div className="field">
              <label htmlFor="match_no">{t.admin.matchNo}</label>
              <input id="match_no" name="match_no" type="number" min={1} defaultValue={matches.length + 1} required className="input" />
            </div>
            <div className="field">
              <label htmlFor="map_name">{t.admin.map}</label>
              <input id="map_name" name="map_name" className="input" />
            </div>
            <div className="field">
              <label htmlFor="scheduled_at">{t.admin.schedule}</label>
              <input id="scheduled_at" name="scheduled_at" type="datetime-local" className="input" />
            </div>
            <div className="field">
              <label htmlFor="room_id">{t.admin.roomId}</label>
              <input id="room_id" name="room_id" className="input" />
            </div>
            <div className="field">
              <label htmlFor="room_password">{t.admin.roomPassword}</label>
              <input id="room_password" name="room_password" className="input" />
            </div>
          </div>
        </ActionForm>
      </section>
      </>)}
    </div>
  );
}

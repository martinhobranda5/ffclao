import Link from 'next/link';
import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { COUNTRY_CODES, countryName, getLang, type Params } from '@/lib/page';
import type { Registration, Team, Tournament } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead, StatusPill } from '@/components/ui';
import { respondInvitation, updateProfile } from './actions';

export const metadata: Metadata = { title: 'A minha conta' };

export default async function AccountPage({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const viewer = await requireViewer(lang, `/${lang}/account`);
  const supabase = await createClient();

  const [{ data: priv }, { data: inv }, { data: mem }] = await Promise.all([
    supabase.from('player_private').select('ff_id, email').eq('id', viewer.id).maybeSingle(),
    supabase.from('team_invitations').select('id, team_id, invited_by, created_at').eq('invited_player_id', viewer.id).eq('status', 'pending'),
    supabase.from('registration_members').select('registration_id').eq('player_id', viewer.id).eq('active', true),
  ]);

  const invitations = (inv ?? []) as { id: string; team_id: string; invited_by: string }[];
  const teamIds = invitations.map((i) => i.team_id);
  const { data: teamRows } = teamIds.length ? await supabase.from('teams').select('id, name, tag').in('id', teamIds) : { data: [] };
  const teams = new Map(((teamRows ?? []) as Pick<Team, 'id' | 'name' | 'tag'>[]).map((x) => [x.id, x]));

  const regIds = ((mem ?? []) as { registration_id: string }[]).map((m) => m.registration_id);
  const { data: regRows } = regIds.length ? await supabase.from('registrations').select('*').in('id', regIds) : { data: [] };
  const regs = (regRows ?? []) as Registration[];
  const tIds = [...new Set(regs.map((r) => r.tournament_id))];
  const { data: tRows } = tIds.length ? await supabase.from('tournaments').select('id, name, slug, mode').in('id', tIds) : { data: [] };
  const tournaments = new Map(((tRows ?? []) as Pick<Tournament, 'id' | 'name' | 'slug' | 'mode'>[]).map((x) => [x.id, x]));

  const p = viewer.profile;

  return (
    <div className="grid gap-10">
      <PageHead title={t.profile.title} label={viewer.email}>
        <Link href={`/${lang}/account/teams`} className="btn btn-ghost btn-sm">{t.nav.myTeams}</Link>
      </PageHead>

      <section className="grid gap-8 md:grid-cols-2">
        <div className="card">
          <ActionForm action={updateProfile} submit={t.common.save}>
            <input type="hidden" name="lang" value={lang} />
            <div className="field">
              <label htmlFor="nickname">{t.auth.nickname}</label>
              <input id="nickname" name="nickname" defaultValue={p?.nickname ?? ''} required pattern="[A-Za-z0-9_.\-]{3,20}" className="input" />
              <small>{t.auth.nicknameHelp}</small>
            </div>
            <div className="field">
              <label htmlFor="ff_id">{t.auth.ffId}</label>
              <input id="ff_id" name="ff_id" defaultValue={priv?.ff_id ?? ''} inputMode="numeric" pattern="[0-9]{6,15}" className="input" />
              <small>{t.profile.ffIdLocked}</small>
            </div>
            <div className="field">
              <label htmlFor="country">{t.auth.country}</label>
              <select id="country" name="country" defaultValue={p?.country ?? 'AO'} className="input">
                {COUNTRY_CODES.map((c) => <option key={c} value={c}>{countryName(c, lang)}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="locale">{t.profile.language}</label>
              <select id="locale" name="locale" defaultValue={p?.locale ?? lang} className="input">
                <option value="pt">Português</option>
                <option value="en">English</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="bio">{t.profile.bio}</label>
              <textarea id="bio" name="bio" defaultValue={p?.bio ?? ''} maxLength={280} className="input" />
            </div>
          </ActionForm>
        </div>

        <div className="grid content-start gap-8">
          <div>
            <h3 className="mb-3">{t.profile.invitations}</h3>
            {invitations.length === 0 ? (
              <Empty>{t.profile.noInvites}</Empty>
            ) : (
              <ul className="stack">
                {invitations.map((i) => (
                  <li key={i.id} className="card stack">
                    <p>
                      {t.profile.invitationFrom} <b>{teams.get(i.team_id)?.name ?? '—'}</b>{' '}
                      <span className="muted">[{teams.get(i.team_id)?.tag}]</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <ActionForm action={respondInvitation} submit={t.profile.accept} small inline>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="invitation_id" value={i.id} />
                        <input type="hidden" name="accept" value="yes" />
                      </ActionForm>
                      <ActionForm action={respondInvitation} submit={t.profile.decline} variant="ghost" small inline>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="invitation_id" value={i.id} />
                        <input type="hidden" name="accept" value="no" />
                      </ActionForm>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="mb-3">{t.profile.myRegistrations}</h3>
            {regs.length === 0 ? (
              <Empty>{t.profile.noRegistrations}</Empty>
            ) : (
              <ul className="stack">
                {regs.map((r) => {
                  const tour = tournaments.get(r.tournament_id);
                  return (
                    <li key={r.id} className="card flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Link href={`/${lang}/tournaments/${tour?.slug}`} className="font-semibold hover:text-violet-soft">{tour?.name}</Link>
                        <div className="muted text-sm">{tour ? t.modes[tour.mode] : ''}</div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <StatusPill status={r.status} label={t.rStatus[r.status]} />
                        {r.payment_status !== 'not_required' && <StatusPill status={r.payment_status} label={t.pStatus[r.payment_status]} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

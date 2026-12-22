import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { getLang, type Params } from '@/lib/page';
import { nicknames } from '@/lib/queries';
import type { Team, TeamMember } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead } from '@/components/ui';
import { disbandTeam, invitePlayer, leaveTeam, removeMember, revokeInvitation, transferCaptain, updateTeam } from '../actions';

export const metadata: Metadata = { title: 'Gerir equipa' };

export default async function ManageTeamPage({ params }: { params: Params<{ id: string }> }) {
  const lang = await getLang(params);
  const { id } = await params;
  const t = getDict(lang);
  const viewer = await requireViewer(lang, `/${lang}/account/teams/${id}`);
  const supabase = await createClient();

  const { data: team } = await supabase.from('teams').select('*').eq('id', id).maybeSingle();
  if (!team) notFound();
  const x = team as Team;

  const { data: mem } = await supabase.from('team_members').select('*').eq('team_id', id).order('joined_at');
  const members = (mem ?? []) as TeamMember[];
  const mine = members.find((m) => m.player_id === viewer.id);
  if (!mine) notFound();
  const isCaptain = mine.role === 'captain';

  const { data: invRows } = isCaptain
    ? await supabase.from('team_invitations').select('id, invited_player_id, created_at').eq('team_id', id).eq('status', 'pending')
    : { data: [] };
  const invites = (invRows ?? []) as { id: string; invited_player_id: string }[];
  const names = await nicknames(supabase, [...members.map((m) => m.player_id), ...invites.map((i) => i.invited_player_id)]);

  const hidden = (extra: Record<string, string>) => (
    <>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="team_id" value={id} />
      {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );

  return (
    <div className="grid gap-10">
      <PageHead title={x.name} label={`[${x.tag}] · ${isCaptain ? t.teams.captain : t.teams.player}`}>
        <Link href={`/${lang}/account/teams`} className="btn btn-ghost btn-sm">{t.common.back}</Link>
      </PageHead>

      <section className="grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="mb-3">{t.teams.roster} <span className="muted text-base">({members.length})</span></h3>
          <ul className="stack">
            {members.map((m) => (
              <li key={m.player_id} className="card flex flex-wrap items-center justify-between gap-3">
                <div>
                  <b>{names.get(m.player_id) ?? '—'}</b>{' '}
                  <span className={`pill ${m.role === 'captain' ? 'pill-violet' : ''}`}>{m.role === 'captain' ? t.teams.captain : t.teams.player}</span>
                </div>
                {isCaptain && m.player_id !== viewer.id && (
                  <div className="flex flex-wrap gap-2">
                    <ActionForm action={transferCaptain} submit={t.teams.makeCaptain} variant="ghost" small inline>
                      {hidden({ player_id: m.player_id })}
                    </ActionForm>
                    <ActionForm action={removeMember} submit={t.teams.removeMember} variant="danger" small inline>
                      {hidden({ player_id: m.player_id })}
                    </ActionForm>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>

        {isCaptain ? (
          <div className="grid content-start gap-8">
            <div className="card">
              <h3 className="mb-3">{t.teams.invite}</h3>
              <ActionForm action={invitePlayer} submit={t.teams.invite}>
                {hidden({})}
                <div className="field">
                  <label htmlFor="nickname">{t.auth.nickname}</label>
                  <input id="nickname" name="nickname" required className="input" />
                  <small>{t.teams.inviteHelp}</small>
                </div>
              </ActionForm>
            </div>

            <div>
              <h3 className="mb-3">{t.teams.pending}</h3>
              {invites.length === 0 ? (
                <Empty>{t.common.none}</Empty>
              ) : (
                <ul className="stack">
                  {invites.map((i) => (
                    <li key={i.id} className="card flex flex-wrap items-center justify-between gap-3">
                      <b>{names.get(i.invited_player_id) ?? '—'}</b>
                      <ActionForm action={revokeInvitation} submit={t.teams.revoke} variant="ghost" small inline>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="invitation_id" value={i.id} />
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <h3 className="mb-3">{t.teams.details}</h3>
              <ActionForm action={updateTeam} submit={t.common.save}>
                {hidden({})}
                <div className="field">
                  <label htmlFor="name">{t.teams.name}</label>
                  <input id="name" name="name" defaultValue={x.name} required minLength={3} maxLength={30} className="input" />
                </div>
                <div className="field">
                  <label htmlFor="tag">{t.teams.tag}</label>
                  <input id="tag" name="tag" defaultValue={x.tag} required pattern="[A-Za-z0-9]{2,5}" className="input" />
                </div>
                <div className="field">
                  <label htmlFor="logo_file">{t.site.uploadImage}</label>
                  <input id="logo_file" name="logo_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="input" />
                  {x.logo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={x.logo_url} alt="" width={64} height={64} className="mt-2 size-16 rounded-lg border border-line object-cover" />
                  )}
                </div>
                <input type="hidden" name="logo_url" value={x.logo_url ?? ''} />
              </ActionForm>
            </div>

            <div className="card">
              <p className="muted mb-3 text-sm">{t.teams.disbandHelp}</p>
              <ActionForm action={disbandTeam} submit={t.teams.disband} variant="danger" small>
                {hidden({})}
              </ActionForm>
            </div>
          </div>
        ) : (
          <div className="card h-fit">
            <ActionForm action={leaveTeam} submit={t.teams.leave} variant="danger">
              {hidden({})}
            </ActionForm>
          </div>
        )}
      </section>
    </div>
  );
}

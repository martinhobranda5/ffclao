import Link from 'next/link';
import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { COUNTRY_CODES, countryName, getLang, type Params } from '@/lib/page';
import type { Team, TeamMember } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead } from '@/components/ui';
import { createTeam } from './actions';

export const metadata: Metadata = { title: 'As minhas equipas' };

export default async function MyTeamsPage({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const viewer = await requireViewer(lang, `/${lang}/account/teams`);
  const supabase = await createClient();

  const { data: mem } = await supabase.from('team_members').select('team_id, role').eq('player_id', viewer.id);
  const memberships = (mem ?? []) as Pick<TeamMember, 'team_id' | 'role'>[];
  const ids = memberships.map((m) => m.team_id);
  const { data: rows } = ids.length ? await supabase.from('teams').select('*').in('id', ids) : { data: [] };
  const teams = (rows ?? []) as Team[];
  const roleOf = new Map(memberships.map((m) => [m.team_id, m.role]));

  return (
    <div className="grid gap-10">
      <PageHead title={t.teams.myTeams} />
      <section className="grid gap-8 md:grid-cols-[1.2fr_0.8fr]">
        <div>
          {teams.length === 0 ? (
            <Empty>{t.teams.noTeams}</Empty>
          ) : (
            <ul className="grid-cards">
              {teams.map((x) => (
                <li key={x.id} className="card stack">
                  <div className="flex items-center gap-3">
                    <span className="avatar">{x.tag.slice(0, 3).toUpperCase()}</span>
                    <div className="min-w-0">
                      <h3 className="truncate">{x.name}</h3>
                      <span className="pill pill-violet">{roleOf.get(x.id) === 'captain' ? t.teams.captain : t.teams.player}</span>
                    </div>
                  </div>
                  <Link href={`/${lang}/account/teams/${x.id}`} className="btn btn-ghost btn-sm w-fit">{t.teams.manage}</Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <h3 className="mb-3">{t.teams.create}</h3>
          <ActionForm action={createTeam} submit={t.teams.create}>
            <input type="hidden" name="lang" value={lang} />
            <div className="field">
              <label htmlFor="name">{t.teams.name}</label>
              <input id="name" name="name" required minLength={3} maxLength={30} className="input" />
            </div>
            <div className="field">
              <label htmlFor="tag">{t.teams.tag}</label>
              <input id="tag" name="tag" required minLength={2} maxLength={5} pattern="[A-Za-z0-9]{2,5}" className="input" />
            </div>
            <div className="field">
              <label htmlFor="country">{t.auth.country}</label>
              <select id="country" name="country" defaultValue="AO" className="input">
                {COUNTRY_CODES.map((c) => <option key={c} value={c}>{countryName(c, lang)}</option>)}
              </select>
            </div>
          </ActionForm>
        </div>
      </section>
    </div>
  );
}

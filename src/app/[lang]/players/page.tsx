import type { Metadata } from 'next';
import Link from 'next/link';
import { createPublicClient } from '@/lib/supabase/public';
import { getDict } from '@/lib/i18n';
import { countryName, first, getLang, type Params, type SearchParams } from '@/lib/page';
import type { Profile, Team, TeamMember } from '@/lib/types';
import { Empty, PageHead } from '@/components/ui';

export const metadata: Metadata = { title: 'Jogadores' };

export default async function PlayersPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const lang = await getLang(params);
  const sp = await searchParams;
  const t = getDict(lang);
  const supabase = createPublicClient();
  const q = (first(sp.q) ?? '').trim().replace(/[%,()]/g, '').slice(0, 20);

  let query = supabase.from('profiles').select('id, nickname, country, bio').order('nickname').limit(60);
  if (q) query = query.ilike('nickname', `%${q}%`);
  const { data } = await query;
  const players = (data ?? []) as Pick<Profile, 'id' | 'nickname' | 'country' | 'bio'>[];

  const teamOf = new Map<string, Pick<Team, 'id' | 'name'>>();
  if (players.length) {
    const { data: mem } = await supabase.from('team_members').select('team_id, player_id').in('player_id', players.map((p) => p.id));
    const members = (mem ?? []) as Pick<TeamMember, 'team_id' | 'player_id'>[];
    const ids = [...new Set(members.map((m) => m.team_id))];
    const { data: ts } = ids.length ? await supabase.from('teams').select('id, name').in('id', ids) : { data: [] };
    const teams = new Map(((ts ?? []) as Pick<Team, 'id' | 'name'>[]).map((x) => [x.id, x]));
    for (const m of members) if (!teamOf.has(m.player_id) && teams.has(m.team_id)) teamOf.set(m.player_id, teams.get(m.team_id)!);
  }

  return (
    <div className="grid gap-6">
      <PageHead label={t.nav.players} title={t.players.title} lead={t.players.lead} />
      <form method="get" className="flex max-w-md gap-2" role="search">
        <label htmlFor="q" className="sr-only">{t.auth.nickname}</label>
        <input id="q" name="q" defaultValue={q} placeholder={t.auth.nickname} className="input" />
        <button type="submit" className="btn btn-ghost">{t.common.filter}</button>
      </form>
      {players.length === 0 ? (
        <Empty>{t.players.empty}</Empty>
      ) : (
        <ul className="grid-cards">
          {players.map((p) => {
            const team = teamOf.get(p.id);
            return (
              <li key={p.id} className="card flex items-center gap-3">
                <span className="avatar">{p.nickname.slice(0, 2).toUpperCase()}</span>
                <div className="min-w-0">
                  <h3 className="truncate">{p.nickname}</h3>
                  <div className="muted truncate text-sm">
                    {team ? <Link href={`/${lang}/teams/${team.id}`} className="hover:text-fg">{team.name}</Link> : t.players.noTeam} · {countryName(p.country, lang)}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

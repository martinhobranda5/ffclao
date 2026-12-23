import Link from 'next/link';
import type { Metadata } from 'next';
import { createPublicClient } from '@/lib/supabase/public';
import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import type { Team } from '@/lib/types';
import { Empty, PageHead } from '@/components/ui';

export const metadata: Metadata = { title: 'Equipas' };

export default async function TeamsPage({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const supabase = createPublicClient();

  const { data } = await supabase.from('teams').select('*').order('name').limit(200);
  const teams = (data ?? []) as Team[];
  const counts = new Map<string, number>();
  if (teams.length) {
    const { data: mem } = await supabase.from('team_members').select('team_id').in('team_id', teams.map((x) => x.id));
    for (const m of (mem ?? []) as { team_id: string }[]) counts.set(m.team_id, (counts.get(m.team_id) ?? 0) + 1);
  }

  return (
    <div className="grid gap-6">
      <PageHead label={t.nav.teams} title={t.teams.title} lead={t.teams.lead}>
        <Link href={`/${lang}/account/teams`} className="btn btn-sm">{t.teams.create}</Link>
      </PageHead>
      {teams.length === 0 ? (
        <Empty>{t.teams.empty}</Empty>
      ) : (
        <ul className="grid-cards">
          {teams.map((x) => (
            <li key={x.id} className="card flex items-center gap-3">
              <span className="avatar">{x.tag.slice(0, 3).toUpperCase()}</span>
              <div className="min-w-0">
                <h3 className="truncate"><Link href={`/${lang}/teams/${x.id}`} className="hover:text-violet-soft">{x.name}</Link></h3>
                <span className="muted text-sm">{counts.get(x.id) ?? 0} {t.teams.members}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

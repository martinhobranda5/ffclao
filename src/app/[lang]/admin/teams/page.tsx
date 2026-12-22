import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { getLang, type Params } from '@/lib/page';
import type { Team } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead } from '@/components/ui';
import { adminDeleteTeam, recomputeAll } from '../actions';

export default async function AdminTeams({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const viewer = await getViewer();
  const supabase = await createClient();
  const { data } = await supabase.from('teams').select('*').order('created_at', { ascending: false }).limit(200);
  const teams = (data ?? []) as Team[];
  const hid = (extra: Record<string, string>) => (
    <>
      <input type="hidden" name="lang" value={lang} />
      {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );
  return (
    <div className="grid gap-6">
      <PageHead title={t.site.adminTeams}>
        {viewer?.isAdmin && (
          <ActionForm action={recomputeAll} submit={t.site.recompute} variant="ghost" small inline>{hid({})}</ActionForm>
        )}
      </PageHead>
      {teams.length === 0 ? <Empty>{t.teams.empty}</Empty> : (
        <ul className="stack">
          {teams.map((x) => (
            <li key={x.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div><b>{x.name}</b> <span className="muted text-sm">[{x.tag}] · {x.country}</span></div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/${lang}/teams/${x.id}`} className="btn btn-ghost btn-sm">{t.admin.details}</Link>
                {viewer?.isAdmin && <ActionForm action={adminDeleteTeam} submit={t.site.deleteTeam} variant="danger" small inline>{hid({ team_id: x.id })}</ActionForm>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

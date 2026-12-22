import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getViewer, requireViewer } from '@/lib/auth';
import { getLang, first, type Params, type SearchParams } from '@/lib/page';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead } from '@/components/ui';
import { setUserRole } from '../actions';

export default async function AdminUsers({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const sp = await searchParams;
  const q = (first(sp.q) ?? '').trim().replace(/[%,()]/g, '');
  const viewer = (await getViewer()) ?? (await requireViewer(lang, `/${lang}/admin/users`));
  const supabase = await createClient();

  let query = supabase.from('profiles').select('id, nickname, country, created_at').order('created_at', { ascending: false }).limit(50);
  if (q) query = query.ilike('nickname', `%${q}%`);
  const { data } = await query;
  const users = (data ?? []) as { id: string; nickname: string; country: string }[];
  const { data: roleRows } = await supabase.from('user_roles').select('user_id, role');
  const roles = new Map(((roleRows ?? []) as { user_id: string; role: string }[]).map((r) => [r.user_id, r.role]));

  return (
    <div className="grid gap-6">
      <PageHead title={t.site.users} />
      <form className="flex flex-wrap items-end gap-3" role="search">
        <div className="field">
          <label htmlFor="q">{t.site.search}</label>
          <input id="q" name="q" defaultValue={q} className="input" />
        </div>
        <button className="btn btn-ghost" type="submit">{t.common.filter}</button>
      </form>
      {!viewer.isAdmin && <p className="muted text-sm">{t.errors.forbidden}</p>}
      {users.length === 0 ? <Empty>{t.common.none}</Empty> : (
        <ul className="stack">
          {users.map((u) => {
            const role = roles.get(u.id) ?? 'none';
            return (
              <li key={u.id} className="card flex flex-wrap items-center justify-between gap-3">
                <div><b>{u.nickname}</b> <span className="muted text-sm">{u.country}</span></div>
                {viewer.isAdmin && u.id !== viewer.id ? (
                  <ActionForm action={setUserRole} submit={t.common.save} variant="ghost" small inline>
                    <input type="hidden" name="lang" value={lang} />
                    <input type="hidden" name="user_id" value={u.id} />
                    <div className="field">
                      <label htmlFor={`role-${u.id}`} className="sr-only">{t.site.role}</label>
                      <select id={`role-${u.id}`} name="role" defaultValue={role} className="input">
                        <option value="none">{t.site.roleNone}</option>
                        <option value="organizer">{t.site.roleOrganizer}</option>
                        <option value="admin">{t.site.roleAdmin}</option>
                      </select>
                    </div>
                  </ActionForm>
                ) : (
                  <span className="pill pill-violet">{role === 'admin' ? t.site.roleAdmin : role === 'organizer' ? t.site.roleOrganizer : t.site.roleNone}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { first, getLang, type Params, type SearchParams } from '@/lib/page';
import { entrantNames, fmtDate, kz, nicknames } from '@/lib/queries';
import type { Payment, Registration, RegistrationMember, Tournament } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead, StatusPill } from '@/components/ui';
import { reviewRegistration, waivePayment } from '../actions';

const FILTERS = ['pending', 'waitlist', 'approved', 'rejected', 'withdrawn'] as const;

export default async function AdminRegistrations({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const lang = await getLang(params);
  const sp = await searchParams;
  const t = getDict(lang);
  const viewer = await getViewer();
  const status = (FILTERS as readonly string[]).includes(first(sp.status) ?? '') ? first(sp.status)! : 'pending';
  const supabase = await createClient();

  const { data } = await supabase.from('registrations').select('*').eq('status', status).order('created_at').limit(100);
  const regs = (data ?? []) as Registration[];
  const ids = regs.map((r) => r.id);

  const [{ data: tRows }, { data: mRows }, { data: pRows }] = await Promise.all([
    regs.length ? supabase.from('tournaments').select('*').in('id', [...new Set(regs.map((r) => r.tournament_id))]) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from('registration_members').select('*').in('registration_id', ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from('payments').select('*').in('registration_id', ids) : Promise.resolve({ data: [] }),
  ]);
  const tournaments = new Map(((tRows ?? []) as Tournament[]).map((x) => [x.id, x]));
  const members = (mRows ?? []) as RegistrationMember[];
  const payments = (pRows ?? []) as Payment[];
  const names = await entrantNames(supabase, regs);
  const nick = await nicknames(supabase, members.map((m) => m.player_id));
  const { data: privRows } = members.length
    ? await supabase.from('player_private').select('id, ff_id').in('id', [...new Set(members.map((m) => m.player_id))])
    : { data: [] };
  const ffIds = new Map(((privRows ?? []) as { id: string; ff_id: string | null }[]).map((p) => [p.id, p.ff_id]));

  const hidden = (id: string, decision: string) => (
    <>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="registration_id" value={id} />
      <input type="hidden" name="decision" value={decision} />
    </>
  );

  return (
    <div className="grid gap-6">
      <PageHead title={t.admin.registrations} />
      <nav className="tabs" aria-label={t.admin.filterStatus}>
        {FILTERS.map((s) => (
          <Link key={s} href={`/${lang}/admin/registrations?status=${s}`} className="tab" aria-current={status === s}>{t.rStatus[s]}</Link>
        ))}
      </nav>

      {regs.length === 0 ? (
        <Empty>{t.admin.nothing}</Empty>
      ) : (
        <ul className="stack">
          {regs.map((r) => {
            const tour = tournaments.get(r.tournament_id);
            const entrant = (r.team_id ? names.teams.get(r.team_id)?.name : r.player_id ? names.players.get(r.player_id)?.nickname : null) ?? '—';
            const roster = members.filter((m) => m.registration_id === r.id);
            const pays = payments.filter((p) => p.registration_id === r.id);
            const unpaid = !['not_required', 'confirmed', 'waived'].includes(r.payment_status);
            return (
              <li key={r.id} className="card grid gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="label">{tour?.name} · {tour ? t.modes[tour.mode] : ''}</div>
                    <h3 className="text-xl">{entrant}</h3>
                    <div className="muted text-sm">{fmtDate(r.created_at, lang)}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <StatusPill status={r.status} label={t.rStatus[r.status]} />
                    <StatusPill status={r.payment_status} label={t.pStatus[r.payment_status]} />
                  </div>
                </div>

                <div>
                  <div className="field-label mb-1 font-label text-xs font-bold uppercase tracking-widest text-muted">{t.admin.roster}</div>
                  <ul className="flex flex-wrap gap-2">
                    {roster.map((m) => (
                      <li key={m.player_id} className="pill">
                        {nick.get(m.player_id) ?? '—'} · <span className="num">{ffIds.get(m.player_id) ?? '—'}</span>{m.is_captain ? ' ★' : ''}
                      </li>
                    ))}
                  </ul>
                </div>

                {pays.length > 0 && (
                  <ul className="muted grid gap-1 text-sm">
                    {pays.map((p) => (
                      <li key={p.id}>
                        <span className="num">{kz(p.amount_kz)}</span> · {t.methods[p.method] ?? p.method}
                        {p.reference ? ` · ${p.reference}` : ''} · {t.payRec[p.status]}
                        {p.proof_url && <> · <a href={p.proof_url} target="_blank" rel="noopener noreferrer" className="text-violet-soft hover:underline">{t.admin.proof}</a></>}
                      </li>
                    ))}
                  </ul>
                )}

                {r.review_note && <p className="muted text-sm">{r.review_note}</p>}

                {['pending', 'waitlist', 'approved'].includes(r.status) && (
                  <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
                    {['pending', 'waitlist'].includes(r.status) && (
                      <ActionForm action={reviewRegistration} submit={t.admin.approve} small inline>
                        {hidden(r.id, 'approve')}
                      </ActionForm>
                    )}
                    {r.status === 'pending' && (
                      <ActionForm action={reviewRegistration} submit={t.admin.waitlist} variant="ghost" small inline>
                        {hidden(r.id, 'waitlist')}
                      </ActionForm>
                    )}
                    <ActionForm action={reviewRegistration} submit={t.admin.reject} variant="danger" small inline>
                      {hidden(r.id, 'reject')}
                      <div className="field">
                        <label htmlFor={`note-${r.id}`} className="sr-only">{t.admin.note}</label>
                        <input id={`note-${r.id}`} name="note" placeholder={t.admin.note} className="input" />
                      </div>
                    </ActionForm>
                    {viewer?.isAdmin && unpaid && (
                      <ActionForm action={waivePayment} submit={`${t.pStatus.waived}`} variant="ghost" small inline>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="registration_id" value={r.id} />
                      </ActionForm>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

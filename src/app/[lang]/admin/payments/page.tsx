import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { first, getLang, type Params, type SearchParams } from '@/lib/page';
import { entrantNames, fmtDate, kz, nicknames } from '@/lib/queries';
import type { Payment, Registration, Tournament } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead, StatusPill } from '@/components/ui';
import { reviewPayment } from '../actions';

const FILTERS = ['pending', 'confirmed', 'rejected', 'refunded'] as const;

export default async function AdminPayments({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const lang = await getLang(params);
  const sp = await searchParams;
  const t = getDict(lang);
  const status = (FILTERS as readonly string[]).includes(first(sp.status) ?? '') ? first(sp.status)! : 'pending';
  const supabase = await createClient();

  const { data } = await supabase.from('payments').select('*').eq('status', status).order('created_at').limit(100);
  const payments = (data ?? []) as (Payment & { submitted_by: string })[];

  const { data: rRows } = payments.length
    ? await supabase.from('registrations').select('*').in('id', [...new Set(payments.map((p) => p.registration_id))])
    : { data: [] };
  const regs = new Map(((rRows ?? []) as Registration[]).map((r) => [r.id, r]));
  const { data: tRows } = regs.size
    ? await supabase.from('tournaments').select('*').in('id', [...new Set([...regs.values()].map((r) => r.tournament_id))])
    : { data: [] };
  const tournaments = new Map(((tRows ?? []) as Tournament[]).map((x) => [x.id, x]));
  const names = await entrantNames(supabase, [...regs.values()]);
  const nick = await nicknames(supabase, payments.map((p) => p.submitted_by));

  const hidden = (id: string, decision: string) => (
    <>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="payment_id" value={id} />
      <input type="hidden" name="decision" value={decision} />
    </>
  );

  return (
    <div className="grid gap-6">
      <PageHead title={t.admin.payments} />
      <nav className="tabs" aria-label={t.admin.filterStatus}>
        {FILTERS.map((s) => (
          <Link key={s} href={`/${lang}/admin/payments?status=${s}`} className="tab" aria-current={status === s}>{t.payRec[s]}</Link>
        ))}
      </nav>

      {payments.length === 0 ? (
        <Empty>{t.admin.nothing}</Empty>
      ) : (
        <ul className="stack">
          {payments.map((p) => {
            const reg = regs.get(p.registration_id);
            const tour = reg ? tournaments.get(reg.tournament_id) : undefined;
            const entrant = reg ? (reg.team_id ? names.teams.get(reg.team_id)?.name : reg.player_id ? names.players.get(reg.player_id)?.nickname : null) ?? '—' : '—';
            return (
              <li key={p.id} className="card grid gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="label">{tour?.name} · {tour ? t.modes[tour.mode] : ''}</div>
                    <h3 className="text-xl">{entrant}</h3>
                    <div className="muted text-sm">{nick.get(p.submitted_by)} · {fmtDate(p.created_at, lang)}</div>
                  </div>
                  <StatusPill status={p.status} label={t.payRec[p.status]} />
                </div>
                <dl className="grid gap-1 text-[0.95rem]">
                  <div>{t.tournaments.amount}: <b className="num">{kz(p.amount_kz)}</b>{tour && tour.entry_fee_kz !== p.amount_kz ? <span className="muted"> ({t.tournaments.fee}: {kz(tour.entry_fee_kz)})</span> : null}</div>
                  <div>{t.tournaments.method}: <b>{t.methods[p.method] ?? p.method}</b></div>
                  {p.reference && <div>{t.admin.reference}: <b className="num">{p.reference}</b></div>}
                  {p.proof_url && <div><a href={p.proof_url} target="_blank" rel="noopener noreferrer" className="text-violet-soft hover:underline">{t.admin.proof}</a></div>}
                  {p.note && <div className="muted">{p.note}</div>}
                </dl>

                {p.status === 'pending' && (
                  <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
                    <ActionForm action={reviewPayment} submit={t.admin.confirm} small inline>{hidden(p.id, 'confirm')}</ActionForm>
                    <ActionForm action={reviewPayment} submit={t.admin.reject} variant="danger" small inline>
                      {hidden(p.id, 'reject')}
                      <div className="field">
                        <label htmlFor={`pn-${p.id}`} className="sr-only">{t.admin.note}</label>
                        <input id={`pn-${p.id}`} name="note" placeholder={t.admin.note} className="input" />
                      </div>
                    </ActionForm>
                  </div>
                )}
                {p.status === 'confirmed' && (
                  <div className="border-t border-line pt-4">
                    <ActionForm action={reviewPayment} submit={t.admin.refund} variant="ghost" small inline>
                      {hidden(p.id, 'refund')}
                      <div className="field">
                        <label htmlFor={`rn-${p.id}`} className="sr-only">{t.admin.note}</label>
                        <input id={`rn-${p.id}`} name="note" placeholder={t.admin.note} className="input" />
                      </div>
                    </ActionForm>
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

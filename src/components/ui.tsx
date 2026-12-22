import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Dict } from '@/lib/dictionaries/pt';
import type { Tournament } from '@/lib/types';
import { fmtDate, kz } from '@/lib/queries';

export function PageHead({ label, title, lead, children }: { label?: string; title: string; lead?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {label && <span className="label">{label}</span>}
        <h2 className={label ? 'mt-1' : ''}>{title}</h2>
        {lead && <p className="muted mt-2 max-w-[56ch]">{lead}</p>}
      </div>
      {children}
    </div>
  );
}

const TONE: Record<string, string> = {
  draft: '', registration_open: 'pill-violet', registration_closed: 'pill-warn', ongoing: 'pill-ok', finished: '', cancelled: 'pill-bad',
  pending: 'pill-warn', approved: 'pill-ok', rejected: 'pill-bad', waitlist: 'pill-violet', withdrawn: '',
  not_required: '', unpaid: 'pill-warn', proof_submitted: 'pill-violet', confirmed: 'pill-ok', refunded: 'pill-warn', waived: 'pill-violet',
};

export function StatusPill({ status, label }: { status: string; label: string }) {
  return <span className={`pill ${TONE[status] ?? ''}`}>{label}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="notice">{children}</div>;
}

export function TournamentCard({ tournament: x, lang, t, entrants }: { tournament: Tournament; lang: string; t: Dict; entrants?: number }) {
  return (
    <article className="card stack content-start">
      <div className="flex items-center justify-between gap-2">
        <StatusPill status={x.status} label={t.tStatus[x.status]} />
        <span className="label">{t.modes[x.mode]} · {t.regions[x.region]}</span>
      </div>
      <h3 className="text-2xl">
        <Link href={`/${lang}/tournaments/${x.slug}`} className="hover:text-violet-soft">{x.name}</Link>
      </h3>
      <dl className="muted flex flex-wrap gap-x-5 gap-y-1 text-[0.95rem]">
        <div>{t.tournaments.starts} <b className="num text-fg">{fmtDate(x.starts_at, lang)}</b></div>
        <div>{t.tournaments.slots} <b className="num text-fg">{x.max_entries ?? '∞'}{entrants !== undefined ? ` (${entrants})` : ''}</b></div>
        <div>{t.tournaments.fee} <b className="text-fg">{x.entry_fee_kz ? kz(x.entry_fee_kz) : t.common.free}</b></div>
        {x.prize_pool_kz > 0 && <div>{t.tournaments.prize} <b className="text-fg">{kz(x.prize_pool_kz)}</b></div>}
      </dl>
      <div>
        <Link href={`/${lang}/tournaments/${x.slug}`} className="btn btn-ghost btn-sm">
          {x.status === 'registration_open' ? t.tournaments.register : t.admin.details}
        </Link>
      </div>
    </article>
  );
}

import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import { PageHead } from '@/components/ui';

export default async function AdminHome({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const supabase = await createClient();

  const [regs, pays, open] = await Promise.all([
    supabase.from('registrations').select('id', { count: 'exact', head: true }).in('status', ['pending', 'waitlist']),
    supabase.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('tournaments').select('id', { count: 'exact', head: true }).in('status', ['registration_open', 'ongoing']),
  ]);

  const cards = [
    { href: `/${lang}/admin/registrations`, title: t.admin.pendingRegs, n: regs.count ?? 0 },
    { href: `/${lang}/admin/payments`, title: t.admin.pendingPays, n: pays.count ?? 0 },
    { href: `/${lang}/admin/tournaments`, title: t.admin.tournaments, n: open.count ?? 0 },
  ];

  return (
    <div className="grid gap-6">
      <PageHead title={t.admin.title} />
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="card transition-colors hover:border-violet-soft hover:bg-surface2">
            <div className="label">{c.title}</div>
            <div className="num mt-1 font-display text-4xl font-extrabold italic">{c.n}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}

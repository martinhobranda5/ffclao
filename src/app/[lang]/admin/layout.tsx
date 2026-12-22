import Link from 'next/link';
import type { ReactNode } from 'react';
import { getDict } from '@/lib/i18n';
import { requireStaff } from '@/lib/auth';
import { getLang, type Params } from '@/lib/page';

export const metadata = { title: 'Administração', robots: { index: false, follow: false } };

export default async function AdminLayout({ children, params }: { children: ReactNode; params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  await requireStaff(lang, `/${lang}/admin`);
  const links = [
    { href: `/${lang}/admin`, label: t.admin.overview },
    { href: `/${lang}/admin/registrations`, label: t.admin.registrations },
    { href: `/${lang}/admin/payments`, label: t.admin.payments },
    { href: `/${lang}/admin/tournaments`, label: t.admin.tournaments },
    { href: `/${lang}/admin/teams`, label: t.site.adminTeams },
    { href: `/${lang}/admin/content`, label: t.site.content },
    { href: `/${lang}/admin/users`, label: t.site.users },
  ];
  return (
    <div className="grid gap-8">
      <nav className="tabs" aria-label={t.admin.title}>
        {links.map((l) => <Link key={l.href} href={l.href} className="tab">{l.label}</Link>)}
      </nav>
      {children}
    </div>
  );
}

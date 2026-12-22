import Link from 'next/link';
import '../globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getDict, isLang } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { Barlow, Barlow_Condensed, Exo_2 } from 'next/font/google';
import Header from '@/components/Header';

const display = Exo_2({ subsets: ['latin'], weight: ['700', '800'], style: ['italic'], variable: '--f-display', display: 'swap' });
const label = Barlow_Condensed({ subsets: ['latin'], weight: ['600', '700'], variable: '--f-label', display: 'swap' });
const body = Barlow({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--f-body', display: 'swap' });

// Todas as páginas dependem da sessão e da base de dados: nunca são pré-geradas.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const description = lang === 'en'
    ? 'Free Fire Competitive League AO: tournaments, teams and rankings for Free Fire in Angola.'
    : 'Free Fire Competitive League AO: campeonatos, equipas e rankings de Free Fire em Angola.';
  return {
    title: { default: 'FFCLAO', template: '%s · FFCLAO' },
    description,
    alternates: { languages: { pt: '/pt', en: '/en' } },
  };
}

export default async function LangLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = getDict(lang);
  const viewer = await getViewer();

  return (
    <html lang={lang} className={`${display.variable} ${label.variable} ${body.variable}`}>
      <body className="flex min-h-screen flex-col">
        <Header lang={lang} t={t} viewer={viewer} />
        <main className="wrap flex-1 py-8 md:py-10">{children}</main>
        <footer className="border-t border-line py-8">
          <div className="wrap grid gap-3">
            <p className="font-display text-lg font-extrabold italic">FFCL<span className="text-violet">AO</span> <span className="muted text-sm not-italic font-normal">Free Fire Competitive League AO</span></p>
            <p className="muted max-w-[70ch] text-sm">{t.footer.legal}</p>
            <p className="muted flex flex-wrap gap-x-4 text-sm">
              <span>© 2026 FFCLAO</span>
              <Link href={`/${lang}/rules`} className="hover:text-fg">{t.footer.rules}</Link>
              <Link href={`/${lang}/privacy`} className="hover:text-fg">{t.footer.privacy}</Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}

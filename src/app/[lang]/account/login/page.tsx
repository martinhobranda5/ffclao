import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getDict } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { first, getLang, type Params, type SearchParams } from '@/lib/page';
import ActionForm from '@/components/ActionForm';
import { login } from '../actions';

export const metadata: Metadata = { title: 'Login' };

export default async function LoginPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const lang = await getLang(params);
  const sp = await searchParams;
  const t = getDict(lang);
  if (await getViewer()) redirect(`/${lang}/account`);

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="card stack">
        <h2>{t.auth.loginTitle}</h2>
        {first(sp.error) === 'link' && <p role="alert" className="feedback-bad text-sm">{t.auth.invalidLink}</p>}
        <ActionForm action={login} submit={t.auth.signIn}>
          <input type="hidden" name="lang" value={lang} />
          <input type="hidden" name="next" value={first(sp.next) ?? ''} />
          <div className="field">
            <label htmlFor="email">{t.auth.email}</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="input" />
          </div>
          <div className="field">
            <label htmlFor="password">{t.auth.password}</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
          </div>
        </ActionForm>
        <div className="muted flex flex-wrap justify-between gap-2 text-sm">
          <Link href={`/${lang}/account/forgot`} className="hover:text-fg">{t.auth.forgot}</Link>
          <span>
            {t.auth.noAccount}{' '}
            <Link href={`/${lang}/account/register`} className="text-violet-soft hover:underline">{t.nav.register}</Link>
          </span>
        </div>
      </div>
    </div>
  );
}

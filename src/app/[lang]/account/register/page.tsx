import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getDict } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { COUNTRY_CODES, countryName, getLang, type Params } from '@/lib/page';
import ActionForm from '@/components/ActionForm';
import { register } from '../actions';

export const metadata: Metadata = { title: 'Registo' };

export default async function RegisterPage({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  if (await getViewer()) redirect(`/${lang}/account`);

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="card stack">
        <h2>{t.auth.registerTitle}</h2>
        <ActionForm action={register} submit={t.auth.signUp}>
          <input type="hidden" name="lang" value={lang} />
          <div className="field">
            <label htmlFor="nickname">{t.auth.nickname}</label>
            <input id="nickname" name="nickname" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_.\-]{3,20}" autoComplete="nickname" className="input" />
            <small>{t.auth.nicknameHelp}</small>
          </div>
          <div className="field">
            <label htmlFor="ff_id">{t.auth.ffId}</label>
            <input id="ff_id" name="ff_id" required inputMode="numeric" pattern="[0-9]{6,15}" className="input" />
            <small>{t.auth.ffIdHelp}</small>
          </div>
          <div className="field">
            <label htmlFor="country">{t.auth.country}</label>
            <select id="country" name="country" defaultValue="AO" className="input">
              {COUNTRY_CODES.map((c) => <option key={c} value={c}>{countryName(c, lang)}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="email">{t.auth.email}</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="input" />
          </div>
          <div className="field">
            <label htmlFor="password">{t.auth.password}</label>
            <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} className="input" />
            <small>{t.auth.passwordHelp}</small>
          </div>
        </ActionForm>
        <p className="muted text-sm">
          {t.auth.haveAccount}{' '}
          <Link href={`/${lang}/account/login`} className="text-violet-soft hover:underline">{t.nav.login}</Link>
        </p>
      </div>
    </div>
  );
}

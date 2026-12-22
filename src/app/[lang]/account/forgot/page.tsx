import type { Metadata } from 'next';
import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import ActionForm from '@/components/ActionForm';
import { forgotPassword } from '../actions';

export const metadata: Metadata = { title: 'Recuperar palavra-passe' };

export default async function ForgotPage({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="card stack">
        <h2>{t.auth.forgotTitle}</h2>
        <ActionForm action={forgotPassword} submit={t.auth.sendLink}>
          <input type="hidden" name="lang" value={lang} />
          <div className="field">
            <label htmlFor="email">{t.auth.email}</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="input" />
          </div>
        </ActionForm>
      </div>
    </div>
  );
}

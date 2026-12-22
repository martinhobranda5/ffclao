import type { Metadata } from 'next';
import { getDict } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { getLang, type Params } from '@/lib/page';
import ActionForm from '@/components/ActionForm';
import { resetPassword } from '../actions';

export const metadata: Metadata = { title: 'Nova palavra-passe' };

// Chega aqui pela ligação do email: o callback já criou a sessão.
export default async function ResetPage({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  await requireViewer(lang, `/${lang}/account/reset`);
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="card stack">
        <h2>{t.auth.resetTitle}</h2>
        <ActionForm action={resetPassword} submit={t.auth.updatePassword}>
          <input type="hidden" name="lang" value={lang} />
          <div className="field">
            <label htmlFor="password">{t.auth.newPassword}</label>
            <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} className="input" />
            <small>{t.auth.passwordHelp}</small>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}

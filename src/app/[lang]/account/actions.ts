'use server';

import { redirect } from 'next/navigation';
import { revalidatePath, revalidateTag } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { errorText, getDict } from '@/lib/i18n';
import { str, optStr, siteOrigin, type FormState } from '@/lib/action-state';
import { langOf, rpcState } from '@/lib/rpc';

const EMAIL = /^\S+@\S+\.\S+$/;
// Aceita qualquer carácter Unicode (letras estilizadas, símbolos, emojis, espaços invisíveis), sem caracteres de controlo.
const NICK = /^[^\p{Cc}\p{Cs}]{1,30}$/u;
const FFID = /^[0-9]{6,15}$/;

function safeNext(next: string, fallback: string) {
  return next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : fallback;
}

export async function register(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const email = str(fd, 'email').toLowerCase();
  const password = String(fd.get('password') ?? '');
  const nickname = String(fd.get('nickname') ?? '');
  const ffId = str(fd, 'ff_id');
  const country = (str(fd, 'country') || 'AO').toUpperCase();

  if (!EMAIL.test(email)) return { error: t.errors.invalid_email };
  if (!NICK.test(nickname)) return { error: t.errors.invalid_nickname };
  if (!FFID.test(ffId)) return { error: t.errors.invalid_ff_id };
  if (password.length < 8) return { error: t.errors.weak_password };

  const supabase = await createClient();
  const { data: avail } = await supabase.rpc('check_signup_available', { p_nickname: nickname, p_ff_id: ffId });
  if (avail?.nickname_taken) return { error: t.errors.nickname_taken };
  if (avail?.ff_id_taken) return { error: t.errors.ff_id_taken };

  const origin = await siteOrigin();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { nickname, ff_id: ffId, country, locale: lang },
      emailRedirectTo: `${origin}/auth/callback?next=/${lang}/account`,
    },
  });
  if (error) return { error: errorText(t, error.message) };
  if (data.session) {
    revalidatePath(`/${lang}`, 'layout');
    revalidateTag('public');
    redirect(`/${lang}/account`);
  }
  return { ok: t.auth.checkEmail };
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: str(fd, 'email').toLowerCase(),
    password: String(fd.get('password') ?? ''),
  });
  if (error) return { error: errorText(t, error.message) };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  redirect(safeNext(str(fd, 'next'), `/${lang}/account`));
}

export async function logout(fd: FormData) {
  const lang = langOf(fd);
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  redirect(`/${lang}`);
}

export async function forgotPassword(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const email = str(fd, 'email').toLowerCase();
  if (!EMAIL.test(email)) return { error: t.errors.invalid_email };
  const supabase = await createClient();
  const origin = await siteOrigin();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/callback?next=/${lang}/account/reset` });
  return { ok: t.auth.resetSent }; // resposta igual exista ou não o email
}

export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const password = String(fd.get('password') ?? '');
  if (password.length < 8) return { error: t.errors.weak_password };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: errorText(t, error.message) };
  redirect(`/${lang}/account`);
}

export async function updateProfile(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const nickname = String(fd.get('nickname') ?? '');
  const ffId = str(fd, 'ff_id');
  const locale = str(fd, 'locale') === 'en' ? 'en' : 'pt';
  if (!NICK.test(nickname)) return { error: t.errors.invalid_nickname };
  if (ffId && !FFID.test(ffId)) return { error: t.errors.invalid_ff_id };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: t.errors.not_authenticated };

  const { error } = await supabase
    .from('profiles')
    .update({ nickname, country: (str(fd, 'country') || 'AO').toUpperCase(), bio: optStr(fd, 'bio'), locale })
    .eq('id', auth.user.id);
  if (error) return { error: /duplicate|unique/i.test(error.message) ? t.errors.nickname_taken : errorText(t, error.message) };

  const { data: current } = await supabase.from('player_private').select('ff_id').eq('id', auth.user.id).maybeSingle();
  if ((current?.ff_id ?? '') !== ffId) {
    const { error: e2 } = await supabase.from('player_private').update({ ff_id: ffId || null }).eq('id', auth.user.id);
    if (e2) return { error: /duplicate|unique/i.test(e2.message) ? t.errors.ff_id_taken : errorText(t, e2.message) };
  }
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.common.saved };
}

export async function respondInvitation(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'respond_invitation', { p_invitation: str(fd, 'invitation_id'), p_accept: str(fd, 'accept') === 'yes' }, getDict(lang).common.saved);
}

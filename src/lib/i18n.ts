import pt, { type Dict } from './dictionaries/pt';
import en from './dictionaries/en';

export const LANGS = ['pt', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'pt';

export const isLang = (v: string | undefined | null): v is Lang => !!v && (LANGS as readonly string[]).includes(v);

const dicts: Record<Lang, Dict> = { pt, en };
export const getDict = (lang: Lang): Dict => dicts[lang];

/** Converte a mensagem de erro do Supabase/Postgres (códigos curtos como "not_captain") em texto para o utilizador. */
export function errorText(t: Dict, message: string | undefined | null): string {
  const msg = message ?? '';
  const keys = Object.keys(t.errors).filter((k) => k !== 'generic');
  for (const k of keys) {
    if (new RegExp(`(^|[^a-z_])${k}($|[^a-z_])`).test(msg)) return t.errors[k];
  }
  if (/row-level security/i.test(msg)) return t.errors.row_security;
  if (/duplicate key|unique constraint/i.test(msg)) return t.errors.duplicate_key;
  if (/invalid login credentials/i.test(msg)) return t.errors.invalid_credentials;
  if (/email not confirmed/i.test(msg)) return t.errors.email_not_confirmed;
  if (/password should be at least|weak/i.test(msg)) return t.errors.weak_password;
  return t.errors.generic;
}

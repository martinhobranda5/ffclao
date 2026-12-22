import { notFound } from 'next/navigation';
import { isLang, type Lang } from '@/lib/i18n';

export type Params<T = object> = Promise<{ lang: string } & T>;
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function getLang(params: Promise<{ lang: string }>): Promise<Lang> {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return lang;
}

export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export const COUNTRY_CODES = ['AO', 'PT', 'BR', 'MZ', 'CV', 'ST', 'GW', 'ZA', 'NA', 'ZM', 'CD', 'CG', 'FR', 'GB', 'US'];

export function countryName(code: string, lang: string) {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

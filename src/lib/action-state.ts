import { headers } from 'next/headers';

export type FormState = { ok?: string; error?: string };
export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

export const str = (fd: FormData, key: string) => String(fd.get(key) ?? '').trim();
export const optStr = (fd: FormData, key: string) => str(fd, key) || null;
export const int = (fd: FormData, key: string) => {
  const v = str(fd, key);
  return v === '' ? null : Number.parseInt(v, 10);
};

/** Endereço público do site, para as ligações enviadas por email. */
export async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
}

export function slugify(input: string) {
  return input
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'campeonato';
}

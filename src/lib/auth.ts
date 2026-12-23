import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Lang } from '@/lib/i18n';
import type { Profile } from '@/lib/types';

export interface Viewer {
  id: string;
  email: string | undefined;
  profile: Profile | null;
  isStaff: boolean;
  isAdmin: boolean;
}

/** Utilizador da sessão atual (ou null). Calculado uma só vez por pedido. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const user = { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : undefined };
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', user.id),
  ]);
  const list = (roles ?? []) as { role: string }[];
  return {
    id: user.id,
    email: user.email,
    profile: (profile as Profile | null) ?? null,
    isStaff: list.some((r) => r.role === 'organizer' || r.role === 'admin'),
    isAdmin: list.some((r) => r.role === 'admin'),
  };
});

export async function requireViewer(lang: Lang, nextPath: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/${lang}/account/login?next=${encodeURIComponent(nextPath)}`);
  return viewer;
}

export async function requireStaff(lang: Lang, nextPath: string): Promise<Viewer> {
  const viewer = await requireViewer(lang, nextPath);
  if (!viewer.isStaff) redirect(`/${lang}`);
  return viewer;
}

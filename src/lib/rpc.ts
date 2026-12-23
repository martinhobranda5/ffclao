import { revalidatePath, revalidateTag } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { errorText, getDict, isLang, DEFAULT_LANG, type Lang } from '@/lib/i18n';
import type { FormState } from '@/lib/action-state';

export function langOf(fd: FormData): Lang {
  const l = String(fd.get('lang') ?? '');
  return isLang(l) ? l : DEFAULT_LANG;
}

/** Chama uma função da base de dados (RPC) e devolve o resultado ou o erro já traduzido. */
export async function rpc<T = unknown>(lang: Lang, fn: string, args: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { data: null, error: errorText(getDict(lang), error.message) };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { data: data as T, error: null };
}

/** Atalho para ações que só precisam de dizer "correu bem" ou "correu mal". */
export async function rpcState(lang: Lang, fn: string, args: Record<string, unknown>, ok: string): Promise<FormState> {
  const { error } = await rpc(lang, fn, args);
  return error ? { error } : { ok };
}

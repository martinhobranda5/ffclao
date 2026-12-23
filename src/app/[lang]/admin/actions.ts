'use server';

import { redirect } from 'next/navigation';
import { revalidatePath, revalidateTag } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { errorText, getDict } from '@/lib/i18n';
import { str, optStr, int, slugify, type FormState } from '@/lib/action-state';
import { langOf, rpc, rpcState } from '@/lib/rpc';
import { pickedFile, uploadImage } from '@/lib/upload';
import { MODES, REGIONS, TOURNAMENT_STATUSES } from '@/lib/types';

/** Campo "datetime-local" (sem fuso) interpretado como hora de Luanda (UTC+1). */
function luandaToIso(v: string | null) {
  if (!v) return null;
  const d = new Date(v.length === 16 ? `${v}:00+01:00` : v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// ---------------------------------------------------------------- inscrições e pagamentos
export async function reviewRegistration(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(
    lang,
    'review_registration',
    { p_reg: str(fd, 'registration_id'), p_decision: str(fd, 'decision'), p_note: optStr(fd, 'note') },
    getDict(lang).admin.updated,
  );
}

export async function reviewPayment(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(
    lang,
    'review_payment',
    { p_payment: str(fd, 'payment_id'), p_decision: str(fd, 'decision'), p_note: optStr(fd, 'note') },
    getDict(lang).admin.updated,
  );
}

// ---------------------------------------------------------------- campeonatos
export async function createTournament(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const name = str(fd, 'name');
  const mode = str(fd, 'mode');
  const region = str(fd, 'region');
  if (name.length < 3 || !(MODES as readonly string[]).includes(mode) || !(REGIONS as readonly string[]).includes(region)) {
    return { error: t.errors.invalid_input };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('tournaments')
    .insert({
      season_id: str(fd, 'season_id'),
      name,
      slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`,
      mode,
      region,
      status: 'draft',
      description: optStr(fd, 'description'),
      rules: optStr(fd, 'rules'),
      starts_at: luandaToIso(optStr(fd, 'starts_at')),
      registration_opens_at: luandaToIso(optStr(fd, 'registration_opens_at')),
      registration_closes_at: luandaToIso(optStr(fd, 'registration_closes_at')),
      max_entries: int(fd, 'max_entries'),
      entry_fee_kz: int(fd, 'entry_fee_kz') ?? 0,
      prize_pool_kz: int(fd, 'prize_pool_kz') ?? 0,
      format: str(fd, 'format') === 'bracket' ? 'bracket' : 'points',
      is_featured: fd.get('is_featured') === 'on',
    })
    .select('id')
    .single();
  if (error) return { error: errorText(t, error.message) };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  redirect(`/${lang}/admin/tournaments/${data.id}`);
}

export async function setTournamentStatus(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const status = str(fd, 'status');
  if (!(TOURNAMENT_STATUSES as string[]).includes(status)) return { error: t.errors.invalid_input };
  const supabase = await createClient();
  const { data, error } = await supabase.from('tournaments').update({ status }).eq('id', str(fd, 'tournament_id')).select('id');
  if (error) return { error: errorText(t, error.message) };
  if (!data?.length) return { error: t.errors.forbidden };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.admin.updated };
}

export async function finishTournament(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'finish_tournament', { p_tournament: str(fd, 'tournament_id') }, getDict(lang).admin.updated);
}

// ---------------------------------------------------------------- partidas
export async function createMatch(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('matches')
    .insert({
      tournament_id: str(fd, 'tournament_id'),
      round: int(fd, 'round') ?? 1,
      match_no: int(fd, 'match_no') ?? 1,
      map_name: optStr(fd, 'map_name'),
      scheduled_at: luandaToIso(optStr(fd, 'scheduled_at')),
    })
    .select('id')
    .single();
  if (error) return { error: errorText(t, error.message) };
  const roomId = optStr(fd, 'room_id');
  if (roomId || optStr(fd, 'room_password')) {
    await supabase.from('match_rooms').upsert({ match_id: data.id, room_id: roomId, room_password: optStr(fd, 'room_password') });
  }
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.admin.created };
}

export async function saveRoom(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const supabase = await createClient();
  const { error } = await supabase
    .from('match_rooms')
    .upsert({ match_id: str(fd, 'match_id'), room_id: optStr(fd, 'room_id'), room_password: optStr(fd, 'room_password') });
  if (error) return { error: errorText(t, error.message) };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.common.saved };
}

export async function cancelMatch(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const supabase = await createClient();
  const { data, error } = await supabase.from('matches').update({ status: 'cancelled' }).eq('id', str(fd, 'match_id')).select('id');
  if (error) return { error: errorText(t, error.message) };
  if (!data?.length) return { error: t.errors.forbidden };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.admin.updated };
}

export async function saveResults(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const results = fd
    .getAll('reg')
    .map(String)
    .flatMap((reg) => {
      const placement = int(fd, `placement_${reg}`);
      if (placement === null || Number.isNaN(placement)) return [];
      const players = fd.getAll(`player_${reg}`).map(String).map((pid) => ({
        player_id: pid,
        kills: Math.max(0, int(fd, `kills_${reg}_${pid}`) ?? 0),
      }));
      return [{ registration_id: reg, placement, players }];
    });
  return rpcState(lang, 'save_match_results', { p_match: str(fd, 'match_id'), p_results: results }, getDict(lang).common.saved);
}

export async function publishResults(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'publish_match_results', { p_match: str(fd, 'match_id') }, getDict(lang).admin.updated);
}

export async function unpublishResults(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'unpublish_match_results', { p_match: str(fd, 'match_id') }, getDict(lang).admin.updated);
}

export async function waivePayment(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const { error } = await rpc(lang, 'waive_payment', { p_reg: str(fd, 'registration_id'), p_note: optStr(fd, 'note') });
  return error ? { error } : { ok: getDict(lang).admin.updated };
}

// ---------------------------------------------------------------- quadro de eliminação
export async function generateBracket(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'generate_bracket', { p_tournament: str(fd, 'tournament_id') }, getDict(lang).site.bracketGenerated);
}

export async function reportBracket(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const a = int(fd, 'a_score');
  const b = int(fd, 'b_score');
  if (a === null || b === null || a < 0 || b < 0) return { error: getDict(lang).errors.invalid_score };
  return rpcState(lang, 'report_bracket_result', { p_match: str(fd, 'match_id'), p_a_score: a, p_b_score: b }, getDict(lang).site.saved);
}

export async function scheduleBracket(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'schedule_bracket_match', { p_match: str(fd, 'match_id'), p_at: luandaToIso(optStr(fd, 'at')) }, getDict(lang).site.saved);
}

export async function resetBracket(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'reset_bracket', { p_tournament: str(fd, 'tournament_id') }, getDict(lang).site.deleted);
}

export async function setFeatured(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const supabase = await createClient();
  const { error } = await supabase.from('tournaments').update({ is_featured: str(fd, 'value') === 'true' }).eq('id', str(fd, 'tournament_id'));
  if (error) return { error: errorText(t, error.message) };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.site.saved };
}

// ---------------------------------------------------------------- conteúdo do site
const CONTENT_TABLES = ['banners', 'announcements', 'sponsors'] as const;
const TOGGLES: Record<string, string[]> = { banners: ['active'], announcements: ['published', 'pinned'], sponsors: ['active'] };
const locale = (fd: FormData) => (['pt', 'en'].includes(str(fd, 'locale')) ? str(fd, 'locale') : 'all');

async function writeContent(lang: ReturnType<typeof langOf>, table: string, row: Record<string, unknown>): Promise<FormState> {
  const t = getDict(lang);
  const supabase = await createClient();
  const { error } = await supabase.from(table).insert(row);
  if (error) return { error: errorText(t, error.message) };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.site.created };
}

/** Imagem enviada tem prioridade; se não houver, usa o endereço https escrito. */
async function imageFrom(fd: FormData, fileKey: string, urlKey: string, folder: string, lang: ReturnType<typeof langOf>) {
  const f = pickedFile(fd, fileKey);
  if (!f) return { url: optStr(fd, urlKey) as string | null };
  const up = await uploadImage(f, folder);
  if ('error' in up) return { error: getDict(lang).errors[up.error] };
  return { url: up.url as string | null };
}

export async function addBanner(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  if (!str(fd, 'title')) return { error: getDict(lang).errors.invalid_input };
  const img = await imageFrom(fd, 'image_file', 'image_url', 'banners', lang);
  if ('error' in img) return { error: img.error };
  return writeContent(lang, 'banners', {
    title: str(fd, 'title'), subtitle: optStr(fd, 'subtitle'), image_url: img.url, link_url: optStr(fd, 'link_url'),
    cta_label: optStr(fd, 'cta_label'), locale: locale(fd), sort_order: int(fd, 'sort_order') ?? 0,
  });
}

export async function addAnnouncement(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  if (!str(fd, 'title') || !str(fd, 'body')) return { error: getDict(lang).errors.invalid_input };
  return writeContent(lang, 'announcements', {
    kind: str(fd, 'kind') === 'news' ? 'news' : 'announcement', title: str(fd, 'title'), body: str(fd, 'body'),
    locale: locale(fd), pinned: fd.get('pinned') === 'on',
  });
}

export async function addSponsor(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  if (!str(fd, 'name')) return { error: getDict(lang).errors.invalid_input };
  const img = await imageFrom(fd, 'logo_file', 'logo_url', 'sponsors', lang);
  if ('error' in img) return { error: img.error };
  return writeContent(lang, 'sponsors', {
    name: str(fd, 'name'), logo_url: img.url, link_url: optStr(fd, 'link_url'),
    tier: str(fd, 'tier') === 'main' ? 'main' : 'partner', sort_order: int(fd, 'sort_order') ?? 0,
  });
}

export async function toggleContent(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const table = str(fd, 'table');
  const field = str(fd, 'field');
  if (!(CONTENT_TABLES as readonly string[]).includes(table) || !TOGGLES[table].includes(field)) return { error: t.errors.invalid_input };
  const supabase = await createClient();
  const { error } = await supabase.from(table).update({ [field]: str(fd, 'value') === 'true' }).eq('id', str(fd, 'id'));
  if (error) return { error: errorText(t, error.message) };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.site.saved };
}

export async function deleteContent(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const table = str(fd, 'table');
  if (!(CONTENT_TABLES as readonly string[]).includes(table)) return { error: t.errors.invalid_input };
  const supabase = await createClient();
  const { error } = await supabase.from(table).delete().eq('id', str(fd, 'id'));
  if (error) return { error: errorText(t, error.message) };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.site.deleted };
}

// ---------------------------------------------------------------- utilizadores e equipas (administrador)
export async function setUserRole(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  const target = str(fd, 'user_id');
  const role = str(fd, 'role');
  const supabase = await createClient();
  const { data: me } = await supabase.auth.getUser();
  if (!me.user) return { error: t.errors.not_authenticated };
  if (me.user.id === target) return { error: t.site.ownRole };
  if (!['none', 'organizer', 'admin'].includes(role)) return { error: t.errors.invalid_input };
  const del = await supabase.from('user_roles').delete().eq('user_id', target);
  if (del.error) return { error: errorText(t, del.error.message) };
  if (role !== 'none') {
    const ins = await supabase.from('user_roles').insert({ user_id: target, role });
    if (ins.error) return { error: errorText(t, ins.error.message) };
  }
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.site.saved };
}

export async function adminDeleteTeam(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'admin_delete_team', { p_team: str(fd, 'team_id') }, getDict(lang).site.deleted);
}

export async function recomputeAll(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'recompute_all_rankings', {}, getDict(lang).site.recomputed);
}

'use server';

import { redirect } from 'next/navigation';
import { revalidatePath, revalidateTag } from 'next/cache';
import { pickedFile, uploadImage } from '@/lib/upload';
import { createClient } from '@/lib/supabase/server';
import { errorText, getDict } from '@/lib/i18n';
import { str, optStr, type FormState } from '@/lib/action-state';
import { langOf, rpc, rpcState } from '@/lib/rpc';

export async function createTeam(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const { data, error } = await rpc<string>(lang, 'create_team', {
    p_name: str(fd, 'name'), p_tag: str(fd, 'tag'), p_country: str(fd, 'country') || 'AO',
  });
  if (error) return { error };
  redirect(`/${lang}/account/teams/${data}`);
}

export async function invitePlayer(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'invite_player', { p_team: str(fd, 'team_id'), p_nickname: String(fd.get('nickname') ?? '') }, getDict(lang).common.saved);
}

export async function revokeInvitation(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'revoke_invitation', { p_invitation: str(fd, 'invitation_id') }, getDict(lang).common.saved);
}

export async function removeMember(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'remove_member', { p_team: str(fd, 'team_id'), p_player: str(fd, 'player_id') }, getDict(lang).common.saved);
}

export async function transferCaptain(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'transfer_captain', { p_team: str(fd, 'team_id'), p_player: str(fd, 'player_id') }, getDict(lang).common.saved);
}

export async function leaveTeam(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const { error } = await rpc(lang, 'leave_team', { p_team: str(fd, 'team_id') });
  if (error) return { error };
  redirect(`/${lang}/account/teams`);
}

export async function disbandTeam(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const { error } = await rpc(lang, 'disband_team', { p_team: str(fd, 'team_id') });
  if (error) return { error };
  redirect(`/${lang}/account/teams`);
}

export async function updateTeam(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const t = getDict(lang);
  let logo = optStr(fd, 'logo_url');
  if (logo && !/^https:\/\//.test(logo)) return { error: t.errors.invalid_proof_url };
  const file = pickedFile(fd, 'logo_file');
  if (file) {
    const up = await uploadImage(file, `teams/${str(fd, 'team_id')}`);
    if ('error' in up) return { error: t.errors[up.error] };
    logo = up.url;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('teams')
    .update({ name: str(fd, 'name'), tag: str(fd, 'tag'), logo_url: logo })
    .eq('id', str(fd, 'team_id'))
    .select('id');
  if (error) return { error: /duplicate|unique/i.test(error.message) ? t.errors.team_name_or_tag_taken : /check/i.test(error.message) ? t.errors.invalid_team_data : errorText(t, error.message) };
  if (!data?.length) return { error: t.errors.not_captain };
  revalidatePath(`/${lang}`, 'layout');
  revalidateTag('public');
  return { ok: t.common.saved };
}

'use server';

import { getDict } from '@/lib/i18n';
import { str, int, type FormState } from '@/lib/action-state';
import { langOf, rpcState } from '@/lib/rpc';

export async function registerSolo(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'register_solo', { p_tournament: str(fd, 'tournament_id') }, getDict(lang).common.saved);
}

export async function registerTeam(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  const players = fd.getAll('players').map(String);
  return rpcState(
    lang,
    'register_team',
    { p_tournament: str(fd, 'tournament_id'), p_team: str(fd, 'team_id'), p_players: players },
    getDict(lang).common.saved,
  );
}

export async function withdrawRegistration(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(lang, 'withdraw_registration', { p_reg: str(fd, 'registration_id') }, getDict(lang).common.saved);
}

export async function submitPayment(_: FormState, fd: FormData): Promise<FormState> {
  const lang = langOf(fd);
  return rpcState(
    lang,
    'submit_payment',
    {
      p_reg: str(fd, 'registration_id'),
      p_amount: int(fd, 'amount') ?? 0,
      p_method: str(fd, 'method'),
      p_reference: str(fd, 'reference') || null,
      p_proof_url: str(fd, 'proof_url') || null,
    },
    getDict(lang).common.saved,
  );
}

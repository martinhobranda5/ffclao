import type { SupabaseClient } from '@supabase/supabase-js';
import type { Profile, Season, Team } from '@/lib/types';

// Consultas separadas e juntas em memória: simples de ler e sem depender de nomes de chaves estrangeiras.

export async function currentSeason(supabase: SupabaseClient): Promise<Season | null> {
  const { data } = await supabase.from('seasons').select('*').eq('is_current', true).maybeSingle();
  return (data as Season | null) ?? null;
}

type Ref = { team_id?: string | null; player_id?: string | null };

/** Nomes de equipas e jogadores referidos por uma lista de inscrições. */
export async function entrantNames(supabase: SupabaseClient, rows: Ref[]) {
  const teamIds = [...new Set(rows.map((r) => r.team_id).filter((x): x is string => !!x))];
  const playerIds = [...new Set(rows.map((r) => r.player_id).filter((x): x is string => !!x))];
  const [teams, players] = await Promise.all([
    teamIds.length ? supabase.from('teams').select('id, name, tag, logo_url').in('id', teamIds) : Promise.resolve({ data: [] }),
    playerIds.length ? supabase.from('profiles').select('id, nickname').in('id', playerIds) : Promise.resolve({ data: [] }),
  ]);
  return {
    teams: new Map(((teams.data ?? []) as Pick<Team, 'id' | 'name' | 'tag' | 'logo_url'>[]).map((x) => [x.id, x])),
    players: new Map(((players.data ?? []) as Pick<Profile, 'id' | 'nickname'>[]).map((x) => [x.id, x])),
  };
}

export async function nicknames(supabase: SupabaseClient, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map<string, string>();
  const { data } = await supabase.from('profiles').select('id, nickname').in('id', unique);
  return new Map(((data ?? []) as { id: string; nickname: string }[]).map((p) => [p.id, p.nickname]));
}

export const kz = (n: number) => `${new Intl.NumberFormat('pt-PT').format(n)} Kz`;

export function fmtDate(iso: string | null, lang: string) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'pt-PT', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Luanda',
  }).format(new Date(iso));
}

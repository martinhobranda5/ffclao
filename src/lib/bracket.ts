import type { SupabaseClient } from '@supabase/supabase-js';
import type { Dict } from '@/lib/dictionaries/pt';
import type { BracketMatch, Registration } from '@/lib/types';
import type { BRound } from '@/components/Bracket';
import { entrantNames, fmtDate } from '@/lib/queries';

/** Carrega o quadro de um campeonato e devolve-o pronto para o componente visual. */
export async function loadBracket(supabase: SupabaseClient, tournamentId: string, t: Dict, lang: string) {
  const { data } = await supabase.from('bracket_matches').select('*').eq('tournament_id', tournamentId).order('round').order('slot');
  const rows = (data ?? []) as BracketMatch[];
  if (!rows.length) return { raw: rows, rounds: [] as BRound[], names: new Map<string, string>() };
  const regIds = [...new Set(rows.flatMap((r) => [r.a_reg, r.b_reg]).filter((x): x is string => !!x))];
  const { data: regRows } = regIds.length ? await supabase.from('registrations').select('id, team_id, player_id').in('id', regIds) : { data: [] };
  const regs = (regRows ?? []) as Pick<Registration, 'id' | 'team_id' | 'player_id'>[];
  const n = await entrantNames(supabase, regs);
  const names = new Map(regs.map((r) => [r.id, (r.team_id ? n.teams.get(r.team_id)?.name : r.player_id ? n.players.get(r.player_id)?.nickname : null) ?? '—']));
  const extra = new Map(regs.map((r) => {
    const tm = r.team_id ? n.teams.get(r.team_id) : null;
    const nick = r.player_id ? n.players.get(r.player_id)?.nickname : null;
    return [r.id, { logo: tm?.logo_url ?? null, tag: tm?.tag ?? (nick ?? '?') }];
  }));
  const last = Math.max(...rows.map((r) => r.round));
  const label = (round: number) => {
    const left = last - round;
    return left === 0 ? t.site.final : left === 1 ? t.site.semi : left === 2 ? t.site.quarter : left === 3 ? t.site.eighth : left === 4 ? t.site.sixteenth : `${t.site.roundOf} ${round}`;
  };
  const side = (id: string | null) => (id ? { reg: id, name: names.get(id) ?? '—', logo: extra.get(id)?.logo ?? null, tag: extra.get(id)?.tag ?? '?' } : null);
  const rounds: BRound[] = [];
  for (let r = 1; r <= last; r++) {
    rounds.push({
      round: r,
      label: label(r),
      matches: rows.filter((m) => m.round === r).map((m) => ({
        id: m.id, round: m.round, slot: m.slot, a: side(m.a_reg), b: side(m.b_reg), aScore: m.a_score, bScore: m.b_score,
        winner: m.winner_reg, isBye: m.is_bye, status: m.status, when: m.scheduled_at ? fmtDate(m.scheduled_at, lang) : null,
      })),
    });
  }
  return { raw: rows, rounds, names };
}

// Tipos escritos à mão para as consultas usadas no site.
// Depois de ligar o projeto, podes gerar tipos completos com:
//   npx supabase gen types typescript --project-id SEU_ID > src/lib/database.types.ts

export const MODES = ['1x1', '2x2', '3x3', '4x4', 'open_map'] as const;
export type Mode = (typeof MODES)[number];

export const REGIONS = ['angola', 'africa', 'global'] as const;
export type Region = (typeof REGIONS)[number];

export type TournamentStatus = 'draft' | 'registration_open' | 'registration_closed' | 'ongoing' | 'finished' | 'cancelled';
export const TOURNAMENT_STATUSES: TournamentStatus[] = ['draft', 'registration_open', 'registration_closed', 'ongoing', 'finished', 'cancelled'];

export type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'waitlist' | 'withdrawn';
export type PaymentStatus = 'not_required' | 'unpaid' | 'proof_submitted' | 'confirmed' | 'refunded' | 'waived';

export interface Profile {
  id: string;
  nickname: string;
  country: string;
  avatar_url: string | null;
  bio: string | null;
  locale: 'pt' | 'en';
}

export interface Season { id: string; name: string; slug: string; is_current: boolean }

export interface Team { id: string; name: string; tag: string; logo_url: string | null; country: string; created_by: string }

export interface TeamMember { team_id: string; player_id: string; role: 'captain' | 'player'; joined_at: string }

export interface Tournament {
  id: string;
  season_id: string;
  name: string;
  slug: string;
  mode: Mode;
  region: Region;
  status: TournamentStatus;
  description: string | null;
  rules: string | null;
  starts_at: string | null;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  max_entries: number | null;
  team_size_min: number | null;
  team_size_max: number | null;
  entry_fee_kz: number;
  prize_pool_kz: number;
  format: 'points' | 'bracket';
  is_featured: boolean;
}

export interface Registration {
  id: string;
  tournament_id: string;
  team_id: string | null;
  player_id: string | null;
  status: RegistrationStatus;
  payment_status: PaymentStatus;
  submitted_by: string;
  review_note: string | null;
  created_at: string;
}

export interface RegistrationMember { registration_id: string; player_id: string; tournament_id: string; is_captain: boolean; active: boolean }

export interface Payment {
  id: string;
  registration_id: string;
  amount_kz: number;
  method: string;
  reference: string | null;
  proof_url: string | null;
  status: 'pending' | 'confirmed' | 'rejected' | 'refunded';
  created_at: string;
  note: string | null;
}

export interface Match {
  id: string;
  tournament_id: string;
  round: number;
  match_no: number;
  scheduled_at: string | null;
  map_name: string | null;
  status: 'scheduled' | 'live' | 'completed' | 'cancelled';
  results_published_at: string | null;
}

export interface MatchResult { match_id: string; registration_id: string; placement: number; kills: number; points: number }

export interface RankingRow {
  season_id: string;
  mode: Mode;
  region: Region;
  entity_type: 'team' | 'player';
  entity_id: string;
  points: number;
  wins: number;
  kills: number;
  matches_played: number;
  position: number;
}

export interface BracketMatch {
  id: string; tournament_id: string; round: number; slot: number; a_reg: string | null; b_reg: string | null;
  a_score: number | null; b_score: number | null; winner_reg: string | null; is_bye: boolean;
  status: 'pending' | 'ready' | 'completed'; scheduled_at: string | null;
}

export interface Banner {
  id: string; title: string; subtitle: string | null; image_url: string | null; link_url: string | null; cta_label: string | null;
  locale: 'all' | 'pt' | 'en'; sort_order: number; active: boolean; starts_at: string | null; ends_at: string | null;
}

export interface Announcement {
  id: string; kind: 'announcement' | 'news'; title: string; body: string; locale: 'all' | 'pt' | 'en'; pinned: boolean; published: boolean; published_at: string;
}

export interface Sponsor { id: string; name: string; logo_url: string | null; link_url: string | null; tier: 'main' | 'partner'; sort_order: number; active: boolean }

-- FFCLAO · 0001 · Tipos e tabelas
-- Formatos competitivos: 1x1, 2x2, 3x3, 4x4 e Mapa Aberto (open_map).
-- Esta migração só cria estrutura. Regras, funções e segurança vêm em 0002 e 0003.

-- ---------------------------------------------------------------- tipos
create type public.competition_mode    as enum ('1x1', '2x2', '3x3', '4x4', 'open_map');
create type public.app_role            as enum ('organizer', 'admin');            -- sem linha em user_roles = jogador comum
create type public.team_role           as enum ('captain', 'player');
create type public.invitation_status   as enum ('pending', 'accepted', 'declined', 'revoked');
create type public.tournament_status   as enum ('draft', 'registration_open', 'registration_closed', 'ongoing', 'finished', 'cancelled');
create type public.registration_status as enum ('pending', 'approved', 'rejected', 'waitlist', 'withdrawn');
create type public.payment_status      as enum ('not_required', 'unpaid', 'proof_submitted', 'confirmed', 'refunded', 'waived');
create type public.payment_record_status as enum ('pending', 'confirmed', 'rejected', 'refunded');
create type public.match_status        as enum ('scheduled', 'live', 'completed', 'cancelled');
create type public.region_code         as enum ('angola', 'africa', 'global');
create type public.entity_type         as enum ('team', 'player');

-- ---------------------------------------------------------------- utilitário
create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- perfis
-- profiles: dados públicos. player_private: dados que só o próprio, a organização
-- e o capitão da mesma equipa podem ver.
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  nickname    text not null,
  country     char(2) not null default 'AO',
  avatar_url  text,
  bio         text,
  locale      text not null default 'pt' check (locale in ('pt', 'en')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint nickname_format check (nickname ~ '^[A-Za-z0-9_.-]{3,20}$'),
  constraint bio_length check (bio is null or char_length(bio) <= 280)
);
create unique index profiles_nickname_key on public.profiles (lower(nickname));

create table public.player_private (
  id          uuid primary key references public.profiles (id) on delete cascade,
  ff_id       text,
  email       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint ff_id_format check (ff_id is null or ff_id ~ '^[0-9]{6,15}$')
);
create unique index player_private_ff_id_key on public.player_private (ff_id) where ff_id is not null;

-- Papéis de gestão. Capitão não é um papel global: é quem lidera uma equipa (team_members.role).
create table public.user_roles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  role        public.app_role not null,
  granted_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- temporadas
create table public.seasons (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  slug        text not null unique,
  starts_on   date,
  ends_on     date,
  is_current  boolean not null default false,
  created_at  timestamptz not null default now()
);
create unique index seasons_one_current on public.seasons (is_current) where is_current;

-- ---------------------------------------------------------------- equipas
create table public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  tag         text not null,
  logo_url    text,
  country     char(2) not null default 'AO',
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint team_name_length check (char_length(name) between 3 and 30),
  constraint team_tag_format  check (tag ~ '^[A-Za-z0-9]{2,5}$')
);
create unique index teams_name_key on public.teams (lower(name));
create unique index teams_tag_key  on public.teams (lower(tag));

create table public.team_members (
  team_id     uuid not null references public.teams (id) on delete cascade,
  player_id   uuid not null references public.profiles (id) on delete cascade,
  role        public.team_role not null default 'player',
  joined_at   timestamptz not null default now(),
  primary key (team_id, player_id)
);
create unique index team_one_captain on public.team_members (team_id) where role = 'captain';
create index team_members_player_idx on public.team_members (player_id);

create table public.team_invitations (
  id                 uuid primary key default gen_random_uuid(),
  team_id            uuid not null references public.teams (id) on delete cascade,
  invited_player_id  uuid not null references public.profiles (id) on delete cascade,
  invited_by         uuid not null references public.profiles (id),
  status             public.invitation_status not null default 'pending',
  created_at         timestamptz not null default now(),
  expires_at         timestamptz not null default now() + interval '14 days',
  responded_at       timestamptz
);
create unique index team_invitations_one_pending on public.team_invitations (team_id, invited_player_id) where status = 'pending';
create index team_invitations_player_idx on public.team_invitations (invited_player_id, status);

-- ---------------------------------------------------------------- campeonatos
create table public.tournaments (
  id                    uuid primary key default gen_random_uuid(),
  season_id             uuid not null references public.seasons (id),
  name                  text not null,
  slug                  text not null unique,
  mode                  public.competition_mode not null,
  region                public.region_code not null default 'angola',
  status                public.tournament_status not null default 'draft',
  description           text,
  rules                 text,
  banner_url            text,
  starts_at             timestamptz,
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  max_entries           int check (max_entries is null or max_entries > 0),
  team_size_min         int,
  team_size_max         int,
  entry_fee_kz          int not null default 0 check (entry_fee_kz >= 0),
  prize_pool_kz         int not null default 0 check (prize_pool_kz >= 0),
  scoring_override      jsonb,
  created_by            uuid references public.profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  finished_at           timestamptz,
  constraint team_size_range check (team_size_min is null or team_size_max is null or team_size_min <= team_size_max)
);
create index tournaments_season_mode_idx on public.tournaments (season_id, mode, region);
create index tournaments_status_idx on public.tournaments (status, starts_at);

-- Pontuação por modalidade (pode ser substituída por campeonato em tournaments.scoring_override).
create table public.scoring_rules (
  mode              public.competition_mode primary key,
  placement_points  int[] not null,
  kill_points       int not null default 1 check (kill_points >= 0)
);

-- ---------------------------------------------------------------- inscrições
-- Uma inscrição é de uma equipa (2x2, 3x3, 4x4, mapa aberto) ou de um jogador (1x1).
create table public.registrations (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid not null references public.tournaments (id) on delete cascade,
  team_id        uuid references public.teams (id),
  player_id      uuid references public.profiles (id),
  status         public.registration_status not null default 'pending',
  payment_status public.payment_status not null default 'not_required',
  submitted_by   uuid not null references public.profiles (id),
  reviewed_by    uuid references public.profiles (id),
  reviewed_at    timestamptz,
  review_note    text,
  seed           int,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint exactly_one_entrant check ((team_id is null) <> (player_id is null))
);
create unique index registrations_one_per_team   on public.registrations (tournament_id, team_id)   where team_id is not null   and status not in ('withdrawn', 'rejected');
create unique index registrations_one_per_player on public.registrations (tournament_id, player_id) where player_id is not null and status not in ('withdrawn', 'rejected');
create index registrations_tournament_idx on public.registrations (tournament_id, status);
create index registrations_team_idx on public.registrations (team_id);

-- Plantel congelado no momento da inscrição. Garante que um jogador só joga numa
-- inscrição ativa por campeonato e preserva o histórico mesmo que a equipa mude.
create table public.registration_members (
  registration_id uuid not null references public.registrations (id) on delete cascade,
  player_id       uuid not null references public.profiles (id),
  tournament_id   uuid not null references public.tournaments (id) on delete cascade,
  is_captain      boolean not null default false,
  active          boolean not null default true,
  primary key (registration_id, player_id)
);
create unique index registration_one_entry_per_player on public.registration_members (tournament_id, player_id) where active;
create index registration_members_player_idx on public.registration_members (player_id);

-- ---------------------------------------------------------------- pagamentos
-- Pagamento manual: o jogador indica método, referência e comprovativo; a organização confirma.
create table public.payments (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations (id) on delete cascade,
  amount_kz       int not null check (amount_kz > 0),
  method          text not null check (method in ('transfer', 'multicaixa_express', 'cash', 'other')),
  reference       text,
  proof_url       text,
  status          public.payment_record_status not null default 'pending',
  submitted_by    uuid not null references public.profiles (id),
  reviewed_by     uuid references public.profiles (id),
  reviewed_at     timestamptz,
  note            text,
  created_at      timestamptz not null default now()
);
create index payments_registration_idx on public.payments (registration_id);
create index payments_status_idx on public.payments (status, created_at);

-- ---------------------------------------------------------------- partidas e resultados
create table public.matches (
  id                    uuid primary key default gen_random_uuid(),
  tournament_id         uuid not null references public.tournaments (id) on delete cascade,
  round                 int not null default 1 check (round >= 1),
  match_no              int not null check (match_no >= 1),
  scheduled_at          timestamptz,
  map_name              text,
  status                public.match_status not null default 'scheduled',
  results_published_at  timestamptz,
  results_published_by  uuid references public.profiles (id),
  created_at            timestamptz not null default now(),
  unique (tournament_id, round, match_no)
);

-- Sala e palavra-passe ficam à parte: só participantes aprovados e organização as veem.
create table public.match_rooms (
  match_id       uuid primary key references public.matches (id) on delete cascade,
  room_id        text,
  room_password  text
);

create table public.match_results (
  match_id         uuid not null references public.matches (id) on delete cascade,
  registration_id  uuid not null references public.registrations (id) on delete cascade,
  placement        int not null check (placement >= 1),
  kills            int not null default 0 check (kills >= 0),
  points           int not null default 0,
  primary key (match_id, registration_id),
  unique (match_id, placement)
);

-- Abates por jogador (rankings individuais nos modos de equipa).
create table public.match_player_stats (
  match_id         uuid not null references public.matches (id) on delete cascade,
  registration_id  uuid not null,
  player_id        uuid not null,
  kills            int not null default 0 check (kills >= 0),
  primary key (match_id, player_id),
  foreign key (registration_id, player_id) references public.registration_members (registration_id, player_id) on delete cascade
);

-- ---------------------------------------------------------------- rankings
-- Um ranking independente por (temporada, modalidade, região, tipo de entidade).
create table public.rankings (
  season_id       uuid not null references public.seasons (id) on delete cascade,
  mode            public.competition_mode not null,
  region          public.region_code not null,
  entity_type     public.entity_type not null,
  entity_id       uuid not null,
  points          int not null,
  wins            int not null,
  kills           int not null,
  matches_played  int not null,
  position        int not null,
  updated_at      timestamptz not null default now(),
  primary key (season_id, mode, region, entity_type, entity_id)
);
create index rankings_lookup_idx on public.rankings (season_id, mode, region, entity_type, position);

-- ---------------------------------------------------------------- notificações e auditoria
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        text not null,
  payload     jsonb not null default '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  table_name  text not null,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_table_idx on public.audit_log (table_name, created_at desc);

-- ---------------------------------------------------------------- updated_at
create trigger profiles_updated       before update on public.profiles       for each row execute function public.set_updated_at();
create trigger player_private_updated before update on public.player_private for each row execute function public.set_updated_at();
create trigger teams_updated          before update on public.teams          for each row execute function public.set_updated_at();
create trigger tournaments_updated    before update on public.tournaments    for each row execute function public.set_updated_at();
create trigger registrations_updated  before update on public.registrations  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- dados de referência
-- Pontuação por omissão (editável): 12-9-8-7-6-5-4-3-2-1 por posição e 1 ponto por abate.
insert into public.scoring_rules (mode, placement_points, kill_points) values
  ('1x1',      '{12,9,8,7,6,5,4,3,2,1}', 1),
  ('2x2',      '{12,9,8,7,6,5,4,3,2,1}', 1),
  ('3x3',      '{12,9,8,7,6,5,4,3,2,1}', 1),
  ('4x4',      '{12,9,8,7,6,5,4,3,2,1}', 1),
  ('open_map', '{12,9,8,7,6,5,4,3,2,1}', 1);

insert into public.seasons (name, slug, starts_on, is_current)
values ('Season 01', 'season-01', date '2027-01-01', true);

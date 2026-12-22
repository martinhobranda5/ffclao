-- FFCLAO · 0005 · Conteúdo do site, eliminação (bracket), classificação por campeonato e troféus

-- ================================================================ formato e destaque
create type public.tournament_format as enum ('points', 'bracket');
alter table public.tournaments add column format public.tournament_format not null default 'points';
alter table public.tournaments add column is_featured boolean not null default false;

-- ================================================================ eliminação (bracket)
create table public.bracket_matches (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid not null references public.tournaments (id) on delete cascade,
  round          int not null check (round >= 1),
  slot           int not null check (slot >= 1),
  a_reg          uuid references public.registrations (id),
  b_reg          uuid references public.registrations (id),
  a_score        int check (a_score >= 0),
  b_score        int check (b_score >= 0),
  winner_reg     uuid references public.registrations (id),
  is_bye         boolean not null default false,
  status         text not null default 'pending' check (status in ('pending', 'ready', 'completed')),
  scheduled_at   timestamptz,
  unique (tournament_id, round, slot)
);
create index bracket_matches_tournament_idx on public.bracket_matches (tournament_id, round, slot);

-- O formato só muda enquanto o campeonato ainda não tem partidas.
create function public.tournaments_format_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.format is distinct from old.format and (
       exists (select 1 from public.matches where tournament_id = old.id)
    or exists (select 1 from public.bracket_matches where tournament_id = old.id)) then
    raise exception 'tournament_locked';
  end if;
  return new;
end $$;
create trigger tournaments_format_lock_trg before update on public.tournaments
  for each row execute function public.tournaments_format_lock();

-- Gera o bracket com as inscrições aprovadas (por seed, depois por ordem de inscrição). Os melhores seeds ficam com bye.
create function public.generate_bracket(p_tournament uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
  regs uuid[]; n int; size int := 1; rounds int := 0;
  ord int[] := array[1]; tmp int[]; x int;
  r int; j int; cnt int; sa int; sb int; a uuid; b uuid;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'not_found'; end if;
  if t.format <> 'bracket' then raise exception 'not_bracket'; end if;
  if public.is_tournament_participant(p_tournament) then raise exception 'conflict_of_interest'; end if;
  if t.status not in ('registration_closed', 'ongoing') then raise exception 'invalid_state'; end if;
  if exists (select 1 from public.bracket_matches where tournament_id = p_tournament) then raise exception 'bracket_exists'; end if;

  select array_agg(id order by seed nulls last, created_at, id) into regs
  from public.registrations where tournament_id = p_tournament and status = 'approved';
  n := coalesce(cardinality(regs), 0);
  if n < 2 then raise exception 'not_enough_entrants'; end if;

  while size < n loop size := size * 2; rounds := rounds + 1; end loop;
  for r in 1..rounds loop
    tmp := '{}';
    foreach x in array ord loop tmp := tmp || x || ((2 ^ r)::int + 1 - x); end loop;
    ord := tmp;
  end loop;

  for r in 1..rounds loop
    cnt := size / (2 ^ r)::int;
    for j in 1..cnt loop
      a := null; b := null;
      if r = 1 then
        sa := ord[2 * j - 1]; sb := ord[2 * j];
        if sa <= n then a := regs[sa]; end if;
        if sb <= n then b := regs[sb]; end if;
      end if;
      insert into public.bracket_matches (tournament_id, round, slot, a_reg, b_reg, is_bye, winner_reg, status)
      values (p_tournament, r, j, a, b,
              r = 1 and ((a is null) <> (b is null)),
              case when r = 1 and (a is null) <> (b is null) then coalesce(a, b) end,
              case when r = 1 and (a is null) <> (b is null) then 'completed'
                   when a is not null and b is not null then 'ready' else 'pending' end);
    end loop;
  end loop;

  -- Os vencedores dos byes avançam logo (um UPDATE por lado, para cada destino receber um só valor).
  update public.bracket_matches nx set a_reg = m.winner_reg
  from public.bracket_matches m
  where m.tournament_id = p_tournament and m.round = 1 and m.is_bye and m.slot % 2 = 1
    and nx.tournament_id = p_tournament and nx.round = 2 and nx.slot = (m.slot + 1) / 2;
  update public.bracket_matches nx set b_reg = m.winner_reg
  from public.bracket_matches m
  where m.tournament_id = p_tournament and m.round = 1 and m.is_bye and m.slot % 2 = 0
    and nx.tournament_id = p_tournament and nx.round = 2 and nx.slot = (m.slot + 1) / 2;
  update public.bracket_matches set status = 'ready'
  where tournament_id = p_tournament and round = 2 and status = 'pending' and a_reg is not null and b_reg is not null;
end $$;

-- Regista o resultado de um confronto e faz avançar o vencedor.
create function public.report_bracket_result(p_match uuid, p_a_score int, p_b_score int) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.bracket_matches; t public.tournaments; nx public.bracket_matches; w uuid;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into m from public.bracket_matches where id = p_match for update;
  if not found then raise exception 'not_found'; end if;
  if public.is_tournament_participant(m.tournament_id) then raise exception 'conflict_of_interest'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if t.status <> 'ongoing' then raise exception 'tournament_not_ongoing'; end if;
  if m.is_bye or m.a_reg is null or m.b_reg is null then raise exception 'invalid_state'; end if;
  if p_a_score is null or p_b_score is null or p_a_score < 0 or p_b_score < 0 or p_a_score = p_b_score then
    raise exception 'invalid_score';
  end if;

  w := case when p_a_score > p_b_score then m.a_reg else m.b_reg end;
  select * into nx from public.bracket_matches
  where tournament_id = m.tournament_id and round = m.round + 1 and slot = (m.slot + 1) / 2 for update;
  if found and nx.status = 'completed' and m.winner_reg is distinct from w then raise exception 'next_match_started'; end if;

  update public.bracket_matches set a_score = p_a_score, b_score = p_b_score, winner_reg = w, status = 'completed' where id = m.id;
  if nx.id is not null then
    update public.bracket_matches set
      a_reg = case when m.slot % 2 = 1 then w else a_reg end,
      b_reg = case when m.slot % 2 = 0 then w else b_reg end
    where id = nx.id;
    update public.bracket_matches set status = 'ready'
    where id = nx.id and status = 'pending' and a_reg is not null and b_reg is not null;
  end if;
end $$;

create function public.schedule_bracket_match(p_match uuid, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  update public.bracket_matches set scheduled_at = p_at where id = p_match;
  if not found then raise exception 'not_found'; end if;
end $$;

create function public.reset_bracket(p_tournament uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.tournament_status;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select status into s from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'not_found'; end if;
  if s = 'finished' then raise exception 'tournament_closed'; end if;
  delete from public.bracket_matches where tournament_id = p_tournament;
end $$;

-- Encerrar: no formato por eliminação exige a final decidida.
create or replace function public.finish_tournament(p_tournament uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'not_found'; end if;
  if public.is_tournament_participant(p_tournament) then raise exception 'conflict_of_interest'; end if;
  if t.format = 'bracket' then
    if not exists (
      select 1 from public.bracket_matches b
      where b.tournament_id = p_tournament and b.slot = 1 and b.status = 'completed' and not b.is_bye
        and b.round = (select max(round) from public.bracket_matches where tournament_id = p_tournament)) then
      raise exception 'matches_pending';
    end if;
  elsif exists (select 1 from public.matches where tournament_id = p_tournament and status not in ('completed', 'cancelled')) then
    raise exception 'matches_pending';
  end if;
  update public.tournaments set status = 'finished', finished_at = now() where id = p_tournament;
  perform public.recompute_rankings(t.season_id, t.mode);
end $$;

-- ================================================================ classificação por campeonato e troféus
create view public.tournament_standings with (security_invoker = true) as
select t.id as tournament_id, r.id as registration_id, r.team_id, r.player_id,
       sum(mr.points)::int as points,
       (count(*) filter (where mr.placement = 1))::int as wins,
       sum(mr.kills)::int as kills,
       count(*)::int as matches_played,
       (rank() over (partition by t.id
                     order by sum(mr.points) desc, count(*) filter (where mr.placement = 1) desc, sum(mr.kills) desc))::int as position
from public.tournaments t
join public.matches m on m.tournament_id = t.id and m.results_published_at is not null
join public.match_results mr on mr.match_id = m.id
join public.registrations r on r.id = mr.registration_id
where t.format = 'points'
group by t.id, r.id, r.team_id, r.player_id;

create view public.tournament_champions with (security_invoker = true) as
select s.tournament_id, s.registration_id, s.team_id, s.player_id
from public.tournament_standings s
join public.tournaments t on t.id = s.tournament_id and t.status = 'finished'
where s.position = 1
union all
select b.tournament_id, b.winner_reg, r.team_id, r.player_id
from public.bracket_matches b
join public.tournaments t on t.id = b.tournament_id and t.format = 'bracket' and t.status = 'finished'
join public.registrations r on r.id = b.winner_reg
where b.status = 'completed' and not b.is_bye and b.slot = 1
  and b.round = (select max(x.round) from public.bracket_matches x where x.tournament_id = b.tournament_id);

-- ================================================================ conteúdo do site
create table public.banners (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  subtitle    text,
  image_url   text check (image_url is null or image_url ~ '^https://'),
  link_url    text check (link_url is null or link_url ~ '^(https://|/)'),
  cta_label   text,
  locale      text not null default 'all' check (locale in ('all', 'pt', 'en')),
  sort_order  int not null default 0,
  active      boolean not null default true,
  starts_at   timestamptz,
  ends_at     timestamptz,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.announcements (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null default 'announcement' check (kind in ('announcement', 'news')),
  title         text not null,
  body          text not null,
  locale        text not null default 'all' check (locale in ('all', 'pt', 'en')),
  pinned        boolean not null default false,
  published     boolean not null default true,
  published_at  timestamptz not null default now(),
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index announcements_published_idx on public.announcements (published, published_at desc);

create table public.sponsors (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  logo_url    text check (logo_url is null or logo_url ~ '^https://'),
  link_url    text check (link_url is null or link_url ~ '^https://'),
  tier        text not null default 'partner' check (tier in ('main', 'partner')),
  sort_order  int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create trigger audit_bracket      after insert or update or delete on public.bracket_matches for each row execute function public.audit_row();
create trigger audit_banners      after insert or update or delete on public.banners         for each row execute function public.audit_row();
create trigger audit_announcements after insert or update or delete on public.announcements  for each row execute function public.audit_row();
create trigger audit_sponsors     after insert or update or delete on public.sponsors        for each row execute function public.audit_row();

-- ================================================================ administração
create function public.admin_delete_team(p_team uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if exists (select 1 from public.registrations where team_id = p_team) then raise exception 'team_has_history'; end if;
  delete from public.teams where id = p_team;
  if not found then raise exception 'not_found'; end if;
end $$;

create function public.recompute_all_rankings() returns void
language plpgsql security definer set search_path = '' as $$
declare s record; m public.competition_mode;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  for s in select id from public.seasons loop
    foreach m in array enum_range(null::public.competition_mode) loop
      perform public.recompute_rankings(s.id, m);
    end loop;
  end loop;
end $$;

-- ================================================================ segurança
alter table public.bracket_matches enable row level security;
alter table public.banners         enable row level security;
alter table public.announcements   enable row level security;
alter table public.sponsors        enable row level security;

grant select on public.bracket_matches, public.banners, public.announcements, public.sponsors,
                public.tournament_standings, public.tournament_champions to anon, authenticated;
grant insert, update, delete on public.banners, public.announcements, public.sponsors to authenticated;

create policy bracket_read on public.bracket_matches for select to anon, authenticated
  using (public.tournament_visible(tournament_id));

create policy banners_read on public.banners for select to anon, authenticated
  using (public.is_staff() or (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())));
create policy banners_write on public.banners for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy announcements_read on public.announcements for select to anon, authenticated
  using (public.is_staff() or (published and published_at <= now()));
create policy announcements_write on public.announcements for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy sponsors_read on public.sponsors for select to anon, authenticated using (public.is_staff() or active);
create policy sponsors_write on public.sponsors for all to authenticated using (public.is_staff()) with check (public.is_staff());

revoke execute on function
  public.generate_bracket(uuid), public.report_bracket_result(uuid, int, int), public.schedule_bracket_match(uuid, timestamptz),
  public.reset_bracket(uuid), public.admin_delete_team(uuid), public.recompute_all_rankings()
  from public, anon, authenticated;
grant execute on function
  public.generate_bracket(uuid), public.report_bracket_result(uuid, int, int), public.schedule_bracket_match(uuid, timestamptz),
  public.reset_bracket(uuid), public.admin_delete_team(uuid), public.recompute_all_rankings()
  to authenticated;

-- FFCLAO · 0002 · Regras de negócio: ajudantes, gatilhos, funções (RPC) e rankings
-- Todas as escritas sensíveis passam por funções que validam permissões e estados.
-- Os erros usam códigos curtos (ex.: 'not_captain') que o site traduz.

-- ================================================================ ajudantes de permissão
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin')
$$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('organizer', 'admin'))
$$;

create function public.is_team_captain(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = p_team and player_id = auth.uid() and role = 'captain')
$$;

create function public.is_team_member(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = p_team and player_id = auth.uid())
$$;

-- O capitão pode ver o ID de jogo dos jogadores da sua equipa.
create function public.shares_team_as_captain(p_player uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members c
    join public.team_members m on m.team_id = c.team_id
    where c.player_id = auth.uid() and c.role = 'captain' and m.player_id = p_player)
$$;

create function public.can_view_registration(p_reg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.registrations r
    where r.id = p_reg
      and (r.status = 'approved'
           or public.is_staff()
           or r.submitted_by = auth.uid()
           or exists (select 1 from public.registration_members rm where rm.registration_id = r.id and rm.player_id = auth.uid())))
$$;

create function public.can_manage_registration(p_reg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.registrations r
    where r.id = p_reg
      and (r.submitted_by = auth.uid()
           or (r.team_id is not null and public.is_team_captain(r.team_id))))
$$;

create function public.tournament_visible(p_tournament uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tournaments t where t.id = p_tournament and (t.status <> 'draft' or public.is_staff()))
$$;

create function public.is_tournament_participant(p_tournament uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registration_members rm
                 where rm.tournament_id = p_tournament and rm.player_id = auth.uid() and rm.active)
$$;

create function public.is_approved_participant(p_tournament uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registration_members rm
                 join public.registrations r on r.id = rm.registration_id
                 where rm.tournament_id = p_tournament and rm.player_id = auth.uid() and rm.active and r.status = 'approved')
$$;

create function public.match_is_published(p_match uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.matches m where m.id = p_match and m.results_published_at is not null)
$$;

create function public.match_tournament_visible(p_match uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.matches m where m.id = p_match and public.tournament_visible(m.tournament_id))
$$;

create function public.match_visible_to_participant(p_match uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.matches m where m.id = p_match
                 and (public.is_staff() or public.is_approved_participant(m.tournament_id)))
$$;

-- ================================================================ notificações e auditoria
create function public.notify(p_user uuid, p_type text, p_payload jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, payload) values (p_user, p_type, p_payload)
$$;

create function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb;
begin
  j := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  insert into public.audit_log (actor_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce(j ->> 'id', concat_ws(':', j ->> 'match_id', j ->> 'registration_id', j ->> 'team_id', j ->> 'player_id', j ->> 'user_id', j ->> 'mode')),
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end);
  return null;
end $$;

create trigger audit_user_roles    after insert or update or delete on public.user_roles    for each row execute function public.audit_row();
create trigger audit_seasons       after insert or update or delete on public.seasons       for each row execute function public.audit_row();
create trigger audit_scoring       after insert or update or delete on public.scoring_rules for each row execute function public.audit_row();
create trigger audit_teams         after insert or update or delete on public.teams         for each row execute function public.audit_row();
create trigger audit_team_members  after insert or update or delete on public.team_members  for each row execute function public.audit_row();
create trigger audit_tournaments   after insert or update or delete on public.tournaments   for each row execute function public.audit_row();
create trigger audit_registrations after insert or update or delete on public.registrations for each row execute function public.audit_row();
create trigger audit_payments      after insert or update or delete on public.payments      for each row execute function public.audit_row();
create trigger audit_matches       after insert or update or delete on public.matches       for each row execute function public.audit_row();
create trigger audit_match_results after insert or update or delete on public.match_results for each row execute function public.audit_row();

-- ================================================================ novos utilizadores
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  nick text := nullif(trim(meta ->> 'nickname'), '');
  ctry text := upper(coalesce(nullif(trim(meta ->> 'country'), ''), 'AO'));
  ff   text := nullif(trim(meta ->> 'ff_id'), '');
begin
  if nick is null then nick := 'player' || substr(replace(new.id::text, '-', ''), 1, 8); end if;
  if ctry !~ '^[A-Z]{2}$' then ctry := 'AO'; end if;
  insert into public.profiles (id, nickname, country, locale)
  values (new.id, nick, ctry, case when meta ->> 'locale' = 'en' then 'en' else 'pt' end);
  insert into public.player_private (id, ff_id, email) values (new.id, ff, new.email);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.sync_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.player_private set email = new.email where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function public.sync_user_email();

-- O ID de jogo não pode mudar enquanto o jogador estiver em campeonatos em curso.
create function public.guard_ff_id() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ff_id is distinct from old.ff_id and exists (
      select 1 from public.registration_members rm
      join public.tournaments t on t.id = rm.tournament_id
      where rm.player_id = new.id and rm.active and t.status not in ('finished', 'cancelled')) then
    raise exception 'ff_id_locked';
  end if;
  return new;
end $$;
create trigger player_private_guard before update on public.player_private
  for each row execute function public.guard_ff_id();

-- ================================================================ campeonatos
create function public.tournaments_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if tg_op = 'INSERT' and new.created_by is null then new.created_by := auth.uid(); end if;

  n := case new.mode when '1x1' then 1 when '2x2' then 2 when '3x3' then 3 when '4x4' then 4 else null end;
  if n is not null then
    new.team_size_min := n;
    new.team_size_max := n;          -- formatos fixos: tamanho definido pela modalidade
  else
    new.team_size_min := coalesce(new.team_size_min, 1);   -- mapa aberto: 1 a 4 por omissão
    new.team_size_max := coalesce(new.team_size_max, 4);
  end if;

  if tg_op = 'UPDATE' then
    if (new.mode <> old.mode or new.season_id <> old.season_id)
       and exists (select 1 from public.registrations where tournament_id = old.id) then
      raise exception 'tournament_locked';
    end if;
    if old.status in ('finished', 'cancelled') and new.status <> old.status and not public.is_admin() then
      raise exception 'tournament_closed';
    end if;
  end if;
  return new;
end $$;
create trigger tournaments_defaults_trg before insert or update on public.tournaments
  for each row execute function public.tournaments_defaults();

-- ================================================================ pontuação
create function public.kill_points_for(p_tournament uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare t public.tournaments; kp int;
begin
  select * into t from public.tournaments where id = p_tournament;
  select kill_points into kp from public.scoring_rules where mode = t.mode;
  if t.scoring_override ? 'kill_points' then kp := (t.scoring_override ->> 'kill_points')::int; end if;
  return coalesce(kp, 1);
end $$;

create function public.match_points(p_tournament uuid, p_placement int, p_kills int) returns int
language plpgsql stable security definer set search_path = '' as $$
declare t public.tournaments; pp int[];
begin
  select * into t from public.tournaments where id = p_tournament;
  select placement_points into pp from public.scoring_rules where mode = t.mode;
  if t.scoring_override ? 'placement_points' then
    pp := array(select e::int from jsonb_array_elements_text(t.scoring_override -> 'placement_points') with ordinality as x (e, n) order by n);
  end if;
  return coalesce(pp[p_placement], 0) + p_kills * public.kill_points_for(p_tournament);
end $$;

-- ================================================================ resultados (proteção)
create function public.guard_match_results() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m record; r record; mid uuid := coalesce(new.match_id, old.match_id);
begin
  select tournament_id, results_published_at into m from public.matches where id = mid;
  if auth.uid() is not null then
    if not public.is_staff() then raise exception 'forbidden'; end if;
    if public.is_tournament_participant(m.tournament_id) then raise exception 'conflict_of_interest'; end if;
    if m.results_published_at is not null then raise exception 'results_locked'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;

  select tournament_id, status into r from public.registrations where id = new.registration_id;
  if r.tournament_id is distinct from m.tournament_id or r.status <> 'approved' then
    raise exception 'invalid_registration';
  end if;
  new.points := public.match_points(m.tournament_id, new.placement, new.kills);
  return new;
end $$;
create trigger match_results_guard before insert or update or delete on public.match_results
  for each row execute function public.guard_match_results();

create function public.guard_match_player_stats() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m record; mid uuid := coalesce(new.match_id, old.match_id);
begin
  select tournament_id, results_published_at into m from public.matches where id = mid;
  if auth.uid() is not null then
    if not public.is_staff() then raise exception 'forbidden'; end if;
    if public.is_tournament_participant(m.tournament_id) then raise exception 'conflict_of_interest'; end if;
    if m.results_published_at is not null then raise exception 'results_locked'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if not exists (select 1 from public.registrations r where r.id = new.registration_id and r.tournament_id = m.tournament_id and r.status = 'approved') then
    raise exception 'invalid_registration';
  end if;
  return new;
end $$;
create trigger match_player_stats_guard before insert or update or delete on public.match_player_stats
  for each row execute function public.guard_match_player_stats();

-- ================================================================ efeitos de inscrições e pagamentos
create function public.registrations_status_effects() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if new.status in ('rejected', 'withdrawn') then
      update public.registration_members set active = false where registration_id = new.id;
    end if;
    insert into public.notifications (user_id, type, payload)
    select rm.player_id, 'registration_' || new.status,
           jsonb_build_object('registration_id', new.id, 'tournament_id', new.tournament_id)
    from public.registration_members rm where rm.registration_id = new.id;
  end if;
  return null;
end $$;
create trigger registrations_status_effects_trg after update of status on public.registrations
  for each row execute function public.registrations_status_effects();

create function public.sync_registration_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rid uuid := coalesce(new.registration_id, old.registration_id);
  fee int; cur public.payment_status; confirmed int; pend boolean; refunded boolean; nxt public.payment_status;
begin
  select t.entry_fee_kz, r.payment_status into fee, cur
  from public.registrations r join public.tournaments t on t.id = r.tournament_id where r.id = rid;
  if not found or cur = 'waived' then return null; end if;

  select coalesce(sum(amount_kz) filter (where status = 'confirmed'), 0),
         coalesce(bool_or(status = 'pending'), false),
         coalesce(bool_or(status = 'refunded'), false)
    into confirmed, pend, refunded
  from public.payments where registration_id = rid;

  nxt := case when fee = 0 then 'not_required'
              when confirmed >= fee then 'confirmed'
              when pend then 'proof_submitted'
              when refunded then 'refunded'
              else 'unpaid' end;
  update public.registrations set payment_status = nxt where id = rid and payment_status <> nxt;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    perform public.notify(new.submitted_by, 'payment_' || new.status, jsonb_build_object('payment_id', new.id, 'registration_id', new.registration_id));
  end if;
  return null;
end $$;
create trigger payments_sync after insert or update or delete on public.payments
  for each row execute function public.sync_registration_payment();

create function public.notify_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(new.invited_player_id, 'team_invitation',
    jsonb_build_object('invitation_id', new.id, 'team_id', new.team_id, 'invited_by', new.invited_by));
  return null;
end $$;
create trigger team_invitations_notify after insert on public.team_invitations
  for each row execute function public.notify_invitation();

-- ================================================================ conta
-- Verificação antes do registo (é chamada sem sessão). Só diz se o valor já existe.
create function public.check_signup_available(p_nickname text, p_ff_id text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'nickname_taken', exists (select 1 from public.profiles where lower(nickname) = lower(trim(p_nickname))),
    'ff_id_taken', case when coalesce(trim(p_ff_id), '') = '' then false
                        else exists (select 1 from public.player_private where ff_id = trim(p_ff_id)) end)
$$;

-- ================================================================ equipas
create function public.create_team(p_name text, p_tag text, p_country text default 'AO') returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tid uuid;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if (select count(*) from public.team_members where player_id = uid and role = 'captain') >= 5 then
    raise exception 'too_many_teams';
  end if;
  begin
    insert into public.teams (name, tag, country, created_by)
    values (trim(p_name), trim(p_tag), upper(left(coalesce(nullif(trim(p_country), ''), 'AO'), 2)), uid)
    returning id into tid;
  exception
    when unique_violation then raise exception 'team_name_or_tag_taken';
    when check_violation then raise exception 'invalid_team_data';
  end;
  insert into public.team_members (team_id, player_id, role) values (tid, uid, 'captain');
  return tid;
end $$;

create function public.invite_player(p_team uuid, p_nickname text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); target uuid; inv uuid;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not public.is_team_captain(p_team) then raise exception 'not_captain'; end if;
  select id into target from public.profiles where lower(nickname) = lower(trim(p_nickname));
  if target is null then raise exception 'player_not_found'; end if;
  if target = uid then raise exception 'cannot_invite_self'; end if;
  if exists (select 1 from public.team_members where team_id = p_team and player_id = target) then raise exception 'already_member'; end if;
  if (select count(*) from public.team_members where team_id = p_team) >= 10 then raise exception 'roster_full'; end if;
  begin
    insert into public.team_invitations (team_id, invited_player_id, invited_by) values (p_team, target, uid) returning id into inv;
  exception when unique_violation then raise exception 'already_invited';
  end;
  return inv;
end $$;

create function public.respond_invitation(p_invitation uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); i public.team_invitations;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into i from public.team_invitations where id = p_invitation for update;
  if not found or i.invited_player_id <> uid then raise exception 'not_found'; end if;
  if i.status <> 'pending' then raise exception 'invitation_closed'; end if;
  if i.expires_at < now() then raise exception 'invitation_expired'; end if;
  if p_accept then
    if (select count(*) from public.team_members where team_id = i.team_id) >= 10 then raise exception 'roster_full'; end if;
    insert into public.team_members (team_id, player_id, role) values (i.team_id, uid, 'player') on conflict do nothing;
  end if;
  update public.team_invitations set status = case when p_accept then 'accepted' else 'declined' end::public.invitation_status,
         responded_at = now() where id = i.id;
end $$;

create function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.team_invitations;
begin
  select * into i from public.team_invitations where id = p_invitation for update;
  if not found then raise exception 'not_found'; end if;
  if not public.is_team_captain(i.team_id) then raise exception 'not_captain'; end if;
  if i.status <> 'pending' then raise exception 'invitation_closed'; end if;
  update public.team_invitations set status = 'revoked', responded_at = now() where id = i.id;
end $$;

create function public.leave_team(p_team uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.team_role;
begin
  select role into r from public.team_members where team_id = p_team and player_id = uid;
  if not found then raise exception 'not_member'; end if;
  if r = 'captain' then raise exception 'captain_must_transfer'; end if;
  delete from public.team_members where team_id = p_team and player_id = uid;
end $$;

create function public.remove_member(p_team uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team_captain(p_team) then raise exception 'not_captain'; end if;
  if p_player = auth.uid() then raise exception 'cannot_remove_self'; end if;
  delete from public.team_members where team_id = p_team and player_id = p_player;
  if not found then raise exception 'not_member'; end if;
end $$;

create function public.transfer_captain(p_team uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team_captain(p_team) then raise exception 'not_captain'; end if;
  if p_player = auth.uid() then raise exception 'already_captain'; end if;
  if not exists (select 1 from public.team_members where team_id = p_team and player_id = p_player) then raise exception 'not_member'; end if;
  update public.team_members set role = 'player'  where team_id = p_team and player_id = auth.uid();
  update public.team_members set role = 'captain' where team_id = p_team and player_id = p_player;
end $$;

create function public.disband_team(p_team uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team_captain(p_team) then raise exception 'not_captain'; end if;
  if exists (select 1 from public.registrations where team_id = p_team) then raise exception 'team_has_history'; end if;
  delete from public.teams where id = p_team;
end $$;

-- ================================================================ inscrições
create function public._assert_registration_open(t public.tournaments) returns void
language plpgsql stable set search_path = '' as $$
begin
  if t.id is null or t.status <> 'registration_open'
     or (t.registration_opens_at is not null and now() < t.registration_opens_at)
     or (t.registration_closes_at is not null and now() > t.registration_closes_at) then
    raise exception 'registration_closed';
  end if;
end $$;

create function public.register_team(p_tournament uuid, p_team uuid, p_players uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); t public.tournaments; n int; cnt int; reg uuid;
  st public.registration_status := 'pending';
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into t from public.tournaments where id = p_tournament for update;   -- serializa a contagem de vagas
  perform public._assert_registration_open(t);
  if t.mode = '1x1' then raise exception 'solo_tournament'; end if;
  if not public.is_team_captain(p_team) then raise exception 'not_captain'; end if;

  n := coalesce(cardinality(p_players), 0);
  if n <> (select count(distinct x) from unnest(p_players) x) then raise exception 'duplicate_players'; end if;
  if n < t.team_size_min or n > t.team_size_max then raise exception 'invalid_roster_size'; end if;
  if not (uid = any (p_players)) then raise exception 'captain_must_play'; end if;

  select count(*) into cnt from public.team_members where team_id = p_team and player_id = any (p_players);
  if cnt <> n then raise exception 'player_not_in_team'; end if;
  select count(*) into cnt from public.player_private where id = any (p_players) and ff_id is not null;
  if cnt <> n then raise exception 'missing_ff_id'; end if;
  if exists (select 1 from public.registration_members where tournament_id = p_tournament and active and player_id = any (p_players)) then
    raise exception 'player_already_registered';
  end if;
  if exists (select 1 from public.registrations where tournament_id = p_tournament and team_id = p_team and status not in ('withdrawn', 'rejected')) then
    raise exception 'team_already_registered';
  end if;

  select count(*) into cnt from public.registrations where tournament_id = p_tournament and status in ('pending', 'approved');
  if t.max_entries is not null and cnt >= t.max_entries then st := 'waitlist'; end if;

  insert into public.registrations (tournament_id, team_id, status, payment_status, submitted_by)
  values (p_tournament, p_team, st, case when t.entry_fee_kz > 0 then 'unpaid' else 'not_required' end::public.payment_status, uid)
  returning id into reg;
  insert into public.registration_members (registration_id, player_id, tournament_id, is_captain)
  select reg, p, p_tournament, p = uid from unnest(p_players) p;
  return reg;
end $$;

create function public.register_solo(p_tournament uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t public.tournaments; cnt int; reg uuid; st public.registration_status := 'pending';
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into t from public.tournaments where id = p_tournament for update;
  perform public._assert_registration_open(t);
  if t.mode <> '1x1' then raise exception 'team_tournament'; end if;
  if not exists (select 1 from public.player_private where id = uid and ff_id is not null) then raise exception 'missing_ff_id'; end if;
  if exists (select 1 from public.registration_members where tournament_id = p_tournament and active and player_id = uid) then
    raise exception 'player_already_registered';
  end if;
  select count(*) into cnt from public.registrations where tournament_id = p_tournament and status in ('pending', 'approved');
  if t.max_entries is not null and cnt >= t.max_entries then st := 'waitlist'; end if;

  insert into public.registrations (tournament_id, player_id, status, payment_status, submitted_by)
  values (p_tournament, uid, st, case when t.entry_fee_kz > 0 then 'unpaid' else 'not_required' end::public.payment_status, uid)
  returning id into reg;
  insert into public.registration_members (registration_id, player_id, tournament_id, is_captain) values (reg, uid, p_tournament, true);
  return reg;
end $$;

create function public.withdraw_registration(p_reg uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.registrations; ts public.tournament_status;
begin
  select * into r from public.registrations where id = p_reg for update;
  if not found or not public.can_manage_registration(p_reg) then raise exception 'forbidden'; end if;
  if r.status in ('withdrawn', 'rejected') then raise exception 'invalid_state'; end if;
  select status into ts from public.tournaments where id = r.tournament_id;
  if ts in ('ongoing', 'finished', 'cancelled') then raise exception 'too_late'; end if;
  update public.registrations set status = 'withdrawn' where id = p_reg;
end $$;

create function public.submit_payment(p_reg uuid, p_amount int, p_method text, p_reference text default null, p_proof_url text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.registrations; fee int; pid uuid;
begin
  select * into r from public.registrations where id = p_reg;
  if not found or not public.can_manage_registration(p_reg) then raise exception 'forbidden'; end if;
  if r.status not in ('pending', 'approved', 'waitlist') then raise exception 'invalid_state'; end if;
  select entry_fee_kz into fee from public.tournaments where id = r.tournament_id;
  if fee = 0 then raise exception 'payment_not_required'; end if;
  if coalesce(trim(p_reference), '') = '' and coalesce(trim(p_proof_url), '') = '' then raise exception 'reference_or_proof_required'; end if;
  if p_proof_url is not null and p_proof_url !~ '^https://' then raise exception 'invalid_proof_url'; end if;
  insert into public.payments (registration_id, amount_kz, method, reference, proof_url, submitted_by)
  values (p_reg, p_amount, p_method, nullif(trim(p_reference), ''), nullif(trim(p_proof_url), ''), auth.uid())
  returning id into pid;
  return pid;
exception when check_violation then raise exception 'invalid_payment_data';
end $$;

-- ================================================================ aprovação (organização)
-- Quem faz parte da inscrição nunca a pode avaliar (nem um administrador).
create function public.review_registration(p_reg uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.registrations; t public.tournaments; cnt int;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into r from public.registrations where id = p_reg for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.registration_members where registration_id = p_reg and player_id = auth.uid()) then
    raise exception 'conflict_of_interest';
  end if;
  select * into t from public.tournaments where id = r.tournament_id for update;

  if p_decision = 'approve' then
    if r.status not in ('pending', 'waitlist') then raise exception 'invalid_state'; end if;
    if r.payment_status not in ('not_required', 'confirmed', 'waived') then raise exception 'payment_required'; end if;
    select count(*) into cnt from public.registrations where tournament_id = t.id and status = 'approved';
    if t.max_entries is not null and cnt >= t.max_entries then raise exception 'tournament_full'; end if;
    update public.registrations set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note where id = p_reg;
  elsif p_decision = 'reject' then
    if r.status not in ('pending', 'waitlist', 'approved') then raise exception 'invalid_state'; end if;
    update public.registrations set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note where id = p_reg;
  elsif p_decision = 'waitlist' then
    if r.status <> 'pending' then raise exception 'invalid_state'; end if;
    update public.registrations set status = 'waitlist', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note where id = p_reg;
  else
    raise exception 'invalid_decision';
  end if;
end $$;

create function public.review_payment(p_payment uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.registration_members where registration_id = p.registration_id and player_id = auth.uid()) then
    raise exception 'conflict_of_interest';
  end if;
  if p_decision = 'confirm' and p.status = 'pending' then
    update public.payments set status = 'confirmed', reviewed_by = auth.uid(), reviewed_at = now(), note = p_note where id = p_payment;
  elsif p_decision = 'reject' and p.status = 'pending' then
    update public.payments set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), note = p_note where id = p_payment;
  elsif p_decision = 'refund' and p.status = 'confirmed' then
    update public.payments set status = 'refunded', reviewed_by = auth.uid(), reviewed_at = now(), note = p_note where id = p_payment;
  else
    raise exception 'invalid_state';
  end if;
end $$;

create function public.waive_payment(p_reg uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if exists (select 1 from public.registration_members where registration_id = p_reg and player_id = auth.uid()) then
    raise exception 'conflict_of_interest';
  end if;
  update public.registrations set payment_status = 'waived', review_note = coalesce(p_note, review_note) where id = p_reg;
  if not found then raise exception 'not_found'; end if;
end $$;

-- ================================================================ rankings
create function public.region_in_scope(p_tournament_region public.region_code, p_ranking_region public.region_code) returns boolean
language sql immutable set search_path = '' as $$
  select case p_ranking_region
           when 'global' then true
           when 'africa' then p_tournament_region in ('angola', 'africa')
           else p_tournament_region = 'angola' end
$$;

-- Recalcula todos os rankings de uma temporada e modalidade (Angola ⊂ África ⊂ Global).
-- 1x1: a entidade é o jogador. Restantes modalidades: equipas (pontos das partidas)
-- e jogadores (pontos = abates individuais x pontos por abate).
create function public.recompute_rankings(p_season uuid, p_mode public.competition_mode) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.region_code;
begin
  delete from public.rankings where season_id = p_season and mode = p_mode;
  foreach r in array enum_range(null::public.region_code) loop
    if p_mode = '1x1' then
      insert into public.rankings (season_id, mode, region, entity_type, entity_id, points, wins, kills, matches_played, position)
      select p_season, p_mode, r, 'player', x.eid, x.pts, x.wins, x.kills, x.mp,
             rank() over (order by x.pts desc, x.wins desc, x.kills desc)
      from (
        select reg.player_id as eid, sum(mr.points)::int as pts,
               (count(*) filter (where mr.placement = 1))::int as wins, sum(mr.kills)::int as kills, count(*)::int as mp
        from public.match_results mr
        join public.matches m on m.id = mr.match_id and m.results_published_at is not null
        join public.tournaments t on t.id = m.tournament_id and t.season_id = p_season and t.mode = p_mode
                                  and public.region_in_scope(t.region, r)
        join public.registrations reg on reg.id = mr.registration_id
        group by reg.player_id) x;
    else
      insert into public.rankings (season_id, mode, region, entity_type, entity_id, points, wins, kills, matches_played, position)
      select p_season, p_mode, r, 'team', x.eid, x.pts, x.wins, x.kills, x.mp,
             rank() over (order by x.pts desc, x.wins desc, x.kills desc)
      from (
        select reg.team_id as eid, sum(mr.points)::int as pts,
               (count(*) filter (where mr.placement = 1))::int as wins, sum(mr.kills)::int as kills, count(*)::int as mp
        from public.match_results mr
        join public.matches m on m.id = mr.match_id and m.results_published_at is not null
        join public.tournaments t on t.id = m.tournament_id and t.season_id = p_season and t.mode = p_mode
                                  and public.region_in_scope(t.region, r)
        join public.registrations reg on reg.id = mr.registration_id
        group by reg.team_id) x;

      insert into public.rankings (season_id, mode, region, entity_type, entity_id, points, wins, kills, matches_played, position)
      select p_season, p_mode, r, 'player', x.eid, x.pts, x.wins, x.kills, x.mp,
             rank() over (order by x.pts desc, x.wins desc, x.kills desc)
      from (
        select ps.player_id as eid, sum(ps.kills * public.kill_points_for(t.id))::int as pts,
               (count(*) filter (where mr.placement = 1))::int as wins, sum(ps.kills)::int as kills, count(*)::int as mp
        from public.match_player_stats ps
        join public.matches m on m.id = ps.match_id and m.results_published_at is not null
        join public.tournaments t on t.id = m.tournament_id and t.season_id = p_season and t.mode = p_mode
                                  and public.region_in_scope(t.region, r)
        join public.match_results mr on mr.match_id = ps.match_id and mr.registration_id = ps.registration_id
        group by ps.player_id) x;
    end if;
  end loop;
end $$;

create function public.publish_match_results(p_match uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.matches; t public.tournaments;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'not_found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if public.is_tournament_participant(t.id) then raise exception 'conflict_of_interest'; end if;
  if m.results_published_at is not null then raise exception 'already_published'; end if;
  if t.status <> 'ongoing' then raise exception 'tournament_not_ongoing'; end if;
  if not exists (select 1 from public.match_results where match_id = p_match) then raise exception 'no_results'; end if;
  update public.matches set results_published_at = now(), results_published_by = auth.uid(), status = 'completed' where id = p_match;
  perform public.recompute_rankings(t.season_id, t.mode);
end $$;

-- Correção de erros: só administradores. Despublica, a organização corrige e publica de novo.
create function public.unpublish_match_results(p_match uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.matches; t public.tournaments;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'not_found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if t.status = 'finished' then raise exception 'tournament_closed'; end if;
  update public.matches set results_published_at = null, results_published_by = null, status = 'live' where id = p_match;
  perform public.recompute_rankings(t.season_id, t.mode);
end $$;

create function public.finish_tournament(p_tournament uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'not_found'; end if;
  if public.is_tournament_participant(p_tournament) then raise exception 'conflict_of_interest'; end if;
  if exists (select 1 from public.matches where tournament_id = p_tournament and status not in ('completed', 'cancelled')) then
    raise exception 'matches_pending';
  end if;
  update public.tournaments set status = 'finished', finished_at = now() where id = p_tournament;
  perform public.recompute_rankings(t.season_id, t.mode);
end $$;

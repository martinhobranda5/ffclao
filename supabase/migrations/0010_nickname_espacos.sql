-- O nickname é guardado exatamente como foi escrito, incluindo espaços no início e no fim.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  nick text := nullif(meta ->> 'nickname', '');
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

create or replace function public.check_signup_available(p_nickname text, p_ff_id text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'nickname_taken', exists (select 1 from public.profiles where lower(nickname) = lower(p_nickname)),
    'ff_id_taken', case when coalesce(trim(p_ff_id), '') = '' then false
                        else exists (select 1 from public.player_private where ff_id = trim(p_ff_id)) end)
$$;

create or replace function public.invite_player(p_team uuid, p_nickname text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); target uuid; inv uuid;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not public.is_team_captain(p_team) then raise exception 'not_captain'; end if;
  select id into target from public.profiles where lower(nickname) = lower(p_nickname);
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

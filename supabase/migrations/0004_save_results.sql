-- FFCLAO · 0004 · Guardar resultados de uma partida de forma atómica
-- A organização envia, numa só chamada, a posição de cada inscrição e os abates de cada jogador.
-- Os abates da equipa são a soma dos abates dos jogadores (uma só fonte de verdade).
-- Formato de p_results:
--   [ { "registration_id": "...", "placement": 1, "players": [ { "player_id": "...", "kills": 3 } ] } ]

create function public.save_match_results(p_match uuid, p_results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  e jsonb; pl jsonb;
  reg uuid; place int; k int; total int;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'not_found'; end if;
  if public.is_tournament_participant(m.tournament_id) then raise exception 'conflict_of_interest'; end if;
  if m.results_published_at is not null then raise exception 'results_locked'; end if;
  if jsonb_typeof(p_results) is distinct from 'array' then raise exception 'invalid_input'; end if;

  if (select count(*) from jsonb_array_elements(p_results) x) <>
     (select count(distinct x ->> 'placement') from jsonb_array_elements(p_results) x) then
    raise exception 'duplicate_placement';
  end if;

  delete from public.match_player_stats where match_id = p_match;
  delete from public.match_results      where match_id = p_match;

  for e in select * from jsonb_array_elements(p_results) loop
    reg   := (e ->> 'registration_id')::uuid;
    place := (e ->> 'placement')::int;
    total := 0;
    for pl in select * from jsonb_array_elements(coalesce(e -> 'players', '[]'::jsonb)) loop
      k := coalesce((pl ->> 'kills')::int, 0);
      if k < 0 then raise exception 'invalid_input'; end if;
      total := total + k;
    end loop;
    insert into public.match_results (match_id, registration_id, placement, kills) values (p_match, reg, place, total);
    for pl in select * from jsonb_array_elements(coalesce(e -> 'players', '[]'::jsonb)) loop
      insert into public.match_player_stats (match_id, registration_id, player_id, kills)
      values (p_match, reg, (pl ->> 'player_id')::uuid, coalesce((pl ->> 'kills')::int, 0));
    end loop;
  end loop;

  update public.matches set status = case when status = 'scheduled' then 'live' else status end where id = p_match;
exception
  when invalid_text_representation or numeric_value_out_of_range then raise exception 'invalid_input';
  when foreign_key_violation then raise exception 'invalid_registration';
end $$;

revoke execute on function public.save_match_results(uuid, jsonb) from public, anon, authenticated;
grant  execute on function public.save_match_results(uuid, jsonb) to authenticated;

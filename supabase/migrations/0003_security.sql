-- FFCLAO · 0003 · Segurança: RLS, privilégios de tabelas e permissões das funções
-- Princípio: o site (chave pública) só lê dados permitidos e executa funções (RPC) que validam tudo.
-- Quase nenhuma escrita direta. Quem tem a chave de serviço (servidor) ignora RLS.

-- ================================================================ privilégios base
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- Objetos criados no futuro não ficam abertos por omissão.
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

-- ================================================================ ligar RLS
alter table public.profiles             enable row level security;
alter table public.player_private       enable row level security;
alter table public.user_roles           enable row level security;
alter table public.seasons              enable row level security;
alter table public.scoring_rules        enable row level security;
alter table public.teams                enable row level security;
alter table public.team_members         enable row level security;
alter table public.team_invitations     enable row level security;
alter table public.tournaments          enable row level security;
alter table public.registrations        enable row level security;
alter table public.registration_members enable row level security;
alter table public.payments             enable row level security;
alter table public.matches              enable row level security;
alter table public.match_rooms          enable row level security;
alter table public.match_results        enable row level security;
alter table public.match_player_stats   enable row level security;
alter table public.rankings             enable row level security;
alter table public.notifications        enable row level security;
alter table public.audit_log            enable row level security;

-- ================================================================ privilégios por tabela / coluna
-- Leitura pública (a visibilidade fina é decidida pelas políticas abaixo)
grant select on public.profiles, public.seasons, public.scoring_rules, public.teams, public.team_members,
                public.tournaments, public.matches, public.match_results, public.match_player_stats,
                public.rankings, public.registrations, public.registration_members
  to anon, authenticated;

-- Leitura só com sessão
grant select on public.player_private, public.user_roles, public.team_invitations, public.payments,
                public.match_rooms, public.notifications, public.audit_log
  to authenticated;

-- Escritas diretas (o resto passa pelas funções RPC)
grant update (nickname, country, avatar_url, bio, locale) on public.profiles to authenticated;
grant update (ff_id)                                      on public.player_private to authenticated;
grant update (name, tag, logo_url, country)               on public.teams to authenticated;
grant update (read_at)                                    on public.notifications to authenticated;
grant delete                                              on public.notifications to authenticated;

grant insert, update, delete on public.user_roles, public.seasons, public.scoring_rules to authenticated;
grant insert, update, delete on public.tournaments to authenticated;
grant update (seed)          on public.registrations to authenticated;

grant insert (tournament_id, round, match_no, scheduled_at, map_name, status) on public.matches to authenticated;
grant update (round, match_no, scheduled_at, map_name, status)                on public.matches to authenticated;
grant delete                                                                  on public.matches to authenticated;

grant insert, update, delete on public.match_rooms, public.match_results, public.match_player_stats to authenticated;

-- ================================================================ políticas
-- profiles
create policy profiles_read   on public.profiles for select to anon, authenticated using (true);
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- player_private: o próprio, a organização e o capitão da mesma equipa
create policy private_read on public.player_private for select to authenticated
  using (id = auth.uid() or public.is_staff() or public.shares_team_as_captain(id));
create policy private_update on public.player_private for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- user_roles: cada um vê o seu; só administradores gerem
create policy roles_read  on public.user_roles for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy roles_write on public.user_roles for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- temporadas e pontuação
create policy seasons_read  on public.seasons for select to anon, authenticated using (true);
create policy seasons_write on public.seasons for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy scoring_read  on public.scoring_rules for select to anon, authenticated using (true);
create policy scoring_write on public.scoring_rules for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- equipas
create policy teams_read   on public.teams for select to anon, authenticated using (true);
create policy teams_update on public.teams for update to authenticated
  using (public.is_team_captain(id)) with check (public.is_team_captain(id));
create policy team_members_read on public.team_members for select to anon, authenticated using (true);
create policy invitations_read on public.team_invitations for select to authenticated
  using (invited_player_id = auth.uid() or public.is_team_captain(team_id) or public.is_staff());

-- campeonatos
create policy tournaments_read   on public.tournaments for select to anon, authenticated
  using (status <> 'draft' or public.is_staff());
create policy tournaments_insert on public.tournaments for insert to authenticated with check (public.is_staff());
create policy tournaments_update on public.tournaments for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy tournaments_delete on public.tournaments for delete to authenticated
  using (public.is_admin() and not exists (select 1 from public.registrations r where r.tournament_id = id));

-- inscrições e planteis
create policy registrations_read on public.registrations for select to anon, authenticated
  using (public.can_view_registration(id));
create policy registrations_seed on public.registrations for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy reg_members_read on public.registration_members for select to anon, authenticated
  using (public.can_view_registration(registration_id));

-- pagamentos: quem submeteu, o capitão e a organização
create policy payments_read on public.payments for select to authenticated
  using (public.is_staff() or submitted_by = auth.uid() or public.can_manage_registration(registration_id));

-- partidas, salas e resultados
create policy matches_read on public.matches for select to anon, authenticated using (public.tournament_visible(tournament_id));
create policy matches_write on public.matches for all to authenticated
  using (public.is_staff() and not public.is_tournament_participant(tournament_id))
  with check (public.is_staff() and not public.is_tournament_participant(tournament_id));

create policy rooms_read  on public.match_rooms for select to authenticated using (public.match_visible_to_participant(match_id));
create policy rooms_write on public.match_rooms for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy results_read on public.match_results for select to anon, authenticated
  using (public.is_staff() or (public.match_is_published(match_id) and public.match_tournament_visible(match_id)));
create policy results_write on public.match_results for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy pstats_read on public.match_player_stats for select to anon, authenticated
  using (public.is_staff() or (public.match_is_published(match_id) and public.match_tournament_visible(match_id)));
create policy pstats_write on public.match_player_stats for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- rankings (só o servidor os escreve, através das funções)
create policy rankings_read on public.rankings for select to anon, authenticated using (true);

-- notificações: só as próprias
create policy notifications_read   on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- auditoria: só administradores leem; ninguém escreve diretamente
create policy audit_read on public.audit_log for select to authenticated using (public.is_admin());

-- ================================================================ permissões das funções
-- Ajudantes usados pelas políticas (precisam de ser executáveis por quem lê).
grant execute on function
  public.is_admin(), public.is_staff(), public.is_team_captain(uuid), public.is_team_member(uuid),
  public.shares_team_as_captain(uuid), public.can_view_registration(uuid), public.can_manage_registration(uuid),
  public.tournament_visible(uuid), public.is_tournament_participant(uuid), public.is_approved_participant(uuid),
  public.match_is_published(uuid), public.match_tournament_visible(uuid), public.match_visible_to_participant(uuid),
  public.region_in_scope(public.region_code, public.region_code)
  to anon, authenticated;

-- Verificação antes do registo (sem sessão).
grant execute on function public.check_signup_available(text, text) to anon, authenticated;

-- Ações do utilizador com sessão (cada função valida permissões e estado).
grant execute on function
  public.create_team(text, text, text),
  public.invite_player(uuid, text),
  public.respond_invitation(uuid, boolean),
  public.revoke_invitation(uuid),
  public.leave_team(uuid),
  public.remove_member(uuid, uuid),
  public.transfer_captain(uuid, uuid),
  public.disband_team(uuid),
  public.register_team(uuid, uuid, uuid[]),
  public.register_solo(uuid),
  public.withdraw_registration(uuid),
  public.submit_payment(uuid, int, text, text, text),
  public.review_registration(uuid, text, text),
  public.review_payment(uuid, text, text),
  public.waive_payment(uuid, text),
  public.publish_match_results(uuid),
  public.unpublish_match_results(uuid),
  public.finish_tournament(uuid)
  to authenticated;

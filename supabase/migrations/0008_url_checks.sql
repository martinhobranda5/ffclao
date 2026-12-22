-- FFCLAO · 0008 · Endereços de imagem: só https e sem caracteres que possam partir CSS/HTML
-- Antes disto, teams.logo_url e profiles.avatar_url aceitavam qualquer texto (o capitão edita logo_url diretamente).
-- "not valid": não revalida linhas antigas (para não falhar em dados já existentes), mas aplica-se a todas as escritas novas.

alter table public.teams
  add constraint teams_logo_url_https check (logo_url is null or logo_url ~ '^https://[^[:space:]"''()<>\\]+$') not valid;
alter table public.profiles
  add constraint profiles_avatar_url_https check (avatar_url is null or avatar_url ~ '^https://[^[:space:]"''()<>\\]+$') not valid;

-- Banners entram num url(...) de CSS: também não podem ter espaços, aspas ou parênteses.
alter table public.banners
  add constraint banners_image_url_safe check (image_url is null or image_url ~ '^https://[^[:space:]"''()<>\\]+$') not valid;
alter table public.sponsors
  add constraint sponsors_logo_url_safe check (logo_url is null or logo_url ~ '^https://[^[:space:]"''()<>\\]+$') not valid;

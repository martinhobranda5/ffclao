-- FFCLAO · 0006 · Imagens (Supabase Storage)
-- Um só bucket público "media" (leitura aberta, escrita controlada):
--   banners/, sponsors/, tournaments/  -> organização
--   teams/<id_da_equipa>/              -> organização ou capitão dessa equipa
--   avatars/<id_do_utilizador>/        -> o próprio utilizador
-- Só imagens, até 3 MB.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 3145728, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = 3145728,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

create function public.can_write_media(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then false
    when public.is_staff() then true
    when (storage.foldername(p_path))[1] = 'avatars' then (storage.foldername(p_path))[2] = auth.uid()::text
    when (storage.foldername(p_path))[1] = 'teams' then
      case when (storage.foldername(p_path))[2] ~ '^[0-9a-f-]{36}$'
           then public.is_team_captain(((storage.foldername(p_path))[2])::uuid) else false end
    else false end
$$;
revoke execute on function public.can_write_media(text) from public, anon, authenticated;
grant  execute on function public.can_write_media(text) to authenticated;

create policy media_read   on storage.objects for select to anon, authenticated using (bucket_id = 'media');
create policy media_insert on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.can_write_media(name));
create policy media_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.can_write_media(name)) with check (bucket_id = 'media' and public.can_write_media(name));
create policy media_delete on storage.objects for delete to authenticated using (bucket_id = 'media' and public.can_write_media(name));

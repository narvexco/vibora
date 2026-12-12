-- Public freelancer avatars. Apply once in the Supabase SQL Editor.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vibora-avatars', 'vibora-avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can view Vibora freelancer avatars" on storage.objects;
create policy "Anyone can view Vibora freelancer avatars"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'vibora-avatars');

drop policy if exists "Freelancers upload their own Vibora avatar" on storage.objects;
create policy "Freelancers upload their own Vibora avatar"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'vibora-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'freelancer')
  );

drop policy if exists "Freelancers update their own Vibora avatar" on storage.objects;
create policy "Freelancers update their own Vibora avatar"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'vibora-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'freelancer')
  )
  with check (
    bucket_id = 'vibora-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'freelancer')
  );

drop policy if exists "Freelancers remove their own Vibora avatar" on storage.objects;
create policy "Freelancers remove their own Vibora avatar"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'vibora-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'freelancer')
  );

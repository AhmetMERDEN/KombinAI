insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe-photos', 'wardrobe-photos', false, 5242880, array['image/jpeg']);

-- Yolu INSERT ... RETURNING ile alan sunucu aynı anahtara JPEG yükler.
create function public.assign_photo_path()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_table_name = 'garments' then
    if new.draft_id is not null then
      select photo_path into new.photo_path from public.photo_drafts
      where account_id = new.account_id and id = new.draft_id;
      if not found then
        raise foreign_key_violation using message = 'Hesaba ait taslak bulunamadı.';
      end if;
      return new;
    end if;
  end if;

  new.photo_path := new.account_id::text || '/' || gen_random_uuid()::text || '.jpg';
  return new;
end;
$$;

revoke execute on function public.assign_photo_path() from public, anon, authenticated;
create trigger assign_draft_photo before insert on public.photo_drafts
  for each row execute function public.assign_photo_path();
create trigger assign_garment_photo before insert on public.garments
  for each row execute function public.assign_photo_path();

-- SELECT tek başına imzalı bağlantı üretimine de izin verir.
-- https://supabase.com/docs/guides/storage/security/permissions
create policy download_wardrobe_photo on storage.objects for select to authenticated
using (
  bucket_id = 'wardrobe-photos'
  and storage.allow_only_operation('storage.object.get_authenticated')
  and (storage.foldername(name))[1] = (select id::text from public.accounts)
  and (
    exists (select 1 from public.garments where photo_path = storage.objects.name)
    or exists (select 1 from public.photo_drafts
               where photo_path = storage.objects.name and expires_at > now())
  )
);

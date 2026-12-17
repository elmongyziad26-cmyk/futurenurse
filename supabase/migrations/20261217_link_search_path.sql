-- the minting function needs pgcrypto's random bytes, which live in the extensions schema
alter function public.admin_password_link(uuid, int) set search_path = public, extensions;

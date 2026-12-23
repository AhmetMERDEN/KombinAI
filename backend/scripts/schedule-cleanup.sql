-- Run as postgres after configuring Vault and deploying cleanup-media.
-- https://supabase.com/docs/guides/functions/schedule-functions
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('kombinai-cleanup-media', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://' || project.decrypted_secret || '.supabase.co/functions/v1/cleanup-media',
    headers := jsonb_build_object('Authorization', 'Bearer ' || token.decrypted_secret),
    timeout_milliseconds := 30000
  )
  from vault.decrypted_secrets project, vault.decrypted_secrets token
  where project.name = 'cleanup_project_ref' and project.decrypted_secret ~ '^[a-z0-9]+$'
    and token.name = 'cleanup_service_role';
$job$);

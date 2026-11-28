// Removes photos of faded/deleted letters and photos stranded in abandoned
// drafts. Called every minute (when there is work) by public.run_scheduled_jobs()
// through pg_net, with the x-cron-secret header. JWT verification is off for
// this function (supabase/config.jsonc); the shared secret is checked instead.
// Secrets: CRON_SECRET (must match the Vault secret waffles_cron_secret)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleCleanup } from '../_shared/cleanup.js';

const admin = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? '',
  { auth: { persistSession: false } }
);

Deno.serve((req) =>
  handleCleanup(req, {
    cronSecret: Deno.env.get('CRON_SECRET'),
    listPaths: async () => {
      const { data, error } = await admin.rpc('photos_to_clean', { p_limit: 200 });
      if (error) throw error;
      return (data ?? []).map((row: unknown) => (typeof row === 'string' ? row : Object.values(row as object)[0]));
    },
    removePaths: async (paths: string[]) => {
      const { error } = await admin.storage.from('letter-photos').remove(paths);
      if (error) throw error;
    },
    markCleaned: async (paths: string[]) => {
      const { error } = await admin.rpc('photos_cleaned', { p_paths: paths });
      if (error) throw error;
    },
  })
);

// Deletes the signed-in user's account (Settings → Delete account).
// JWT verification stays on; the token is checked again here and only that
// user is deleted.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleDeleteAccount } from '../_shared/account.js';

const admin = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? '',
  { auth: { persistSession: false } }
);

Deno.serve((req) =>
  handleDeleteAccount(req, {
    getUserId: async (token: string) => {
      const { data, error } = await admin.auth.getUser(token);
      return error || !data?.user ? null : data.user.id;
    },
    deleteUser: async (id: string) => {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) throw error;
    },
  })
);

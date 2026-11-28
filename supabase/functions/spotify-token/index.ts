// Token swap / refresh endpoints for the Spotify mobile SDKs:
//   https://<project>.supabase.co/functions/v1/spotify-token/swap
//   https://<project>.supabase.co/functions/v1/spotify-token/refresh
// The SDK calls these directly (no Supabase JWT), so verify_jwt is off for this
// function in supabase/config.jsonc. The client secret never leaves the server.
// Secrets: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REDIRECT_URI
import { handleToken } from '../_shared/spotify.js';

const config = {
  clientId: Deno.env.get('SPOTIFY_CLIENT_ID'),
  clientSecret: Deno.env.get('SPOTIFY_CLIENT_SECRET'),
  redirectUri: Deno.env.get('SPOTIFY_REDIRECT_URI') || 'waffles://spotify-callback',
};

Deno.serve((req) => handleToken(req, config));

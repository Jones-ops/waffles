// Song search for the record crate. Requires a signed-in user (verify_jwt on).
// Secrets: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET
import { createSpotifyClient, handleSearch } from '../_shared/spotify.js';

const client = createSpotifyClient({
  clientId: Deno.env.get('SPOTIFY_CLIENT_ID'),
  clientSecret: Deno.env.get('SPOTIFY_CLIENT_SECRET'),
});

Deno.serve((req) => handleSearch(req, client));

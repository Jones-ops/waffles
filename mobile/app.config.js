// Extends app.json with settings that come from the environment (mobile/.env).
//
// EXPO_PUBLIC_SPOTIFY_CLIENT_ID — your Spotify app's Client ID (not secret).
// The redirect URI registered in the Spotify dashboard must be
// waffles://spotify-callback. Without a client ID the app still builds; songs
// then play through the Spotify embed instead of the Spotify app.
const SPOTIFY_REDIRECT_HOST = 'spotify-callback';

module.exports = ({ config }) => {
  const clientID = process.env.EXPO_PUBLIC_SPOTIFY_CLIENT_ID || 'spotify-client-id-not-set';
  return {
    ...config,
    plugins: [
      ...(config.plugins || []),
      ['@wwdrew/expo-spotify-sdk', { clientID, scheme: config.scheme, host: SPOTIFY_REDIRECT_HOST }],
    ],
  };
};

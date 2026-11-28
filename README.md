# Waffles

A skeuomorphic letter-writing app for two people. Letters are typed but appear as handwriting on paper, sealed with wax and delivered to a shared mailbox.

- **mobile/**: React Native (Expo SDK 58, JavaScript, development build)
- **supabase/**: database schema, security policies, functions and seed data

Product spec: [SPEC.md](SPEC.md). The backend is Supabase instead of the spec's original Node/MongoDB stack.

## Status

**Built (MVP, step 1 of 5):**
- Email and password accounts
- Pairing with invite codes and `waffles://join/CODE` links
- A typed composer that shows the letter as handwriting, with six fonts, six inks, five papers, three sizes and the natural wobble effect
- Drafts that autosave on the phone every 2 seconds and sync to Supabase
- Instant send
- A real-time mailbox with filters, search, pagination and long-press to favourite
- A reader that splits letters into pages and supports reply (with a quoted note), favourite and keep
- Skeleton screens, the orbit loader, paper-note toasts and torn-paper error notes

**Next:**
2. Skeuomorphic polish: real textures, the full envelope-opening and Seal & Send animations, page curl
3. Spotify: search through an Edge Function, the record player, App Remote playback with the Embed fallback
4. Scheduled delivery with pg_cron, push notifications, read-once and fading letters, screenshot blocking
5. Sounds, haptics settings, candlelight dark mode, PDF export, offline send queue, accessibility and performance pass

Read-once and fading letters can already be stored and are displayed with a black seal and ⏳ badge, but they don't disappear yet. That arrives in step 4. The app currently sends every letter as "keep forever, deliver instantly".

## Architecture

```
mobile (Expo)                         Supabase
  supabase-js ── Auth ─────────────▶  auth.users ──trigger──▶ profiles
              ── RPC ──────────────▶  SQL functions (send_letter, join_correspondence, …)
              ── table reads ──────▶  Postgres + row-level security
              ◀─ Realtime ─────────   postgres_changes on letters / members
```

**Security.** Every table has row-level security, so a user only ever sees:
- correspondences they belong to
- profiles of people they share a correspondence with
- letters they sent, or letters delivered to them
- their own favourite/keep marks and drafts

Clients can write directly only to their own drafts and to three profile columns. Every other write goes through a `security definer` function that checks the rules: two members max, only the recipient marks a letter read or keeps it, kept letters can't be deleted, styles are validated. Functions set `search_path = ''`. The app holds only the publishable key, and sessions are AES-encrypted on the device with the key held in the iOS Keychain / Android Keystore (`src/lib/supabase.js`).

**Handwriting.** `src/lib/handwriting.js` wraps text into lines using each font's average glyph width, splits the lines into pages, and gives each word a rotation (±1.5°), baseline shift (±2 px) and letter-spacing variation. These come from a PRNG seeded by the letter's id, which the database stores in `style.seed`, so both phones render identical handwriting. Letter text is sized by the app, including the system font scale, so page splitting accounts for Dynamic Type. Each page is exposed to screen readers as plain text.

**Animation.** Reanimated 4 shared values run on the UI thread: spring presses on brass buttons, envelope lift, the drawer sheet, pinned notes dropping in and swinging, the seal-crack and letter-rise opening, the orbit loader and the skeleton shimmer. With the OS reduced-motion setting on, these become 200 ms fades, the loader pulses in place, and screen transitions use crossfades.

## Setup

### 1. Supabase

**Local (needs Docker):**
```bash
npx supabase start        # prints API URL and publishable key
npx supabase db reset     # applies migrations + seed.sql
```
Demo accounts: `ada@waffles.test` / `ben@waffles.test`, password `waffles123`.

**Hosted:**
1. Create a project at supabase.com.
2. Run `npx supabase link --project-ref <ref>`, then `npx supabase db push`. Don't run `seed.sql` against production.
3. Go to Authentication → URL Configuration and add `waffles://**` to the redirect URLs.
4. Email confirmation is on by default for hosted projects, and the app tells people to check their inbox. To skip it during development, turn off "Confirm email".

### 2. Mobile

```bash
cd mobile
npm install
cp .env.example .env      # fill in EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_KEY
```

The app needs a **development build**, not Expo Go:

| Target | Command |
|---|---|
| Android emulator / USB device | `npx expo run:android` (needs Android Studio) |
| iOS simulator | `npx expo run:ios` (needs macOS and Xcode) |
| Cloud build, install on a real phone | `npx eas-cli@latest build --profile development --platform android` (or `ios`) |

Then start Metro with `npx expo start --dev-client`.

**Reaching a local Supabase from a device.** The Android emulator sees your computer as `10.0.2.2`, so set `EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321`. A real phone needs your computer's LAN IP, for example `http://192.168.1.20:54321`, on the same Wi-Fi network.

**Try it with two people.** Sign in as Ada on one device and Ben on another; a letter sent by one arrives live in the other's mailbox. Or create a fresh account, tap "Start a correspondence", and share the code.

### 3. Tests

```bash
cd supabase/tests/pglite && npm install && npm test   # schema, RLS and functions in Postgres (PGlite, no Docker)
cd mobile && npm test                                  # handwriting layout and pagination
```

The database tests run the real migration and seed against Postgres compiled to WebAssembly. A small stand-in plays the part of Supabase's `auth` schema and roles. The tests act as different signed-in users to check the visibility rules and every function.

## Spotify Developer Dashboard (for step 3)

Create an app at developer.spotify.com/dashboard:
- **Redirect URI:** `waffles://spotify-callback`
- **Android package:** `com.waffles.app`. For the SHA-1 fingerprint of your signing key, run `npx eas-cli credentials` (EAS builds) or `./gradlew signingReport` in `android/` (local builds).
- **iOS bundle ID:** `com.waffles.app`

The client secret will live only in Supabase (`npx supabase secrets set SPOTIFY_CLIENT_SECRET=…`) for the search Edge Function, and never in the app.

Change `com.waffles.app` in [mobile/app.json](mobile/app.json) to an ID you own before your first store build.

## Release builds (EAS)

```bash
cd mobile
npx eas-cli@latest build --profile production --platform android   # .aab for Play Store
npx eas-cli@latest build --profile production --platform ios       # for App Store Connect
npx eas-cli@latest submit --platform android|ios
```

EAS manages signing keys and auto-increments build numbers (`mobile/eas.json`). Set the two `EXPO_PUBLIC_SUPABASE_*` values as EAS environment variables for the production profile.

## Layout

```
mobile/
  App.js                      fonts, session restore, deep links, providers
  src/components/             BrassButton, PaperSheet, Envelope, WaxSeal, OrbitLoader,
                              SkeletonEnvelope, SkeletonLetter, DrawerSheet, HandwrittenLetter, …
  src/screens/                Launch, Welcome, Auth, Desk, Pairing, Mailbox, Reader, Composer, Settings
  src/lib/                    supabase client, api, drafts autosave, realtime, handwriting layout
  src/theme/                  design tokens, fonts, stationery catalogue
  assets/icon-src/            editable SVG sources for the app icon
supabase/
  migrations/                 schema, RLS policies, functions
  seed.sql                    demo users and letters
  tests/pglite/               database tests
```

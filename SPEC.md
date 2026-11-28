# Build "Waffles": a skeuomorphic letter-writing app for two people

Build a cross-platform mobile app for Android and iOS called **Waffles**. Two people exchange letters with each other. Letters are typed on the keyboard but shown in a handwritten style on realistic paper. A Spotify song can be attached so the reader hears it while reading. The app should feel like a physical object: a wooden writing desk, paper, envelopes, wax seals, and a vintage record player.

> **Change (2026-11-28): the backend is Supabase, not Node/Express/MongoDB.**
> Supabase Auth replaces the custom JWT/bcrypt auth; Postgres with row-level security replaces MongoDB/Mongoose;
> database functions replace the REST endpoints in §5; Supabase Realtime replaces Socket.IO; Edge Functions
> (Spotify search, push) and pg_cron (scheduled delivery, fading) replace the Express routes and node-cron.
> Sections 1, 5, 6 and 8 below still describe the original stack; README.md describes what is built.

## 1. Tech stack

- **Mobile:** React Native with JavaScript (no TypeScript), using Expo with a development build (expo-dev-client). A dev build is needed because the Spotify SDK uses native code that Expo Go can't run.
- **Animation:** react-native-reanimated (v3), react-native-gesture-handler, react-native-svg, expo-linear-gradient, expo-blur, expo-haptics. Lottie (lottie-react-native) is optional for complex effects.
- **Navigation:** React Navigation (native stack) with custom transitions.
- **State and data:** React Context or Zustand for app state, TanStack Query for server data, AsyncStorage for drafts, expo-secure-store for tokens.
- **Backend:** Node.js + Express, REST API, Socket.IO for real-time letter delivery, node-cron for scheduled jobs.
- **Database:** MongoDB with Mongoose.
- **Auth:** email + password, bcrypt hashing, JWT access + refresh tokens.
- **Push notifications:** Expo Notifications (FCM on Android, APNs on iOS).
- **Music:** Spotify Web API (search, called through the Node backend) + Spotify App Remote SDK (react-native-spotify-remote) for full playback + Spotify Embed in react-native-webview as a fallback.
- **Export:** react-native-view-shot, expo-print, expo-sharing.

## 2. Core features

### 2.1 Accounts and pairing
- Sign up and log in with email + password.
- A user creates a correspondence and gets a 6-character invite code and a shareable deep link (`waffles://join/ABC123`).
- The second person joins with the code. Each correspondence has exactly two members.
- No public profiles, search, or discovery.
- A user can belong to several correspondences, each a separate "drawer" in their desk.

### 2.2 Writing a letter (typed, shown as handwriting)
- The editor looks like a sheet of paper on a wooden desk. The user types with the normal keyboard.
- Text shows live in a handwriting font as they type.
- Bundle at least 6 handwriting fonts via expo-font: Caveat, Homemade Apple, Dancing Script, Indie Flower, Shadows Into Light, Reenie Beanie.
- Style options, chosen from a skeuomorphic "stationery drawer" bottom sheet:
  - Ink: black, navy, sepia, forest green, burgundy, violet (shown as glass ink bottles)
  - Paper: cream, lined, grid, parchment, aged/torn edge (shown as a stack of sheets)
  - Font size: small, medium, large
  - Natural handwriting effect: slight random rotation (±1.5°), baseline wobble (±2px), and letter-spacing variation per word, seeded by the letter ID so it renders the same on both phones
- Letter parts: greeting ("Dear ___,"), body, closing ("With love,"), signature (in a signature-style font).
- Long letters automatically split across multiple pages.
- Drafts autosave locally every 2 seconds and sync to the server.
- "Reply" opens a new letter with a small clipped note quoting the letter being answered.

### 2.3 Attaching a Spotify song
- "Add a song 🎵" opens a search sheet styled like a record crate. Results show album art (as vinyl sleeves), title, artist, and duration.
- The mobile app calls the Node backend, which calls the Spotify Web API search using Client Credentials. The Spotify client secret never ships in the app.
- The sender picks a start time (for example, skip to the chorus) and whether to loop.
- Save on the letter: `music: { spotifyTrackId, spotifyUri, title, artist, albumArtUrl, durationMs, startAtMs, loop }`. Store only metadata, never audio.
- Playback when reading:
  - Spotify Premium + Spotify app installed: connect via the Spotify App Remote SDK, play the full track from `startAtMs`, and control play/pause from the in-app record player.
  - Otherwise: show the Spotify Embed player (`https://open.spotify.com/embed/track/{id}`) in a hidden or small WebView, which plays a preview or the full song if the user is logged into Spotify. Also show an "Open in Spotify" button using a deep link (`spotify:track:{id}`) with a web URL fallback.
- The music fades in after the envelope opens, respects mute, and stops when the reader leaves the letter.
- Show the song title and artist with the Spotify logo for attribution, following Spotify's branding guidelines.

### 2.4 Sending and delivery
- "Seal & Send" plays the full sealing animation (see §3.4).
- Delivery options: Instant, In 1 hour, Tomorrow morning (8 AM recipient's time). The server holds the letter and node-cron releases it.
- On delivery, the server emits a Socket.IO event and sends a push notification: "A letter from ___ has arrived ✉️".

### 2.5 Letter lifespan
- **Keep forever** (default): the letter stays in the mailbox for both people.
- **Read once:** opens once only. Afterwards the server deletes the content and the envelope shows "This letter was read and has faded away."
- **Fades after X days** (1, 7, or 30 days after reading): node-cron deletes expired content.
- Letters that disappear have a special black wax seal. Export is turned off for them and screenshots are blocked where possible (expo-screen-capture). The app tells users that photos taken with another device can't be prevented.
- **Keepsake:** the recipient can tap "Keep" on a normal letter so it can't be deleted.
- Export the whole correspondence as a PDF "book" for offline keeping.

### 2.6 Mailbox
- The mailbox looks like a wooden letter tray or postbox drawer with envelopes stacked inside.
- Each envelope shows the sender's name in handwriting, a postmark with the date, a wax seal (unbroken = unread, broken = read), a 🎵 vinyl badge if a song is attached, and a ⏳ badge if it will fade.
- Filters: All / Unread / Favorites / With music. Search across letter text.
- Tap to open. Swipe between pages. Long-press to favorite (a ribbon bookmark appears).
- Export or share a single letter as an image or PDF.

## 3. UI design: skeuomorphic, warm, tactile

### 3.1 Design direction
A modern take on skeuomorphism: real textures, depth, and light, kept clean and uncluttered. It should feel like a vintage writing desk at golden hour.

- **Surfaces:** walnut wood desk (background), cream paper with subtle grain and fibers, kraft-paper envelopes, red/burgundy/black wax, brass hardware, a leather-bound address book.
- **Lighting:** one warm light source from the top-left. All shadows fall bottom-right and stay consistent throughout the app.
- **Depth:** paper has soft layered drop shadows. Pressed buttons sink in with inner shadows. Envelopes lift with a larger shadow when touched.
- **Textures:** high-quality tileable PNG/WebP textures (wood, paper, kraft, leather), compressed and under 200 KB each.

### 3.2 Design tokens
- **Colors:**
  - Walnut `#5C3B23`, Dark walnut `#3A2414`
  - Paper `#F7F0E1`, Aged paper `#EFE3C8`
  - Kraft `#C9A57A`
  - Ink navy `#1F2A44`, Sepia `#704214`
  - Wax red `#9E1B1B`, Wax burgundy `#6B1626`, Wax black `#1C1C1C`
  - Brass `#B08D57`, Brass highlight `#E3C88D`
  - Text on wood `#F5E9D3`
- **UI fonts:** Playfair Display or Cormorant Garamond for headings, Lora for body text. Handwriting fonts are only for letter content.
- **Radius:** paper 4px (slightly squared), buttons 12px, brass knobs circular.
- **Spacing:** 4-point grid (4, 8, 12, 16, 24, 32, 48).
- **Dark mode:** a "candlelight" theme with a darker desk, a warm vignette, and paper that stays paper-colored but slightly dimmed.

### 3.3 Components
- **Brass buttons:** metallic gradient with a highlight edge. When pressed they sink with an inner shadow and scale to 0.97, with a light haptic.
- **Toggle switches:** styled as old brass toggle switches that flip with a click haptic.
- **Tabs:** leather bookmarks or folder tabs sticking out of the desk drawer.
- **Bottom sheets:** slide out like a drawer with wood grain and a brass handle.
- **Text inputs (auth screens):** ruled lines on paper. The cursor is an ink-pen caret.
- **Toasts:** small paper notes pinned with a pushpin that drop in and swing slightly.
- **Record player (music):** a small turntable at the bottom of an open letter. The vinyl shows the album art as its label and spins at 33⅓ rpm while playing. The tonearm swings onto the record on play and lifts off on pause.
- **Empty states:** an empty postbox with a cobweb, and a quill and inkpot with "Write the first letter."

### 3.4 Skeuomorphic animations and transitions
Use Reanimated worklets so animations run at 60fps on the UI thread. Use spring physics (damping around 14–18, stiffness around 120–180) rather than linear timing. Pair key moments with haptics.

- **App launch:** the wooden desk fades in, a desk lamp "clicks on" (warm light gradient spreads from the top-left), and the mailbox drawer slides open.
- **Opening a correspondence:** the desk drawer slides out toward the user with a wooden "thunk" haptic and the envelopes inside are revealed.
- **Opening a letter (signature animation):**
  1. The envelope lifts and moves to the center, scaling up.
  2. The wax seal cracks (2–3 fragment pieces fly off with rotation) with a medium haptic.
  3. The envelope flap rotates open in 3D (rotateX with perspective 1000).
  4. The letter slides up out of the envelope, then unfolds in two folds (tri-fold, each panel rotating on its hinge).
  5. The paper settles with a tiny bounce, the envelope drops away, and music fades in as the tonearm drops.
- **Turning pages:** a page-curl effect driven by the swipe gesture. The corner follows the finger with a curling shadow and the page snaps over when released past 40%.
- **Seal & Send:**
  1. The letter folds into thirds.
  2. It slides into an envelope and the flap closes.
  3. A wax drop pours and spreads, then a brass seal stamp presses down (scale squash + heavy haptic) and lifts to reveal the stamped seal.
  4. A postmark stamp thumps onto the corner.
  5. The envelope flies off-screen into a postbox slot with a "swoosh," followed by a success haptic.
- **New letter arrives (app open):** an envelope drops through a mail slot at the top of the screen and lands on the stack with a bounce and haptic.
- **Writing:** each typed word appears with a quick ink-bleed fade (opacity 0→1 plus a slight blur clearing over 150 ms), as if ink is soaking into paper.
- **Delete / fade away:** the letter burns from the edges (an animated mask with an ember-orange edge) or crumbles into dust particles for read-once letters.
- **Screen transitions:** use physical metaphors instead of default slides: paper sliding across the desk, drawers opening, sheets lifting off a stack. Shared element transitions where possible (envelope in list → envelope opening).
- **Pull to refresh:** pulling down a brass postbox lever that springs back.

**Reduced motion:** if the OS "reduce motion" setting is on, replace all of these with simple crossfades (200 ms) and turn off particles and page-curl.

### 3.5 Skeleton loading and loader
Skeleton screens for every list and detail view, shaped like the real content:
- **Mailbox:** 5 envelope-shaped placeholders (kraft-colored rectangles with a faint circle where the seal goes and lines where the name goes).
- **Letter view:** a paper-shaped placeholder with 8–10 handwriting-line placeholders of varied widths.
- **Song search:** square vinyl-sleeve placeholders with two text lines each.
- **Shimmer:** a soft warm light sweeps diagonally across skeletons (like light sliding across paper), using expo-linear-gradient animated with Reanimated over a 1.4 s loop.

**Orbiting dots loader** (used for full-screen loading, sending, connecting to Spotify, and button-loading states):
- 8 dots arranged in a circle (radius about 18px, dot size about 6px) that rotate continuously around the center (one full turn every 1.2 s, linear, infinite).
- The dots form a comet trail: the leading dot is fully opaque and largest (scale 1.0), and each following dot gets smaller (down to 0.4) and fainter (down to opacity 0.15).
- Dots are ink-drop colored (ink navy on paper, brass on wood) with a tiny glossy highlight so they look like drops of ink or brass beads.
- Built with react-native-svg + Reanimated, running entirely on the UI thread.
- Optional caption below in italic serif text, cycling through messages: "Fetching your letters…", "Warming the wax…", "Finding the record…".
- Reusable component `<OrbitLoader size color caption />` in sizes small (inside buttons), medium, and large (full screen).
- Reduced motion: the dots pulse gently in place instead of rotating.

### 3.6 Sound and haptics
- Optional soft sound effects (off by default, toggled in settings): paper rustle, wax crack, stamp thud, drawer slide, mail-slot drop.
- Haptics via expo-haptics: light (buttons), medium (seal crack), heavy (stamp press), success notification (letter sent).

## 4. Screens
- **Splash / launch:** desk + lamp animation, orbit loader while auth state loads.
- **Welcome / onboarding:** 3 swipeable paper cards explaining the app, ending with "Begin."
- **Sign up / Log in:** forms on paper with ruled-line inputs.
- **Desk (home):** the user's correspondences as drawers or leather address-book entries, each showing the other person's name and unread count as a small wax badge.
- **Create / Join correspondence:** the invite code shown on a vintage luggage tag, with copy and share buttons, plus a code-entry field.
- **Mailbox:** envelope stack with filters and search.
- **Letter reader:** opening animation, paged letter, record player, reply/favorite/keep/export actions.
- **Letter composer:** paper editor, stationery drawer, song picker, lifespan and delivery options, Seal & Send.
- **Song search:** Spotify search in the record-crate UI.
- **Settings:** profile, connect Spotify account, sounds, haptics, reduced motion, notifications, export correspondence, leave correspondence, log out, delete account.

## 5. Backend API (Node.js + Express)
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
- **Users:** `GET /me`, `PATCH /me`, `PUT /me/push-token`, `DELETE /me`
- **Correspondences:** `POST /correspondences`, `POST /correspondences/join`, `GET /correspondences`, `DELETE /correspondences/:id/leave`
- **Letters:** `GET /correspondences/:id/letters?filter=&q=&cursor=`, `POST /correspondences/:id/letters`, `GET /letters/:id`, `PATCH /letters/:id/read`, `PATCH /letters/:id/favorite`, `PATCH /letters/:id/keep`, `DELETE /letters/:id`
- **Drafts:** `GET /drafts/:correspondenceId`, `PUT /drafts/:correspondenceId`
- **Spotify:** `GET /spotify/search?q=` (server-side, using Client Credentials with token caching), `GET /spotify/track/:id`
- **Export:** `GET /correspondences/:id/export` (data for building the PDF book)
- **Jobs** (node-cron, every minute): deliver scheduled letters, delete expired or faded letters, send push notifications.
- **Socket.IO events:** `letter:delivered`, `letter:read`, `letter:deleted`.
- **Security:** every route checks that the user is a member of the correspondence. Rate limiting (express-rate-limit), helmet, input validation (zod or joi), HTTPS only.

## 6. Data model (Mongoose)
- **User:** name, email, passwordHash, pushToken, settings { sounds, haptics, reducedMotion }, createdAt
- **Correspondence:** members [userId, userId], inviteCode (unique), createdAt
- **Letter:** correspondenceId, senderId, greeting, body, closing, signature, style { font, inkColor, paper, fontSize, naturalEffect, seed }, music { spotifyTrackId, spotifyUri, title, artist, albumArtUrl, durationMs, startAtMs, loop } (optional), lifespan { mode: "forever" | "readOnce" | "fadeAfter", days }, sentAt, deliverAt, deliveredAt, readAt, expiresAt, faded (bool), favoritedBy [userId], keptBy [userId], replyToId
- **Draft:** correspondenceId, userId, content, style, music, updatedAt

## 7. Performance and quality
- All animations at 60fps on mid-range Android devices. Test on a real Android device, not only the iOS simulator.
- Preload textures and fonts during the splash screen.
- Paginate the mailbox with FlashList.
- Handle offline: drafts work offline and letters queue to send when the connection returns.
- Accessibility: letter content is real text (screen readers can read it), all buttons have labels, dynamic font scaling is supported, contrast is checked on paper and wood, and reduced motion is supported.
- Error states are styled to match the app (for example, a torn paper note: "The post office is closed. Check your connection.").

## 8. Deliverables
- A monorepo with `/mobile` (React Native, Expo dev build, JavaScript) and `/server` (Node.js, Express, MongoDB).
- A reusable component library in `/mobile/src/components`: BrassButton, PaperSheet, Envelope, WaxSeal, RecordPlayer, OrbitLoader, SkeletonEnvelope, SkeletonLetter, PageCurl, DrawerSheet.
- `.env.example` files for both apps (Mongo URI, JWT secrets, Spotify client ID/secret, Spotify redirect URI).
- Setup instructions: database, server, building the dev client, and running on an Android emulator, iOS simulator, and real devices. Also how to register the app in the Spotify Developer Dashboard (redirect URI, Android package name + SHA-1 fingerprint, iOS bundle ID).
- Seed script: two demo users, one correspondence, and four sample letters (different fonts, papers, one with a Spotify song, one read-once).
- A README covering the architecture, the animation system, and building releases with EAS Build for the Play Store and App Store.

## 9. Build order
1. **MVP:** auth, pairing, typed composer with handwriting fonts, send, mailbox, reader, skeletons, and the orbit loader. Confirm it works on both platforms.
2. **Skeuomorphic UI:** textures, brass components, envelope open and Seal & Send animations, page curl.
3. **Spotify:** search, attach, App Remote playback, Embed fallback, record player.
4. **Delivery and lifespan:** scheduled delivery, push notifications, read-once/fade, keepsakes.
5. **Polish:** sounds, haptics, dark "candlelight" mode, export, accessibility, and a performance pass.

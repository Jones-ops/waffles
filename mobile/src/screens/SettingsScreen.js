import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WoodDesk, ScreenHeader, PaperSheet, BrassButton, BrassToggle, RuledInput, SpotifyMark } from '../components';
import { colors, fonts } from '../theme/tokens';
import { deleteAccount, listCorrespondences, signOut, updateProfile } from '../lib/api';
import { exportCorrespondenceBook } from '../lib/exportBook';
import { keys } from '../lib/queryClient';
import { haptics } from '../lib/haptics';
import { registerForPush, unregisterPush } from '../lib/push';
import { supabase } from '../lib/supabase';
import { connectSpotify, disconnectSpotify, remoteSupported, useSpotify } from '../lib/spotifyRemote';
import { useAuth } from '../store/auth';
import { usePrefs } from '../store/prefs';
import { toast } from '../store/toast';

const THEMES = [
  { id: 'system', label: 'System' },
  { id: 'day', label: 'Day' },
  { id: 'candlelight', label: 'Candlelight' },
];

/** Settings: profile, music, notifications, feel, look, export, account. */
export function SettingsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const loadProfile = useAuth((s) => s.loadProfile);
  const spotify = useSpotify();
  const prefs = usePrefs();
  const { autoplaySongs, setPref } = prefs;
  const desk = useQuery({ queryKey: keys.desk, queryFn: listCorrespondences });
  const [exportingId, setExportingId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Sounds, haptics and calmer motion are device settings, mirrored to the profile.
  const setFeel = (key, value) => {
    setPref(key, value);
    if (key === 'haptics' && value) haptics.click();
    const mirror = { sounds: 'sounds', haptics: 'haptics', reduceMotion: 'reducedMotion' }[key];
    if (mirror && user) {
      updateProfile(user.id, { settings: { ...(profile?.settings || {}), [mirror]: value } }).then(loadProfile).catch(() => {});
    }
  };

  const exportBook = async (id) => {
    setExportingId(id);
    try {
      await exportCorrespondenceBook(id);
    } catch (err) {
      toast(err.message || 'Couldn’t make the book.', 'error');
    } finally {
      setExportingId(null);
    }
  };

  const confirmDelete = () =>
    Alert.alert(
      'Delete your account?',
      'Your profile, drafts and Spotify connection are removed, and you leave every correspondence. The other person keeps the letters you sent them. This can’t be undone.',
      [
        { text: 'Keep my account', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Are you sure?', 'Last chance: delete your Waffles account for good?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete account', style: 'destructive', onPress: reallyDelete },
            ]),
        },
      ]
    );

  const reallyDelete = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
      await disconnectSpotify();
      await signOut();
      qc.clear();
    } catch (err) {
      setDeleting(false);
      toast(err.message, 'error');
    }
  };
  const [name, setName] = useState(profile?.name || '');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const notificationsOn = profile?.settings?.notifications !== false;

  const setNotifications = async (on) => {
    try {
      await updateProfile(user.id, { settings: { ...(profile?.settings || {}), notifications: on } });
      await loadProfile();
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    if (!on) return;
    const { status } = await registerForPush(user.id);
    if (status === 'denied') toast('Allow notifications for Waffles in your phone’s settings.', 'info', 4000);
    if (status === 'no_project') toast('Notifications need this build to be linked to an EAS project.', 'info', 4000);
    if (status === 'simulator') toast('Notifications only work on a real phone.', 'info', 3000);
  };

  const saveName = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    const { error } = await supabase.from('profiles').update({ name: trimmed }).eq('id', user.id);
    setSaving(false);
    if (error) {
      toast('Couldn’t save your name. Try again.', 'error');
      return;
    }
    await loadProfile();
    qc.invalidateQueries();
    toast('Name updated', 'success', 1800);
  };

  const connect = async () => {
    setConnecting(true);
    try {
      const result = await connectSpotify();
      if (result) {
        toast(result.premium === false ? 'Connected. Full songs need Premium; others play as previews.' : 'Spotify connected', 'success');
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setConnecting(false);
    }
  };

  const logOut = async () => {
    setSigningOut(true);
    await unregisterPush(user.id);
    await disconnectSpotify();
    await signOut();
    qc.clear();
  };

  const connected = spotify.status === 'connected';
  const supported = remoteSupported();
  let spotifyText;
  if (!supported) spotifyText = 'Songs play as Spotify previews. Full-song playback needs this build to be set up with a Spotify Client ID.';
  else if (!connected) spotifyText = 'Connect Spotify to play the full song in letters (Spotify Premium and the Spotify app). Otherwise songs play as previews.';
  else if (spotify.premium === false) spotifyText = `Connected${spotify.displayName ? ` as ${spotify.displayName}` : ''}. Your account isn’t Premium, so songs play as previews.`;
  else spotifyText = `Connected${spotify.displayName ? ` as ${spotify.displayName}` : ''}. Songs play in full through the Spotify app.`;

  return (
    <WoodDesk>
      <ScreenHeader title="Settings" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <PaperSheet paper="cream" style={styles.sheet}>
          <View style={styles.inner}>
            <Text style={styles.heading}>Profile</Text>
            <RuledInput label="Your name" value={name} onChangeText={setName} maxLength={60} />
            <Text style={styles.email}>{user?.email}</Text>
            <BrassButton
              title="Save name"
              size="sm"
              onPress={saveName}
              loading={saving}
              disabled={!name.trim() || name.trim() === profile?.name}
              style={styles.save}
            />
          </View>
        </PaperSheet>

        <PaperSheet paper="lined" style={[styles.sheet, styles.gap]}>
          <View style={styles.inner}>
            <View style={styles.row}>
              <Text style={[styles.heading, styles.flex]}>Music</Text>
              <SpotifyMark size={18} labelColor={colors.textOnPaper} />
            </View>
            <Text style={styles.body}>{spotifyText}</Text>
            {supported &&
              (connected ? (
                <BrassButton title="Disconnect Spotify" variant="leather" size="sm" onPress={disconnectSpotify} style={styles.save} />
              ) : (
                <BrassButton title="Connect Spotify" size="sm" onPress={connect} loading={connecting} style={styles.save} />
              ))}
            <View style={styles.toggle}>
              <BrassToggle value={autoplaySongs} onValueChange={(v) => setPref('autoplaySongs', v)} label="Play songs when a letter opens" />
            </View>
          </View>
        </PaperSheet>

        <PaperSheet paper="cream" style={[styles.sheet, styles.gap]}>
          <View style={styles.inner}>
            <Text style={styles.heading}>Notifications</Text>
            <BrassToggle value={notificationsOn} onValueChange={setNotifications} label="Tell me when a letter arrives" />
          </View>
        </PaperSheet>

        <PaperSheet paper="cream" style={[styles.sheet, styles.gap]}>
          <View style={styles.inner}>
            <Text style={styles.heading}>Sounds & feel</Text>
            <BrassToggle value={prefs.sounds} onValueChange={(v) => setFeel('sounds', v)} label="Soft sounds (paper, wax, stamps)" />
            <View style={styles.toggle}>
              <BrassToggle value={prefs.haptics} onValueChange={(v) => setFeel('haptics', v)} label="Haptics" />
            </View>
            <View style={styles.toggle}>
              <BrassToggle value={prefs.reduceMotion} onValueChange={(v) => setFeel('reduceMotion', v)} label="Calmer motion (simple fades, no page curl)" />
            </View>
            <Text style={styles.small}>Calmer motion is also used automatically when your phone’s Reduce Motion setting is on.</Text>
          </View>
        </PaperSheet>

        <PaperSheet paper="cream" style={[styles.sheet, styles.gap]}>
          <View style={styles.inner}>
            <Text style={styles.heading}>Look</Text>
            <View style={styles.segment} accessibilityRole="radiogroup">
              {THEMES.map((t) => {
                const selected = prefs.theme === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      haptics.click();
                      setPref('theme', t.id);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[styles.segmentItem, selected && styles.segmentSelected]}
                  >
                    <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{t.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.small}>Candlelight darkens the desk and lights it with a warm candle. System follows your phone’s dark mode.</Text>
          </View>
        </PaperSheet>

        <PaperSheet paper="lined" style={[styles.sheet, styles.gap]}>
          <View style={styles.inner}>
            <Text style={styles.heading}>Your letters</Text>
            <Text style={styles.body}>Export a correspondence as a PDF book to keep offline. Disappearing letters are never included.</Text>
            {(desk.data || []).map((c) => (
              <View key={c.id} style={styles.exportRow}>
                <Text style={[styles.body, styles.flex]} numberOfLines={1}>
                  {c.partner?.name || 'Waiting for a correspondent'}
                </Text>
                <BrassButton
                  title="Export book"
                  size="sm"
                  onPress={() => exportBook(c.id)}
                  loading={exportingId === c.id}
                  disabled={Boolean(exportingId) || !c.lastLetterAt}
                  accessibilityLabel={`Export letters with ${c.partner?.name || 'this correspondent'} as a PDF book`}
                />
              </View>
            ))}
          </View>
        </PaperSheet>

        <BrassButton title="Log out" variant="leather" onPress={logOut} loading={signingOut} style={styles.logout} />
        <BrassButton title="Delete account" variant="leather" size="sm" onPress={confirmDelete} loading={deleting} style={styles.delete} />
      </ScrollView>
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  sheet: { width: '100%' },
  gap: { marginTop: 20 },
  inner: { padding: 24 },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  heading: { fontFamily: fonts.heading, fontSize: 20, color: colors.textOnPaper, marginBottom: 12 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.textOnPaper },
  email: { fontFamily: fonts.bodyItalic, fontSize: 14, color: colors.textOnPaperMuted },
  save: { marginTop: 16, alignSelf: 'flex-start' },
  toggle: { marginTop: 20 },
  logout: { marginTop: 28 },
  delete: { marginTop: 14, alignSelf: 'center' },
  small: { marginTop: 12, fontFamily: fonts.bodyItalic, fontSize: 13, lineHeight: 19, color: colors.textOnPaperMuted },
  segment: { flexDirection: 'row', borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: colors.brassShadow },
  segmentItem: { flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: colors.paperAged },
  segmentSelected: { backgroundColor: colors.walnut },
  segmentText: { fontFamily: fonts.body, fontSize: 14, color: colors.textOnPaper },
  segmentTextSelected: { fontFamily: fonts.bodyBold, color: colors.textOnWood },
  exportRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
});

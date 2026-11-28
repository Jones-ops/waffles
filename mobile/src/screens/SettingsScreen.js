import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WoodDesk, ScreenHeader, PaperSheet, BrassButton, BrassToggle, RuledInput, SpotifyMark } from '../components';
import { colors, fonts } from '../theme/tokens';
import { signOut, updateProfile } from '../lib/api';
import { registerForPush, unregisterPush } from '../lib/push';
import { supabase } from '../lib/supabase';
import { connectSpotify, disconnectSpotify, remoteSupported, useSpotify } from '../lib/spotifyRemote';
import { useAuth } from '../store/auth';
import { usePrefs } from '../store/prefs';
import { toast } from '../store/toast';

/**
 * Settings: profile, Spotify, songs, sign out. Sounds, haptics, reduced motion,
 * notifications, export and account deletion arrive in later steps.
 */
export function SettingsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const loadProfile = useAuth((s) => s.loadProfile);
  const spotify = useSpotify();
  const autoplaySongs = usePrefs((p) => p.autoplaySongs);
  const setPref = usePrefs((p) => p.setPref);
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

        <BrassButton title="Log out" variant="leather" onPress={logOut} loading={signingOut} style={styles.logout} />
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
});

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WoodDesk, ScreenHeader, PaperSheet, BrassButton, RuledInput } from '../components';
import { colors, fonts } from '../theme/tokens';
import { signOut } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';

/**
 * MVP settings: your name and signing out. Sounds, haptics, reduced motion,
 * notifications, Spotify, export and account deletion arrive in later steps.
 */
export function SettingsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const loadProfile = useAuth((s) => s.loadProfile);
  const [name, setName] = useState(profile?.name || '');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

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

  const logOut = async () => {
    setSigningOut(true);
    await signOut();
    qc.clear();
  };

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
        <BrassButton title="Log out" variant="leather" onPress={logOut} loading={signingOut} style={styles.logout} />
      </ScrollView>
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  sheet: { width: '100%' },
  inner: { padding: 24 },
  heading: { fontFamily: fonts.heading, fontSize: 20, color: colors.textOnPaper, marginBottom: 16 },
  email: { fontFamily: fonts.bodyItalic, fontSize: 14, color: colors.textOnPaperMuted },
  save: { marginTop: 16, alignSelf: 'flex-start' },
  logout: { marginTop: 28 },
});

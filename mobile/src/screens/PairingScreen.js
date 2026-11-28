import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WoodDesk, ScreenHeader, LuggageTag, BrassButton, LeatherTabs, PaperSheet } from '../components';
import { colors, fonts } from '../theme/tokens';
import { createCorrespondence, joinCorrespondence } from '../lib/api';
import { keys } from '../lib/queryClient';
import { haptics } from '../lib/haptics';
import { toast } from '../store/toast';

const CODE_CHARS = /[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g;

export function PairingScreen({ route, navigation }) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [mode, setMode] = useState(route.params?.mode === 'join' ? 'join' : 'invite');
  const [code, setCode] = useState((route.params?.code || '').toUpperCase().replace(CODE_CHARS, '').slice(0, 6));
  const [invite, setInvite] = useState(null);

  const create = useMutation({
    mutationFn: createCorrespondence,
    onSuccess: (data) => {
      haptics.success();
      setInvite(data);
      qc.invalidateQueries({ queryKey: keys.desk });
    },
    onError: (err) => toast(err.message, 'error'),
  });

  const join = useMutation({
    mutationFn: () => joinCorrespondence(code),
    onSuccess: async (data) => {
      haptics.success();
      await qc.invalidateQueries({ queryKey: keys.desk });
      const desk = qc.getQueryData(keys.desk) || [];
      const partnerName = desk.find((c) => c.id === data.id)?.partner?.name || null;
      navigation.replace('Mailbox', { correspondenceId: data.id, partnerName });
    },
    onError: (err) => {
      haptics.error();
      toast(err.message, 'error');
    },
  });

  const share = async () => {
    try {
      await Share.share({
        message: `Write to me on Waffles. Open ${invite.inviteLink} or enter the code ${invite.inviteCode}.`,
      });
    } catch {
      // dismissed
    }
  };

  const copy = async () => {
    await Clipboard.setStringAsync(invite.inviteCode);
    haptics.light();
    toast('Code copied', 'success', 1800);
  };

  return (
    <WoodDesk>
      <ScreenHeader title="A new correspondence" onBack={() => navigation.goBack()} />
      <LeatherTabs
        tabs={[
          { id: 'invite', label: 'Invite' },
          { id: 'join', label: 'Join with a code' },
        ]}
        value={mode}
        onChange={setMode}
      />
      <View style={styles.tabEdge} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
          {mode === 'invite' ? (
            invite ? (
              <>
                <LuggageTag code={invite.inviteCode} caption="Give this code to your correspondent">
                  <View style={styles.tagActions}>
                    <BrassButton title="Copy" size="sm" onPress={copy} style={styles.tagButton} />
                    <BrassButton title="Share link" size="sm" onPress={share} style={styles.tagButton} />
                  </View>
                </LuggageTag>
                <Text style={styles.hint}>
                  Each correspondence is for exactly two people. Once they join, their drawer appears on your desk.
                </Text>
                <BrassButton
                  title="Go to the mailbox"
                  variant="leather"
                  onPress={() => navigation.replace('Mailbox', { correspondenceId: invite.id, partnerName: null })}
                  style={styles.cta}
                />
              </>
            ) : (
              <>
                <Text style={styles.lead}>
                  Open a new drawer in your desk and get an invite code to give the one person you’d like to write to.
                </Text>
                <BrassButton title="Create an invite" onPress={() => create.mutate()} loading={create.isPending} style={styles.cta} />
              </>
            )
          ) : (
            <>
              <Text style={styles.lead}>Enter the 6-character code from your correspondent’s luggage tag.</Text>
              <PaperSheet paper="cream" style={styles.codeSheet}>
                <TextInput
                  value={code}
                  onChangeText={(t) => setCode(t.toUpperCase().replace(CODE_CHARS, '').slice(0, 6))}
                  placeholder="ABC234"
                  placeholderTextColor="rgba(31, 42, 68, 0.25)"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  autoComplete="off"
                  maxLength={6}
                  style={styles.codeInput}
                  cursorColor={colors.inkNavy}
                  selectionColor={colors.inkNavy}
                  accessibilityLabel="Invite code"
                  returnKeyType="go"
                  onSubmitEditing={() => code.length === 6 && join.mutate()}
                />
              </PaperSheet>
              <BrassButton
                title="Join correspondence"
                onPress={() => join.mutate()}
                disabled={code.length !== 6}
                loading={join.isPending}
                style={styles.cta}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabEdge: { height: 4, backgroundColor: colors.leather, marginHorizontal: 16 },
  content: { padding: 24, alignItems: 'stretch' },
  lead: { fontFamily: fonts.body, fontSize: 17, lineHeight: 25, color: colors.textOnWood, textAlign: 'center', marginBottom: 20 },
  hint: { fontFamily: fonts.bodyItalic, fontSize: 15, lineHeight: 22, color: colors.textOnWoodMuted, textAlign: 'center', marginTop: 24 },
  tagActions: { flexDirection: 'row' },
  tagButton: { marginHorizontal: 6 },
  cta: { marginTop: 24 },
  codeSheet: { alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  codeInput: {
    fontFamily: fonts.heading,
    fontSize: 38,
    letterSpacing: 8,
    color: colors.inkNavy,
    textAlign: 'center',
    minWidth: 240,
    paddingVertical: 8,
  },
});

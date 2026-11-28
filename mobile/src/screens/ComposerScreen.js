import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  WoodDesk,
  ScreenHeader,
  BrassKnob,
  BrassButton,
  PaperSheet,
  ReplyClip,
  StationeryDrawer,
  HandwrittenLetter,
  OrbitLoader,
  useLetterMetrics,
} from '../components';
import { colors, fonts } from '../theme/tokens';
import { inkFor, signatureFontFor } from '../theme/stationery';
import { paginateLetter } from '../lib/handwriting';
import { useDraft } from '../lib/drafts';
import { sendLetter } from '../lib/api';
import { keys } from '../lib/queryClient';
import { haptics } from '../lib/haptics';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';

const PAD_X = 26;
const PAD_TOP = 28;
const PREVIEW_SEED = 20261128;

export function ComposerScreen({ route, navigation }) {
  const { correspondenceId, partnerName, replyTo } = route.params;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const { draft, update, flush, discard } = useDraft({
    correspondenceId,
    userId: user.id,
    defaults: {
      content: {
        greeting: partnerName ? `Dear ${partnerName},` : '',
        closing: 'With love,',
        signature: profile?.name || '',
      },
      replyToId: replyTo?.id || null,
    },
  });

  const paperWidth = Math.min(width - 32, 520);
  const style = draft?.style || { font: 'caveat', fontSize: 'medium' };
  const metrics = useLetterMetrics(style, paperWidth);
  const ink = inkFor(style.inkColor).color;
  const sigFont = signatureFontFor(style.font);

  const pageCount = useMemo(
    () => (draft ? paginateLetter(draft.content, metrics).length : 1),
    [draft, metrics]
  );

  const send = useMutation({
    mutationFn: () =>
      sendLetter({
        correspondenceId,
        content: draft.content,
        style: draft.style,
        replyToId: draft.replyToId,
      }),
    onSuccess: async () => {
      haptics.success();
      await discard();
      qc.invalidateQueries({ queryKey: keys.lettersOf(correspondenceId) });
      qc.invalidateQueries({ queryKey: keys.desk });
      toast('Sealed and sent ✉️', 'success');
      navigation.goBack();
    },
    onError: (err) => {
      haptics.error();
      toast(err.code === 'offline' ? `${err.message} Your draft is saved.` : err.message, 'error', 4500);
    },
  });

  const leave = async () => {
    await flush();
    navigation.goBack();
  };

  if (!draft) {
    return (
      <WoodDesk>
        <ScreenHeader title="New letter" onBack={() => navigation.goBack()} />
        <OrbitLoader size="large" color={colors.brassHighlight} caption="Fetching your draft…" captionColor={colors.textOnWoodMuted} style={styles.loading} />
      </WoodDesk>
    );
  }

  const textStyle = {
    fontFamily: metrics.font.family,
    fontSize: metrics.fontSize,
    lineHeight: metrics.lineHeight,
    color: ink,
  };
  const canSend = draft.content.body.trim().length > 0;

  return (
    <WoodDesk>
      <ScreenHeader
        title={replyTo ? 'Reply' : 'New letter'}
        subtitle={partnerName ? `To ${partnerName}` : undefined}
        onBack={leave}
        right={<BrassKnob label="Open the stationery drawer" glyph="✎" onPress={() => setDrawerOpen(true)} />}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {replyTo ? <ReplyClip senderName={replyTo.senderName} excerpt={replyTo.excerpt} /> : null}
          <PaperSheet
            paper={style.paper}
            lineHeight={metrics.lineHeight}
            ruleTop={PAD_TOP}
            marginLeft={PAD_X}
            style={[styles.paper, { width: paperWidth, minHeight: metrics.pageHeight }]}
          >
            <View style={styles.inner}>
              <TextInput
                value={draft.content.greeting}
                onChangeText={(greeting) => update({ content: { greeting } })}
                placeholder="Dear …,"
                placeholderTextColor="rgba(43,33,24,0.3)"
                style={[styles.input, textStyle]}
                allowFontScaling={false}
                cursorColor={ink}
                selectionColor={ink}
                accessibilityLabel="Greeting"
                maxLength={200}
              />
              <View style={{ height: metrics.lineHeight }} />
              <TextInput
                value={draft.content.body}
                onChangeText={(body) => update({ content: { body } })}
                placeholder="Write your letter here…"
                placeholderTextColor="rgba(43,33,24,0.3)"
                multiline
                scrollEnabled={false}
                textAlignVertical="top"
                style={[styles.input, textStyle, { minHeight: metrics.lineHeight * 8 }]}
                allowFontScaling={false}
                cursorColor={ink}
                selectionColor={ink}
                accessibilityLabel="Letter"
                maxLength={20000}
                autoFocus={!draft.content.body}
              />
              <View style={{ height: metrics.lineHeight }} />
              <TextInput
                value={draft.content.closing}
                onChangeText={(closing) => update({ content: { closing } })}
                placeholder="With love,"
                placeholderTextColor="rgba(43,33,24,0.3)"
                style={[styles.input, textStyle, styles.right]}
                allowFontScaling={false}
                cursorColor={ink}
                selectionColor={ink}
                accessibilityLabel="Closing"
                maxLength={200}
              />
              <TextInput
                value={draft.content.signature}
                onChangeText={(signature) => update({ content: { signature } })}
                placeholder="Your name"
                placeholderTextColor="rgba(43,33,24,0.3)"
                style={[
                  styles.input,
                  textStyle,
                  styles.right,
                  { fontFamily: sigFont.family, fontSize: Math.round(metrics.fontSize * (sigFont.sizeBoost / metrics.font.sizeBoost) * 1.1) },
                ]}
                allowFontScaling={false}
                cursorColor={ink}
                selectionColor={ink}
                accessibilityLabel="Signature"
                maxLength={100}
              />
            </View>
          </PaperSheet>
          <Text style={styles.meta}>
            {pageCount === 1 ? 'Fits on one page' : `About ${pageCount} pages`} · Draft saved automatically
          </Text>
        </ScrollView>

        <View style={[styles.bar, { paddingBottom: insets.bottom + 12 }]}>
          <BrassButton title="Preview" variant="leather" onPress={() => setPreviewOpen(true)} style={styles.barButton} />
          <BrassButton
            title="Seal & Send"
            onPress={() => send.mutate()}
            loading={send.isPending}
            disabled={!canSend}
            accessibilityHint={canSend ? undefined : 'Write a few words first'}
            style={[styles.barButton, styles.barPrimary]}
          />
        </View>
      </KeyboardAvoidingView>

      <StationeryDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} value={style} onChange={(patch) => update({ style: patch })} />

      <Modal visible={previewOpen} animationType="fade" onRequestClose={() => setPreviewOpen(false)} statusBarTranslucent>
        <WoodDesk>
          <ScreenHeader title="Preview" subtitle="How it will look when opened" onBack={() => setPreviewOpen(false)} />
          <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
            <HandwrittenLetter letter={{ ...draft.content, style: { ...style, seed: PREVIEW_SEED } }} />
          </ScrollView>
        </WoodDesk>
      </Modal>
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loading: { marginTop: 120 },
  scroll: { alignItems: 'center', paddingTop: 12, paddingBottom: 24 },
  paper: { marginTop: 4 },
  inner: { paddingTop: PAD_TOP, paddingHorizontal: PAD_X, paddingBottom: 30 },
  input: { padding: 0, margin: 0, includeFontPadding: false },
  right: { textAlign: 'right' },
  meta: { marginTop: 14, fontFamily: fonts.bodyItalic, fontSize: 13, color: colors.textOnWoodMuted },
  bar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: 'rgba(30, 18, 9, 0.85)',
    borderTopWidth: 1,
    borderTopColor: '#2A1A0E',
  },
  barButton: { flex: 1, marginHorizontal: 6 },
  barPrimary: { flex: 1.4 },
});

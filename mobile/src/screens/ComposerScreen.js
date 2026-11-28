import { useMemo, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
  HandwrittenPage,
  OrbitLoader,
  Polaroid,
  SealAndSend,
  SongCard,
  SongCrate,
  useRevealFor,
  PostageDrawer,
  describePostage,
  lifespanId,
  useLetterPages,
} from '../components';
import { colors, fonts } from '../theme/tokens';
import { DEFAULT_STYLE, inkFor, paperFor, signatureFontFor } from '../theme/stationery';
import { useDraft } from '../lib/drafts';
import { sendLetter } from '../lib/api';
import { pickPhoto, removePhoto, uploadPhoto } from '../lib/photos';
import { keys } from '../lib/queryClient';
import { enqueue } from '../lib/outbox';
import { haptics } from '../lib/haptics';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';

const PAD_X = 26;
const PAD_TOP = 28;
const PREVIEW_SEED = 20261128;
const EMPTY = { greeting: '', body: '', closing: '', signature: '' };

export function ComposerScreen({ route, navigation }) {
  const { correspondenceId, partnerName, replyTo } = route.params;
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sealing, setSealing] = useState(null); // null | 'sending' | 'sent' | 'queued'
  // One id per letter: a retry (or the offline outbox) can never post it twice.
  const clientId = useRef(Crypto.randomUUID());
  const [upload, setUpload] = useState(null); // { localUri } while a photo uploads
  const [crateOpen, setCrateOpen] = useState(false);
  const [postageOpen, setPostageOpen] = useState(false);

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

  const style = draft?.style || DEFAULT_STYLE;
  const previewLetter = useMemo(
    () => ({ ...(draft?.content || EMPTY), style: { ...style, seed: PREVIEW_SEED } }),
    [draft?.content, style]
  );
  const { pages, metrics, paperWidth } = useLetterPages(previewLetter);
  // Preview plays the reveal the reader will see.
  const previewReveal = useRevealFor(previewLetter.style, previewOpen);
  const ink = inkFor(style.inkColor).color;
  const sigFont = signatureFontFor(style.font, style.signatureFont);

  const send = useMutation({
    mutationFn: () =>
      sendLetter({
        correspondenceId,
        content: draft.content,
        style: draft.style,
        replyToId: draft.replyToId,
        photo: draft.photo,
        music: draft.music,
        delivery: draft.delivery,
        lifespan: draft.lifespan,
        clientId: clientId.current,
      }),
    onMutate: () => setSealing('sending'),
    onSuccess: async () => {
      await discard();
      qc.invalidateQueries({ queryKey: keys.lettersOf(correspondenceId) });
      qc.invalidateQueries({ queryKey: keys.desk });
      setSealing('sent'); // the animation finishes, then we leave
    },
    onError: async (err) => {
      if (err.code === 'offline') {
        // No connection: seal it anyway and keep it in the outbox until we're back online.
        await enqueue({
          clientId: clientId.current,
          correspondenceId,
          partnerName,
          letter: {
            content: draft.content,
            style: draft.style,
            replyToId: draft.replyToId,
            photo: draft.photo,
            music: draft.music,
            delivery: draft.delivery,
            lifespan: draft.lifespan,
          },
        });
        await discard();
        setSealing('queued');
        return;
      }
      setSealing(null);
      haptics.error();
      toast(err.message, 'error', 4500);
    },
  });

  const leave = async () => {
    await flush();
    navigation.goBack();
  };

  const attachFrom = async (source) => {
    try {
      const asset = await pickPhoto(source);
      if (!asset) return;
      setUpload({ localUri: asset.uri });
      const previous = draft.photo?.path;
      const uploaded = await uploadPhoto({ asset, correspondenceId, userId: user.id });
      update({ photo: { path: uploaded.path, width: uploaded.width, height: uploaded.height } });
      setUpload({ localUri: uploaded.localUri, done: true });
      haptics.light();
      if (previous) removePhoto(previous);
    } catch (err) {
      setUpload(null);
      toast(err.message || 'That photo couldn’t be added.', 'error');
    }
  };

  const choosePhoto = () =>
    Alert.alert(draft.photo ? 'Replace the photo' : 'Tuck in a photo', undefined, [
      { text: 'Take a photo', onPress: () => attachFrom('camera') },
      { text: 'Choose from library', onPress: () => attachFrom('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const removeAttached = () => {
    const path = draft.photo?.path;
    update({ photo: null });
    setUpload(null);
    if (path) removePhoto(path);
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
  const uploading = Boolean(upload && !upload.done);
  const canSend = (draft.content.body.trim().length > 0 || Boolean(draft.photo)) && !uploading;
  const sealInitial = (profile?.name || draft.content.signature || 'W').trim().slice(0, 1);
  const disappearing = lifespanId(draft.lifespan) !== 'forever';
  const sentMessage =
    draft.delivery === 'hour'
      ? 'Sealed. It will arrive in an hour ✉️'
      : draft.delivery === 'morning'
        ? 'Sealed. It will arrive tomorrow morning ✉️'
        : 'Sealed and sent ✉️';

  return (
    <WoodDesk>
      <ScreenHeader
        title={replyTo ? 'Reply' : 'New letter'}
        subtitle={partnerName ? `To ${partnerName}` : undefined}
        onBack={leave}
        right={<BrassKnob label="Open the stationery drawer" glyph="✎" onPress={() => setDrawerOpen(true)} />}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {replyTo ? <ReplyClip senderName={replyTo.senderName} excerpt={replyTo.excerpt} /> : null}
          <View>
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
                  placeholderTextColor="rgba(43, 33, 24, 0.7)"
                  style={[styles.input, textStyle, draft.photo || upload ? styles.makeRoom : null]}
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
                  placeholderTextColor="rgba(43, 33, 24, 0.7)"
                  multiline
                  scrollEnabled={false}
                  textAlignVertical="top"
                  style={[styles.input, textStyle, { minHeight: metrics.lineHeight * 8 }]}
                  allowFontScaling={false}
                  cursorColor={ink}
                  selectionColor={ink}
                  accessibilityLabel="Letter"
                  maxLength={20000}
                  autoFocus={!draft.content.body && !draft.photo}
                />
                <View style={{ height: metrics.lineHeight }} />
                <TextInput
                  value={draft.content.closing}
                  onChangeText={(closing) => update({ content: { closing } })}
                  placeholder="With love,"
                  placeholderTextColor="rgba(43, 33, 24, 0.7)"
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
                  placeholderTextColor="rgba(43, 33, 24, 0.7)"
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
            {(draft.photo || upload) && (
              <View style={styles.photo}>
                <Polaroid
                  photo={draft.photo}
                  localUri={upload?.localUri}
                  uploading={uploading}
                  width={118}
                  onRemove={uploading ? undefined : removeAttached}
                  accessibilityLabel="Photo tucked into your letter"
                />
              </View>
            )}
          </View>
          {draft.music ? (
            <SongCard music={draft.music} onChange={() => setCrateOpen(true)} onRemove={() => update({ music: null })} />
          ) : (
            <BrassButton title="Add a song" icon="🎵" variant="leather" size="sm" onPress={() => setCrateOpen(true)} style={styles.addSong} />
          )}
          <BrassButton
            title={describePostage(draft.delivery, draft.lifespan)}
            icon={disappearing ? '⏳' : '✉'}
            variant="leather"
            size="sm"
            onPress={() => setPostageOpen(true)}
            accessibilityLabel={`Postage: ${describePostage(draft.delivery, draft.lifespan)}. Double tap to change.`}
            style={styles.postage}
          />
          <Text style={styles.meta}>
            {pages.length === 1 ? 'Fits on one page' : `About ${pages.length} pages`} · Draft saved automatically
          </Text>
        </ScrollView>

        <View style={[styles.bar, { paddingBottom: insets.bottom + 12 }]}>
          <BrassButton
            title="📷"
            variant="leather"
            onPress={choosePhoto}
            disabled={uploading}
            accessibilityLabel={draft.photo ? 'Replace the photo' : 'Add a photo'}
            style={styles.photoButton}
          />
          <BrassButton title="Preview" variant="leather" onPress={() => setPreviewOpen(true)} style={styles.barButton} />
          <BrassButton
            title="Seal & Send"
            onPress={() => send.mutate()}
            loading={send.isPending && !sealing}
            disabled={!canSend || Boolean(sealing)}
            accessibilityHint={canSend ? undefined : uploading ? 'Waiting for the photo to upload' : 'Write a few words first'}
            style={[styles.barButton, styles.barPrimary]}
          />
        </View>
      </KeyboardAvoidingView>

      <SongCrate
        visible={crateOpen}
        initial={draft.music}
        onClose={() => setCrateOpen(false)}
        onPick={(music) => {
          update({ music });
          setCrateOpen(false);
        }}
      />

      <PostageDrawer
        visible={postageOpen}
        onClose={() => setPostageOpen(false)}
        delivery={draft.delivery}
        lifespan={draft.lifespan}
        partnerName={partnerName}
        onChange={(patch) => update(patch)}
      />

      <StationeryDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} value={style} onChange={(patch) => update({ style: patch })} />

      <Modal visible={previewOpen} animationType="fade" onRequestClose={() => setPreviewOpen(false)} statusBarTranslucent>
        <WoodDesk>
          <ScreenHeader title="Preview" subtitle="How it will look when opened" onBack={() => setPreviewOpen(false)} />
          <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
            <HandwrittenLetter
              letter={previewLetter}
              reveal={previewReveal}
              header={
                draft.photo ? (
                  <View style={styles.previewPhoto}>
                    <Polaroid photo={draft.photo} localUri={upload?.localUri} width={118} />
                  </View>
                ) : null
              }
            />
          </ScrollView>
        </WoodDesk>
      </Modal>

      {sealing && (
        <SealAndSend
          status={sealing}
          renderPage={() => (
            <HandwrittenPage page={pages[0]} style={previewLetter.style} metrics={metrics} width={paperWidth} pageNumber={1} pageCount={pages.length} />
          )}
          paperWidth={paperWidth}
          pageHeight={metrics.pageHeight}
          paperColor={paperFor(style.paper).color}
          sealInitial={sealInitial}
          sealColor={disappearing ? colors.waxBlack : colors.waxRed}
          startTop={insets.top + 70}
          topInset={insets.top}
          onDone={() => {
            toast(
              sealing === 'queued' ? 'Sealed. It will be posted as soon as you’re back online ✉️' : sentMessage,
              sealing === 'queued' ? 'info' : 'success',
              3200
            );
            navigation.goBack();
          }}
        />
      )}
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
  makeRoom: { marginRight: 110 },
  right: { textAlign: 'right' },
  photo: { position: 'absolute', top: -14, right: -6 },
  previewPhoto: { alignItems: 'flex-end', paddingRight: 24, marginBottom: -36, zIndex: 3 },
  addSong: { marginTop: 16 },
  postage: { marginTop: 12 },
  meta: { marginTop: 14, fontFamily: fonts.bodyItalic, fontSize: 13, color: colors.textOnWoodMuted },
  bar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: 'rgba(30, 18, 9, 0.85)',
    borderTopWidth: 1,
    borderTopColor: '#2A1A0E',
  },
  photoButton: { marginHorizontal: 6, width: 56 },
  barButton: { flex: 1, marginHorizontal: 6 },
  barPrimary: { flex: 1.4 },
});

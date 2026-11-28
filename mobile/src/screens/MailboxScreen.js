import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../lib/motion';
import {
  WoodDesk,
  ScreenHeader,
  BrassKnob,
  LeatherTabs,
  Envelope,
  SkeletonMailbox,
  EmptyState,
  ErrorState,
  BrassButton,
  LuggageTag,
  OrbitLoader,
} from '../components';
import { colors, fonts, springs } from '../theme/tokens';
import { leaveCorrespondence, listCorrespondences, listLetters, setLetterFavorite } from '../lib/api';
import { keys } from '../lib/queryClient';
import { haptics } from '../lib/haptics';
import { toast } from '../store/toast';
import { onLetterArrived } from '../lib/realtime';
import { useOutbox } from '../lib/outbox';
import { exportCorrespondenceBook } from '../lib/exportBook';
import { MailSlotDrop } from '../components/MailSlotDrop';
import { PostboxLever } from '../components/PostboxLever';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'favorites', label: 'Favourites' },
  { id: 'music', label: 'With music' },
];

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function MailboxScreen({ route, navigation }) {
  const { correspondenceId } = route.params;
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const reduceMotion = useReducedMotion();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const query = useDebounced(search.trim(), 350);
  const [drops, setDrops] = useState(0);
  const queued = useOutbox((s) => s.items.filter((i) => i.correspondenceId === correspondenceId).length);
  const [exporting, setExporting] = useState(false);

  // A letter arriving while this mailbox is open drops through the mail slot.
  useEffect(
    () => onLetterArrived((e) => e.correspondenceId === correspondenceId && setDrops((n) => n + 1)),
    [correspondenceId]
  );

  // The desk entry gives partner name, invite code and closed state.
  const desk = useQuery({ queryKey: keys.desk, queryFn: listCorrespondences });
  const corr = desk.data?.find((c) => c.id === correspondenceId);
  const partnerName = corr?.partner?.name || route.params.partnerName;

  const letters = useInfiniteQuery({
    queryKey: keys.letters(correspondenceId, filter, query),
    queryFn: ({ pageParam }) => listLetters({ correspondenceId, filter, query, cursor: pageParam }),
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const items = useMemo(() => letters.data?.pages.flatMap((p) => p.letters) || [], [letters.data]);

  // Drawer slides out toward the user on open.
  const slide = useSharedValue(reduceMotion ? 0 : 60);
  const fade = useSharedValue(0);
  useEffect(() => {
    slide.value = reduceMotion ? 0 : withSpring(0, springs.gentle);
    fade.value = withTiming(1, { duration: reduceMotion ? 200 : 320 });
  }, [slide, fade, reduceMotion]);
  const drawerStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: slide.value }] }));

  const favorite = useMutation({
    mutationFn: ({ id, value }) => setLetterFavorite(id, value),
    onMutate: async ({ id, value }) => {
      const key = keys.letters(correspondenceId, filter, query);
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData(key);
      qc.setQueryData(key, (old) =>
        old && {
          ...old,
          pages: old.pages.map((p) => ({
            ...p,
            letters: p.letters.map((l) => (l.id === id ? { ...l, isFavorite: value } : l)),
          })),
        }
      );
      return { prev, key };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(ctx.key, ctx.prev);
      toast(err.message, 'error');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.lettersOf(correspondenceId) }),
  });

  const leave = useMutation({
    mutationFn: () => leaveCorrespondence(correspondenceId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.desk });
      navigation.popToTop();
    },
    onError: (err) => toast(err.message, 'error'),
  });

  const refresh = () => {
    letters.refetch();
    desk.refetch();
  };

  const exportBook = async () => {
    setExporting(true);
    toast('Binding your letters into a book…', 'info', 2500);
    try {
      await exportCorrespondenceBook(correspondenceId);
    } catch (err) {
      toast(err.message || 'Couldn’t make the book.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const openMenu = () =>
    Alert.alert(partnerName ? `Letters with ${partnerName}` : 'This correspondence', undefined, [
      { text: 'Export as a book (PDF)', onPress: exportBook },
      ...(corr && !corr.closed ? [{ text: 'Leave correspondence', style: 'destructive', onPress: confirmLeave }] : []),
      { text: 'Cancel', style: 'cancel' },
    ]);

  const confirmLeave = () =>
    Alert.alert(
      'Leave this correspondence?',
      `You won’t be able to write or read here again. ${partnerName || 'Your correspondent'} keeps their letters.`,
      [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => leave.mutate() },
      ]
    );

  const renderItem = useCallback(
    ({ item }) => (
      <Envelope
        letter={item}
        onPress={() => navigation.navigate('Reader', { letterId: item.id, correspondenceId })}
        onLongPress={() => {
          haptics.medium();
          favorite.mutate({ id: item.id, value: !item.isFavorite });
        }}
      />
    ),
    // favorite.mutate is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, correspondenceId]
  );

  const canWrite = corr ? !corr.closed && !corr.waitingForPartner : true;
  const filtered = filter !== 'all' || query;

  let empty = null;
  if (letters.isPending) empty = <SkeletonMailbox />;
  else if (letters.isError) empty = <ErrorState error={letters.error} onRetry={() => letters.refetch()} />;
  else if (corr?.waitingForPartner)
    empty = (
      <View style={styles.waiting}>
        <LuggageTag code={corr.inviteCode} caption="Waiting for your correspondent to join" />
        <Text style={styles.waitingText}>Share this code. When they join, you can start writing.</Text>
      </View>
    );
  else if (filtered) empty = <EmptyState variant="postbox" title="Nothing here" message="No letters match. Try another tab or word." />;
  else
    empty = (
      <EmptyState variant="quill" title="Write the first letter." message={`The mailbox is empty. Say hello to ${partnerName || 'your correspondent'}.`} />
    );

  return (
    <WoodDesk>
      <ScreenHeader
        title={partnerName || 'Mailbox'}
        subtitle={corr?.closed ? 'This correspondence is closed' : 'Your letters'}
        onBack={() => navigation.goBack()}
        right={<BrassKnob label={exporting ? 'Making the book…' : 'More: export or leave'} glyph="⋯" onPress={openMenu} />}
      />
      <LeatherTabs tabs={FILTERS} value={filter} onChange={setFilter} />
      <Animated.View style={[styles.tray, drawerStyle]}>
        <View style={styles.searchRow}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search your letters…"
            placeholderTextColor="rgba(43, 33, 24, 0.7)"
            style={styles.search}
            cursorColor={colors.inkNavy}
            selectionColor={colors.inkNavy}
            accessibilityLabel="Search letters"
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          <PostboxLever onPull={refresh} busy={letters.isRefetching} />
        </View>
        {queued > 0 && (
          <Text style={styles.queued} accessibilityLiveRegion="polite">
            ✉ {queued === 1 ? 'A letter is' : `${queued} letters are`} waiting to be posted when you’re back online.
          </Text>
        )}
        <MailSlotDrop trigger={drops} />
        <FlashList
          data={letters.isPending || letters.isError ? [] : items}
          keyExtractor={(l) => l.id}
          renderItem={renderItem}
          ListEmptyComponent={empty}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + 110 }}
          onEndReached={() => letters.hasNextPage && !letters.isFetchingNextPage && letters.fetchNextPage()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={letters.isFetchingNextPage ? <OrbitLoader size="medium" color={colors.brassHighlight} style={styles.more} /> : null}
          refreshing={letters.isRefetching && !letters.isFetchingNextPage}
          onRefresh={() => {
            haptics.light();
            letters.refetch();
            desk.refetch();
          }}
          keyboardShouldPersistTaps="handled"
        />
      </Animated.View>
      {canWrite && (
        <View style={[styles.fab, { bottom: insets.bottom + 20 }]}>
          <BrassButton
            title="Write a letter"
            icon="✒"
            onPress={() => navigation.navigate('Composer', { correspondenceId, partnerName })}
          />
        </View>
      )}
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  tray: {
    flex: 1,
    marginHorizontal: 10,
    backgroundColor: 'rgba(30, 18, 9, 0.55)',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: '#2A1A0E',
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, paddingTop: 12 },
  search: {
    flex: 1,
    backgroundColor: colors.paperAged,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.inkNavy,
  },
  waiting: { paddingTop: 24, paddingHorizontal: 24, alignItems: 'center' },
  waitingText: { marginTop: 20, fontFamily: fonts.bodyItalic, fontSize: 15, color: colors.textOnWoodMuted, textAlign: 'center' },
  more: { paddingVertical: 20 },
  queued: { marginHorizontal: 14, marginTop: 10, fontFamily: fonts.bodyItalic, fontSize: 13, color: colors.brassHighlight },
  fab: { position: 'absolute', left: 40, right: 40 },
});

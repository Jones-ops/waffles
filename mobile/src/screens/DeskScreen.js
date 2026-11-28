import { useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Texture } from '../components/Texture';
import { WoodDesk, BrassButton, BrassKnob, EmptyState, ErrorState, ScreenHeader, Shimmer, WaxSeal } from '../components';
import { colors, fonts, shadows } from '../theme/tokens';
import { listCorrespondences } from '../lib/api';
import { keys } from '../lib/queryClient';
import { haptics } from '../lib/haptics';
import { playSound } from '../lib/sounds';
import { useAuth } from '../store/auth';
import { usePendingJoin, usePendingLetter } from '../store/pending';
import { registerForPush, syncTimezone } from '../lib/push';

/** One correspondence as a desk drawer: brass handle, paper label, wax unread badge. */
function Drawer({ item, onPress }) {
  const name = item.partner?.name;
  const label = item.closed
    ? `${name || 'Former correspondent'} (closed)`
    : item.waitingForPartner
      ? 'Waiting for your correspondent'
      : name;
  return (
    <Pressable
      onPress={() => {
        haptics.medium(); // wooden "thunk"
        playSound('drawer');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${label}${item.unreadCount ? `, ${item.unreadCount} unread` : ''}`}
      style={({ pressed }) => [styles.drawerWrap, pressed && { transform: [{ translateY: 2 }] }]}
    >
      <View style={styles.drawerTex}>
        <Texture name="wood" />
      </View>
      <LinearGradient colors={['rgba(255,220,170,0.16)', 'rgba(0,0,0,0)', 'rgba(20,10,4,0.45)']} style={styles.drawer}>
        <View style={styles.labelHolder}>
          <View style={styles.labelCard}>
            <Text style={styles.labelText} numberOfLines={1}>
              {label}
            </Text>
          </View>
        </View>
        <LinearGradient
          colors={[colors.brassHighlight, colors.brass, colors.brassShadow]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.handle}
        />
        {item.unreadCount > 0 && (
          <View style={styles.badge} accessibilityElementsHidden>
            <WaxSeal size={38} color={colors.waxRed} seed={item.unreadCount + 2} />
            <Text style={styles.badgeText}>{item.unreadCount > 99 ? '99+' : item.unreadCount}</Text>
          </View>
        )}
      </LinearGradient>
    </Pressable>
  );
}

function DrawerSkeleton() {
  return (
    <View style={[styles.drawerWrap, styles.skeleton]} accessibilityElementsHidden>
      <Shimmer />
    </View>
  );
}

export function DeskScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const profile = useAuth((s) => s.profile);
  const pendingCode = usePendingJoin((s) => s.code);
  const clearPending = usePendingJoin((s) => s.clear);
  const query = useQuery({ queryKey: keys.desk, queryFn: listCorrespondences });
  const userId = useAuth((s) => s.user?.id);
  const pendingLetter = usePendingLetter((s) => s.letter);
  const clearPendingLetter = usePendingLetter((s) => s.clear);

  // Once per sign-in: record the time zone and register for letter notifications.
  useEffect(() => {
    if (!userId) return;
    syncTimezone(userId);
    registerForPush(userId);
  }, [userId]);

  // A notification was tapped: open that letter (back leads to its mailbox).
  useEffect(() => {
    if (!pendingLetter) return;
    clearPendingLetter();
    navigation.navigate('Mailbox', { correspondenceId: pendingLetter.correspondenceId, partnerName: null });
    navigation.navigate('Reader', pendingLetter);
  }, [pendingLetter, clearPendingLetter, navigation]);

  // An invite link opened the app: go straight to joining.
  useEffect(() => {
    if (pendingCode) {
      clearPending();
      navigation.navigate('Pairing', { mode: 'join', code: pendingCode });
    }
  }, [pendingCode, clearPending, navigation]);

  const list = query.data || [];

  return (
    <WoodDesk>
      <ScreenHeader
        title="Your desk"
        subtitle={profile?.name ? `Good to see you, ${profile.name}` : undefined}
        right={<BrassKnob label="Settings" glyph="⚙" onPress={() => navigation.navigate('Settings')} />}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => query.refetch()}
            tintColor={colors.brassHighlight}
            colors={[colors.brass]}
          />
        }
      >
        {query.isPending ? (
          <View accessible accessibilityLabel="Loading your desk">
            <DrawerSkeleton />
            <DrawerSkeleton />
            <DrawerSkeleton />
          </View>
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState
            variant="postbox"
            title="An empty desk"
            message="Start a correspondence and send the invite to the one person you’d like to write to — or join theirs with a code."
          />
        ) : (
          list.map((item) => (
            <Drawer
              key={item.id}
              item={item}
              onPress={() =>
                navigation.navigate('Mailbox', {
                  correspondenceId: item.id,
                  partnerName: item.partner?.name || null,
                })
              }
            />
          ))
        )}

        <View style={styles.actions}>
          <BrassButton title="Start a correspondence" onPress={() => navigation.navigate('Pairing', { mode: 'invite' })} />
          <BrassButton
            title="Join with a code"
            variant="leather"
            onPress={() => navigation.navigate('Pairing', { mode: 'join' })}
            style={styles.secondButton}
          />
        </View>
      </ScrollView>
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 8 },
  drawerWrap: { marginBottom: 18, borderRadius: 6, ...shadows.paper },
  drawer: {
    height: 104,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#2E1C10',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  drawerTex: { ...StyleSheet.absoluteFillObject, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.walnut },
  skeleton: { height: 104, backgroundColor: 'rgba(60, 38, 22, 0.7)', overflow: 'hidden' },
  labelHolder: {
    position: 'absolute',
    top: 12,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 3,
    borderWidth: 2,
    borderColor: colors.brass,
    backgroundColor: 'rgba(0,0,0,0.15)',
    maxWidth: '72%',
  },
  labelCard: { backgroundColor: colors.paper, paddingHorizontal: 14, paddingVertical: 2 },
  labelText: { fontFamily: 'Caveat', fontSize: 24, color: colors.inkNavy, textAlign: 'center' },
  handle: {
    position: 'absolute',
    bottom: 16,
    width: 90,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.brassShadow,
  },
  badge: { position: 'absolute', right: 14, top: 14, alignItems: 'center', justifyContent: 'center' },
  badgeText: { position: 'absolute', fontFamily: fonts.bodyBold, fontSize: 13, color: colors.textOnWood },
  actions: { marginTop: 12 },
  secondButton: { marginTop: 12 },
});

import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WoodDesk, PaperSheet, BrassButton, WaxSeal } from '../components';
import { colors, fonts } from '../theme/tokens';

export const WELCOME_SEEN_KEY = 'waffles:welcomeSeen';

const CARDS = [
  {
    title: 'Letters, for two',
    body: 'Waffles is a private writing desk shared by just two people. No feeds, no strangers — only the letters you send each other.',
    paper: 'cream',
  },
  {
    title: 'Typed, but handwritten',
    body: 'Type as you normally would. Your words appear in ink, in the handwriting, paper and colour you choose.',
    paper: 'lined',
  },
  {
    title: 'Sealed and sent',
    body: 'Seal each letter with wax and send it. It arrives in their mailbox, waiting to be opened.',
    paper: 'parchment',
  },
];

export function WelcomeScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const scroller = useRef(null);
  const cardWidth = Math.min(width - 56, 420);
  const last = index === CARDS.length - 1;

  const next = async () => {
    if (!last) {
      scroller.current?.scrollTo({ x: (index + 1) * width, animated: true });
      setIndex(index + 1);
      return;
    }
    await AsyncStorage.setItem(WELCOME_SEEN_KEY, '1');
    navigation.replace('Auth', { mode: 'signup' });
  };

  return (
    <WoodDesk>
      <View style={[styles.root, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}>
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          style={styles.pager}
        >
          {CARDS.map((card, i) => (
            <View key={card.title} style={[styles.page, { width }]}>
              <PaperSheet paper={card.paper} style={[styles.card, { width: cardWidth, transform: [{ rotate: `${(i - 1) * 1.2}deg` }] }]}>
                <View style={styles.cardInner}>
                  <WaxSeal size={56} color={i === 2 ? colors.waxBurgundy : colors.waxRed} initial="W" seed={i + 4} />
                  <Text style={styles.title} accessibilityRole="header">
                    {card.title}
                  </Text>
                  <Text style={styles.body}>{card.body}</Text>
                </View>
              </PaperSheet>
            </View>
          ))}
        </ScrollView>

        <View style={styles.dots} accessibilityElementsHidden>
          {CARDS.map((c, i) => (
            <View key={c.title} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>

        <View style={styles.actions}>
          <BrassButton title={last ? 'Begin' : 'Next'} onPress={next} />
          <Text
            style={styles.link}
            accessibilityRole="button"
            onPress={async () => {
              await AsyncStorage.setItem(WELCOME_SEEN_KEY, '1');
              navigation.replace('Auth', { mode: 'login' });
            }}
          >
            I already have an account
          </Text>
        </View>
      </View>
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pager: { flexGrow: 0 },
  page: { alignItems: 'center', paddingVertical: 12 },
  card: { minHeight: 380 },
  cardInner: { flex: 1, padding: 30, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: 20, fontFamily: fonts.heading, fontSize: 26, color: colors.textOnPaper, textAlign: 'center' },
  body: { marginTop: 14, fontFamily: fonts.body, fontSize: 17, lineHeight: 26, color: colors.textOnPaper, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  dot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 5, backgroundColor: 'rgba(245, 233, 211, 0.3)' },
  dotActive: { backgroundColor: colors.brassHighlight },
  actions: { marginTop: 'auto', paddingHorizontal: 32 },
  link: {
    marginTop: 18,
    textAlign: 'center',
    fontFamily: fonts.bodyItalic,
    fontSize: 15,
    color: colors.textOnWood,
    textDecorationLine: 'underline',
    padding: 6,
  },
});

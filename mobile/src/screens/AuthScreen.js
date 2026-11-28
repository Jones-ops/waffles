import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WoodDesk, PaperSheet, RuledInput, BrassButton, PaperNote } from '../components';
import { colors, fonts } from '../theme/tokens';
import { signIn, signUp } from '../lib/api';
import { isConfigured } from '../lib/supabase';
import { haptics } from '../lib/haptics';

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen({ route }) {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState(route.params?.mode === 'login' ? 'login' : 'signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const signup = mode === 'signup';

  const validate = () => {
    const e = {};
    if (signup && !name.trim()) e.name = 'What should your letters be signed with?';
    if (!EMAIL_RX.test(email.trim())) e.email = 'Please enter a valid email.';
    if (password.length < 8) e.password = 'At least 8 characters.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    setFormError(null);
    setNotice(null);
    if (!validate()) {
      haptics.error();
      return;
    }
    setBusy(true);
    try {
      if (signup) {
        const { needsConfirmation } = await signUp({ name, email, password });
        if (needsConfirmation) {
          setNotice('Check your inbox for a confirmation link, then sign in here.');
          setMode('login');
        }
      } else {
        await signIn({ email, password });
      }
      // On success the auth listener switches the navigator to the desk.
    } catch (err) {
      haptics.error();
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <WoodDesk>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.brand} accessibilityRole="header">
            Waffles
          </Text>

          {!isConfigured && (
            <PaperNote
              tone="error"
              torn
              title="Not connected"
              message="Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY in mobile/.env, then restart the dev server."
              style={styles.note}
            />
          )}

          <PaperSheet paper="lined" lineHeight={34} style={styles.sheet}>
            <View style={styles.form}>
              <Text style={styles.heading}>{signup ? 'Open a new desk' : 'Welcome back'}</Text>

              {signup && (
                <RuledInput
                  label="Your name"
                  value={name}
                  onChangeText={setName}
                  autoComplete="name"
                  textContentType="name"
                  returnKeyType="next"
                  onSubmitEditing={() => emailRef.current?.focus()}
                  error={errors.name}
                  maxLength={60}
                />
              )}
              <RuledInput
                ref={emailRef}
                label="Email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
                error={errors.email}
              />
              <RuledInput
                ref={passwordRef}
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete={signup ? 'new-password' : 'current-password'}
                textContentType={signup ? 'newPassword' : 'password'}
                returnKeyType="go"
                onSubmitEditing={submit}
                error={errors.password}
              />

              {formError ? (
                <Text style={styles.formError} accessibilityRole="alert">
                  {formError}
                </Text>
              ) : null}
              {notice ? (
                <Text style={styles.notice} accessibilityLiveRegion="polite">
                  {notice}
                </Text>
              ) : null}

              <BrassButton title={signup ? 'Create account' : 'Sign in'} onPress={submit} loading={busy} style={styles.button} />
            </View>
          </PaperSheet>

          <Text
            style={styles.switch}
            accessibilityRole="button"
            onPress={() => {
              setMode(signup ? 'login' : 'signup');
              setErrors({});
              setFormError(null);
            }}
          >
            {signup ? 'Already have an account? Sign in' : 'New here? Create an account'}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 24, justifyContent: 'center' },
  brand: { fontFamily: fonts.heading, fontSize: 40, color: colors.textOnWood, textAlign: 'center', marginBottom: 24 },
  note: { marginBottom: 24 },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: 440 },
  form: { padding: 28, paddingLeft: 40 },
  heading: { fontFamily: fonts.heading, fontSize: 24, color: colors.textOnPaper, marginBottom: 20 },
  formError: { fontFamily: fonts.body, fontSize: 14, color: colors.waxRed, marginBottom: 8 },
  notice: { fontFamily: fonts.bodyItalic, fontSize: 14, color: colors.inkNavy, marginBottom: 8 },
  button: { marginTop: 12 },
  switch: {
    marginTop: 24,
    textAlign: 'center',
    fontFamily: fonts.bodyItalic,
    fontSize: 15,
    color: colors.textOnWood,
    textDecorationLine: 'underline',
    padding: 6,
  },
});

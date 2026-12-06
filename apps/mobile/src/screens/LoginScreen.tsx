import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Screen from '@/components/Screen';
import { EyeIcon, EyeOffIcon } from '@/components/Icons';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';
import type { AuthStackParamList } from '@/navigation/RootNavigator';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export default function LoginScreen({ navigation }: Props) {
  const login = useAuthStore((s) => s.login);
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [magicMode, setMagicMode] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogle = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      setError(err?.message || 'Google sign-in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Sign in failed. Check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleMagicLink = async () => {
    if (!email.trim()) {
      setError('Enter your email to receive a magic sign-in link.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/magic-link', { email: email.trim() });
      setMagicSent(true);
    } catch {
      setError('Could not send magic link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']} keyboardAvoiding>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable onPress={() => navigation.navigate('Landing')} hitSlop={10} style={styles.brandRow}>
          <View style={styles.logoBadge}>
            <Text style={styles.logoText}>PS</Text>
          </View>
          <Text style={styles.brandName}>PrepSync</Text>
        </Pressable>

        <Text style={styles.title}>Welcome back</Text>
        <Text style={styles.subtitle}>Sign in to continue your preparation.</Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={handleGoogle}
          disabled={googleLoading}
          style={({ pressed }) => [styles.googleBtn, pressed && { opacity: 0.85 }]}
        >
          {googleLoading ? (
            <ActivityIndicator color={COLORS.textPrimary} />
          ) : (
            <Text style={styles.googleBtnText}>G  Continue with Google</Text>
          )}
        </Pressable>

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>or</Text>
          <View style={styles.dividerLine} />
        </View>

        {magicSent ? (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>Check your email</Text>
            <Text style={styles.infoBody}>
              We sent a magic link to {email}. Open it on your device to sign in.
            </Text>
            <Pressable
              onPress={() => {
                setMagicSent(false);
                setMagicMode(false);
              }}
              style={{ marginTop: 12 }}
            >
              <Text style={styles.linkText}>Back to password sign-in</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={styles.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />

            {!magicMode ? (
              <>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>Password</Text>
                  <Pressable onPress={() => navigation.navigate('ForgotPassword')} hitSlop={10}>
                    <Text style={styles.linkText}>Forgot password?</Text>
                  </Pressable>
                </View>

                <View style={styles.passRow}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter password"
                    placeholderTextColor={COLORS.textMuted}
                    secureTextEntry={!showPass}
                    style={styles.passInput}
                  />
                  <Pressable
                    onPress={() => setShowPass((v) => !v)}
                    hitSlop={10}
                    style={styles.eyeBtn}
                  >
                    {showPass ? (
                      <EyeOffIcon color={COLORS.textSecondary} />
                    ) : (
                      <EyeIcon color={COLORS.textSecondary} />
                    )}
                  </Pressable>
                </View>

                <View style={styles.rememberRow}>
                  <Text style={styles.rememberText}>Keep me signed in (30 days)</Text>
                  <Switch
                    value={rememberMe}
                    onValueChange={setRememberMe}
                    trackColor={{ false: COLORS.bgOverlay, true: COLORS.accent }}
                  />
                </View>
              </>
            ) : null}

            <Pressable
              onPress={magicMode ? handleMagicLink : handleLogin}
              disabled={loading}
              style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
            >
              {loading ? (
                <ActivityIndicator color={COLORS.bgBase} />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {magicMode ? 'Send Magic Link' : 'Sign In'}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => setMagicMode((v) => !v)}
              style={styles.magicToggle}
            >
              <Text style={styles.linkText}>
                {magicMode ? 'Use password instead' : 'Sign in with Magic Link instead'}
              </Text>
            </Pressable>
          </>
        )}

        <Pressable onPress={() => navigation.navigate('Signup')} style={styles.switchLink}>
          <Text style={styles.switchText}>
            New to PrepSync? <Text style={styles.switchHighlight}>Create account</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 24 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 22 },
  logoBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: COLORS.bgBase, fontWeight: '800', fontSize: 13 },
  brandName: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '700' },
  title: { color: COLORS.textPrimary, fontSize: 28, fontWeight: '800', marginBottom: 6 },
  subtitle: { color: COLORS.textSecondary, fontSize: 14, marginBottom: 20 },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderColor: 'rgba(239,68,68,0.35)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: COLORS.danger, fontSize: 13 },
  googleBtn: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  googleBtnText: { color: COLORS.textPrimary, fontWeight: '600', fontSize: 15 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 18 },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.borderSubtle },
  dividerText: { color: COLORS.textMuted, fontSize: 12 },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 6,
  },
  label: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  passRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
  },
  passInput: {
    flex: 1,
    color: COLORS.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  eyeBtn: { paddingHorizontal: 12 },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  rememberText: { color: COLORS.textSecondary, fontSize: 13 },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 18,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 15 },
  magicToggle: { marginTop: 14, alignItems: 'center' },
  linkText: { color: COLORS.accent, fontSize: 13, fontWeight: '600' },
  infoCard: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderAccent,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  infoTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 6 },
  infoBody: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19 },
  switchLink: { marginTop: 22, alignItems: 'center' },
  switchText: { color: COLORS.textSecondary, fontSize: 14 },
  switchHighlight: { color: COLORS.accent, fontWeight: '600' },
});

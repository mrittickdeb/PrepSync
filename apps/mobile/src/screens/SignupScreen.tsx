import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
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

type Props = NativeStackScreenProps<AuthStackParamList, 'Signup'>;

export default function SignupScreen({ navigation }: Props) {
  const register = useAuthStore((s) => s.register);
  const verifyEmail = useAuthStore((s) => s.verifyEmail);
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [otp, setOtp] = useState('');
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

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

  const handleRegister = async () => {
    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const userId = await register(name, email, password);
      setPendingUserId(userId);
      setResendCooldown(60);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Could not create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!pendingUserId || otp.trim().length < 4) {
      setError('Enter the verification code sent to your email.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await verifyEmail(pendingUserId, otp);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!pendingUserId || resendCooldown > 0) return;
    try {
      await api.post('/auth/resend-verification', { userId: pendingUserId });
      setResendCooldown(60);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Could not resend code.');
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

        <Text style={styles.title}>
          {pendingUserId ? 'Verify your email' : 'Create account'}
        </Text>
        <Text style={styles.subtitle}>
          {pendingUserId
            ? `Enter the 6-digit code sent to ${email}.`
            : 'Start your interview preparation journey.'}
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {pendingUserId ? (
          <>
            <Text style={styles.label}>Verification Code</Text>
            <TextInput
              value={otp}
              onChangeText={setOtp}
              placeholder="123456"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="number-pad"
              maxLength={6}
              style={[styles.input, styles.otpInput]}
            />
            <Pressable onPress={handleVerify} disabled={loading} style={styles.primaryBtn}>
              {loading ? (
                <ActivityIndicator color={COLORS.bgBase} />
              ) : (
                <Text style={styles.primaryBtnText}>Verify & Continue</Text>
              )}
            </Pressable>
            <Pressable
              onPress={handleResend}
              disabled={resendCooldown > 0}
              style={styles.resendBtn}
            >
              <Text style={styles.switchHighlight}>
                {resendCooldown > 0
                  ? `Resend code in ${resendCooldown}s`
                  : 'Resend verification code'}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable onPress={handleGoogle} disabled={googleLoading} style={styles.googleBtn}>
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

            <Text style={styles.label}>Full Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Enter your name"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
            />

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

            <Text style={styles.label}>Password</Text>
            <View style={styles.passRow}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="At least 8 characters"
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

            <Text style={styles.label}>Confirm Password</Text>
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Confirm your password"
              placeholderTextColor={COLORS.textMuted}
              secureTextEntry={!showPass}
              style={styles.input}
            />

            <Pressable onPress={handleRegister} disabled={loading} style={styles.primaryBtn}>
              {loading ? (
                <ActivityIndicator color={COLORS.bgBase} />
              ) : (
                <Text style={styles.primaryBtnText}>Create Account</Text>
              )}
            </Pressable>
          </>
        )}

        <Pressable onPress={() => navigation.navigate('Login')} style={styles.switchLink}>
          <Text style={styles.switchText}>
            Already have an account? <Text style={styles.switchHighlight}>Sign In</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 24 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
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
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 16 },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.borderSubtle },
  dividerText: { color: COLORS.textMuted, fontSize: 12 },
  label: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 6, marginTop: 10 },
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
  otpInput: { textAlign: 'center', fontSize: 22, letterSpacing: 6, fontWeight: '700' },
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
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 18,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 15 },
  resendBtn: { marginTop: 16, alignItems: 'center' },
  switchLink: { marginTop: 22, alignItems: 'center' },
  switchText: { color: COLORS.textSecondary, fontSize: 14 },
  switchHighlight: { color: COLORS.accent, fontWeight: '600' },
});

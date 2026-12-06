import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Screen from '@/components/Screen';
import api from '@/services/api';
import { COLORS } from '@/theme/tokens';
import type { AuthStackParamList } from '@/navigation/RootNavigator';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export default function ForgotPasswordScreen({ navigation }: Props) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (!email.trim()) {
      setError('Enter the email address for your account.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Could not send reset email.');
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
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} style={styles.backBtn}>
          <Text style={styles.backText}>← Back to Sign In</Text>
        </Pressable>

        <Text style={styles.title}>Forgot password?</Text>
        <Text style={styles.subtitle}>
          Enter your email and we will send you a password reset link.
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {sent ? (
          <View style={styles.successCard}>
            <Text style={styles.successTitle}>Check your inbox</Text>
            <Text style={styles.successBody}>
              If an account exists for <Text style={{ color: COLORS.textPrimary }}>{email}</Text>, a
              reset link has been generated. You can open it or paste the link/token below.
            </Text>
            <Pressable
              onPress={() => navigation.navigate('ResetPassword')}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>I Have a Reset Link / Token</Text>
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

            <Pressable onPress={handleSubmit} disabled={loading} style={styles.primaryBtn}>
              {loading ? (
                <ActivityIndicator color={COLORS.bgBase} />
              ) : (
                <Text style={styles.primaryBtnText}>Send Reset Link</Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => navigation.navigate('ResetPassword')}
              style={styles.secondaryLink}
            >
              <Text style={styles.linkText}>Already have a reset link or token?</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 32 },
  backBtn: { marginBottom: 24, alignSelf: 'flex-start' },
  backText: { color: COLORS.accent, fontSize: 14, fontWeight: '600' },
  title: { color: COLORS.textPrimary, fontSize: 28, fontWeight: '800', marginBottom: 8 },
  subtitle: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 20, marginBottom: 24 },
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
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 18,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 15 },
  secondaryLink: { marginTop: 18, alignItems: 'center' },
  linkText: { color: COLORS.accent, fontSize: 13, fontWeight: '600' },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderColor: 'rgba(239,68,68,0.35)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: COLORS.danger, fontSize: 13 },
  successCard: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderAccent,
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
  },
  successTitle: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 8 },
  successBody: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 20 },
});

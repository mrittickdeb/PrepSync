import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Screen from '@/components/Screen';
import { EyeIcon, EyeOffIcon } from '@/components/Icons';
import api from '@/services/api';
import { COLORS } from '@/theme/tokens';
import type { AuthStackParamList } from '@/navigation/RootNavigator';

type Props = NativeStackScreenProps<AuthStackParamList, 'ResetPassword'>;

export default function ResetPasswordScreen({ navigation }: Props) {
  const [resetLinkOrToken, setResetLinkOrToken] = useState('');
  const [userId, setUserId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handlePasteLink = (value: string) => {
    setResetLinkOrToken(value);
    const tokenMatch = value.match(/[?&]token=([^&]+)/);
    const uidMatch = value.match(/[?&]uid=([^&]+)/);
    if (uidMatch?.[1]) setUserId(decodeURIComponent(uidMatch[1]));
    if (tokenMatch?.[1]) setResetLinkOrToken(decodeURIComponent(tokenMatch[1]));
  };

  const handleSubmit = async () => {
    if (!resetLinkOrToken.trim() || !userId.trim()) {
      setError('Paste the reset link (or enter both Token and User ID).');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await api.post('/auth/reset-password', {
        token: resetLinkOrToken.trim(),
        userId: userId.trim(),
        newPassword,
      });
      Alert.alert('Password Reset', 'Your password has been reset. Please sign in.', [
        { text: 'Sign In', onPress: () => navigation.navigate('Login') },
      ]);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Invalid or expired reset token.');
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
          <Text style={styles.backText}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>Set new password</Text>
        <Text style={styles.subtitle}>
          Paste the full reset link from your email to auto-fill token & user ID, then pick a new
          password.
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Text style={styles.label}>Reset Link or Token</Text>
        <TextInput
          value={resetLinkOrToken}
          onChangeText={handlePasteLink}
          placeholder="Paste reset link or token..."
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          style={styles.input}
        />

        <Text style={styles.label}>User ID</Text>
        <TextInput
          value={userId}
          onChangeText={setUserId}
          placeholder="Auto-filled from reset link"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          style={styles.input}
        />

        <Text style={styles.label}>New Password</Text>
        <View style={styles.passRow}>
          <TextInput
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="At least 8 characters"
            placeholderTextColor={COLORS.textMuted}
            secureTextEntry={!showPass}
            style={styles.passInput}
          />
          <Pressable onPress={() => setShowPass((v) => !v)} hitSlop={10} style={styles.eyeBtn}>
            {showPass ? <EyeOffIcon color={COLORS.textSecondary} /> : <EyeIcon color={COLORS.textSecondary} />}
          </Pressable>
        </View>

        <Text style={styles.label}>Confirm New Password</Text>
        <TextInput
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Re-enter new password"
          placeholderTextColor={COLORS.textMuted}
          secureTextEntry={!showPass}
          style={styles.input}
        />

        <Pressable onPress={handleSubmit} disabled={loading} style={styles.primaryBtn}>
          {loading ? (
            <ActivityIndicator color={COLORS.bgBase} />
          ) : (
            <Text style={styles.primaryBtnText}>Reset Password</Text>
          )}
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 32 },
  backBtn: { marginBottom: 22, alignSelf: 'flex-start' },
  backText: { color: COLORS.accent, fontSize: 14, fontWeight: '600' },
  title: { color: COLORS.textPrimary, fontSize: 28, fontWeight: '800', marginBottom: 8 },
  subtitle: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 20, marginBottom: 20 },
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
    marginTop: 22,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 15 },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderColor: 'rgba(239,68,68,0.35)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: COLORS.danger, fontSize: 13 },
});

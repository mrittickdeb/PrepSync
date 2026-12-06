import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ALL_DOMAINS, DOMAIN_COLORS, DOMAIN_LABELS } from '@prepsync/shared';
import Screen from '@/components/Screen';
import WeaknessRadar from '@/components/WeaknessRadar';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';
import type { AuthStackParamList } from '@/navigation/RootNavigator';

type Props = NativeStackScreenProps<AuthStackParamList, 'Landing'>;

const FEATURES = [
  {
    badge: 'AI',
    title: 'AI Mock Interviews + Code Runner',
    desc: 'Adaptive DSA, System Design, Backend, and Behavioural rounds with real code execution and 6-dimension grading.',
    color: COLORS.accent,
  },
  {
    badge: 'PR',
    title: 'Live Peer Practice Rooms',
    desc: 'Pair with a peer using 6-char invite codes, live Socket.IO chat, role switching, and shared code.',
    color: COLORS.purple,
  },
  {
    badge: 'WR',
    title: 'Weakness Radar & Analytics',
    desc: 'Visualize skill gaps across all 5 interview domains and track weekly session streaks.',
    color: COLORS.success,
  },
  {
    badge: 'CH',
    title: 'Community Hub & Domain Groups',
    desc: 'Post solutions, vote in polls, join topic clubs, watch prep videos, and DM peers.',
    color: COLORS.warning,
  },
];

const DEMO_RADAR = {
  overall: 82,
  dsa: 88,
  systemDesign: 74,
  backend: 85,
  conceptual: 79,
  behavioural: 84,
  lastUpdated: '',
};

export default function LandingScreen({ navigation }: Props) {
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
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

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <View style={styles.logoBadge}>
              <Text style={styles.logoText}>PS</Text>
            </View>
            <Text style={styles.brandName}>PrepSync</Text>
          </View>
          <Pressable onPress={() => navigation.navigate('Login')} hitSlop={8} style={styles.signInPill}>
            <Text style={styles.signInPillText}>Sign In</Text>
          </Pressable>
        </View>

        <View style={styles.heroPill}>
          <Text style={styles.heroPillText}>REAL-TIME TECHNICAL INTERVIEW PLATFORM</Text>
        </View>

        <Text style={styles.heroTitle}>Get Interview-Ready, Together.</Text>
        <Text style={styles.heroSubtitle}>
          Simulate FAANG-caliber interviews with AI, collaborate in live peer rooms, pinpoint weak
          domains, and grow with the engineering community.
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => navigation.navigate('Signup')}
          style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.primaryBtnText}>Start Practicing Free</Text>
        </Pressable>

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

        <Pressable onPress={() => navigation.navigate('Login')} style={styles.emailLink}>
          <Text style={styles.emailLinkText}>
            Already have an account? <Text style={styles.emailHighlight}>Sign in with email</Text>
          </Text>
        </Pressable>

        {/* Visual Product Preview Card matching Web Landing */}
        <View style={styles.previewCard}>
          <View style={styles.previewHeader}>
            <View>
              <Text style={styles.previewTitle}>Live Readiness Radar</Text>
              <Text style={styles.previewMeta}>AI-graded across 5 domains</Text>
            </View>
            <View style={styles.scoreBadge}>
              <Text style={styles.scoreBadgeText}>82 / 100</Text>
            </View>
          </View>
          <WeaknessRadar readiness={DEMO_RADAR} />
        </View>

        <Text style={styles.sectionHeading}>5 Core Interview Tracks</Text>
        <View style={styles.domainChips}>
          {ALL_DOMAINS.map((d) => (
            <View key={d} style={[styles.domainChip, { backgroundColor: DOMAIN_COLORS[d].bg }]}>
              <Text style={[styles.domainChipText, { color: DOMAIN_COLORS[d].text }]}>
                {DOMAIN_LABELS[d]}
              </Text>
            </View>
          ))}
        </View>

        <Text style={styles.sectionHeading}>Everything You Need</Text>
        {FEATURES.map((item) => (
          <View key={item.title} style={styles.featureCard}>
            <View style={[styles.featureBadge, { borderColor: item.color }]}>
              <Text style={[styles.featureBadgeText, { color: item.color }]}>{item.badge}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.featureTitle}>{item.title}</Text>
              <Text style={styles.featureDesc}>{item.desc}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: COLORS.bgBase, fontWeight: '800', fontSize: 13 },
  brandName: { color: COLORS.textPrimary, fontSize: 19, fontWeight: '700' },
  signInPill: {
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  signInPillText: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  heroPill: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.accentDim,
    borderColor: COLORS.borderAccent,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 14,
  },
  heroPillText: { color: COLORS.accent, fontSize: 10.5, fontWeight: '700', letterSpacing: 0.7 },
  heroTitle: { color: COLORS.textPrimary, fontSize: 32, fontWeight: '800', lineHeight: 38 },
  heroSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 12,
    marginBottom: 20,
  },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderColor: 'rgba(239,68,68,0.35)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: COLORS.danger, fontSize: 13 },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 10,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 15 },
  googleBtn: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  googleBtnText: { color: COLORS.textPrimary, fontWeight: '600', fontSize: 15 },
  emailLink: { alignItems: 'center', marginTop: 14, marginBottom: 24 },
  emailLinkText: { color: COLORS.textSecondary, fontSize: 13 },
  emailHighlight: { color: COLORS.accent, fontWeight: '600' },
  previewCard: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderAccent,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 24,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  previewTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
  previewMeta: { color: COLORS.textMuted, fontSize: 12 },
  scoreBadge: {
    backgroundColor: COLORS.accentDim,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scoreBadgeText: { color: COLORS.accent, fontWeight: '700', fontSize: 12 },
  sectionHeading: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700', marginBottom: 12 },
  domainChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 22 },
  domainChip: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  domainChipText: { fontSize: 12, fontWeight: '700' },
  featureCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  featureBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureBadgeText: { fontSize: 12, fontWeight: '800' },
  featureTitle: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700', marginBottom: 3 },
  featureDesc: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 18 },
});

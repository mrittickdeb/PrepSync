import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Screen from '@/components/Screen';
import {
  ALL_DOMAINS,
  DOMAIN_LABELS,
  type Domain,
  type UserGoal,
} from '@prepsync/shared';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';

const GOALS: { id: UserGoal; label: string; desc: string }[] = [
  { id: 'placement', label: 'Campus / Placement', desc: 'Target campus hiring & SWE internships' },
  { id: 'switch', label: 'Job Switch', desc: 'Prepare for senior & mid-level loops' },
  { id: 'practice', label: 'Skill Mastery', desc: 'Build consistent weekly interview habits' },
];

export default function OnboardingScreen() {
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);
  const logout = useAuthStore((s) => s.logout);

  const [goal, setGoal] = useState<UserGoal>('placement');
  const [domains, setDomains] = useState<Domain[]>(['dsa', 'systemDesign']);
  const [weeklyGoal, setWeeklyGoal] = useState(5);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggleDomain = (d: Domain) => {
    setDomains((prev) =>
      prev.includes(d) ? (prev.length > 1 ? prev.filter((item) => item !== d) : prev) : [...prev, d],
    );
  };

  const handleFinish = async () => {
    setSaving(true);
    setError('');
    try {
      await completeOnboarding({ goal, targetDomains: domains, weeklyGoal });
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>Customize Your Prep</Text>
        <Text style={styles.subtitle}>
          Tell us what you are preparing for so PrepSync calibrates your readiness radar.
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>Your Primary Goal</Text>
        {GOALS.map((g) => (
          <Pressable
            key={g.id}
            onPress={() => setGoal(g.id)}
            style={[styles.goalCard, goal === g.id && styles.goalCardActive]}
          >
            <Text style={[styles.goalTitle, goal === g.id && { color: COLORS.accent }]}>
              {g.label}
            </Text>
            <Text style={styles.goalDesc}>{g.desc}</Text>
          </Pressable>
        ))}

        <Text style={[styles.sectionLabel, { marginTop: 18 }]}>Target Domains</Text>
        <View style={styles.chipWrap}>
          {ALL_DOMAINS.map((d) => {
            const active = domains.includes(d);
            return (
              <Pressable
                key={d}
                onPress={() => toggleDomain(d)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {DOMAIN_LABELS[d]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionLabel, { marginTop: 18 }]}>Weekly Session Goal</Text>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => setWeeklyGoal((v) => Math.max(1, v - 1))}
            style={styles.stepBtn}
          >
            <Text style={styles.stepBtnText}>−</Text>
          </Pressable>
          <Text style={styles.stepValue}>{weeklyGoal} sessions / week</Text>
          <Pressable
            onPress={() => setWeeklyGoal((v) => Math.min(14, v + 1))}
            style={styles.stepBtn}
          >
            <Text style={styles.stepBtnText}>+</Text>
          </Pressable>
        </View>

        <Pressable onPress={handleFinish} disabled={saving} style={styles.primaryBtn}>
          {saving ? (
            <ActivityIndicator color={COLORS.bgBase} />
          ) : (
            <Text style={styles.primaryBtnText}>Launch PrepSync Workspace</Text>
          )}
        </Pressable>

        <Pressable onPress={logout} style={styles.signOutLink}>
          <Text style={styles.signOutText}>Use another account</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 22, paddingBottom: 36 },
  title: { color: COLORS.textPrimary, fontSize: 26, fontWeight: '700', marginBottom: 6 },
  subtitle: { color: COLORS.textSecondary, fontSize: 14, marginBottom: 22, lineHeight: 20 },
  sectionLabel: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600', marginBottom: 10 },
  goalCard: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  goalCardActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  goalTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600' },
  goalDesc: { color: COLORS.textSecondary, fontSize: 13, marginTop: 3 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bgElevated,
  },
  chipActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  chipText: { color: COLORS.textSecondary, fontSize: 13 },
  chipTextActive: { color: COLORS.accent, fontWeight: '600' },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 14,
    padding: 12,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '700' },
  stepValue: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600' },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 24,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 15 },
  signOutLink: { alignItems: 'center', marginTop: 18 },
  signOutText: { color: COLORS.textMuted, fontSize: 13 },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: COLORS.danger, fontSize: 13 },
});

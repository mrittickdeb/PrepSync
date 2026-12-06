import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { ALL_DOMAINS, DOMAIN_COLORS, DOMAIN_LABELS, type Domain } from '@prepsync/shared';
import Screen from '@/components/Screen';
import WeaknessRadar from '@/components/WeaknessRadar';
import NotificationsModal from '@/components/NotificationsModal';
import { BellIcon, HistoryIcon, UsersIcon } from '@/components/Icons';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';

interface SessionRow {
  _id: string;
  type: 'ai' | 'peer';
  domain: Domain;
  difficulty: string;
  status: string;
  evaluationReport?: { overallScore: number };
}

export default function DashboardScreen({ navigation }: { navigation: any }) {
  const user = useAuthStore((s) => s.user);
  const refreshUser = useAuthStore((s) => s.refreshUser);

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [activityMap, setActivityMap] = useState<Record<string, number>>({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const [sessionsRes, notifRes, activityRes] = await Promise.all([
        api.get<{ sessions: SessionRow[] }>('/sessions?limit=10'),
        api.get<{ notifications?: Array<{ read: boolean }>; unreadCount?: number } | Array<{ read: boolean }>>('/notifications'),
        api.get<Record<string, number>>('/users/me/activity', { params: { timezone: tz } }).catch(() => ({ data: {} })),
        refreshUser(),
      ]);
      setSessions(sessionsRes.data.sessions || []);
      setActivityMap(activityRes.data || {});
      const nList = Array.isArray(notifRes.data)
        ? notifRes.data
        : notifRes.data.notifications || [];
      setUnreadCount(
        typeof (notifRes.data as any)?.unreadCount === 'number'
          ? (notifRes.data as any).unreadCount
          : nList.filter((n) => !n.read).length,
      );
    } catch {
      // Ignore transient network errors
    }
  }, [refreshUser]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const readiness = user?.readinessIndex;
  const completedCount = sessions.filter((s) => s.status === 'completed').length;

  // Weekly goal ring calculation (past 7 days from activityMap)
  const weeklyGoalTarget = Math.max(1, user?.weeklyGoal ?? 5);
  let weekSessions = 0;
  const heatmapWeeks: Array<Array<{ date: string; count: number }>> = [];
  const totalDays = 14 * 7; // 14-week GitHub-style mobile grid
  const today = new Date();
  const flatDays: Array<{ date: string; count: number }> = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const count = activityMap[key] || 0;
    if (i < 7) weekSessions += count;
    flatDays.push({ date: key, count });
  }
  for (let w = 0; w < 14; w++) {
    heatmapWeeks.push(flatDays.slice(w * 7, w * 7 + 7));
  }
  const goalPct = Math.min(1, weekSessions / weeklyGoalTarget);
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;

  return (
    <Screen edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>
              Welcome back, {user?.name?.split(' ')[0] || 'Prepper'}
            </Text>
            <Text style={styles.caption}>
              Track readiness, pinpoint gaps, and practice live.
            </Text>
          </View>
          <Pressable
            onPress={() => setNotifOpen(true)}
            hitSlop={10}
            style={styles.bellBtn}
          >
            <BellIcon color={COLORS.textPrimary} size={20} />
            {unreadCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>

        <View style={styles.grid}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Overall Readiness</Text>
            <Text style={[styles.statValue, { color: COLORS.accent }]}>
              {readiness?.overall ?? 0}
              <Text style={styles.statMax}> / 100</Text>
            </Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Practice Streak</Text>
            <Text style={[styles.statValue, { color: COLORS.success }]}>
              {user?.streak ?? 0}
              <Text style={styles.statMax}> days</Text>
            </Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Weekly Goal</Text>
            <Text style={styles.statValue}>
              {user?.weeklyGoal ?? 5}
              <Text style={styles.statMax}> / wk</Text>
            </Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Recent Completed</Text>
            <Text style={styles.statValue}>{completedCount}</Text>
          </View>
        </View>

        <Pressable
          onPress={() => navigation.navigate('AIPractice')}
          style={({ pressed }) => [styles.ctaBtn, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.ctaText}>+ Start AI Interview</Text>
        </Pressable>

        <View style={styles.quickGrid}>
          <Pressable onPress={() => navigation.navigate('PeerRoom')} style={styles.quickPill}>
            <UsersIcon color={COLORS.accent} size={16} />
            <Text style={styles.quickPillText}>Peer Room</Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('DomainGroups')} style={styles.quickPill}>
            <Text style={styles.quickPillText}>Groups</Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('History')} style={styles.quickPill}>
            <HistoryIcon color={COLORS.purple} size={16} />
            <Text style={styles.quickPillText}>History</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <View style={styles.goalRingRow}>
            <View style={styles.ringWrap}>
              <Svg width={68} height={68} viewBox="0 0 68 68">
                <Circle
                  cx={34}
                  cy={34}
                  r={ringR}
                  stroke={COLORS.bgOverlay}
                  strokeWidth={6}
                  fill="none"
                />
                <Circle
                  cx={34}
                  cy={34}
                  r={ringR}
                  stroke={COLORS.accent}
                  strokeWidth={6}
                  fill="none"
                  strokeDasharray={`${ringC}`}
                  strokeDashoffset={ringC * (1 - goalPct)}
                  strokeLinecap="round"
                  transform="rotate(-90 34 34)"
                />
              </Svg>
              <Text style={styles.ringCenterText}>
                {Math.round(goalPct * 100)}%
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Weekly Goal Ring</Text>
              <Text style={styles.cardSub}>
                {weekSessions} / {weeklyGoalTarget} sessions completed in the last 7 days
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <Text style={styles.cardTitle}>Activity Heatmap</Text>
            <Text style={styles.cardSub}>Last 14 weeks</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.heatmapRow}>
              {heatmapWeeks.map((week, wi) => (
                <View key={wi} style={styles.heatmapCol}>
                  {week.map((day) => {
                    const bg =
                      day.count === 0
                        ? COLORS.bgOverlay
                        : day.count === 1
                          ? 'rgba(0,212,255,0.35)'
                          : day.count === 2
                            ? 'rgba(0,212,255,0.65)'
                            : COLORS.accent;
                    return <View key={day.date} style={[styles.heatmapCell, { backgroundColor: bg }]} />;
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Weakness Radar</Text>
          <Text style={styles.cardSub}>Readiness across all 5 interview domains</Text>
          <WeaknessRadar readiness={readiness} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Domain Readiness</Text>
          {ALL_DOMAINS.map((domain) => {
            const score = readiness ? (readiness[domain] ?? 0) : 0;
            const color = DOMAIN_COLORS[domain].text;
            return (
              <View key={domain} style={styles.domainRow}>
                <View style={styles.domainHeader}>
                  <Text style={styles.domainName}>{DOMAIN_LABELS[domain]}</Text>
                  <Text style={[styles.domainScore, { color }]}>{score}</Text>
                </View>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      { width: `${Math.min(100, score)}%`, backgroundColor: color },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>

        <View style={styles.card}>
          <View style={styles.cardTopRow}>
            <Text style={styles.cardTitle}>Recent Sessions</Text>
            <Pressable onPress={() => navigation.navigate('History')} hitSlop={8}>
              <Text style={styles.seeAllText}>See all</Text>
            </Pressable>
          </View>
          {sessions.length === 0 ? (
            <Text style={styles.emptyText}>No sessions yet. Start an AI interview above!</Text>
          ) : (
            sessions.slice(0, 5).map((s) => (
              <Pressable
                key={s._id}
                onPress={() =>
                  s.type === 'ai'
                    ? navigation.navigate('AIPractice', { resumeSessionId: s._id })
                    : navigation.navigate('History')
                }
                style={styles.sessionRow}
              >
                <View>
                  <Text style={styles.sessionDomain}>
                    {DOMAIN_LABELS[s.domain] || s.domain} · {s.difficulty}
                  </Text>
                  <Text style={styles.sessionMeta}>
                    {s.type.toUpperCase()} · {s.status}
                  </Text>
                </View>
                <Text style={styles.sessionScore}>
                  {s.evaluationReport ? `${s.evaluationReport.overallScore}%` : 'Open →'}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      </ScrollView>

      <NotificationsModal
        visible={notifOpen}
        onClose={() => setNotifOpen(false)}
        onUnreadChange={setUnreadCount}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 28 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  greeting: { color: COLORS.textPrimary, fontSize: 23, fontWeight: '800' },
  caption: { color: COLORS.textSecondary, fontSize: 13, marginTop: 3 },
  bellBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  statCard: {
    width: '48.3%',
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  statLabel: { color: COLORS.textMuted, fontSize: 11, textTransform: 'uppercase', fontWeight: '600' },
  statValue: { color: COLORS.textPrimary, fontSize: 22, fontWeight: '800', marginTop: 5 },
  statMax: { color: COLORS.textMuted, fontSize: 12, fontWeight: '500' },
  ctaBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 12,
  },
  ctaText: { color: COLORS.bgBase, fontWeight: '800', fontSize: 15 },
  quickGrid: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  quickPill: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPillText: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  cardSub: { color: COLORS.textMuted, fontSize: 12, marginBottom: 6 },
  seeAllText: { color: COLORS.accent, fontSize: 13, fontWeight: '600' },
  domainRow: { marginTop: 10 },
  domainHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  domainName: { color: COLORS.textSecondary, fontSize: 13 },
  domainScore: { fontSize: 13, fontWeight: '700' },
  track: { height: 6, backgroundColor: COLORS.bgOverlay, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  emptyText: { color: COLORS.textMuted, fontSize: 13, marginTop: 4 },
  sessionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
  },
  sessionDomain: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '600' },
  sessionMeta: { color: COLORS.textMuted, fontSize: 12, textTransform: 'capitalize', marginTop: 2 },
  sessionScore: { color: COLORS.accent, fontSize: 14, fontWeight: '700' },
  goalRingRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ringWrap: { width: 68, height: 68, alignItems: 'center', justifyContent: 'center' },
  ringCenterText: {
    position: 'absolute',
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  heatmapRow: { flexDirection: 'row', gap: 4, paddingVertical: 4 },
  heatmapCol: { gap: 4 },
  heatmapCell: { width: 14, height: 14, borderRadius: 3 },
});

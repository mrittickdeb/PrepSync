import { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Screen from '@/components/Screen';
import {
  ALL_DOMAINS,
  DIMENSION_LABELS,
  DOMAIN_LABELS,
  type Domain,
  type EvaluationReport,
} from '@prepsync/shared';
import api from '@/services/api';
import { COLORS } from '@/theme/tokens';

interface HistorySession {
  _id: string;
  type: 'ai' | 'peer';
  domain: Domain;
  difficulty: string;
  durationMinutes: number;
  status: string;
  startedAt: string;
  evaluationReport?: EvaluationReport;
}

export default function HistoryScreen({ navigation }: { navigation: any }) {
  const [sessions, setSessions] = useState<HistorySession[]>([]);
  const [typeFilter, setTypeFilter] = useState<'all' | 'ai' | 'peer'>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedReport, setSelectedReport] = useState<HistorySession | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const params: Record<string, string | number> = { page: 1, limit: 30 };
      if (typeFilter !== 'all') params.type = typeFilter;
      if (domainFilter !== 'all') params.domain = domainFilter;
      const { data } = await api.get<{ sessions: HistorySession[] }>('/sessions', { params });
      setSessions(data.sessions || []);
    } catch {
      setSessions([]);
    }
  }, [typeFilter, domainFilter]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadSessions();
    setRefreshing(false);
  };

  const handleEndSession = async (id: string) => {
    try {
      await api.patch(`/sessions/${id}/end`);
      await loadSessions();
    } catch {
      // Ignore transient errors
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Text style={styles.heading}>Session History</Text>

      <View style={styles.filterRow}>
        {(['all', 'ai', 'peer'] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTypeFilter(t)}
            style={[styles.chip, typeFilter === t && styles.chipActive]}
          >
            <Text style={[styles.chipText, typeFilter === t && styles.chipTextActive]}>
              {t === 'all' ? 'All' : t.toUpperCase()}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.domainScroll}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
      >
        <Pressable
          onPress={() => setDomainFilter('all')}
          style={[styles.chip, domainFilter === 'all' && styles.chipActive]}
        >
          <Text style={[styles.chipText, domainFilter === 'all' && styles.chipTextActive]}>
            All Domains
          </Text>
        </Pressable>
        {ALL_DOMAINS.map((d) => (
          <Pressable
            key={d}
            onPress={() => setDomainFilter(d)}
            style={[styles.chip, domainFilter === d && styles.chipActive]}
          >
            <Text style={[styles.chipText, domainFilter === d && styles.chipTextActive]}>
              {DOMAIN_LABELS[d]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <FlatList
        data={sessions}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.listPad}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
        ListEmptyComponent={
          <Text style={styles.emptyText}>No sessions matching the current filters.</Text>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardDomain}>
                {item.type.toUpperCase()} · {DOMAIN_LABELS[item.domain] || item.domain}
              </Text>
              <Text style={styles.cardScore}>
                {item.evaluationReport ? `${item.evaluationReport.overallScore}%` : item.status}
              </Text>
            </View>
            <Text style={styles.cardMeta}>
              {item.difficulty} · {item.durationMinutes} min ·{' '}
              {new Date(item.startedAt).toLocaleDateString()}
            </Text>
            <View style={styles.actionsRow}>
              {item.type === 'ai' && item.status === 'active' ? (
                <>
                  <Pressable
                    onPress={() =>
                      navigation.navigate('AIPractice', { resumeSessionId: item._id })
                    }
                    style={styles.actionBtn}
                  >
                    <Text style={styles.actionBtnText}>Resume</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleEndSession(item._id)}
                    style={[styles.actionBtn, styles.dangerBtn]}
                  >
                    <Text style={styles.dangerBtnText}>End</Text>
                  </Pressable>
                </>
              ) : null}
              {item.evaluationReport ? (
                <Pressable onPress={() => setSelectedReport(item)} style={styles.actionBtn}>
                  <Text style={styles.actionBtnText}>View Report</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        )}
      />

      <Modal visible={Boolean(selectedReport)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>Evaluation Report</Text>
              <Text style={styles.reportScore}>
                {selectedReport?.evaluationReport?.overallScore ?? 0} / 100
              </Text>

              {selectedReport?.evaluationReport?.dimensions
                ? Object.entries(selectedReport.evaluationReport.dimensions).map(([k, v]) => (
                    <View key={k} style={styles.dimRow}>
                      <Text style={styles.dimLabel}>{DIMENSION_LABELS[k] || k}</Text>
                      <Text style={styles.dimScore}>{v}%</Text>
                    </View>
                  ))
                : null}

              {selectedReport?.evaluationReport?.mistakesIdentified?.length ? (
                <View style={styles.sectionBlock}>
                  <Text style={styles.sectionTitle}>Key Mistakes</Text>
                  {selectedReport.evaluationReport.mistakesIdentified.map((m, idx) => (
                    <Text key={idx} style={styles.bulletText}>
                      • {m}
                    </Text>
                  ))}
                </View>
              ) : null}

              {selectedReport?.evaluationReport?.improvementSuggestions?.length ? (
                <View style={styles.sectionBlock}>
                  <Text style={styles.sectionTitle}>Improvement Suggestions</Text>
                  {selectedReport.evaluationReport.improvementSuggestions.map((s, idx) => (
                    <Text key={idx} style={styles.bulletText}>
                      • {s}
                    </Text>
                  ))}
                </View>
              ) : null}
            </ScrollView>

            <Pressable onPress={() => setSelectedReport(null)} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { color: COLORS.textPrimary, fontSize: 22, fontWeight: '700', padding: 18, paddingBottom: 10 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 10 },
  domainScroll: { maxHeight: 42, marginBottom: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bgElevated,
  },
  chipActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  chipText: { color: COLORS.textSecondary, fontSize: 12 },
  chipTextActive: { color: COLORS.accent, fontWeight: '600' },
  listPad: { padding: 16, gap: 10, paddingBottom: 32 },
  emptyText: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center', marginTop: 40 },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardDomain: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600' },
  cardScore: { color: COLORS.accent, fontSize: 14, fontWeight: '700', textTransform: 'capitalize' },
  cardMeta: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.accentDim,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
  },
  actionBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  dangerBtn: { backgroundColor: 'rgba(239,68,68,0.14)', borderColor: 'rgba(239,68,68,0.35)' },
  dangerBtnText: { color: COLORS.danger, fontSize: 12, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    maxHeight: '85%',
    backgroundColor: COLORS.bgSurface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    borderTopWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  modalTitle: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '700' },
  reportScore: { color: COLORS.accent, fontSize: 32, fontWeight: '800', marginVertical: 10 },
  dimRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  dimLabel: { color: COLORS.textSecondary, fontSize: 13 },
  dimScore: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  sectionBlock: { marginTop: 14 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600', marginBottom: 6 },
  bulletText: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: 4 },
  closeBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  closeBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 15 },
});

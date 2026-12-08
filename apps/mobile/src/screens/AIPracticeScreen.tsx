import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import {
  ALL_DOMAINS,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  DIMENSION_LABELS,
  DOMAIN_LABELS,
  INTERVIEW_MODE_OPTIONS,
  SESSION_DURATIONS,
  TECH_STACK_OPTIONS,
  type Difficulty,
  type Domain,
  type EvaluationReport,
  type InterviewMode,
  type TechStack,
} from '@prepsync/shared';
import Screen from '@/components/Screen';
import { MicIcon, SpeakerIcon, StopIcon } from '@/components/Icons';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import api from '@/services/api';
import { COLORS } from '@/theme/tokens';

interface ChatTurn {
  role: 'ai' | 'user' | 'system';
  content: string;
  type?: string;
}

interface CodeRunResult {
  status: string;
  stdout?: string;
  stderr?: string;
  compileOutput?: string;
}

const LANGUAGES = ['javascript', 'typescript', 'python', 'cpp', 'java'] as const;

async function uriToBase64(uri: string): Promise<string> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export default function AIPracticeScreen({ route }: { route?: { params?: { resumeSessionId?: string } } }) {
  const resumeId = route?.params?.resumeSessionId;
  const { isRecording, elapsedSec, startRecording, stopRecording } = useVoiceRecorder();

  const [mode, setMode] = useState<InterviewMode>('standard');
  const [stack, setStack] = useState<TechStack>('general');
  const [domain, setDomain] = useState<Domain>('dsa');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [duration, setDuration] = useState<number>(20);
  const [focusTopic, setFocusTopic] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [activeTab, setActiveTab] = useState<'chat' | 'code' | 'notes'>('chat');
  const [reply, setReply] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [code, setCode] = useState('// Write your solution here...\n');
  const [language, setLanguage] = useState<string>('javascript');
  const [runningCode, setRunningCode] = useState(false);
  const [codeResult, setCodeResult] = useState<CodeRunResult | null>(null);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!resumeId) return;
    let active = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get<{
          _id: string;
          domain: Domain;
          difficulty: Difficulty;
          mode?: InterviewMode;
          stack?: TechStack;
          status: string;
          transcript: ChatTurn[];
          evaluationReport?: EvaluationReport;
        }>(`/sessions/${resumeId}`);
        if (!active) return;
        setDomain(data.domain);
        setDifficulty(data.difficulty);
        if (data.mode) setMode(data.mode);
        if (data.stack) setStack(data.stack);
        setTurns(data.transcript || []);
        if (data.status === 'completed' && data.evaluationReport) {
          setReport(data.evaluationReport);
          setSessionId(null);
        } else {
          setReport(null);
          setSessionId(data._id);
        }
      } catch {
        if (active) setError('Could not load interview session.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      Speech.stop();
    };
  }, [resumeId]);

  const handleModeSelect = (nextMode: InterviewMode) => {
    setMode(nextMode);
    if (nextMode === 'drill') {
      if (duration > 15) setDuration(10);
    } else if (nextMode === 'ticket') {
      setDomain('backend');
      if (stack === 'general') setStack('express');
    } else if (nextMode === 'sprint') {
      setDomain('dsa');
      setDuration(20);
    } else if (duration < 20) {
      setDuration(20);
    }
  };

  const handleStart = async () => {
    setLoading(true);
    setError('');
    setReport(null);
    setCodeResult(null);
    try {
      const targetDomain = mode === 'ticket' ? 'backend' : mode === 'sprint' ? 'dsa' : domain;
      const sprintMeta =
        mode === 'sprint'
          ? { round: 1, totalRounds: 3, rounds: ['dsa', 'systemDesign', 'behavioural'] as Domain[] }
          : undefined;
      const { data } = await api.post<{ sessionId: string; question: string }>('/sessions', {
        domain: targetDomain,
        difficulty,
        durationMinutes: duration,
        mode,
        stack,
        focusTopic: focusTopic.trim() || undefined,
        sprintMeta,
      });
      setDomain(targetDomain);
      setSessionId(data.sessionId);
      setTurns([{ role: 'ai', content: data.question, type: 'text' }]);
      setActiveTab('chat');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Could not start AI interview.');
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceAnswer = async () => {
    if (!isRecording) {
      const ok = await startRecording();
      if (!ok) {
        Alert.alert('Microphone Permission', 'Allow microphone access for voice interviews.');
      }
      return;
    }

    const rec = await stopRecording();
    if (!rec) return;

    setTranscribing(true);
    setError('');
    try {
      const audioBase64 = await uriToBase64(rec.uri);
      const { data } = await api.post<{ text: string }>('/sessions/transcribe', {
        audioBase64,
        filename: `answer_${Date.now()}.m4a`,
        mimeType: 'audio/mp4',
      });
      if (data.text) {
        setReply((prev) => (prev ? `${prev} ${data.text}` : data.text));
      } else {
        setError('Could not transcribe audio. Speak closer to the mic or type below.');
      }
    } catch {
      setError('Voice transcription failed. Check connection and try again.');
    } finally {
      setTranscribing(false);
    }
  };

  const speakText = (text: string) => {
    Speech.stop();
    Speech.speak(text, { language: 'en-US', rate: 1.0 });
  };

  const handleSend = async (content: string, type: 'text' | 'code') => {
    if (!sessionId || !content.trim() || loading) return;
    const trimmed = content.trim();
    if (type === 'text') setReply('');
    setTurns((prev) => [...prev, { role: 'user', content: trimmed, type }]);
    setLoading(true);
    setError('');
    await Haptics.selectionAsync().catch(() => {});
    try {
      const { data } = await api.post<{ aiResponse: string }>(
        `/sessions/${sessionId}/message`,
        { content: trimmed, type },
      );
      setTurns((prev) => [...prev, { role: 'ai', content: data.aiResponse, type: 'text' }]);
      setActiveTab('chat');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to send response.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunCode = async () => {
    if (!code.trim() || runningCode) return;
    setRunningCode(true);
    setError('');
    try {
      const { data } = await api.post<CodeRunResult>('/code/submit', { code, language });
      setCodeResult(data);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Code execution failed.');
    } finally {
      setRunningCode(false);
    }
  };

  const handleEnd = async () => {
    if (!sessionId || loading) return;
    Speech.stop();
    setLoading(true);
    try {
      const { data } = await api.patch<{ evaluationReport: EvaluationReport }>(
        `/sessions/${sessionId}/end`,
      );
      setReport(data.evaluationReport);
      setSessionId(null);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Could not end interview.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen edges={['top']} keyboardAvoiding>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.heading}>AI Interview Simulator</Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {!sessionId && !report ? (
          <View style={styles.card}>
            <Text style={styles.label}>Session Format</Text>
            <View style={styles.chipRow}>
              {INTERVIEW_MODE_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.value}
                  onPress={() => handleModeSelect(opt.value)}
                  style={[styles.chip, mode === opt.value && styles.chipActive]}
                >
                  <Text style={[styles.chipText, mode === opt.value && styles.chipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { marginTop: 14 }]}>Select Domain</Text>
            <View style={styles.chipRow}>
              {ALL_DOMAINS.map((d) => (
                <Pressable
                  key={d}
                  onPress={() => setDomain(d)}
                  style={[styles.chip, domain === d && styles.chipActive]}
                >
                  <Text style={[styles.chipText, domain === d && styles.chipTextActive]}>
                    {DOMAIN_LABELS[d]}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { marginTop: 14 }]}>Tech Stack Track</Text>
            <View style={styles.chipRow}>
              {TECH_STACK_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.value}
                  onPress={() => setStack(opt.value)}
                  style={[styles.chip, stack === opt.value && styles.chipActive]}
                >
                  <Text style={[styles.chipText, stack === opt.value && styles.chipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { marginTop: 14 }]}>Difficulty</Text>
            <View style={styles.chipRow}>
              {DIFFICULTIES.map((diff) => (
                <Pressable
                  key={diff}
                  onPress={() => setDifficulty(diff)}
                  style={[styles.chip, difficulty === diff && styles.chipActive]}
                >
                  <Text style={[styles.chipText, difficulty === diff && styles.chipTextActive]}>
                    {DIFFICULTY_LABELS[diff]}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { marginTop: 14 }]}>Duration</Text>
            <View style={styles.chipRow}>
              {SESSION_DURATIONS.map((mins) => (
                <Pressable
                  key={mins}
                  onPress={() => setDuration(mins)}
                  style={[styles.chip, duration === mins && styles.chipActive]}
                >
                  <Text style={[styles.chipText, duration === mins && styles.chipTextActive]}>
                    {mins}m
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { marginTop: 14 }]}>Focus Topic (optional)</Text>
            <TextInput
              value={focusTopic}
              onChangeText={setFocusTopic}
              placeholder="e.g. Sliding Window, Rate Limiter"
              placeholderTextColor={COLORS.textMuted}
              style={[styles.replyInput, { minHeight: 44, marginTop: 0 }]}
            />

            <Pressable onPress={handleStart} disabled={loading} style={styles.primaryBtn}>
              {loading ? (
                <ActivityIndicator color={COLORS.bgBase} />
              ) : (
                <Text style={styles.primaryBtnText}>Start Interview</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {sessionId ? (
          <View style={styles.card}>
            <View style={styles.sessionTop}>
              <Text style={styles.badge}>
                {DOMAIN_LABELS[domain]} · {DIFFICULTY_LABELS[difficulty]}
                {stack !== 'general' ? ` · ${TECH_STACK_OPTIONS.find((s) => s.value === stack)?.label}` : ''}
              </Text>
              <Pressable onPress={handleEnd} style={styles.endBtn}>
                <Text style={styles.endBtnText}>End & Evaluate</Text>
              </Pressable>
            </View>

            <View style={styles.subTabs}>
              {(['chat', 'code', 'notes'] as const).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => setActiveTab(t)}
                  style={[styles.subTab, activeTab === t && styles.subTabActive]}
                >
                  <Text style={[styles.subTabText, activeTab === t && styles.subTabTextActive]}>
                    {t === 'chat' ? 'Chat & Voice' : t === 'code' ? 'Code & Run' : 'Notes'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {activeTab === 'chat' ? (
              <>
                {turns.map((t, idx) => (
                  <View
                    key={idx}
                    style={[styles.bubble, t.role === 'ai' ? styles.aiBubble : styles.userBubble]}
                  >
                    <View style={styles.bubbleHeader}>
                      <Text style={styles.bubbleRole}>
                        {t.role === 'ai' ? 'AI Interviewer' : 'You'}
                      </Text>
                      {t.role === 'ai' ? (
                        <Pressable onPress={() => speakText(t.content)} hitSlop={8}>
                          <SpeakerIcon color={COLORS.accent} size={16} />
                        </Pressable>
                      ) : null}
                    </View>
                    <Text style={styles.bubbleText}>{t.content}</Text>
                  </View>
                ))}

                <TextInput
                  value={reply}
                  onChangeText={setReply}
                  placeholder="Type or tap Mic to speak your answer..."
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                  style={styles.replyInput}
                />

                <View style={styles.actionRow}>
                  <Pressable
                    onPress={handleVoiceAnswer}
                    disabled={transcribing}
                    style={[styles.micBtn, isRecording && styles.micBtnRecording]}
                  >
                    {transcribing ? (
                      <ActivityIndicator size="small" color={COLORS.textPrimary} />
                    ) : isRecording ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <StopIcon color="#fff" size={14} />
                        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>
                          Stop {elapsedSec}s
                        </Text>
                      </View>
                    ) : (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <MicIcon color={COLORS.accent} size={16} />
                        <Text style={{ color: COLORS.accent, fontWeight: '700', fontSize: 13 }}>
                          Speak Answer
                        </Text>
                      </View>
                    )}
                  </Pressable>

                  <Pressable
                    onPress={() => handleSend(reply, 'text')}
                    disabled={loading || !reply.trim()}
                    style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
                  >
                    {loading ? (
                      <ActivityIndicator color={COLORS.bgBase} />
                    ) : (
                      <Text style={styles.primaryBtnText}>Send</Text>
                    )}
                  </Pressable>
                </View>
              </>
            ) : null}

            {activeTab === 'code' ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {LANGUAGES.map((lang) => (
                      <Pressable
                        key={lang}
                        onPress={() => setLanguage(lang)}
                        style={[styles.chip, language === lang && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, language === lang && styles.chipTextActive]}>
                          {lang}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>

                <TextInput
                  value={code}
                  onChangeText={setCode}
                  multiline
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.codeInput}
                />

                <View style={styles.codeActions}>
                  <Pressable onPress={handleRunCode} disabled={runningCode} style={styles.secondaryBtn}>
                    <Text style={styles.secondaryBtnText}>
                      {runningCode ? 'Running...' : '▶ Run Code'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleSend(code, 'code')}
                    disabled={loading}
                    style={[styles.secondaryBtn, { backgroundColor: COLORS.accent, borderColor: COLORS.accent }]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: COLORS.bgBase }]}>
                      Submit to AI
                    </Text>
                  </Pressable>
                </View>

                {codeResult ? (
                  <View style={styles.outputBox}>
                    <Text style={styles.outputTitle}>{codeResult.status}</Text>
                    {codeResult.stdout ? <Text style={styles.outputText}>{codeResult.stdout}</Text> : null}
                    {codeResult.stderr ? (
                      <Text style={[styles.outputText, { color: COLORS.danger }]}>{codeResult.stderr}</Text>
                    ) : null}
                    {codeResult.compileOutput ? (
                      <Text style={[styles.outputText, { color: COLORS.warning }]}>
                        {codeResult.compileOutput}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </>
            ) : null}

            {activeTab === 'notes' ? (
              <TextInput
                value={notes}
                onChangeText={setNotes}
                multiline
                placeholder="Jot down constraints, edge cases, and Big-O complexity..."
                placeholderTextColor={COLORS.textMuted}
                style={[styles.replyInput, { minHeight: 200 }]}
              />
            ) : null}
          </View>
        ) : null}

        {report ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Evaluation Report</Text>
            <Text style={styles.reportScore}>{report.overallScore} / 100</Text>

            {report.detectedComplexity?.time && report.detectedComplexity.time !== 'N/A' ? (
              <Text style={[styles.badge, { marginBottom: 10 }]}>
                Complexity: Time {report.detectedComplexity.time}
                {report.detectedComplexity.space && report.detectedComplexity.space !== 'N/A'
                  ? ` · Space ${report.detectedComplexity.space}`
                  : ''}
              </Text>
            ) : null}

            {report.dimensions
              ? Object.entries(report.dimensions).map(([k, v]) => (
                  <View key={k} style={styles.dimRow}>
                    <Text style={styles.dimLabel}>{DIMENSION_LABELS[k] || k}</Text>
                    <Text style={styles.dimScore}>{v}%</Text>
                  </View>
                ))
              : null}

            {report.mistakesIdentified?.length ? (
              <>
                <Text style={styles.sectionHeader}>Mistakes Identified</Text>
                {report.mistakesIdentified.map((item, i) => (
                  <Text key={i} style={styles.suggestionText}>
                    • {item}
                  </Text>
                ))}
              </>
            ) : null}

            {report.improvementSuggestions?.length ? (
              <>
                <Text style={styles.sectionHeader}>Suggestions</Text>
                {report.improvementSuggestions.map((item, i) => (
                  <Text key={i} style={styles.suggestionText}>
                    • {item}
                  </Text>
                ))}
              </>
            ) : null}

            {report.questionBreakdown?.length ? (
              <>
                <Text style={styles.sectionHeader}>Per-Question Breakdown</Text>
                {report.questionBreakdown.map((item, idx) => (
                  <View key={idx} style={styles.outputBox}>
                    <Text style={styles.outputTitle}>
                      Q{idx + 1} · {item.score}/100
                      {item.timeComplexity && item.timeComplexity !== 'N/A'
                        ? ` · ${item.timeComplexity}`
                        : ''}
                    </Text>
                    <Text style={[styles.bubbleText, { fontWeight: '600', marginBottom: 4 }]}>
                      {item.question}
                    </Text>
                    <Text style={styles.suggestionText}>Worked: {item.whatWorked}</Text>
                    {item.missingEdgeCases?.length ? (
                      <Text style={styles.suggestionText}>
                        Missing edge cases: {item.missingEdgeCases.join(', ')}
                      </Text>
                    ) : null}
                    <Text style={styles.suggestionText}>Better phrasing: {item.betterAnswer}</Text>
                  </View>
                ))}
              </>
            ) : null}

            <Pressable
              onPress={() => {
                setReport(null);
                setTurns([]);
              }}
              style={[styles.primaryBtn, { marginTop: 18 }]}
            >
              <Text style={styles.primaryBtnText}>Start New Practice</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 18, paddingBottom: 32 },
  heading: { color: COLORS.textPrimary, fontSize: 22, fontWeight: '700', marginBottom: 14 },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  cardTitle: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 8 },
  label: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bgElevated,
  },
  chipActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  chipText: { color: COLORS.textSecondary, fontSize: 13 },
  chipTextActive: { color: COLORS.accent, fontWeight: '600' },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 15 },
  sessionTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  badge: { color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  endBtn: {
    backgroundColor: 'rgba(239,68,68,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  endBtnText: { color: COLORS.danger, fontSize: 12, fontWeight: '600' },
  subTabs: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  subTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  subTabActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  subTabText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  subTabTextActive: { color: COLORS.accent },
  bubble: { borderRadius: 12, padding: 12, marginBottom: 10 },
  aiBubble: { backgroundColor: COLORS.bgElevated, borderWidth: 1, borderColor: COLORS.borderSubtle },
  userBubble: { backgroundColor: COLORS.accentDim, borderWidth: 1, borderColor: COLORS.borderAccent },
  bubbleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  bubbleRole: { color: COLORS.textMuted, fontSize: 11, textTransform: 'uppercase' },
  bubbleText: { color: COLORS.textPrimary, fontSize: 14, lineHeight: 20 },
  replyInput: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    padding: 12,
    minHeight: 84,
    textAlignVertical: 'top',
    marginTop: 6,
    fontSize: 14,
  },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' },
  micBtn: {
    backgroundColor: COLORS.accentDim,
    borderColor: COLORS.borderAccent,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnRecording: { backgroundColor: COLORS.danger, borderColor: COLORS.danger },
  codeInput: {
    backgroundColor: COLORS.bgBase,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    padding: 12,
    minHeight: 190,
    textAlignVertical: 'top',
    fontFamily: 'monospace',
    fontSize: 13,
  },
  codeActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  secondaryBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  secondaryBtnText: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 13 },
  outputBox: {
    backgroundColor: COLORS.bgBase,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
  },
  outputTitle: { color: COLORS.success, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  outputText: { color: COLORS.textPrimary, fontFamily: 'monospace', fontSize: 12 },
  reportScore: { color: COLORS.accent, fontSize: 34, fontWeight: '800', marginBottom: 12 },
  dimRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  dimLabel: { color: COLORS.textSecondary, fontSize: 13 },
  dimScore: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  sectionHeader: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600', marginTop: 14, marginBottom: 6 },
  suggestionText: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 5, lineHeight: 19 },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: COLORS.danger, fontSize: 13 },
});

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { Button, Spinner } from '@/components/ui';
import { useToast } from '@/components/ui/Toast';
import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from '@/stores/authStore';
import {
  endSession as endSessionAPI,
  getSession,
  sendMessage,
  transcribeAudioBase64,
} from '@/services/session.service';
import { submitCode, type CodeSubmissionResult } from '@/services/code.service';
import { clsx } from 'clsx';
import type { Domain, Difficulty, InterviewMode, TechStack, SprintMeta } from '@prepsync/shared';
import {
  DOMAIN_LABELS,
  DIFFICULTY_LABELS,
  INTERVIEW_MODE_OPTIONS,
  TECH_STACK_OPTIONS,
} from '@prepsync/shared';

interface TranscriptEntry {
  role: 'ai' | 'user';
  content: string;
  timestamp: string;
  type: 'text' | 'code';
}

interface LocationState {
  question: string;
  domain: Domain;
  difficulty: Difficulty;
  durationMinutes: number;
  mode?: InterviewMode;
  stack?: TechStack;
  sprintMeta?: SprintMeta;
  startedAt: string;
}

const RUN_LANGUAGES = ['javascript', 'typescript', 'python', 'cpp', 'c', 'java', 'go', 'rust'] as const;

const LANGUAGE_STARTERS: Record<string, string> = {
  javascript: '// Write your JavaScript solution here\nfunction solve() {\n  console.log("Ready");\n}\nsolve();\n',
  typescript: '// Write your TypeScript solution here\nfunction solve(input: string): string {\n  return input;\n}\nconsole.log(solve("Ready"));\n',
  python: '# Write your Python solution here\ndef solve():\n    print("Ready")\n\nsolve()\n',
  cpp: '#include <iostream>\nusing namespace std;\n\nint main() {\n  cout << "Ready" << endl;\n  return 0;\n}\n',
  c: '#include <stdio.h>\n\nint main() {\n  printf("Ready\\n");\n  return 0;\n}\n',
  java: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Ready");\n  }\n}\n',
  go: 'package main\n\nimport "fmt"\n\nfunc main() {\n  fmt.Println("Ready")\n}\n',
  rust: 'fn main() {\n  println!("Ready");\n}\n',
};

export default function AIRoomPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const state = location.state as LocationState | null;

  const [loadingSession, setLoadingSession] = useState(!state?.question);
  const [notFound, setNotFound] = useState(false);
  const [domain, setDomain] = useState<Domain>(state?.domain || 'dsa');
  const [difficulty, setDifficulty] = useState<Difficulty>(state?.difficulty || 'medium');
  const [durationMinutes, setDurationMinutes] = useState<number>(state?.durationMinutes || 40);
  const [mode, setMode] = useState<InterviewMode>(state?.mode || 'standard');
  const [stack, setStack] = useState<TechStack>(state?.stack || 'general');
  const [sprintMeta, setSprintMeta] = useState<SprintMeta | undefined>(state?.sprintMeta);
  const [startedAt, setStartedAt] = useState<string>(state?.startedAt || '');

  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [codeValue, setCodeValue] = useState('');
  const [notesValue, setNotesValue] = useState('');
  const [activeTab, setActiveTab] = useState<'text' | 'code'>('text');
  const [rightTab, setRightTab] = useState<'editor' | 'notes'>('editor');
  const [codeLang, setCodeLang] = useState<string>('javascript');
  const [runningCode, setRunningCode] = useState(false);
  const [codeResult, setCodeResult] = useState<CodeSubmissionResult | null>(null);

  const [sending, setSending] = useState(false);
  const [ending, setEnding] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [aiPulsing, setAiPulsing] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcribingMic, setTranscribingMic] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechBaseRef = useRef('');
  const speechCapturedRef = useRef(false);

  const speakText = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => v.lang.startsWith('en') && /samantha|google|aria|jenny|natural|sarah/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith('en'));
      if (preferred) utterance.voice = preferred;
      utterance.rate = 1.02;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore synthesis errors if blocked by browser autoplay policy
    }
  }, []);

  const stopVoiceCapture = useCallback(() => {
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        rec.stop();
      } catch {
        // Ignore already stopped error
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setIsListening(false);
  }, []);

  useEffect(() => {
    return () => {
      stopVoiceCapture();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopVoiceCapture]);

  // Hydrate from navigation state or fetch session on refresh / resume
  useEffect(() => {
    if (!sessionId) return;

    const savedNotes = localStorage.getItem(`prepsync_ai_notes_${sessionId}`);
    if (savedNotes) setNotesValue(savedNotes);

    if (state?.question) {
      setTranscript([
        {
          role: 'ai',
          content: state.question,
          timestamp: state.startedAt || new Date().toISOString(),
          type: 'text',
        },
      ]);
      setLoadingSession(false);
      return;
    }

    let active = true;
    setLoadingSession(true);
    getSession(sessionId)
      .then((session) => {
        if (!active) return;
        if (session.status !== 'active' && session.evaluationReport) {
          navigate(`/ai-room/${sessionId}/report`, { replace: true });
          return;
        }
        setDomain(session.domain || 'dsa');
        setDifficulty(session.difficulty || 'medium');
        setDurationMinutes(session.durationMinutes || 40);
        if (session.mode) setMode(session.mode);
        if (session.stack) setStack(session.stack);
        if (session.sprintMeta) setSprintMeta(session.sprintMeta);
        setStartedAt(session.startedAt || new Date().toISOString());
        setTranscript(
          (session.transcript || []).map((t: any) => ({
            role: t.role === 'ai' ? 'ai' : 'user',
            content: t.content,
            timestamp: t.timestamp || new Date().toISOString(),
            type: t.type === 'code' ? 'code' : 'text',
          })),
        );
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoadingSession(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId, state, navigate]);

  // Countdown timer
  useEffect(() => {
    if (!startedAt) return;
    const startTime = new Date(startedAt).getTime();
    const endTime = startTime + durationMinutes * 60 * 1000;

    const tick = () => {
      setTimeLeft(Math.max(0, endTime - Date.now()));
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [startedAt, durationMinutes]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  const formatTime = (ms: number) => {
    const totalSecs = Math.floor(ms / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const timePercentage = startedAt
    ? Math.min(1, Math.max(0, 1 - timeLeft / (durationMinutes * 60 * 1000)))
    : 0;

  const timerColor =
    timePercentage >= 0.95
      ? 'var(--color-danger)'
      : timePercentage >= 0.8
        ? 'var(--color-warning)'
        : 'var(--color-accent)';

  const sendPayload = useCallback(
    async (rawContent: string, sendType: 'text' | 'code') => {
      if (!sessionId || sending) return;
      const trimmed = rawContent.trim();
      if (!trimmed) return;

      const userEntry: TranscriptEntry = {
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
        type: sendType,
      };

      setTranscript((prev) => [...prev, userEntry]);
      if (sendType === 'text') {
        setInputValue('');
        speechBaseRef.current = '';
      }
      setSending(true);
      setAiPulsing(true);

      try {
        const response = await sendMessage(sessionId, trimmed, sendType);
        setTranscript((prev) => [
          ...prev,
          {
            role: 'ai',
            content: response.aiResponse,
            timestamp: new Date().toISOString(),
            type: 'text',
          },
        ]);
        if (voiceEnabled) {
          speakText(response.aiResponse);
        }
      } catch {
        toast('error', 'Failed to send response. Please try again.');
        setTranscript((prev) => [
          ...prev,
          {
            role: 'ai',
            content: 'Sorry, I encountered a connection error. Please resend your last message.',
            timestamp: new Date().toISOString(),
            type: 'text',
          },
        ]);
      } finally {
        setSending(false);
        setAiPulsing(false);
      }
    },
    [sessionId, sending, toast, voiceEnabled, speakText],
  );

  const handleSend = useCallback(() => {
    const content = activeTab === 'code' ? codeValue : inputValue;
    return sendPayload(content, activeTab);
  }, [activeTab, codeValue, inputValue, sendPayload]);

  const handleRunCode = async () => {
    if (!codeValue.trim() || runningCode) return;
    try {
      setRunningCode(true);
      const res = await submitCode(codeValue, codeLang);
      setCodeResult(res);
    } catch (err: any) {
      toast('error', err?.response?.data?.error || 'Code execution failed.');
    } finally {
      setRunningCode(false);
    }
  };

  const handleToggleVoiceOutput = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      toast('error', 'Browser speech synthesis is unavailable in this browser.');
      return;
    }
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (!next) {
      window.speechSynthesis.cancel();
      return;
    }
    const lastAi = [...transcript].reverse().find((t) => t.role === 'ai');
    if (lastAi) speakText(lastAi.content);
  };

  const startMediaRecorderCapture = useCallback(async () => {
    if (!navigator?.mediaDevices?.getUserMedia) {
      toast('error', 'Microphone recording is unavailable in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        mediaRecorderRef.current = null;
        if (blob.size === 0) return;
        setTranscribingMic(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = typeof reader.result === 'string' ? reader.result : '';
              resolve(result.split(',')[1] || '');
            };
            reader.onerror = () => reject(new Error('Failed to read audio'));
            reader.readAsDataURL(blob);
          });
          if (base64) {
            const text = await transcribeAudioBase64(base64, 'voice-answer.webm', blob.type || 'audio/webm');
            if (text.trim()) {
              setInputValue((prev) => (prev.trim() ? `${prev.trim()} ${text.trim()}` : text.trim()));
            } else {
              toast('warning', 'No speech detected in audio clip.');
            }
          }
        } catch {
          toast('error', 'Could not transcribe voice recording.');
        } finally {
          setTranscribingMic(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsListening(true);
    } catch {
      toast('error', 'Microphone permission denied.');
    }
  }, [toast]);

  const handleToggleMic = async () => {
    if (transcribingMic) return;
    if (isListening) {
      stopVoiceCapture();
      return;
    }

    speechBaseRef.current = inputValue.trim();
    speechCapturedRef.current = false;

    const SpeechRec =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (SpeechRec) {
      try {
        const recognition = new SpeechRec();
        recognition.lang = 'en-US';
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event: any) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i += 1) {
            const seg = event.results[i][0]?.transcript || '';
            combined += seg;
          }
          const cleaned = combined.trim();
          if (cleaned) {
            speechCapturedRef.current = true;
            const prefix = speechBaseRef.current;
            setInputValue(prefix ? `${prefix} ${cleaned}` : cleaned);
          }
        };

        recognition.onerror = (event: any) => {
          const errCode = event?.error;
          recognitionRef.current = null;
          setIsListening(false);
          if (errCode === 'not-allowed' || errCode === 'permission-denied') {
            toast('error', 'Microphone permission denied. Please allow access in browser settings.');
            return;
          }
          // Fall back automatically to MediaRecorder + server transcription if browser speech service blocks/fails
          if (
            !speechCapturedRef.current &&
            (errCode === 'network' || errCode === 'service-not-allowed' || errCode === 'language-not-supported')
          ) {
            void startMediaRecorderCapture();
          }
        };

        recognition.onend = () => {
          recognitionRef.current = null;
          setIsListening(false);
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
        return;
      } catch {
        recognitionRef.current = null;
        setIsListening(false);
      }
    }

    await startMediaRecorderCapture();
  };

  const handleEndSession = async () => {
    if (!sessionId || ending) return;
    stopVoiceCapture();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setEnding(true);
    try {
      const result = await endSessionAPI(sessionId);
      await useAuthStore.getState().fetchUser().catch(() => {});
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['sessions-history'] });
      navigate(`/ai-room/${sessionId}/report`, {
        state: {
          evaluationReport: result.evaluationReport,
          domain,
          difficulty,
          mode: result.mode || mode,
          stack: result.stack || stack,
          sprintMeta: result.sprintMeta || sprintMeta,
        },
      });
    } catch {
      setEnding(false);
      toast('error', 'Could not end session. Please try again.');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (loadingSession) {
    return (
      <div className="h-[calc(100vh-64px)] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-caption text-text-muted font-sans">Loading interview session...</p>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="h-[calc(100vh-64px)] flex items-center justify-center p-6">
        <div className="ps-card rounded-2xl p-8 text-center max-w-sm w-full">
          <p className="text-heading text-text-primary font-sans font-semibold mb-2">
            Session Not Found
          </p>
          <p className="text-caption text-text-secondary font-sans mb-5">
            This interview session may have ended or does not exist.
          </p>
          <Button onClick={() => navigate('/dashboard')}>Back to Dashboard</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-64px)] bg-bg-base flex flex-col overflow-hidden">
      {/* Session Header */}
      <div className="h-12 bg-bg-surface border-b border-border-subtle flex items-center justify-between px-4 shrink-0 gap-3">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="text-body text-text-primary font-sans font-semibold truncate">
            AI Interview
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-sans bg-accent-dim text-accent border border-accent-border shrink-0">
            {DOMAIN_LABELS[domain]}
          </span>
          {mode !== 'standard' && (
            <span className="hidden md:inline px-2 py-0.5 rounded-full text-[11px] font-mono bg-bg-elevated text-text-secondary border border-border-subtle shrink-0">
              {INTERVIEW_MODE_OPTIONS.find((m) => m.value === mode)?.label}
            </span>
          )}
          {stack !== 'general' && (
            <span className="hidden md:inline px-2 py-0.5 rounded-full text-[11px] font-mono bg-bg-elevated text-accent border border-border-subtle shrink-0">
              {TECH_STACK_OPTIONS.find((s) => s.value === stack)?.label}
            </span>
          )}
          {sprintMeta && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-accent-dim text-accent border border-accent-border shrink-0">
              Sprint {sprintMeta.round}/{sprintMeta.totalRounds}
            </span>
          )}
          <span
            className="hidden sm:inline px-2 py-0.5 rounded-full text-[11px] font-sans shrink-0"
            style={{
              backgroundColor: `${
                difficulty === 'easy'
                  ? '#10B981'
                  : difficulty === 'medium'
                    ? '#F59E0B'
                    : difficulty === 'hard'
                      ? '#EF4444'
                      : '#7C3AED'
              }18`,
              color:
                difficulty === 'easy'
                  ? '#10B981'
                  : difficulty === 'medium'
                    ? '#F59E0B'
                    : difficulty === 'hard'
                      ? '#EF4444'
                      : '#7C3AED',
            }}
          >
            {DIFFICULTY_LABELS[difficulty]}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleVoiceOutput}
            title="Read AI interviewer questions aloud (Browser SpeechSynthesis)"
            className={clsx(
              'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-sans border transition-colors cursor-pointer',
              voiceEnabled
                ? 'bg-accent-dim text-accent border-accent-border'
                : 'bg-bg-elevated text-text-secondary border-border-subtle hover:text-text-primary',
            )}
          >
            <span>{voiceEnabled ? 'Voice On' : 'Voice Off'}</span>
          </button>
          <div className="flex items-center gap-2">
            <span
              className={clsx(
                'font-mono text-caption font-semibold transition-colors',
                timePercentage >= 0.95 && 'animate-pulse',
              )}
              style={{ color: timerColor }}
            >
              {formatTime(timeLeft)}
            </span>
            <div className="hidden sm:block w-20 h-1.5 bg-border-subtle rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-1000"
                style={{ width: `${timePercentage * 100}%`, backgroundColor: timerColor }}
              />
            </div>
          </div>

          <Button variant="danger" size="sm" onClick={handleEndSession} isLoading={ending}>
            End & Evaluate
          </Button>
        </div>
      </div>

      {/* Main Split Panels */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Panel — Conversation */}
        <div className="w-full lg:w-[420px] bg-bg-surface border-b lg:border-b-0 lg:border-r border-border-subtle flex flex-col shrink-0 h-[50%] lg:h-auto min-h-0">
          <div className="px-4 py-3 flex items-center gap-3 border-b border-border-subtle shrink-0">
            <div className="relative">
              <div className="w-9 h-9 rounded-full bg-accent-dim border border-accent-border flex items-center justify-center">
                <span className="text-accent text-caption font-mono font-bold">AI</span>
              </div>
              {aiPulsing && (
                <div className="absolute inset-0 rounded-full border-2 border-accent animate-ping opacity-50" />
              )}
            </div>
            <div>
              <p className="text-caption text-text-primary font-sans font-semibold">AI Interviewer</p>
              <p className="text-[11px] text-text-muted font-mono">
                {aiPulsing ? 'Evaluating response...' : 'Listening'}
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
            {transcript.map((entry, idx) => (
              <div
                key={idx}
                className={clsx(
                  'max-w-[92%] rounded-xl p-3',
                  entry.role === 'ai'
                    ? 'bg-bg-elevated border border-border-subtle self-start'
                    : 'bg-accent-dim/40 border border-accent-border/60 self-end',
                )}
              >
                <p className="text-[10px] text-text-muted font-mono uppercase mb-1">
                  {entry.role === 'ai' ? 'Interviewer' : 'You'}
                </p>
                {entry.type === 'code' ? (
                  <pre className="text-[12px] font-mono text-text-primary whitespace-pre-wrap bg-bg-base p-2.5 rounded-lg border border-border-subtle mt-1 overflow-x-auto">
                    {entry.content}
                  </pre>
                ) : (
                  <p className="text-caption text-text-primary font-sans whitespace-pre-wrap leading-relaxed">
                    {entry.content}
                  </p>
                )}
              </div>
            ))}
            {aiPulsing && (
              <div className="bg-bg-elevated border border-border-subtle self-start rounded-xl p-3">
                <p className="text-[10px] text-text-muted font-mono uppercase mb-1">Interviewer</p>
                <div className="flex gap-1.5 py-1">
                  <div className="w-2 h-2 rounded-full bg-accent animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="w-2 h-2 rounded-full bg-accent animate-bounce" style={{ animationDelay: '150ms' }} />
                  <div className="w-2 h-2 rounded-full bg-accent animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input Bar */}
          <div className="border-t border-border-subtle p-3 shrink-0 bg-bg-base/40">
            <div className="flex items-center justify-between mb-2 gap-2">
              <div className="flex items-center gap-1.5">
                {(['text', 'code'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setActiveTab(t)}
                    className={clsx(
                      'px-3 py-1 rounded-full text-[11px] font-sans font-medium transition-colors cursor-pointer capitalize',
                      activeTab === t
                        ? 'bg-accent-dim text-accent border border-accent-border'
                        : 'text-text-muted hover:text-text-primary',
                    )}
                  >
                    {t === 'text' ? 'Answer' : 'Submit Code'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={transcribingMic}
                  className={clsx(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-sans font-medium border transition-colors cursor-pointer',
                    isListening
                      ? 'bg-danger-dim text-danger border-danger animate-pulse'
                      : 'bg-bg-elevated text-text-secondary border-border-subtle hover:text-text-primary',
                  )}
                >
                  <span className={clsx('w-1.5 h-1.5 rounded-full', isListening ? 'bg-danger' : 'bg-accent')} />
                  {transcribingMic ? 'Transcribing...' : isListening ? 'Listening... Stop' : 'Speak'}
                </button>
              </div>
              <Button
                size="sm"
                onClick={handleSend}
                isLoading={sending}
                disabled={!(activeTab === 'code' ? codeValue : inputValue).trim()}
              >
                Send
              </Button>
            </div>

            {activeTab === 'code' ? (
              <p className="text-[11px] text-text-secondary font-sans py-1">
                Click <strong className="text-text-primary">Send</strong> to submit the code from the editor on the right.
              </p>
            ) : (
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Explain your approach... (Enter to send, Shift+Enter for newline)"
                className="w-full h-16 bg-bg-elevated border border-border-subtle rounded-lg p-2.5 text-caption font-sans text-text-primary resize-none focus:outline-none focus:border-accent placeholder:text-text-muted"
              />
            )}
          </div>
        </div>

        {/* Right Panel — Code Editor / Notes */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="h-11 bg-bg-surface border-b border-border-subtle flex items-center justify-between px-4 gap-2 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setRightTab('editor')}
                className={clsx(
                  'px-3 py-1 rounded-full text-caption font-sans font-medium cursor-pointer transition-colors',
                  rightTab === 'editor'
                    ? 'bg-accent-dim text-accent'
                    : 'text-text-muted hover:text-text-primary',
                )}
              >
                Code Editor
              </button>
              <button
                type="button"
                onClick={() => setRightTab('notes')}
                className={clsx(
                  'px-3 py-1 rounded-full text-caption font-sans font-medium cursor-pointer transition-colors',
                  rightTab === 'notes'
                    ? 'bg-accent-dim text-accent'
                    : 'text-text-muted hover:text-text-primary',
                )}
              >
                Scratchpad Notes
              </button>
            </div>

            {rightTab === 'editor' && (
              <div className="flex items-center gap-2">
                <select
                  value={codeLang}
                  onChange={(e) => {
                    const nextLang = e.target.value;
                    const isDefaultOrEmpty =
                      !codeValue.trim() ||
                      Object.values(LANGUAGE_STARTERS).some((tpl) => tpl.trim() === codeValue.trim());
                    setCodeLang(nextLang);
                    setCodeResult(null);
                    if (isDefaultOrEmpty) {
                      setCodeValue(LANGUAGE_STARTERS[nextLang] || '');
                    }
                  }}
                  className="bg-bg-elevated border border-border-subtle rounded-md px-2.5 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:border-accent cursor-pointer"
                >
                  {RUN_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleRunCode}
                  isLoading={runningCode}
                  disabled={!codeValue.trim()}
                >
                  ▶ Run
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void sendPayload(codeValue, 'code')}
                  isLoading={sending}
                  disabled={!codeValue.trim()}
                >
                  Submit Code
                </Button>
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col min-h-0 bg-bg-base p-4 gap-3">
            {rightTab === 'editor' ? (
              <>
                <textarea
                  value={codeValue}
                  onChange={(e) => setCodeValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const start = el.selectionStart;
                      const end = el.selectionEnd;
                      const next = `${codeValue.slice(0, start)}  ${codeValue.slice(end)}`;
                      setCodeValue(next);
                      requestAnimationFrame(() => {
                        el.selectionStart = el.selectionEnd = start + 2;
                      });
                    }
                  }}
                  placeholder="// Write and test your solution here..."
                  className="flex-1 min-h-[160px] w-full bg-bg-surface border border-border-subtle rounded-xl p-4 font-mono text-[13px] text-text-primary resize-none focus:outline-none focus:border-accent/50 placeholder:text-text-muted/60"
                  spellCheck={false}
                />
                {codeResult && (
                  <div className="h-28 bg-bg-surface border border-border-subtle rounded-xl p-3 font-mono text-[11px] overflow-y-auto shrink-0">
                    <div className="flex items-center justify-between mb-1.5">
                      <span
                        className={
                          codeResult.status === 'Accepted'
                            ? 'text-success font-semibold'
                            : 'text-danger font-semibold'
                        }
                      >
                        {codeResult.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCodeResult(null)}
                        className="text-text-muted hover:text-text-primary cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    {codeResult.compileOutput && (
                      <pre className="text-warning whitespace-pre-wrap">{codeResult.compileOutput}</pre>
                    )}
                    {codeResult.stdout && (
                      <pre className="text-text-primary whitespace-pre-wrap">{codeResult.stdout}</pre>
                    )}
                    {codeResult.stderr && (
                      <pre className="text-danger whitespace-pre-wrap">{codeResult.stderr}</pre>
                    )}
                    {!codeResult.compileOutput && !codeResult.stdout && !codeResult.stderr && (
                      <p className="text-text-muted">(Program finished with no output)</p>
                    )}
                  </div>
                )}

                {/* Quick Answer / Explanation Docked Near Code Editor */}
                <div className="bg-bg-surface border border-border-subtle rounded-xl p-3 shrink-0 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-sans font-medium text-text-secondary">
                      Written Answer &amp; Explanation
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleToggleMic}
                        disabled={transcribingMic}
                        className={clsx(
                          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-sans font-medium border transition-colors cursor-pointer',
                          isListening
                            ? 'bg-danger-dim text-danger border-danger animate-pulse'
                            : 'bg-bg-elevated text-text-secondary border-border-subtle hover:text-text-primary',
                        )}
                      >
                        <span className={clsx('w-1.5 h-1.5 rounded-full', isListening ? 'bg-danger' : 'bg-accent')} />
                        {transcribingMic ? 'Transcribing...' : isListening ? 'Listening... Stop' : 'Speak'}
                      </button>
                      <Button
                        size="sm"
                        onClick={() => void sendPayload(inputValue, 'text')}
                        isLoading={sending}
                        disabled={!inputValue.trim()}
                      >
                        Send Answer
                      </Button>
                    </div>
                  </div>
                  <textarea
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendPayload(inputValue, 'text');
                      }
                    }}
                    placeholder="Explain your approach, complexity, or speak to dictate here... (Enter to send)"
                    className="w-full h-14 bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption font-sans text-text-primary resize-none focus:outline-none focus:border-accent placeholder:text-text-muted"
                  />
                </div>
              </>
            ) : (
              <textarea
                value={notesValue}
                onChange={(e) => {
                  const val = e.target.value;
                  setNotesValue(val);
                  if (sessionId) localStorage.setItem(`prepsync_ai_notes_${sessionId}`, val);
                }}
                placeholder="Jot down constraints, edge cases, complexity notes, and system diagram ideas..."
                className="flex-1 w-full bg-bg-surface border border-border-subtle rounded-xl p-4 font-sans text-body text-text-primary resize-none focus:outline-none focus:border-accent/50 placeholder:text-text-muted/60"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

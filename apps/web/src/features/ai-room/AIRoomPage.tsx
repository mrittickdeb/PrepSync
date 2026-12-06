import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { Button, Spinner } from '@/components/ui';
import { useToast } from '@/components/ui/Toast';
import { endSession as endSessionAPI, getSession, sendMessage } from '@/services/session.service';
import { submitCode, type CodeSubmissionResult } from '@/services/code.service';
import { clsx } from 'clsx';
import type { Domain, Difficulty } from '@prepsync/shared';
import { DOMAIN_LABELS, DIFFICULTY_LABELS } from '@prepsync/shared';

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
  startedAt: string;
}

const RUN_LANGUAGES = ['javascript', 'typescript', 'python', 'cpp', 'java', 'go', 'rust'] as const;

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

  const chatEndRef = useRef<HTMLDivElement>(null);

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

  const handleSend = useCallback(async () => {
    if (!sessionId || sending) return;
    const content = activeTab === 'code' ? codeValue : inputValue;
    if (!content.trim()) return;

    const userEntry: TranscriptEntry = {
      role: 'user',
      content: content.trim(),
      timestamp: new Date().toISOString(),
      type: activeTab,
    };

    setTranscript((prev) => [...prev, userEntry]);
    if (activeTab === 'text') setInputValue('');
    setSending(true);
    setAiPulsing(true);

    try {
      const response = await sendMessage(sessionId, content.trim(), activeTab);
      setTranscript((prev) => [
        ...prev,
        {
          role: 'ai',
          content: response.aiResponse,
          timestamp: new Date().toISOString(),
          type: 'text',
        },
      ]);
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
  }, [sessionId, activeTab, inputValue, codeValue, sending, toast]);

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

  const handleEndSession = async () => {
    if (!sessionId || ending) return;
    setEnding(true);
    try {
      const result = await endSessionAPI(sessionId);
      navigate(`/ai-room/${sessionId}/report`, {
        state: {
          evaluationReport: result.evaluationReport,
          domain,
          difficulty,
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
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-body text-text-primary font-sans font-semibold truncate">
            AI Interview
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-sans bg-accent-dim text-accent border border-accent-border shrink-0">
            {DOMAIN_LABELS[domain]}
          </span>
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

        <div className="flex items-center gap-3 shrink-0">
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
            <div className="flex items-center justify-between mb-2">
              <div className="flex gap-1">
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
                  onChange={(e) => setCodeLang(e.target.value)}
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
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col min-h-0 bg-bg-base p-4 gap-3">
            {rightTab === 'editor' ? (
              <>
                <textarea
                  value={codeValue}
                  onChange={(e) => setCodeValue(e.target.value)}
                  placeholder="// Write and test your solution here..."
                  className="flex-1 w-full bg-bg-surface border border-border-subtle rounded-xl p-4 font-mono text-[13px] text-text-primary resize-none focus:outline-none focus:border-accent/50 placeholder:text-text-muted/60"
                  spellCheck={false}
                />
                {codeResult && (
                  <div className="h-36 bg-bg-surface border border-border-subtle rounded-xl p-3 font-mono text-[11px] overflow-y-auto shrink-0">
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
                  </div>
                )}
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

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, Button } from '@/components/ui';
import { createSession } from '@/services/session.service';
import { clsx } from 'clsx';
import type { Domain, Difficulty, InterviewMode, TechStack } from '@prepsync/shared';
import {
  DOMAIN_LABELS,
  DIFFICULTY_LABELS,
  INTERVIEW_MODE_OPTIONS,
  TECH_STACK_OPTIONS,
  DRILL_DURATIONS,
  STANDARD_DURATIONS,
} from '@prepsync/shared';

interface SessionConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export interface SessionPrefillDetail {
  domain?: Domain;
  difficulty?: Difficulty;
  durationMinutes?: number;
  mode?: InterviewMode;
  stack?: TechStack;
  focusTopic?: string;
}

const DOMAINS: Domain[] = ['dsa', 'systemDesign', 'backend', 'conceptual', 'behavioural'];
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'faang'];
const SPRINT_ROUNDS: Domain[] = ['dsa', 'systemDesign', 'behavioural'];

export default function SessionConfigModal({ isOpen, onClose }: SessionConfigModalProps) {
  const [mode, setMode] = useState<InterviewMode>('standard');
  const [domain, setDomain] = useState<Domain>('dsa');
  const [stack, setStack] = useState<TechStack>('general');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [duration, setDuration] = useState<number>(40);
  const [focusTopic, setFocusTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onPrefill = (event: Event) => {
      const detail = (event as CustomEvent<SessionPrefillDetail | undefined>).detail;
      if (!detail) return;
      if (detail.mode) setMode(detail.mode);
      if (detail.domain) setDomain(detail.domain);
      if (detail.stack) setStack(detail.stack);
      if (detail.difficulty) setDifficulty(detail.difficulty);
      if (detail.durationMinutes) setDuration(detail.durationMinutes);
      if (detail.focusTopic !== undefined) setFocusTopic(detail.focusTopic);
    };
    document.addEventListener('open-new-session', onPrefill);
    return () => document.removeEventListener('open-new-session', onPrefill);
  }, []);

  const handleModeChange = (nextMode: InterviewMode) => {
    setMode(nextMode);
    if (nextMode === 'drill') {
      if (!DRILL_DURATIONS.includes(duration as (typeof DRILL_DURATIONS)[number])) {
        setDuration(10);
      }
    } else if (nextMode === 'ticket') {
      setDomain('backend');
      if (stack === 'general') setStack('express');
      if (duration < 15) setDuration(20);
    } else if (nextMode === 'sprint') {
      setDomain(SPRINT_ROUNDS[0]);
      setDuration(20);
    } else if (!STANDARD_DURATIONS.includes(duration as (typeof STANDARD_DURATIONS)[number])) {
      setDuration(40);
    }
  };

  const durationOptions =
    mode === 'drill'
      ? [...DRILL_DURATIONS]
      : mode === 'sprint'
        ? [15, 20, 40]
        : [...DRILL_DURATIONS, ...STANDARD_DURATIONS];

  const handleStart = async (replaceActive = false) => {
    setLoading(true);
    setError('');
    setActiveSessionId(null);
    try {
      const targetDomain =
        mode === 'sprint' ? SPRINT_ROUNDS[0] : mode === 'ticket' ? 'backend' : domain;
      const sprintMeta =
        mode === 'sprint'
          ? { round: 1, totalRounds: SPRINT_ROUNDS.length, rounds: SPRINT_ROUNDS }
          : undefined;

      const response = await createSession(targetDomain, difficulty, duration, {
        mode,
        stack,
        focusTopic: focusTopic.trim() || undefined,
        sprintMeta,
        replaceActive,
      });

      onClose();
      navigate(`/ai-room/${response.sessionId}`, {
        state: {
          question: response.question,
          domain: response.domain,
          difficulty: response.difficulty,
          durationMinutes: response.durationMinutes,
          mode: response.mode || mode,
          stack: response.stack || stack,
          sprintMeta: response.sprintMeta || sprintMeta,
          startedAt: response.startedAt,
        },
      });
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.activeSessionId) {
        setActiveSessionId(data.activeSessionId);
      }
      setError(
        data?.error ||
          data?.message ||
          'Failed to start AI session. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Configure AI Interview Session" size="md">
      <div className="space-y-3.5">
        {error && (
          <div className="px-3 py-2.5 rounded-md bg-danger-dim border border-danger text-danger text-small space-y-2">
            <p>{error}</p>
            {activeSessionId && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const id = activeSessionId;
                    setActiveSessionId(null);
                    setError('');
                    onClose();
                    navigate(`/ai-room/${id}`);
                  }}
                >
                  Resume Active Session
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => handleStart(true)}
                  isLoading={loading}
                >
                  Discard & Start New
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Interview Format / Mode */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1.5">
            Session Format
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {INTERVIEW_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleModeChange(opt.value)}
                className={clsx(
                  'px-3 py-2 rounded-md border text-left transition-colors cursor-pointer',
                  mode === opt.value
                    ? 'bg-accent-dim border-accent text-text-primary'
                    : 'bg-bg-elevated border-border-subtle text-text-secondary hover:border-border-default',
                )}
              >
                <span className="block text-xs font-semibold">{opt.label}</span>
                <span className="block text-[11px] text-text-muted leading-tight mt-0.5 line-clamp-1">
                  {opt.desc}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Domain Selection (auto-managed during Sprint Round 1) */}
        {mode === 'sprint' ? (
          <div className="px-3 py-2 rounded-md bg-bg-elevated border border-border-subtle text-xs text-text-secondary flex items-center justify-between gap-2">
            <span>
              <strong className="text-text-primary">3-Round Loop:</strong> DSA → System Design → Behavioural
            </span>
            <span className="font-mono text-accent shrink-0">Round 1 first</span>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1.5">
              Interview Domain
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DOMAINS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDomain(d)}
                  className={clsx(
                    'px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer',
                    domain === d
                      ? 'bg-accent-dim border-accent text-accent'
                      : 'bg-bg-elevated border-border-subtle text-text-secondary hover:border-border-default',
                  )}
                >
                  {DOMAIN_LABELS[d]}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tech Stack Track */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1.5">
            Tech Stack Track <span className="text-text-muted font-normal">(optional)</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {TECH_STACK_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStack(opt.value)}
                className={clsx(
                  'px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer',
                  stack === opt.value
                    ? 'bg-accent-dim border-accent text-accent'
                    : 'bg-bg-elevated border-border-subtle text-text-secondary hover:border-border-default',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Difficulty & Duration */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1.5">
              Difficulty
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {DIFFICULTIES.map((diff) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setDifficulty(diff)}
                  className={clsx(
                    'px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer',
                    difficulty === diff
                      ? 'bg-accent-dim border-accent text-accent'
                      : 'bg-bg-elevated border-border-subtle text-text-secondary hover:border-border-default',
                  )}
                >
                  {DIFFICULTY_LABELS[diff]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1.5">
              Duration
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {durationOptions.map((dur) => (
                <button
                  key={dur}
                  type="button"
                  onClick={() => setDuration(dur)}
                  className={clsx(
                    'px-2 py-1.5 rounded-md border text-xs font-medium transition-colors font-mono cursor-pointer',
                    duration === dur
                      ? 'bg-accent-dim border-accent text-accent'
                      : 'bg-bg-elevated border-border-subtle text-text-secondary hover:border-border-default',
                  )}
                >
                  {dur}m
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Optional Focus Topic */}
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1">
            Focus Pattern or Topic <span className="text-text-muted font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={focusTopic}
            onChange={(e) => setFocusTopic(e.target.value)}
            placeholder="e.g., Sliding Window, Rate Limiter, React Hooks"
            className="w-full px-3 py-1.5 rounded-md bg-bg-elevated border border-border-subtle text-small text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
          />
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2.5 pt-2.5 border-t border-border-subtle">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={() => handleStart(false)} isLoading={loading}>
            {mode === 'sprint'
              ? 'Start Sprint Round 1'
              : mode === 'drill'
                ? `Start ${duration}-Min Drill`
                : 'Start AI Interview'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui';
import { useToast } from '@/components/ui/Toast';
import { useAuthStore } from '@/stores/authStore';
import { createSession } from '@/services/session.service';
import type { Domain, Difficulty, InterviewMode, TechStack } from '@prepsync/shared';
import { DOMAIN_LABELS } from '@prepsync/shared';
import { clsx } from 'clsx';

interface InterviewGuide {
  id: string;
  category: 'DSA Patterns' | 'System Design' | 'Backend Architecture';
  title: string;
  complexity: string;
  domain: Domain;
  difficulty: Difficulty;
  mode: InterviewMode;
  stack: TechStack;
  summary: string;
  checklist: string[];
  promptPreview: string;
}

const GUIDES: InterviewGuide[] = [
  {
    id: 'sliding-window',
    category: 'DSA Patterns',
    title: 'Sliding Window & Frequency Maps',
    complexity: 'Time O(n) · Space O(k)',
    domain: 'dsa',
    difficulty: 'medium',
    mode: 'drill',
    stack: 'typescript',
    summary:
      'Maintain a dynamic window [left, right] over contiguous arrays or strings. Expand right greedily and shrink left only when an invariant breaks.',
    checklist: [
      'Clarify fixed vs variable window size',
      'Check empty input, k = 0, and single-element edge cases',
      'Avoid re-scanning the window (keep O(1) amortized updates)',
    ],
    promptPreview: 'Find the longest substring with at most K distinct characters.',
  },
  {
    id: 'two-sum-hash',
    category: 'DSA Patterns',
    title: 'Hash Map Complements & Pair Lookups',
    complexity: 'Time O(n) · Space O(n)',
    domain: 'dsa',
    difficulty: 'easy',
    mode: 'drill',
    stack: 'general',
    summary:
      'Trade O(n) extra space for O(1) complement lookup using a hash map instead of nested O(n²) loops or O(n log n) sorting.',
    checklist: [
      'Confirm whether indices vs values must be returned',
      'Ensure you do not reuse the same index twice',
      'Explain fallback behavior when no valid pair exists',
    ],
    promptPreview: 'Given an array of integers and a target, return indices of two numbers adding to target.',
  },
  {
    id: 'rate-limiter',
    category: 'System Design',
    title: 'Distributed Rate Limiter (Token Bucket)',
    complexity: 'Latency O(1) Redis · Fail-open / Atomic Lua',
    domain: 'systemDesign',
    difficulty: 'hard',
    mode: 'standard',
    stack: 'express',
    summary:
      'Protect API gateways under burst traffic using per-user or per-IP token buckets stored in Redis with atomic Lua scripts to prevent race conditions.',
    checklist: [
      'Avoid TOCTOU race conditions with atomic INCR/Lua',
      'Define burst capacity vs sustained refill rate',
      'Plan fail-open fallback if Redis latency spikes',
    ],
    promptPreview: 'Design a distributed rate limiter enforcing 30 req/min per API key across 8 gateway nodes.',
  },
  {
    id: 'webhook-idempotency',
    category: 'Backend Architecture',
    title: 'Idempotent Payment & Webhook Workers',
    complexity: 'At-least-once safe · Unique idempotency key',
    domain: 'backend',
    difficulty: 'medium',
    mode: 'ticket',
    stack: 'express',
    summary:
      'Prevent double-charging or duplicate state transitions when external webhooks retry under network timeouts using idempotency keys + DB transactions.',
    checklist: [
      'Verify HMAC webhook signatures before parsing payload',
      'Use unique constraint on event_id or idempotency_key',
      'Return HTTP 200 on duplicate replay without side effects',
    ],
    promptPreview: 'Fix an endpoint that double-credits users when Stripe/Paystack retries a timed-out webhook.',
  },
  {
    id: 'n-plus-one',
    category: 'Backend Architecture',
    title: 'Eliminating N+1 Queries & Composite Indexes',
    complexity: '1–2 batched queries · B-Tree index scan',
    domain: 'backend',
    difficulty: 'medium',
    mode: 'ticket',
    stack: 'fastapi',
    summary:
      'Spot loop-driven ORM fetches and replace them with batched IN-clauses, JOIN fetches, and composite (tenant_id, created_at DESC) indexes.',
    checklist: [
      'Measure query count with EXPLAIN ANALYZE',
      'Match column order in composite index to WHERE + ORDER BY',
      'Add cursor pagination for deep feeds',
    ],
    promptPreview: 'An order history endpoint spikes to 4s latency at 10k rows. Diagnose and refactor the query plan.',
  },
  {
    id: 'consistent-hashing',
    category: 'System Design',
    title: 'Consistent Hashing & Virtual Nodes',
    complexity: 'O(log V) lookup · Minimal K/N key movement',
    domain: 'systemDesign',
    difficulty: 'faang',
    mode: 'standard',
    stack: 'general',
    summary:
      'Distribute cache or shard keys across a hash ring so adding or removing a node only remaps ~1/N of keys rather than invalidating the entire cluster.',
    checklist: [
      'Explain why naive hash(k) % N causes cache stampedes',
      'Use 100–200 virtual nodes per physical server to smooth skew',
      'Handle hot keys via key salting or local L1 caching',
    ],
    promptPreview: 'Design the partitioning layer for a 10TB distributed key-value cache with dynamic node scaling.',
  },
];

const CATEGORIES = ['All', 'DSA Patterns', 'System Design', 'Backend Architecture'] as const;

export default function GuidesPage() {
  const [selectedCategory, setSelectedCategory] =
    useState<(typeof CATEGORIES)[number]>('All');
  const [startingId, setStartingId] = useState<string | null>(null);
  const { isAuthenticated } = useAuthStore();
  const { toast } = useToast();
  const navigate = useNavigate();

  const filtered =
    selectedCategory === 'All'
      ? GUIDES
      : GUIDES.filter((g) => g.category === selectedCategory);

  const handlePractice = async (guide: InterviewGuide) => {
    if (!isAuthenticated) {
      navigate('/signup');
      return;
    }
    setStartingId(guide.id);
    try {
      const response = await createSession(guide.domain, guide.difficulty, 10, {
        mode: guide.mode,
        stack: guide.stack,
        focusTopic: guide.title,
      });
      navigate(`/ai-room/${response.sessionId}`, {
        state: {
          question: response.question,
          domain: response.domain,
          difficulty: response.difficulty,
          durationMinutes: response.durationMinutes,
          mode: response.mode || guide.mode,
          stack: response.stack || guide.stack,
          startedAt: response.startedAt,
        },
      });
    } catch (err: any) {
      toast(
        'error',
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          'Failed to start AI drill from this guide.',
      );
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-bg-base text-text-primary">
      <header className="sticky top-0 z-40 ps-glass border-b border-border-subtle">
        <div className="max-w-6xl mx-auto h-16 px-4 md:px-8 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center">
              <span className="text-caption font-bold text-text-inverse font-mono">PS</span>
            </div>
            <span className="text-heading font-sans font-semibold text-text-primary">PrepSync</span>
          </Link>

          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Button size="sm" variant="secondary" onClick={() => navigate('/dashboard')}>
                Dashboard
              </Button>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3 py-1.5 text-caption font-medium text-text-secondary hover:text-text-primary transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  to="/signup"
                  className="px-4 py-1.5 rounded-full bg-accent text-text-inverse text-caption font-semibold hover:brightness-110 transition-all"
                >
                  Start free
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 md:px-8 py-12">
        <div className="max-w-3xl mb-8">
          <span className="inline-block px-3 py-1 rounded-full bg-accent-dim border border-accent-border text-accent text-xs font-mono mb-3">
            100% Free Pattern & System Design Playbooks
          </span>
          <h1 className="text-display font-sans font-semibold text-text-primary mb-3">
            Interview Playbooks & Practice Drills
          </h1>
          <p className="text-body text-text-secondary">
            Review the exact edge cases, complexity targets, and architectural trade-offs interviewers probe — then jump straight into a 10-minute AI drill on any topic.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 mb-8">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={clsx(
                'px-3.5 py-1.5 rounded-full text-caption font-medium border transition-colors cursor-pointer',
                selectedCategory === cat
                  ? 'bg-accent-dim border-accent text-accent'
                  : 'bg-bg-surface border-border-subtle text-text-secondary hover:text-text-primary',
              )}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((guide) => (
            <div key={guide.id} className="ps-card rounded-2xl p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-accent">
                    {guide.category} · {DOMAIN_LABELS[guide.domain]}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-bg-elevated border border-border-subtle text-[11px] font-mono text-text-secondary">
                    {guide.complexity}
                  </span>
                </div>

                <h2 className="text-title font-sans font-semibold text-text-primary">
                  {guide.title}
                </h2>
                <p className="text-small text-text-secondary leading-relaxed">{guide.summary}</p>

                <ul className="space-y-1.5 pt-1">
                  {guide.checklist.map((item, idx) => (
                    <li key={idx} className="text-caption text-text-muted flex items-start gap-2">
                      <span className="text-accent shrink-0">✓</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="rounded-lg bg-bg-elevated border border-border-subtle px-3 py-2 text-caption text-text-secondary">
                  <span className="font-mono text-[11px] text-text-muted uppercase block mb-0.5">
                    Sample Drill Prompt
                  </span>
                  {guide.promptPreview}
                </div>
              </div>

              <Button
                onClick={() => handlePractice(guide)}
                isLoading={startingId === guide.id}
                className="w-full"
              >
                {isAuthenticated ? 'Practice this Pattern (10m Drill) →' : 'Sign up Free to Practice →'}
              </Button>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

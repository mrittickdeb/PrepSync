import { useState } from 'react';
import { Link } from 'react-router-dom';

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Choose a mode & tech stack',
    desc: 'Pick a 5, 10, or 15-minute Quick Drill, a Backend Ticket in Express, Spring Boot, FastAPI, ASP.NET Core, or NestJS, or a 3-round Sprint.',
  },
  {
    step: '02',
    title: 'Solve with Voice + Live Code',
    desc: 'Speak naturally using built-in browser voice I/O or type and execute multi-language code while the AI probes edge cases.',
  },
  {
    step: '03',
    title: 'Review Big-O & Per-Question Feedback',
    desc: 'Get Time/Space complexity badges, missing edge cases, strong answer rewrites, and a 6-dimension readiness report immediately.',
  },
];

const STACK_CHIPS = [
  'JavaScript',
  'TypeScript',
  'React',
  'Express',
  'Spring Boot',
  'FastAPI',
  'ASP.NET Core',
  'NestJS',
];

const FAQS = [
  {
    q: 'Is PrepSync really free?',
    a: 'Yes. AI interviews, 5/10/15-minute drills, backend stack tickets, voice practice, 1-on-1 WebRTC peer rooms, and community feeds are 100% free with no credit card required.',
  },
  {
    q: 'How realistic is the AI interviewer?',
    a: 'The interviewer adapts to your stack and difficulty, asks clarifying follow-ups when an answer skips trade-offs, and injects requirement changes in backend tickets.',
  },
  {
    q: 'Can I practice out loud?',
    a: 'Yes. Toggle Voice On in the AI room to hear questions read aloud and click Speak to answer using zero-cost browser speech recognition with server fallback.',
  },
  {
    q: 'What stacks and tracks can I practice?',
    a: 'Practice DSA coding, System Design, CS Fundamentals, Behavioural, plus stack-specific Backend Tickets across Express, Spring Boot, FastAPI, ASP.NET Core, and NestJS.',
  },
];

const FEATURES = [
  {
    tag: 'AI SIMULATOR',
    title: 'Structured AI Interviewer',
    desc: 'Adaptive follow-ups across DSA, System Design, Backend, CS Fundamentals, and Behavioural — scored on a 6-dimension rubric.',
    accent: '#00D4FF',
  },
  {
    tag: 'PEER ROOMS',
    title: '1-on-1 Collaborative Coding',
    desc: 'Native WebRTC video, conflict-free Yjs Monaco editor, shared whiteboard, and multi-language code execution in one tab.',
    accent: '#7C3AED',
  },
  {
    tag: 'X-STYLE FEED',
    title: 'Developer Feed & Communities',
    desc: 'Share runnable code snippets, vote on engineering polls, join focused DSA/System Design clubs, and track readiness together.',
    accent: '#10B981',
  },
  {
    tag: 'WATCH & LIVE',
    title: 'Tech Walkthroughs & Live Coding',
    desc: 'YouTube-style video chapters with timestamped discussions plus Kick-style live coding broadcasts with screen-share PiP.',
    accent: '#F59E0B',
  },
];

export default function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-bg-base text-text-primary relative overflow-x-hidden">
      {/* Subtle grid + radial ambient glow */}
      <div
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          backgroundImage: `linear-gradient(var(--color-border-subtle) 1px, transparent 1px), linear-gradient(90deg, var(--color-border-subtle) 1px, transparent 1px)`,
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse 75% 60% at 50% 15%, #000 30%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 75% 60% at 50% 15%, #000 30%, transparent 100%)',
        }}
      />
      <div className="pointer-events-none fixed inset-0 ps-ambient-bg" />

      {/* Top Glass Nav */}
      <header className="sticky top-0 z-40 ps-glass border-b border-border-subtle">
        <div className="max-w-6xl mx-auto h-16 px-4 md:px-8 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center shadow-[0_0_20px_-4px_rgba(0,212,255,0.6)]">
              <span className="text-caption font-bold text-text-inverse font-mono">PS</span>
            </div>
            <span className="text-heading font-sans font-semibold tracking-tight text-text-primary">
              PrepSync
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-caption font-sans font-medium text-text-secondary">
            <a href="#features" className="hover:text-text-primary transition-colors">Platform</a>
            <a href="#how-it-works" className="hover:text-text-primary transition-colors">How it works</a>
            <Link to="/guides" className="hover:text-text-primary transition-colors">Guides</Link>
            <a href="#faq" className="hover:text-text-primary transition-colors">FAQ</a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="px-4 py-2 text-caption font-sans font-medium text-text-secondary hover:text-text-primary transition-colors"
            >
              Sign in
            </Link>
            <Link
              to="/signup"
              className="px-4 py-2 rounded-full bg-accent text-text-inverse text-caption font-sans font-semibold hover:brightness-110 transition-all shadow-[0_0_20px_-4px_rgba(0,212,255,0.45)]"
            >
              Start for free
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 max-w-6xl mx-auto px-4 md:px-8 pt-16 md:pt-24 pb-14 text-center">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-accent-dim/70 border border-accent-border text-accent text-[11px] font-mono font-medium mb-6">
          <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
          Interview Simulation & Peer Engineering Network
        </div>

        <h1 className="text-[40px] sm:text-[56px] md:text-[64px] leading-[1.06] font-semibold tracking-tight text-text-primary font-sans max-w-4xl mx-auto mb-6">
          Get interview-ready.
          <span className="block bg-gradient-to-r from-[#00D4FF] via-[#67E8F9] to-[#A78BFA] bg-clip-text text-transparent">
            Not just LeetCode-ready.
          </span>
        </h1>

        <p className="text-body md:text-heading text-text-secondary font-sans max-w-2xl mx-auto mb-9 leading-relaxed">
          Practice with an adaptive AI interviewer, run 1-on-1 mock rooms with collaborative code & whiteboards, and learn in public with student & developer peer communities.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3.5 mb-4">
          <Link
            to="/signup"
            className="px-7 py-3 rounded-full bg-accent text-text-inverse font-sans font-semibold text-body hover:brightness-110 transition-all shadow-[0_0_28px_-4px_rgba(0,212,255,0.5)]"
          >
            Start practicing free →
          </Link>
          <Link
            to="/login"
            className="px-7 py-3 rounded-full bg-bg-surface border border-border-default text-text-primary font-sans font-medium text-body hover:border-border-strong hover:bg-bg-elevated transition-colors"
          >
            Open workspace
          </Link>
        </div>

        <p className="text-[11px] font-mono text-text-muted">
          Zero setup · WebRTC + Yjs CRDT · Groq Llama-3.3-70B · LiveKit SFU
        </p>
      </section>

      {/* Product Preview Window */}
      <section id="preview" className="relative z-10 max-w-5xl mx-auto px-4 md:px-8 pb-20">
        <div className="ps-card rounded-2xl overflow-hidden border border-border-default">
          {/* Window Chrome */}
          <div className="h-10 px-4 bg-bg-elevated/80 border-b border-border-subtle flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-danger/70" />
              <span className="w-2.5 h-2.5 rounded-full bg-warning/70" />
              <span className="w-2.5 h-2.5 rounded-full bg-success/70" />
            </div>
            <span className="text-[11px] font-mono text-text-muted">
              prepsync.app / ai-room & community-hub
            </span>
            <span className="text-[10px] font-mono text-accent">LIVE</span>
          </div>

          {/* Inside Preview */}
          <div className="grid grid-cols-1 md:grid-cols-[1.35fr_1fr] divide-y md:divide-y-0 md:divide-x divide-border-subtle">
            {/* Code + AI Interview Mock */}
            <div className="p-5 md:p-6 flex flex-col gap-4 bg-bg-base/60">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-accent">
                  AI Evaluation · System Design
                </span>
                <span className="px-2 py-0.5 rounded-full bg-success-dim text-success text-[10px] font-mono font-semibold">
                  88 / 100
                </span>
              </div>
              <pre className="p-3.5 rounded-xl bg-bg-surface border border-border-subtle text-[12px] font-mono text-text-secondary overflow-x-auto leading-relaxed">
{`// Sliding window + Redis token bucket
async function allowRequest(userId: string) {
  const key = \`rl:\${userId}\`;
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, 60);
  return count <= 30;
}`}
              </pre>
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: 'Correctness', score: '9/10' },
                  { label: 'Time O(n)', score: '9/10' },
                  { label: 'Readiness', score: '8/10' },
                ].map((m) => (
                  <div key={m.label} className="p-2.5 rounded-lg bg-bg-surface border border-border-subtle">
                    <p className="text-heading font-mono font-semibold text-text-primary">{m.score}</p>
                    <p className="text-[10px] text-text-muted font-sans">{m.label}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-lg bg-bg-surface/90 border border-border-subtle px-3 py-2 text-[11px] font-mono text-warning">
                Missing edge case: What if traffic bursts exceed clock skew boundaries?
              </div>
            </div>

            {/* Community Hub Mock */}
            <div id="community" className="p-5 md:p-6 flex flex-col gap-3 bg-bg-surface/60">
              <span className="text-[11px] font-mono uppercase tracking-wider text-text-muted">
                Community Hub Snapshot
              </span>
              <div className="p-3.5 rounded-xl bg-bg-elevated/70 border border-border-subtle flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-text-primary">Peer Feed · #SystemDesign</span>
                  <span className="font-mono text-accent">▶ Runnable</span>
                </div>
                <p className="text-caption text-text-secondary">
                  Shared an O(1) LRU Cache implementation with test cases — click Run right in the feed.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-bg-elevated/70 border border-border-subtle flex items-center justify-between">
                <div>
                  <p className="text-caption font-semibold text-text-primary">Live Coding · Graph DP</p>
                  <p className="text-[11px] text-text-muted font-mono">24 peers watching · Chat active</p>
                </div>
                <span className="px-2 py-0.5 rounded bg-danger text-white text-[10px] font-mono font-bold">
                  LIVE
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-bg-elevated/70 border border-border-subtle flex items-center justify-between">
                <div>
                  <p className="text-caption font-semibold text-text-primary">Watch · Consistent Hashing</p>
                  <p className="text-[11px] text-text-muted font-mono">4 chapters · 14:20</p>
                </div>
                <span className="text-caption font-mono text-accent">1.5x</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Bento Grid */}
      <section id="features" className="relative z-10 max-w-6xl mx-auto px-4 md:px-8 pb-24">
        <div className="text-center mb-10">
          <p className="text-[11px] font-mono uppercase tracking-widest text-accent mb-2">
            Built for serious prep
          </p>
          <h2 className="text-display font-sans font-semibold tracking-tight text-text-primary">
            Everything in one integrated loop
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-10">
          {FEATURES.map((f) => (
            <div key={f.title} className="ps-card ps-card-interactive rounded-2xl p-6 flex flex-col gap-3">
              <span
                className="text-[10px] font-mono font-bold uppercase tracking-wider self-start px-2.5 py-0.5 rounded-full"
                style={{ backgroundColor: `${f.accent}18`, color: f.accent }}
              >
                {f.tag}
              </span>
              <h3 className="text-title font-sans font-semibold text-text-primary">{f.title}</h3>
              <p className="text-body font-sans text-text-secondary leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>

        {/* Supported Stack Chips */}
        <div className="ps-card rounded-2xl p-6 mb-16 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-small font-semibold text-text-primary">
              Stack-Specific Backend Tickets & Drills
            </p>
            <p className="text-caption text-text-muted">
              5, 10, or 15-minute drills · 3-round Sprints · Voice & Code execution
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {STACK_CHIPS.map((s) => (
              <span
                key={s}
                className="px-3 py-1 rounded-full bg-bg-elevated border border-border-subtle text-xs font-mono text-text-secondary"
              >
                {s}
              </span>
            ))}
          </div>
        </div>

        {/* How It Works */}
        <div id="how-it-works" className="mb-16">
          <div className="text-center mb-8">
            <p className="text-[11px] font-mono uppercase tracking-widest text-accent mb-2">
              A clear practice loop
            </p>
            <h2 className="text-display font-sans font-semibold tracking-tight text-text-primary">
              How PrepSync works
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {HOW_IT_WORKS.map((item) => (
              <div key={item.step} className="ps-card rounded-2xl p-6 flex flex-col gap-2.5">
                <span className="text-xs font-mono font-bold text-accent">{item.step}</span>
                <h3 className="text-title font-sans font-semibold text-text-primary">{item.title}</h3>
                <p className="text-small text-text-secondary leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* FAQ Accordion */}
        <div id="faq" className="max-w-3xl mx-auto">
          <div className="text-center mb-8">
            <h2 className="text-display font-sans font-semibold tracking-tight text-text-primary">
              Frequently asked questions
            </h2>
          </div>
          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="ps-card rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <span className="text-body font-semibold text-text-primary">{item.q}</span>
                    <span className="text-accent font-mono text-lg shrink-0">
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-small text-text-secondary leading-relaxed border-t border-border-subtle/60 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer CTA */}
      <footer className="relative z-10 border-t border-border-subtle py-10 px-4 md:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-caption text-text-muted font-sans">
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-accent">PrepSync</span>
            <span>·</span>
            <span>Interview Preparation Infrastructure</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/guides" className="hover:text-text-primary transition-colors">Interview Guides</Link>
            <Link to="/signup" className="hover:text-text-primary transition-colors">Create Account</Link>
            <Link to="/login" className="hover:text-text-primary transition-colors">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

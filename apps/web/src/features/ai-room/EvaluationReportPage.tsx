import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ScoreRing, Button, Badge, Spinner } from '@/components/ui';
import { PageWrapper } from '@/components/layout';
import { useToast } from '@/components/ui/Toast';
import type {
  Domain,
  Difficulty,
  EvaluationReport,
  InterviewMode,
  TechStack,
  SprintMeta,
} from '@prepsync/shared';
import {
  DIFFICULTY_LABELS,
  DOMAIN_LABELS,
  INTERVIEW_MODE_OPTIONS,
  TECH_STACK_OPTIONS,
} from '@prepsync/shared';
import { createSession } from '@/services/session.service';
import { socialService } from '@/services/social.service';
import api from '@/services/api';

const DIMENSION_LABELS: Record<string, string> = {
  correctness: 'Correctness',
  approachQuality: 'Approach Quality',
  timeEfficiency: 'Time/Space Efficiency',
  communicationClarity: 'Communication Clarity',
  problemDecomposition: 'Problem Decomposition',
  edgeCaseHandling: 'Edge Case Handling',
};

const DIMENSION_COLORS: Record<string, string> = {
  correctness: '#7C3AED',
  approachQuality: '#0EA5E9',
  timeEfficiency: '#10B981',
  communicationClarity: '#F59E0B',
  problemDecomposition: '#EC4899',
  edgeCaseHandling: '#06B6D4',
};

export default function EvaluationReportPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { sessionId } = useParams();

  const state = location.state as {
    evaluationReport: EvaluationReport;
    domain: Domain;
    difficulty: Difficulty;
    mode?: InterviewMode;
    stack?: TechStack;
    sprintMeta?: SprintMeta;
  } | null;

  const [reportState, setReportState] = useState(state);
  const [isLoading, setIsLoading] = useState(!state?.evaluationReport);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [startingNextRound, setStartingNextRound] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!reportState?.evaluationReport && sessionId) {
      setIsLoading(true);
      api.get(`/sessions/${sessionId}`)
        .then((res) => {
          const session = res.data;
          if (session.evaluationReport) {
            setReportState({
              evaluationReport: session.evaluationReport,
              domain: session.domain,
              difficulty: session.difficulty,
              mode: session.mode,
              stack: session.stack,
              sprintMeta: session.sprintMeta,
            });
          } else {
            setError(session.status === 'active' ? 'Session is still active' : 'Report not found for this session.');
          }
        })
        .catch(() => {
          setError('Failed to load report.');
        })
        .finally(() => {
          setIsLoading(false);
        });
    }
  }, [sessionId, reportState]);

  if (isLoading) {
    return (
      <PageWrapper>
        <div className="flex flex-col items-center justify-center py-20">
          <Spinner size="lg" className="mb-4" />
          <p className="text-body text-text-muted">Loading your report...</p>
        </div>
      </PageWrapper>
    );
  }

  if (error || !reportState?.evaluationReport) {
    return (
      <PageWrapper>
        <div className="flex flex-col items-center justify-center py-20">
          <p className="text-body text-text-muted mb-4">{error || 'Report not found.'}</p>
          <Button onClick={() => navigate('/dashboard')} className="mt-4">
            Back to Dashboard
          </Button>
        </div>
      </PageWrapper>
    );
  }

  const { evaluationReport: report, domain, difficulty, mode, stack, sprintMeta } = reportState;

  const hasNextSprintRound =
    sprintMeta && sprintMeta.round < sprintMeta.totalRounds && sprintMeta.rounds[sprintMeta.round];

  const handleStartNextSprintRound = async () => {
    if (!sprintMeta || startingNextRound) return;
    const nextRoundNum = sprintMeta.round + 1;
    const nextDomain = sprintMeta.rounds[nextRoundNum - 1] || 'systemDesign';
    const nextSprintMeta: SprintMeta = { ...sprintMeta, round: nextRoundNum };
    setStartingNextRound(true);
    try {
      const response = await createSession(nextDomain, difficulty, 20, {
        mode: 'sprint',
        stack: stack || 'general',
        sprintMeta: nextSprintMeta,
      });
      navigate(`/ai-room/${response.sessionId}`, {
        state: {
          question: response.question,
          domain: response.domain,
          difficulty: response.difficulty,
          durationMinutes: response.durationMinutes,
          mode: response.mode || 'sprint',
          stack: response.stack || stack || 'general',
          sprintMeta: response.sprintMeta || nextSprintMeta,
          startedAt: response.startedAt,
        },
      });
    } catch {
      toast('error', 'Failed to launch next sprint round. Please try again.');
    } finally {
      setStartingNextRound(false);
    }
  };

  const handleShareToFeed = async () => {
    if (sharing) return;
    try {
      setSharing(true);
      const domainLabel = DOMAIN_LABELS[domain] || domain;
      const diffLabel = DIFFICULTY_LABELS[difficulty] || difficulty;
      const topics = report.topicsToReview.slice(0, 3).join(', ');
      const topTip = report.improvementSuggestions[0] || '';
      const categoryMap: Record<Domain, string> = {
        dsa: 'DSA',
        systemDesign: 'System Design',
        backend: 'Backend',
        conceptual: 'General',
        behavioural: 'Career',
      };

      const content = [
        `Just finished a ${diffLabel} ${domainLabel} AI mock interview on PrepSync — scored ${report.overallScore}/100!`,
        topics ? `Reviewing next: ${topics}` : '',
        topTip ? `Key takeaway: ${topTip}` : '',
        `#${domainLabel.replace(/\s+/g, '')} #MockInterview #PrepSync`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const post = await socialService.createPost(content, [], undefined, {
        category: categoryMap[domain] || 'General',
      });
      toast('success', 'Shared your evaluation to Social Feed!');
      navigate(`/community/feed?post=${post._id}`);
    } catch {
      toast('error', 'Failed to share report.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <PageWrapper className="max-w-4xl px-4 md:px-8 py-6">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-display text-text-primary font-sans">Evaluation Report</h1>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <Badge variant="domain" domain={domain} />
              <span className="text-caption text-text-muted font-sans">
                {DIFFICULTY_LABELS[difficulty]}
              </span>
              {mode && mode !== 'standard' && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-bg-elevated text-text-secondary border border-border-subtle">
                  {INTERVIEW_MODE_OPTIONS.find((m) => m.value === mode)?.label}
                </span>
              )}
              {stack && stack !== 'general' && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-accent-dim text-accent border border-accent-border">
                  {TECH_STACK_OPTIONS.find((s) => s.value === stack)?.label}
                </span>
              )}
              {report.detectedComplexity?.time && report.detectedComplexity.time !== 'N/A' && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-success/10 text-success border border-success/20">
                  Time {report.detectedComplexity.time}
                  {report.detectedComplexity.space && report.detectedComplexity.space !== 'N/A'
                    ? ` · Space ${report.detectedComplexity.space}`
                    : ''}
                </span>
              )}
            </div>
          </div>
          <Button variant="ghost" onClick={() => navigate('/dashboard')}>
            ← Dashboard
          </Button>
        </div>

        {/* Score Ring + Overall */}
        <div className="ps-card rounded-xl p-6 md:p-8 mb-6 flex flex-col sm:flex-row items-center gap-6 md:gap-8">
          <ScoreRing score={report.overallScore} size={140} />
          <div>
            <p className="text-[40px] leading-none font-mono font-semibold text-text-primary">
              {report.overallScore}<span className="text-heading text-text-muted">/100</span>
            </p>
            <p className="text-body text-text-secondary font-sans mt-2">
              {report.overallScore >= 80
                ? 'Excellent performance! Keep it up.'
                : report.overallScore >= 60
                  ? 'Good job — some areas to improve.'
                  : report.overallScore >= 40
                    ? 'Needs work — review the feedback below.'
                    : 'Significant gaps — focus on the fundamentals.'}
            </p>
          </div>
        </div>

        {/* Dimension Scores */}
        <div className="ps-card rounded-xl p-6 mb-6">
          <h3 className="text-heading text-text-primary font-sans font-semibold mb-5">
            Score Breakdown
          </h3>
          <div className="flex flex-col gap-4">
            {Object.entries(report.dimensions).map(([key, value], index) => (
              <div key={key} className="flex items-center gap-4">
                <div
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: DIMENSION_COLORS[key] }}
                />
                <div className="w-[180px] shrink-0">
                  <span className="text-body text-text-secondary font-sans">
                    {DIMENSION_LABELS[key]}
                  </span>
                </div>
                <div className="flex-1">
                  <div className="w-full h-2 rounded-full overflow-hidden bg-[var(--color-border-subtle)]">
                    <div
                      className="h-full rounded-full transition-all duration-700 ease-out"
                      style={{
                        width: `${value}%`,
                        backgroundColor: DIMENSION_COLORS[key],
                        transitionDelay: `${index * 100}ms`,
                      }}
                    />
                  </div>
                </div>
                <span className="text-code font-mono text-text-primary w-8 text-right">{value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Two Columns: Mistakes + Suggestions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {/* Mistakes */}
          <div className="ps-card rounded-xl p-6">
            <h3 className="text-heading text-text-primary font-sans font-semibold mb-3 flex items-center gap-2">
              <span className="text-danger">⚠</span> Mistakes Identified
            </h3>
            {report.mistakesIdentified.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {report.mistakesIdentified.map((m, i) => (
                  <li key={i} className="text-body text-text-secondary font-sans flex gap-2">
                    <span className="text-danger shrink-0">•</span>
                    {m}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-text-muted">No major mistakes identified.</p>
            )}
          </div>

          {/* Improvement Suggestions */}
          <div className="ps-card rounded-xl p-6">
            <h3 className="text-heading text-text-primary font-sans font-semibold mb-3 flex items-center gap-2">
              <span className="text-accent">💡</span> How to Improve
            </h3>
            <ul className="flex flex-col gap-2">
              {report.improvementSuggestions.map((s, i) => (
                <li key={i} className="text-body text-text-secondary font-sans flex gap-2">
                  <span className="text-accent shrink-0">{i + 1}.</span>
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Strong Answer Example */}
        {report.strongAnswerExample && (
          <div className="ps-card border-accent/20 rounded-xl p-6 mb-6">
            <h3 className="text-heading text-text-primary font-sans font-semibold mb-3 flex items-center gap-2">
              <span className="text-success">✦</span> What a Strong Answer Looks Like
            </h3>
            <p className="text-body text-text-secondary font-sans whitespace-pre-wrap">
              {report.strongAnswerExample}
            </p>
          </div>
        )}

        {/* Per-Question Answer Breakdown */}
        {report.questionBreakdown && report.questionBreakdown.length > 0 && (
          <div className="ps-card rounded-xl p-6 mb-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-heading text-text-primary font-sans font-semibold">
                Per-Question Answer Breakdown
              </h3>
              <span className="text-caption text-text-muted font-mono">
                {report.questionBreakdown.length} {report.questionBreakdown.length === 1 ? 'prompt' : 'prompts'}
              </span>
            </div>
            <div className="space-y-4">
              {report.questionBreakdown.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-lg bg-bg-elevated border border-border-subtle p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <p className="text-small font-semibold text-text-primary">
                      <span className="font-mono text-accent mr-2">Q{idx + 1}.</span>
                      {item.question}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.timeComplexity && item.timeComplexity !== 'N/A' && (
                        <span className="px-2 py-0.5 rounded bg-bg-surface border border-border-subtle text-[11px] font-mono text-text-secondary">
                          Time {item.timeComplexity}
                        </span>
                      )}
                      {item.spaceComplexity && item.spaceComplexity !== 'N/A' && (
                        <span className="px-2 py-0.5 rounded bg-bg-surface border border-border-subtle text-[11px] font-mono text-text-secondary">
                          Space {item.spaceComplexity}
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-full bg-accent-dim text-accent text-xs font-mono font-semibold">
                        {item.score}/100
                      </span>
                    </div>
                  </div>
                  <p className="text-caption text-text-secondary">
                    <strong className="text-success">What worked:</strong> {item.whatWorked}
                  </p>
                  {item.missingEdgeCases && item.missingEdgeCases.length > 0 && (
                    <p className="text-caption text-text-secondary">
                      <strong className="text-warning">Missing edge cases:</strong>{' '}
                      {item.missingEdgeCases.join(' • ')}
                    </p>
                  )}
                  <div className="rounded-md bg-bg-surface/80 border border-border-subtle px-3 py-2 text-caption text-text-secondary">
                    <strong className="text-text-primary">Better phrasing:</strong> {item.betterAnswer}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sprint Continuation Banner */}
        {hasNextSprintRound && sprintMeta && (
          <div className="ps-card border-accent-border bg-accent-dim/40 rounded-xl p-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-accent uppercase tracking-wider mb-1">
                Interview Sprint · Round {sprintMeta.round} of {sprintMeta.totalRounds} Complete
              </p>
              <p className="text-body text-text-primary font-semibold">
                Up next: Round {sprintMeta.round + 1} ({DOMAIN_LABELS[sprintMeta.rounds[sprintMeta.round]]})
              </p>
            </div>
            <Button onClick={handleStartNextSprintRound} isLoading={startingNextRound}>
              Start Round {sprintMeta.round + 1} →
            </Button>
          </div>
        )}

        {/* Topics to Review */}
        <div className="ps-card rounded-xl p-6 mb-8">
          <h3 className="text-heading text-text-primary font-sans font-semibold mb-3">
            📚 Practice These Next
          </h3>
          <div className="flex flex-wrap gap-2">
            {report.topicsToReview.map((topic, i) => (
              <span
                key={i}
                className="px-3 py-1.5 rounded-full bg-accent/10 text-accent text-caption font-sans"
              >
                {topic}
              </span>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-center gap-4 flex-wrap">
          <Button variant="ghost" onClick={() => navigate('/history')}>
            View All Sessions
          </Button>
          <Button variant="secondary" onClick={handleShareToFeed} isLoading={sharing}>
            Share to Community Feed
          </Button>
          <Button onClick={() => navigate('/ai-room')}>
            Start Another Interview
          </Button>
        </div>
      </div>
    </PageWrapper>
  );
}

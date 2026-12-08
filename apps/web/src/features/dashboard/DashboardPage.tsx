import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { PageWrapper } from '@/components/layout';
import MetricCard from './MetricCard';
import WeaknessRadar from './WeaknessRadar';
import WeeklyGoalRing from './WeeklyGoalRing';
import DomainReadiness from './DomainReadiness';
import RecentSessionsTable, { type SessionRow } from './RecentSessionsTable';
import ActivityHeatmap from './ActivityHeatmap';
import { useAuthStore } from '@/stores/authStore';
import { getUserActivity } from '@/services/auth.service';
import { listSessions } from '@/services/session.service';
import type { Domain } from '@prepsync/shared';

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const fetchUser = useAuthStore((s) => s.fetchUser);
  const userName = user?.name || 'User';
  const firstName = userName.split(' ')[0];

  useEffect(() => {
    if (user?._id) {
      fetchUser().catch(() => {});
    }
  }, [user?._id, fetchUser]);

  const { data: dashboardData } = useQuery({
    queryKey: ['dashboard-summary', user?._id],
    enabled: Boolean(user?._id),
    staleTime: 15_000,
    refetchOnMount: 'always',
    queryFn: async () => {
      const [actData, sessionsRes] = await Promise.all([
        getUserActivity().catch(() => ({})),
        listSessions({ limit: 10 }).catch(() => ({ sessions: [], pagination: { total: 0 } })),
      ]);

      const rawSessions = (sessionsRes.sessions || []) as any[];
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

      const recentSessions: SessionRow[] = rawSessions.slice(0, 6).map((s) => ({
        id: s._id,
        date: new Date(s.startedAt).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        }),
        domain: s.domain as Domain,
        type: (s.type || 'ai') as 'ai' | 'peer',
        duration: `${s.durationMinutes || 20}:00`,
        score: s.evaluationReport?.overallScore ?? 0,
      }));

      return {
        activityData: actData,
        recentSessions,
        totalSessions: sessionsRes.pagination?.total || rawSessions.length,
        sessionsThisWeek: rawSessions.filter((s) => new Date(s.startedAt).getTime() >= weekAgo).length,
      };
    },
  });

  const activityData = useMemo<Record<string, number>>(
    () => (dashboardData?.activityData as Record<string, number>) || {},
    [dashboardData?.activityData],
  );
  const recentSessions = dashboardData?.recentSessions || [];
  const totalSessions = dashboardData?.totalSessions || 0;
  const sessionsThisWeek = dashboardData?.sessionsThisWeek || 0;

  const readinessMap: Record<Domain, number> = {
    dsa: user?.readinessIndex?.dsa ?? 0,
    systemDesign: user?.readinessIndex?.systemDesign ?? 0,
    backend: user?.readinessIndex?.backend ?? 0,
    conceptual: user?.readinessIndex?.conceptual ?? 0,
    behavioural: user?.readinessIndex?.behavioural ?? 0,
  };

  const overallReadiness = user?.readinessIndex?.overall ?? 0;
  const weeklyGoal = user?.weeklyGoal ?? 5;

  const computedActivityStreak = useMemo(() => {
    let countStreak = 0;
    const today = new Date();
    for (let offset = 0; offset < 365; offset++) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const localKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const utcKey = d.toISOString().split('T')[0];
      const count = activityData[localKey] || activityData[utcKey] || 0;
      if (count > 0) countStreak++;
      else if (offset > 0) break;
    }
    return countStreak;
  }, [activityData]);

  const streak = Math.max(user?.streak ?? 0, computedActivityStreak);

  return (
    <PageWrapper className="max-w-[1200px] px-4 md:px-8 py-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-7">
        <div>
          <h1 className="text-display text-text-primary font-sans font-semibold tracking-tight">
            Welcome back, {firstName}
          </h1>
          <p className="text-body text-text-secondary mt-1">
            Track your readiness, review weak domains, and jump into live peer practice.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/community/feed"
            className="px-4 py-2 rounded-full bg-bg-surface border border-border-default hover:border-border-strong text-caption font-sans font-semibold text-text-primary transition-colors"
          >
            Community Hub
          </Link>
          <button
            type="button"
            onClick={() => document.dispatchEvent(new CustomEvent('open-new-session'))}
            className="px-5 py-2 rounded-full bg-accent text-text-inverse text-caption font-sans font-bold hover:brightness-110 transition-all cursor-pointer shadow-[0_0_20px_-4px_rgba(0,212,255,0.45)]"
          >
            + Start AI Interview
          </button>
        </div>
      </div>

      {/* Row 1: 4 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard
          title="Overall Readiness"
          value={overallReadiness}
          subtitle="out of 100"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
            </svg>
          }
        />
        <MetricCard
          title="Sessions This Week"
          value={sessionsThisWeek}
          subtitle={`of ${weeklyGoal} weekly goal`}
          accentColor="#10B981"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          }
        />
        <MetricCard
          title="Total Completed"
          value={totalSessions}
          subtitle="all-time interviews"
          accentColor="#7C3AED"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
          }
        />
        <MetricCard
          title="Practice Streak"
          value={`${streak} ${streak === 1 ? 'day' : 'days'}`}
          subtitle={streak > 0 ? 'keep the momentum!' : 'complete a session today'}
          accentColor="#F59E0B"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          }
        />
      </div>

      {/* Row 2: Weakness Radar (2/3) + Weekly Goals Ring (1/3) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="col-span-1 md:col-span-2 ps-card rounded-xl p-6 flex flex-col items-center xl:items-start text-center xl:text-left">
          <h3 className="text-heading text-text-primary font-sans font-semibold mb-1 text-center md:text-left w-full">
            Weakness Radar
          </h3>
          <p className="text-caption text-text-muted mb-4 text-center md:text-left w-full">
            Your readiness across all 5 interview domains
          </p>
          <div className="flex items-center justify-center w-full">
            <WeaknessRadar data={readinessMap} />
          </div>
        </div>
        <div className="ps-card rounded-xl p-6 flex items-center justify-center">
          <WeeklyGoalRing completed={sessionsThisWeek} goal={weeklyGoal} />
        </div>
      </div>

      {/* Row 3: Domain Readiness Bars */}
      <div className="ps-card rounded-xl p-6 mb-6">
        <DomainReadiness data={readinessMap} />
      </div>

      {/* Row 4: Activity Heatmap */}
      <div className="ps-card rounded-xl p-6 mb-6 overflow-x-auto">
        <ActivityHeatmap data={activityData} />
      </div>

      {/* Row 5: Recent Sessions Table */}
      <RecentSessionsTable sessions={recentSessions} />
    </PageWrapper>
  );
}

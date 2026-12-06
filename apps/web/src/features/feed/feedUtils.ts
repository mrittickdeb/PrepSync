export const FEED_CATEGORIES = [
  'All',
  'DSA',
  'System Design',
  'Backend',
  'Frontend',
  'Career',
  'Resources',
  'General',
] as const;

export const CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'python',
  'cpp',
  'java',
  'go',
  'rust',
  'sql',
] as const;

export function formatRelativeTime(dateStr: string): string {
  const d = new Date(dateStr);
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'now';
  if (diffMins < 60) return `${diffMins}m`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function toHandle(name: string, prepId?: string): string {
  if (prepId) return prepId;
  return '@' + name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 18);
}

export function formatPollTimeRemaining(expiresAt?: string): string {
  if (!expiresAt) return 'Poll';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Final results';
  const hrs = Math.floor(diffMs / (1000 * 60 * 60));
  if (hrs >= 24) {
    const days = Math.ceil(hrs / 24);
    return `${days}d left`;
  }
  if (hrs >= 1) return `${hrs}h left`;
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  return `${mins}m left`;
}

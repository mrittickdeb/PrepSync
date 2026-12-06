import { VideoChapter } from '@/services/video.service';

export const VIDEO_CATEGORIES = [
  'All',
  'DSA',
  'System Design',
  'Backend',
  'Frontend',
  'Mock Interviews',
  'Conceptual CS',
  'Behavioural',
] as const;

export function deriveVideoThumbnail(videoUrl: string, thumbnailUrl?: string): string {
  if (thumbnailUrl && thumbnailUrl.trim()) return thumbnailUrl;
  if (videoUrl.includes('res.cloudinary.com') && videoUrl.includes('/video/upload/')) {
    return videoUrl
      .replace('/video/upload/', '/video/upload/so_2,w_640,h_360,c_fill/')
      .replace(/\.[a-z0-9]+(\?.*)?$/i, '.jpg');
  }
  return '';
}

export function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function parseTimestampToSeconds(ts: string): number | null {
  const parts = ts.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function parseChaptersText(raw: string): VideoChapter[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/);
      if (!match) return null;
      const secs = parseTimestampToSeconds(match[1]);
      if (secs === null) return null;
      return { timeSeconds: secs, label: match[2].trim().slice(0, 80) };
    })
    .filter((item): item is VideoChapter => item !== null)
    .sort((a, b) => a.timeSeconds - b.timeSeconds);
}

export function chaptersToText(chapters?: VideoChapter[]): string {
  if (!chapters || chapters.length === 0) return '';
  return chapters.map((c) => `${formatTimestamp(c.timeSeconds)} ${c.label}`).join('\n');
}

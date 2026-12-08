import { lazy } from 'react';
import { queryClient } from '@/lib/queryClient';

const loaders = {
  landing: () => import('@/features/landing/LandingPage'),
  guides: () => import('@/features/guides/GuidesPage'),
  dashboard: () => import('@/features/dashboard/DashboardPage'),
  aiRoom: () => import('@/features/ai-room/AIRoomPage'),
  evalReport: () => import('@/features/ai-room/EvaluationReportPage'),
  peerRoom: () => import('@/features/peer-room/PeerRoomPage'),
  peerRoomCall: () => import('@/features/peer-room/PeerRoomCallPage'),
  joinRoom: () => import('@/features/peer-room/JoinRoomPage'),
  groups: () => import('@/features/groups/DomainGroupsPage'),
  groupCall: () => import('@/features/groups/GroupCallPage'),
  dms: () => import('@/features/dms/DMsPage'),
  dmCall: () => import('@/features/dms/DMCallPage'),
  history: () => import('@/features/history/SessionHistoryPage'),
  settings: () => import('@/features/settings/SettingsPage'),
  feed: () => import('@/features/feed/SocialFeedPage'),
  explore: () => import('@/features/communities/ExploreCommunitiesPage'),
  communityDetail: () => import('@/features/communities/CommunityDetailPage'),
  watch: () => import('@/features/watch/VideoCatalogPage'),
  videoDetail: () => import('@/features/watch/VideoDetailPage'),
  live: () => import('@/features/stream/LiveStreamsPage'),
  liveView: () => import('@/features/stream/LiveStreamViewPage'),
};

export const LandingPage = lazy(loaders.landing);
export const GuidesPage = lazy(loaders.guides);
export const DashboardPage = lazy(loaders.dashboard);
export const AIRoomPage = lazy(loaders.aiRoom);
export const EvaluationReportPage = lazy(loaders.evalReport);
export const PeerRoomPage = lazy(loaders.peerRoom);
export const PeerRoomCallPage = lazy(loaders.peerRoomCall);
export const JoinRoomPage = lazy(loaders.joinRoom);
export const DomainGroupsPage = lazy(loaders.groups);
export const GroupCallPage = lazy(loaders.groupCall);
export const DMsPage = lazy(loaders.dms);
export const DMCallPage = lazy(loaders.dmCall);
export const SessionHistoryPage = lazy(loaders.history);
export const SettingsPage = lazy(loaders.settings);
export const SocialFeedPage = lazy(loaders.feed);
export const ExploreCommunitiesPage = lazy(loaders.explore);
export const CommunityDetailPage = lazy(loaders.communityDetail);
export const VideoCatalogPage = lazy(loaders.watch);
export const VideoDetailPage = lazy(loaders.videoDetail);
export const LiveStreamsPage = lazy(loaders.live);
export const LiveStreamViewPage = lazy(loaders.liveView);

const prefetched = new Set<string>();

function runPrefetch(key: keyof typeof loaders): void {
  if (prefetched.has(key)) return;
  prefetched.add(key);
  loaders[key]().catch(() => {
    prefetched.delete(key);
  });
}

/** Preloads a route's JS chunk and primes its initial data when hovering or focusing its link. */
export function prefetchRoute(path: string): void {
  if (path.startsWith('/dashboard')) runPrefetch('dashboard');
  else if (path.startsWith('/guides')) runPrefetch('guides');
  else if (path.startsWith('/peer-room')) runPrefetch('peerRoom');
  else if (path.startsWith('/groups')) {
    runPrefetch('groups');
    import('@/services/group.service').then(({ listGroups }) => {
      queryClient.prefetchQuery({ queryKey: ['groups-list'], queryFn: listGroups, staleTime: 60_000 });
    });
  } else if (path.startsWith('/dms')) {
    runPrefetch('dms');
    import('@/services/dm.service').then(({ listDMThreads }) => {
      queryClient.prefetchQuery({ queryKey: ['dm-threads'], queryFn: listDMThreads, staleTime: 60_000 });
    });
  } else if (path.startsWith('/history')) {
    runPrefetch('history');
    import('@/services/session.service').then(({ listSessions }) => {
      queryClient.prefetchQuery({
        queryKey: ['sessions-history', 1, 'all', 'all'],
        queryFn: () => listSessions({ page: 1, limit: 20 }),
        staleTime: 60_000,
      });
    });
  } else if (path.startsWith('/settings')) {
    runPrefetch('settings');
  } else if (path.startsWith('/community/feed')) {
    runPrefetch('feed');
    import('@/services/social.service').then(({ socialService }) => {
      queryClient.prefetchQuery({
        queryKey: ['feed-initial'],
        queryFn: () =>
          Promise.all([
            socialService.getFeedPaginated({ tab: 'foryou', category: 'All', q: '', page: 1, limit: 20 }),
            socialService.getFollowSuggestions(),
            socialService.getTrendingHashtags(),
          ]),
        staleTime: 60_000,
      });
    });
  } else if (path.startsWith('/community/explore')) {
    runPrefetch('explore');
    import('@/services/community.service').then(({ communityService }) => {
      queryClient.prefetchQuery({
        queryKey: ['explore-communities', '', 'All', 'all', 'active'],
        queryFn: () =>
          communityService.listCommunities({ search: '', category: 'All', filter: 'all', sort: 'active' }),
        staleTime: 60_000,
      });
    });
  } else if (path.startsWith('/community/watch')) {
    runPrefetch('watch');
    import('@/services/video.service').then(({ videoService }) => {
      queryClient.prefetchQuery({
        queryKey: ['watch-videos', '', 'All', 'latest', 'all'],
        queryFn: () => videoService.listVideos('', undefined, 'All', 'latest', 'all'),
        staleTime: 60_000,
      });
    });
  } else if (path.startsWith('/community/live')) {
    runPrefetch('live');
    import('@/services/stream.service').then(({ streamService }) => {
      queryClient.prefetchQuery({
        queryKey: ['live-streams', '', 'All', 'live'],
        queryFn: () => streamService.listActiveStreams('', 'All', 'live'),
        staleTime: 30_000,
      });
    });
  }
}

let idlePrefetchScheduled = false;

/** Preloads primary workspace and community routes + initial caches during browser idle time. */
export function prefetchCoreRoutes(): void {
  if (idlePrefetchScheduled) return;
  idlePrefetchScheduled = true;

  const schedule =
    typeof window !== 'undefined' && 'requestIdleCallback' in window
      ? (cb: () => void) =>
          (window as unknown as { requestIdleCallback: (fn: () => void, opts?: { timeout: number }) => void }).requestIdleCallback(
            cb,
            { timeout: 1500 },
          )
      : (cb: () => void) => setTimeout(cb, 300);

  schedule(() => {
    const paths = [
      '/dashboard',
      '/groups',
      '/dms',
      '/history',
      '/settings',
      '/community/feed',
      '/community/explore',
      '/community/watch',
      '/community/live',
      '/peer-room',
    ];
    paths.forEach((p, idx) => {
      setTimeout(() => prefetchRoute(p), idx * 70);
    });
  });
}

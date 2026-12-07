import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageWrapper from '@/components/layout/PageWrapper';
import Avatar from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import { queryClient } from '@/lib/queryClient';
import { STREAM_CATEGORIES, StreamInfo, streamService } from '@/services/stream.service';
import PeerProfileModal from '@/features/feed/PeerProfileModal';
import { formatCompactCount, formatRelativeTime } from '@/features/feed/feedUtils';
import { useAuthStore } from '@/stores/authStore';

export default function LiveStreamsPage() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const initialCache = queryClient.getQueryData<StreamInfo[]>(['live-streams', '', 'All', 'live']);
  const [streams, setStreams] = useState<StreamInfo[]>(initialCache || []);
  const [loading, setLoading] = useState(!initialCache);
  const [statusTab, setStatusTab] = useState<'live' | 'ended'>('live');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  // Go Live modal
  const [isGoLiveOpen, setIsGoLiveOpen] = useState(false);
  const [liveTitle, setLiveTitle] = useState('');
  const [liveDesc, setLiveDesc] = useState('');
  const [liveCategory, setLiveCategory] = useState<string>('DSA');
  const [liveTags, setLiveTags] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchStreams = useCallback(async () => {
    const cacheKey = ['live-streams', appliedSearch, selectedCategory, statusTab];
    const cached = queryClient.getQueryData<StreamInfo[]>(cacheKey);
    if (cached) {
      setStreams(cached);
      setLoading(false);
    } else if (streams.length === 0) {
      setLoading(true);
    }
    try {
      const data = await streamService.listActiveStreams(
        appliedSearch,
        selectedCategory,
        statusTab,
      );
      queryClient.setQueryData(cacheKey, data);
      setStreams(data);
    } catch (error) {
      console.error('Error fetching streams:', error);
      if (!cached) toast('error', 'Failed to load live streams.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedSearch, selectedCategory, statusTab]);

  useEffect(() => {
    fetchStreams();
  }, [fetchStreams]);

  const handleGoLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveTitle.trim() || submitting) return;

    try {
      setSubmitting(true);
      const tags = liveTags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 6);

      const newStream = await streamService.goLive(
        liveTitle.trim(),
        liveDesc.trim(),
        liveCategory,
        tags,
      );

      setIsGoLiveOpen(false);
      setLiveTitle('');
      setLiveDesc('');
      setLiveTags('');
      toast('success', 'You are live! Entering broadcast studio...');
      navigate(`/community/live/${newStream._id}`);
    } catch (error: any) {
      const msg = error?.response?.data?.message || 'Failed to go live';
      const existingId = error?.response?.data?.existingStreamId;
      toast('error', msg);
      if (existingId) {
        setIsGoLiveOpen(false);
        navigate(`/community/live/${existingId}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const featuredStream = statusTab === 'live' && streams.length > 0 ? streams[0] : null;
  const gridStreams = featuredStream ? streams.slice(1) : streams;

  return (
    <PageWrapper className="max-w-[1280px] px-4 md:px-8 py-5">
      <div className="flex flex-col gap-5">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-subtle pb-5">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <h1 className="text-display text-text-primary font-sans font-semibold">
                Live Coding & Study
              </h1>
              <span className="px-2 py-0.5 rounded bg-success-dim text-success text-[10px] font-mono font-bold uppercase tracking-wider">
                LiveKit SFU
              </span>
            </div>
            <p className="text-body text-text-secondary font-sans">
              Watch live LeetCode grinds, system design whiteboarding, and mock interviews with real-time chat.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsGoLiveOpen(true)}
            className="px-5 py-2.5 bg-danger hover:opacity-90 text-white rounded-full text-caption font-sans font-bold transition-opacity cursor-pointer self-start md:self-auto flex items-center gap-2 shrink-0"
          >
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            Go Live
          </button>
        </div>

        {/* Status Tabs + Search + Category Strip */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="inline-flex bg-bg-surface border border-border-subtle rounded-full p-1 self-start">
              {([
                { id: 'live', label: 'Live Now' },
                { id: 'ended', label: 'Past Broadcasts' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusTab(tab.id)}
                  className={`px-4 py-1.5 rounded-full text-caption font-sans font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    statusTab === tab.id
                      ? 'bg-accent text-text-inverse'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab.id === 'live' && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        statusTab === 'live' ? 'bg-text-inverse' : 'bg-danger animate-pulse'
                      }`}
                    />
                  )}
                  {tab.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAppliedSearch(searchInput.trim());
              }}
              className="relative min-w-[240px] md:w-80"
            >
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search streams, tags, hosts..."
                className="w-full bg-bg-surface border border-border-subtle rounded-full pl-9 pr-8 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
              />
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              {(searchInput || appliedSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setAppliedSearch('');
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary text-caption cursor-pointer"
                >
                  ✕
                </button>
              )}
            </form>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {STREAM_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-[11px] font-sans font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-accent-dim border-accent-border text-accent font-semibold'
                    : 'bg-bg-surface border-border-subtle text-text-secondary hover:text-text-primary'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="min-h-[260px]" />
        ) : streams.length === 0 ? (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-14 text-center flex flex-col items-center gap-3">
            <p className="text-heading text-text-primary font-sans font-semibold">
              {statusTab === 'live' ? 'No channels live right now' : 'No past broadcasts yet'}
            </p>
            <p className="text-caption text-text-secondary font-sans max-w-md">
              {statusTab === 'live'
                ? 'Start a live coding session, walk through a mock interview, or stream your system design prep.'
                : 'Completed streams will appear here with peak viewer stats.'}
            </p>
            {statusTab === 'live' && (
              <button
                type="button"
                onClick={() => setIsGoLiveOpen(true)}
                className="mt-1 px-5 py-2 bg-danger text-white rounded-full text-caption font-sans font-bold cursor-pointer hover:opacity-90"
              >
                Start Broadcasting
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {/* Kick-style Featured Live Spotlight */}
            {featuredStream && (
              <Link
                to={`/community/live/${featuredStream._id}`}
                className="ps-card ps-card-interactive border-accent-border rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] group"
              >
                <div className="aspect-video lg:aspect-auto lg:min-h-[270px] bg-gradient-to-br from-bg-base via-bg-elevated to-accent-dim/40 relative flex items-center justify-center p-6">
                  <div className="absolute top-3.5 left-3.5 flex items-center gap-2">
                    <span className="bg-danger text-white px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                      LIVE
                    </span>
                    <span className="bg-black/75 text-white px-2.5 py-0.5 rounded text-[10px] font-mono">
                      {formatCompactCount(featuredStream.viewers)} watching
                    </span>
                  </div>

                  <span className="absolute bottom-3.5 left-3.5 bg-bg-surface/90 border border-border-subtle px-2.5 py-0.5 rounded-full text-[11px] font-mono text-accent">
                    Featured · Started {formatRelativeTime(featuredStream.createdAt)}
                  </span>

                  <div className="flex flex-col items-center gap-3">
                    <div className="relative">
                      <Avatar
                        name={featuredStream.host.name}
                        imageUrl={featuredStream.host.avatarUrl}
                        size="lg"
                      />
                      <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-success border-2 border-bg-surface" />
                    </div>
                    <span className="px-4 py-1.5 rounded-full bg-accent text-text-inverse text-caption font-sans font-bold group-hover:scale-105 transition-transform">
                      Watch Live Stream →
                    </span>
                  </div>
                </div>

                <div className="p-6 flex flex-col justify-between gap-4">
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-accent-dim text-accent border border-accent-border font-mono font-semibold">
                        {featuredStream.category || 'General'}
                      </span>
                    </div>
                    <h2 className="text-title text-text-primary font-sans font-bold group-hover:text-accent transition-colors leading-snug">
                      {featuredStream.title}
                    </h2>
                    {featuredStream.description && (
                      <p className="text-caption text-text-secondary font-sans leading-relaxed line-clamp-3">
                        {featuredStream.description}
                      </p>
                    )}
                    {featuredStream.tags && featuredStream.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {featuredStream.tags.map((tag) => (
                          <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full bg-bg-elevated text-text-muted font-mono">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setProfileUserId(featuredStream.host._id);
                      }}
                      className="flex items-center gap-2.5 cursor-pointer hover:opacity-90"
                    >
                      <Avatar name={featuredStream.host.name} imageUrl={featuredStream.host.avatarUrl} size="sm" />
                      <div className="text-left">
                        <p className="text-caption text-text-primary font-sans font-semibold">
                          {featuredStream.host.name}
                        </p>
                        <p className="text-[10px] text-text-muted font-mono">
                          Readiness {featuredStream.host.readinessIndex?.overall ?? 0}
                        </p>
                      </div>
                    </button>
                    <span className="text-caption font-sans font-semibold text-accent">
                      Join Chat & Video →
                    </span>
                  </div>
                </div>
              </Link>
            )}

            {/* Streams Grid */}
            {gridStreams.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {gridStreams.map((stream) => {
                  const isLive = stream.status === 'live';
                  return (
                    <Link
                      key={stream._id}
                      to={`/community/live/${stream._id}`}
                      className="ps-card ps-card-interactive rounded-xl overflow-hidden group flex flex-col justify-between"
                    >
                      {/* Preview Stage */}
                      <div className="aspect-video bg-gradient-to-br from-bg-base via-bg-elevated to-bg-overlay relative flex items-center justify-center">
                        <span
                          className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                            isLive ? 'bg-danger text-white' : 'bg-bg-overlay text-text-secondary'
                          }`}
                        >
                          {isLive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                          {isLive ? 'LIVE' : 'ENDED'}
                        </span>

                        <span className="absolute top-2.5 right-2.5 bg-black/75 px-2 py-0.5 rounded text-[10px] font-mono text-white">
                          {isLive
                            ? `${formatCompactCount(stream.viewers)} watching`
                            : `Peak ${formatCompactCount(stream.peakViewers ?? stream.viewers)}`}
                        </span>

                        {stream.category && stream.category !== 'General' && (
                          <span className="absolute bottom-2.5 left-2.5 bg-bg-surface/90 border border-border-subtle text-accent px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold">
                            {stream.category}
                          </span>
                        )}

                        <div className="flex flex-col items-center gap-2 group-hover:scale-105 transition-transform">
                          <Avatar name={stream.host.name} imageUrl={stream.host.avatarUrl} size="lg" />
                        </div>
                      </div>

                      {/* Stream Info */}
                      <div className="p-4 flex flex-col gap-2.5">
                        <h4 className="text-body text-text-primary font-sans font-semibold line-clamp-1 group-hover:text-accent transition-colors">
                          {stream.title}
                        </h4>

                        {stream.tags && stream.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {stream.tags.slice(0, 3).map((tag) => (
                              <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full bg-bg-elevated text-text-muted font-mono">
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setProfileUserId(stream.host._id);
                            }}
                            className="flex items-center gap-2 min-w-0 cursor-pointer hover:opacity-90"
                          >
                            <Avatar name={stream.host.name} imageUrl={stream.host.avatarUrl} size="sm" />
                            <span className="text-caption text-text-secondary font-sans font-medium truncate">
                              {stream.host.name}
                            </span>
                          </button>
                          <span className="text-[10px] font-mono text-text-muted shrink-0">
                            {formatRelativeTime(stream.createdAt)}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Go Live Modal */}
      {isGoLiveOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => !submitting && setIsGoLiveOpen(false)}
        >
          <div
            className="bg-bg-surface border border-border-default rounded-2xl max-w-md w-full p-6 flex flex-col gap-4 shadow-2xl animate-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h3 className="text-heading text-text-primary font-sans font-semibold flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-danger animate-pulse" />
                Start Live Broadcast
              </h3>
              <button
                type="button"
                onClick={() => !submitting && setIsGoLiveOpen(false)}
                className="text-text-muted hover:text-text-primary cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleGoLive} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Stream Title *
                </label>
                <input
                  type="text"
                  required
                  value={liveTitle}
                  onChange={(e) => setLiveTitle(e.target.value)}
                  placeholder="e.g. Solving Graph DP Hard Problems Live"
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                  disabled={submitting}
                  maxLength={100}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Description / Agenda
                </label>
                <textarea
                  value={liveDesc}
                  onChange={(e) => setLiveDesc(e.target.value)}
                  placeholder="Share problems you're covering or links for viewers..."
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-20 resize-none font-sans"
                  disabled={submitting}
                  maxLength={500}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Category
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {STREAM_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setLiveCategory(cat)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-sans font-medium border transition-colors cursor-pointer ${
                        liveCategory === cat
                          ? 'bg-accent-dim border-accent-border text-accent font-semibold'
                          : 'bg-bg-elevated hover:bg-bg-overlay border-border-subtle text-text-secondary'
                      }`}
                      disabled={submitting}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={liveTags}
                  onChange={(e) => setLiveTags(e.target.value)}
                  placeholder="e.g. leetcode, graphs, typescript"
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-mono"
                  disabled={submitting}
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setIsGoLiveOpen(false)}
                  disabled={submitting}
                  className="px-4 py-2 border border-border-subtle hover:bg-bg-overlay text-text-secondary rounded-full text-caption font-sans font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!liveTitle.trim() || submitting}
                  className="px-5 py-2 bg-danger disabled:opacity-40 text-white rounded-full text-caption font-sans font-bold cursor-pointer flex items-center gap-2"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  {submitting ? 'Starting...' : 'Start Broadcasting'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PeerProfileModal
        userId={profileUserId}
        currentUserId={currentUser?._id}
        onClose={() => setProfileUserId(null)}
        onFollowToggled={() => {}}
      />
    </PageWrapper>
  );
}

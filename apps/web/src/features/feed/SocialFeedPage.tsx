import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageWrapper from '@/components/layout/PageWrapper';
import Avatar from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import { queryClient } from '@/lib/queryClient';
import {
  FeedTab,
  PostInfo,
  SuggestionInfo,
  TrendingHashtag,
  socialService,
} from '@/services/social.service';
import { useAuthStore } from '@/stores/authStore';
import PostComposer from './PostComposer';
import PostCard from './PostCard';
import PeerProfileModal from './PeerProfileModal';
import { FEED_CATEGORIES, formatCompactCount, toHandle } from './feedUtils';

const TAB_ITEMS: { id: FeedTab; label: string }[] = [
  { id: 'foryou', label: 'For You' },
  { id: 'following', label: 'Following' },
  { id: 'top', label: 'Top' },
  { id: 'bookmarks', label: 'Bookmarks' },
];

export default function SocialFeedPage() {
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightedPostId = searchParams.get('post');

  const initialCache = !highlightedPostId
    ? queryClient.getQueryData<[{ posts: PostInfo[]; hasMore: boolean }, SuggestionInfo[], TrendingHashtag[]]>([
        'feed-initial',
      ])
    : undefined;

  const [posts, setPosts] = useState<PostInfo[]>(initialCache?.[0]?.posts || []);
  const [hasMore, setHasMore] = useState(initialCache?.[0]?.hasMore || false);
  const [page, setPage] = useState(1);
  const [loadingPosts, setLoadingPosts] = useState(!initialCache);
  const [loadingMore, setLoadingMore] = useState(false);

  const [activeTab, setActiveTab] = useState<FeedTab>('foryou');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [hashtagFilter, setHashtagFilter] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [suggestions, setSuggestions] = useState<SuggestionInfo[]>(initialCache?.[1] || []);
  const [trending, setTrending] = useState<TrendingHashtag[]>(initialCache?.[2] || []);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());

  // Modals
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [quoteTarget, setQuoteTarget] = useState<PostInfo | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const syncFollowingFromSuggestions = useCallback(
    (sugs: SuggestionInfo[], fetchedPosts: PostInfo[], merge = false) => {
      if (!currentUser?._id) return;
      setFollowingIds((prev) => {
        const next = merge ? new Set(prev) : new Set<string>();
        sugs.forEach((s) => {
          if (s.followers?.includes(currentUser._id)) next.add(s._id);
        });
        fetchedPosts.forEach((p) => {
          if (p.author?.followers?.includes(currentUser._id)) next.add(p.author._id);
        });
        return next;
      });
    },
    [currentUser?._id],
  );

  const fetchFeed = useCallback(
    async (pageToLoad = 1, append = false) => {
      const feedCacheKey = ['feed-tab', activeTab, selectedCategory, appliedSearch, hashtagFilter || ''];
      const isDefaultFirstPage =
        pageToLoad === 1 &&
        !append &&
        activeTab === 'foryou' &&
        selectedCategory === 'All' &&
        !appliedSearch &&
        !hashtagFilter &&
        !highlightedPostId;
      const tabCached =
        pageToLoad === 1 && !append && !highlightedPostId
          ? queryClient.getQueryData<{ posts: PostInfo[]; hasMore: boolean }>(feedCacheKey)
          : undefined;

      try {
        if (append) {
          setLoadingMore(true);
        } else if (tabCached) {
          setPosts(tabCached.posts);
          setHasMore(tabCached.hasMore);
          setLoadingPosts(false);
        } else if (!initialCache || !isDefaultFirstPage) {
          setLoadingPosts(posts.length === 0);
        }

        if (hashtagFilter) {
          const hashtagPosts = await socialService.getPostsByHashtag(hashtagFilter);
          queryClient.setQueryData(feedCacheKey, { posts: hashtagPosts, hasMore: false });
          setPosts(hashtagPosts);
          setHasMore(false);
          syncFollowingFromSuggestions(suggestions, hashtagPosts);
          return;
        }

        const [feedRes, suggestionsData, trendingData] = await Promise.all([
          socialService.getFeedPaginated({
            tab: activeTab,
            category: selectedCategory,
            q: appliedSearch,
            page: pageToLoad,
            limit: 20,
          }),
          pageToLoad === 1 ? socialService.getFollowSuggestions() : Promise.resolve(suggestions),
          pageToLoad === 1 ? socialService.getTrendingHashtags() : Promise.resolve(trending),
        ]);

        let mergedPosts = append ? [...posts, ...feedRes.posts] : feedRes.posts;

        // If deep-linked via ?post=id on first load, ensure that post is visible at top
        if (pageToLoad === 1 && highlightedPostId && !mergedPosts.some((p) => p._id === highlightedPostId)) {
          try {
            const linkedPost = await socialService.getPostById(highlightedPostId);
            mergedPosts = [linkedPost, ...mergedPosts];
          } catch {
            // Ignore missing deep-linked post
          }
        }

        if (pageToLoad === 1 && !highlightedPostId) {
          queryClient.setQueryData(feedCacheKey, { posts: mergedPosts, hasMore: feedRes.hasMore });
        }
        if (isDefaultFirstPage) {
          queryClient.setQueryData(['feed-initial'], [feedRes, suggestionsData, trendingData]);
        }

        setPosts(mergedPosts);
        setHasMore(feedRes.hasMore);
        setPage(pageToLoad);

        if (pageToLoad === 1) {
          setSuggestions(suggestionsData);
          setTrending(trendingData);
          syncFollowingFromSuggestions(suggestionsData, mergedPosts, false);
        } else {
          syncFollowingFromSuggestions([], feedRes.posts, true);
        }
      } catch (error) {
        console.error('Error fetching feed:', error);
        if (!tabCached) toast('error', 'Failed to load feed.');
      } finally {
        setLoadingPosts(false);
        setLoadingMore(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTab, selectedCategory, hashtagFilter, appliedSearch, highlightedPostId],
  );

  useEffect(() => {
    fetchFeed(1, false);
  }, [fetchFeed]);

  const handleToggleFollow = async (targetUserId: string) => {
    try {
      const result = await socialService.followUser(targetUserId);
      setFollowingIds((prev) => {
        const next = new Set(prev);
        if (result.isFollowing) next.add(targetUserId);
        else next.delete(targetUserId);
        return next;
      });
      setSuggestions((prev) =>
        prev.map((sug) =>
          sug._id === targetUserId
            ? {
                ...sug,
                followers: result.isFollowing
                  ? [...sug.followers, currentUser?._id || '']
                  : sug.followers.filter((id) => id !== currentUser?._id),
              }
            : sug,
        ),
      );
      if (activeTab === 'following') {
        fetchFeed(1, false);
      }
    } catch {
      toast('error', 'Could not update follow status.');
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setHashtagFilter(null);
    setAppliedSearch(searchInput.trim());
  };

  const clearFilters = () => {
    setHashtagFilter(null);
    setSelectedCategory('All');
    setSearchInput('');
    setAppliedSearch('');
    if (highlightedPostId) {
      searchParams.delete('post');
      setSearchParams(searchParams, { replace: true });
    }
  };

  return (
    <PageWrapper className="max-w-[1160px] px-4 md:px-8 py-4">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-7 items-start">
        {/* ═══ Main Timeline Column ═══ */}
        <div className="flex flex-col gap-4 min-w-0">
          {/* Feed Header + Tabs */}
          <div className="ps-card rounded-xl overflow-hidden">
            <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-3">
              {hashtagFilter ? (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setHashtagFilter(null)}
                    className="p-1.5 rounded-full hover:bg-bg-overlay text-text-secondary hover:text-text-primary cursor-pointer"
                    aria-label="Clear hashtag"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="15 18 9 12 15 6" />
                    </svg>
                  </button>
                  <div>
                    <h2 className="text-title text-text-primary font-sans font-semibold">
                      #{hashtagFilter}
                    </h2>
                    <p className="text-[11px] text-text-muted font-mono">
                      {posts.length} {posts.length === 1 ? 'post' : 'posts'}
                    </p>
                  </div>
                </div>
              ) : (
                <div>
                  <h2 className="text-title text-text-primary font-sans font-semibold">
                    Peer Timeline
                  </h2>
                  <p className="text-caption text-text-muted font-sans">
                    Updates, code snippets, and interview takeaways from fellow devs
                  </p>
                </div>
              )}

              {(hashtagFilter || appliedSearch || selectedCategory !== 'All') && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-caption text-accent hover:underline font-sans font-medium cursor-pointer shrink-0"
                >
                  Reset filters
                </button>
              )}
            </div>

            {/* Mobile Search */}
            <form onSubmit={handleSearchSubmit} className="px-4 pb-2 lg:hidden">
              <div className="relative">
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search posts, #tags, or peers..."
                  className="w-full bg-bg-elevated border border-border-subtle rounded-full pl-9 pr-4 py-1.5 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                />
                <svg
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </div>
            </form>

            {/* Primary Tabs */}
            {!hashtagFilter && (
              <div className="grid grid-cols-4 border-t border-b border-border-subtle mt-1">
                {TAB_ITEMS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-3 text-caption font-sans font-semibold transition-colors cursor-pointer relative ${
                      activeTab === tab.id
                        ? 'text-text-primary bg-bg-elevated/40'
                        : 'text-text-muted hover:text-text-secondary hover:bg-bg-overlay/30'
                    }`}
                  >
                    {tab.label}
                    {activeTab === tab.id && (
                      <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 h-0.5 bg-accent rounded-full" />
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Topic Category Strip */}
            {!hashtagFilter && (
              <div className="px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto bg-bg-base/40">
                {FEED_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1 rounded-full text-[11px] font-sans font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-accent text-text-inverse border-accent font-semibold'
                        : 'bg-bg-elevated/60 border-border-subtle text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Composer */}
          {!hashtagFilter && activeTab !== 'bookmarks' && (
            <PostComposer
              currentUser={currentUser}
              onPostCreated={(newPost) => setPosts((prev) => [newPost, ...prev])}
            />
          )}

          {/* Timeline List */}
          {loadingPosts ? (
            <div className="min-h-[260px]" />
          ) : posts.length === 0 ? (
            <div className="bg-bg-surface border border-border-subtle rounded-xl p-12 text-center flex flex-col items-center gap-2">
              <p className="text-heading text-text-primary font-sans font-semibold">
                {activeTab === 'bookmarks'
                  ? 'No saved posts yet'
                  : hashtagFilter
                    ? `No posts found for #${hashtagFilter}`
                    : appliedSearch
                      ? `No matches for "${appliedSearch}"`
                      : activeTab === 'following'
                        ? 'Your Following feed is quiet'
                        : 'Nothing here yet'}
              </p>
              <p className="text-caption text-text-secondary font-sans max-w-sm">
                {activeTab === 'bookmarks'
                  ? 'Bookmark helpful solutions, system design notes, or threads to review them here.'
                  : activeTab === 'following'
                    ? 'Follow peers from For You or Who to Follow to see their updates here.'
                    : 'Share a coding insight, snippet, or poll to kick off the conversation.'}
              </p>
            </div>
          ) : (
            <div className="ps-card rounded-xl divide-y divide-border-subtle overflow-hidden">
              {posts.map((post) => (
                <PostCard
                  key={post._id}
                  post={post}
                  currentUserId={currentUser?._id}
                  currentUserName={currentUser?.name}
                  currentUserAvatar={currentUser?.avatarUrl}
                  isFollowingAuthor={followingIds.has(post.author._id)}
                  isHighlighted={highlightedPostId === post._id}
                  onHashtagClick={(tag) => setHashtagFilter(tag)}
                  onAuthorClick={(uid) => setProfileUserId(uid)}
                  onFollowToggle={handleToggleFollow}
                  onQuotePost={(p) => setQuoteTarget(p)}
                  onPostUpdated={(updated) =>
                    setPosts((prev) => prev.map((item) => (item._id === updated._id ? updated : item)))
                  }
                  onPostDeleted={(deletedId) =>
                    setPosts((prev) => prev.filter((item) => item._id !== deletedId))
                  }
                  onMediaPreview={(url) => setLightboxUrl(url)}
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {hasMore && !loadingPosts && !hashtagFilter && (
            <button
              type="button"
              onClick={() => fetchFeed(page + 1, true)}
              disabled={loadingMore}
              className="w-full py-2.5 rounded-xl bg-bg-surface border border-border-subtle hover:border-accent text-caption font-sans font-semibold text-text-secondary hover:text-accent transition-colors cursor-pointer disabled:opacity-50"
            >
              {loadingMore ? 'Loading more posts...' : 'Load more posts'}
            </button>
          )}
        </div>

        {/* ═══ Right Discovery Rail ═══ */}
        <aside className="hidden lg:flex flex-col gap-4 sticky top-20">
          {/* Search Box */}
          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search posts, #tags, or peers..."
              className="w-full bg-bg-surface border border-border-subtle rounded-full pl-10 pr-9 py-2.5 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
            />
            <svg
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted"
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
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </form>

          {/* Prep Pulse Card */}
          {currentUser && (
            <div className="ps-card rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-text-muted">
                  Your Prep Pulse
                </span>
                <span className="text-[11px] font-mono font-semibold text-accent">
                  {currentUser.streak || 0}d streak
                </span>
              </div>
              <div className="flex items-center justify-between bg-bg-elevated/60 border border-border-subtle rounded-lg px-3 py-2.5">
                <div>
                  <p className="text-[11px] text-text-muted font-sans">Readiness Index</p>
                  <p className="text-title text-text-primary font-mono font-semibold">
                    {currentUser.readinessIndex?.overall ?? 0}
                    <span className="text-caption text-text-muted font-normal">/100</span>
                  </p>
                </div>
                <Link
                  to="/ai-room"
                  className="px-3 py-1.5 rounded-full bg-accent-dim border border-accent-border text-accent text-[11px] font-sans font-semibold hover:bg-accent hover:text-text-inverse transition-colors"
                >
                  Practice now
                </Link>
              </div>
            </div>
          )}

          {/* Trending Hashtags */}
          <div className="ps-card rounded-xl p-4">
            <h3 className="text-heading text-text-primary font-sans font-semibold mb-3">
              Trending in Prep
            </h3>
            {trending.length === 0 ? (
              <p className="text-caption text-text-muted font-sans italic">
                Use #hashtags in posts to start trending topics.
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {trending.map((tag, i) => (
                  <button
                    key={tag._id}
                    type="button"
                    onClick={() => setHashtagFilter(tag._id)}
                    className="flex items-center justify-between hover:bg-bg-overlay/50 -mx-2 px-2 py-2 rounded-lg transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[11px] text-text-muted font-mono w-4">{i + 1}</span>
                      <span className="text-caption text-text-primary font-sans font-semibold truncate">
                        #{tag._id}
                      </span>
                    </div>
                    <span className="text-[11px] text-text-muted font-mono shrink-0">
                      {tag.count} {tag.count === 1 ? 'post' : 'posts'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Who to Follow */}
          <div className="ps-card rounded-xl p-4">
            <h3 className="text-heading text-text-primary font-sans font-semibold mb-0.5">
              Peers to Follow
            </h3>
            <p className="text-[11px] text-text-muted font-sans mb-3.5">
              Top active developers by readiness & streak
            </p>

            {suggestions.length === 0 ? (
              <p className="text-caption text-text-muted font-sans italic">
                You are following all suggested peers!
              </p>
            ) : (
              <div className="flex flex-col gap-3.5">
                {suggestions.map((sug) => {
                  const isFollowing = followingIds.has(sug._id) || sug.followers.includes(currentUser?._id || '');
                  return (
                    <div key={sug._id} className="flex items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => setProfileUserId(sug._id)}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                      >
                        <Avatar name={sug.name} imageUrl={sug.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-caption text-text-primary font-sans font-semibold truncate group-hover:underline">
                            {sug.name}
                          </p>
                          <p className="text-[10px] text-text-muted font-mono truncate">
                            {toHandle(sug.name, sug.prepId)} · Score {sug.readinessIndex?.overall ?? 0} ·{' '}
                            {formatCompactCount(sug.followers.length)} followers
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFollow(sug._id)}
                        className={`px-3 py-1 rounded-full text-[11px] font-sans font-semibold border transition-colors shrink-0 cursor-pointer ${
                          isFollowing
                            ? 'border-border-subtle text-text-secondary hover:border-danger hover:text-danger'
                            : 'border-accent bg-accent text-text-inverse hover:opacity-90'
                        }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Quote Post Modal */}
      {quoteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setQuoteTarget(null)}
        >
          <div
            className="bg-bg-surface border border-border-default rounded-2xl max-w-xl w-full p-5 shadow-2xl animate-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-border-subtle">
              <h3 className="text-heading text-text-primary font-sans font-semibold">Quote Post</h3>
              <button
                type="button"
                onClick={() => setQuoteTarget(null)}
                className="text-text-muted hover:text-text-primary cursor-pointer"
              >
                ✕
              </button>
            </div>
            <PostComposer
              currentUser={currentUser}
              quotedPost={quoteTarget}
              onClearQuote={() => setQuoteTarget(null)}
              onPostCreated={(newPost) => {
                setPosts((prev) => [newPost, ...prev]);
                setQuoteTarget(null);
              }}
              compact
            />
          </div>
        </div>
      )}

      {/* Peer Profile Modal */}
      <PeerProfileModal
        userId={profileUserId}
        currentUserId={currentUser?._id}
        onClose={() => setProfileUserId(null)}
        onFollowToggled={(uid, nextState) => {
          setFollowingIds((prev) => {
            const next = new Set(prev);
            if (nextState) next.add(uid);
            else next.delete(uid);
            return next;
          });
        }}
      />

      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 cursor-zoom-out"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt="Expanded media"
            className="max-w-full max-h-[90vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </PageWrapper>
  );
}

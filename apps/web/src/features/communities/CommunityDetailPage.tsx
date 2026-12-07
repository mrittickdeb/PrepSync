import { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import PageWrapper from '@/components/layout/PageWrapper';
import Avatar from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import { queryClient } from '@/lib/queryClient';
import {
  COMMUNITY_ACCENT_COLORS,
  COMMUNITY_CATEGORIES,
  CommunityInfo,
  communityService,
} from '@/services/community.service';
import { Author, PostInfo, socialService } from '@/services/social.service';
import PostComposer from '@/features/feed/PostComposer';
import PostCard from '@/features/feed/PostCard';
import PeerProfileModal from '@/features/feed/PeerProfileModal';
import { formatCompactCount, toHandle } from '@/features/feed/feedUtils';
import { useAuthStore } from '@/stores/authStore';

type CommunityTab = 'discussion' | 'media' | 'members';

export default function CommunityDetailPage() {
  const { communityId } = useParams<{ communityId: string }>();
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const cachedCommunity = communityId
    ? queryClient.getQueryData<CommunityInfo>(['community-detail', communityId])
    : undefined;
  const cachedPosts = communityId
    ? queryClient.getQueryData<PostInfo[]>(['community-posts', communityId, 'discussion', 'latest', ''])
    : undefined;

  const [community, setCommunity] = useState<CommunityInfo | null>(cachedCommunity || null);
  const [posts, setPosts] = useState<PostInfo[]>(cachedPosts || []);
  const [loading, setLoading] = useState(!cachedCommunity);
  const [loadingPosts, setLoadingPosts] = useState(!cachedPosts);

  const [activeTab, setActiveTab] = useState<CommunityTab>('discussion');
  const [sortBy, setSortBy] = useState<'latest' | 'top'>('latest');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');

  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [quoteTarget, setQuoteTarget] = useState<PostInfo | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Edit community modal (creator only)
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editDesc, setEditDesc] = useState('');
  const [editCategory, setEditCategory] = useState('General');
  const [editTags, setEditTags] = useState('');
  const [editRules, setEditRules] = useState('');
  const [editColor, setEditColor] = useState('#00D4FF');
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchCommunityDetails = useCallback(async () => {
    if (!communityId) return;
    const cached = queryClient.getQueryData<CommunityInfo>(['community-detail', communityId]);
    if (cached) {
      setCommunity(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const data = await communityService.getCommunityDetails(communityId);
      queryClient.setQueryData(['community-detail', communityId], data);
      setCommunity(data);
    } catch (error) {
      console.error('Error fetching community details:', error);
    } finally {
      setLoading(false);
    }
  }, [communityId]);

  const fetchCommunityPosts = useCallback(async () => {
    if (!communityId || activeTab === 'members') return;
    const cacheKey = ['community-posts', communityId, activeTab, sortBy, appliedSearch];
    const cached = queryClient.getQueryData<PostInfo[]>(cacheKey);
    if (cached) {
      setPosts(cached);
      setLoadingPosts(false);
    } else if (posts.length === 0) {
      setLoadingPosts(true);
    }
    try {
      const data = await communityService.getCommunityPosts(communityId, {
        sort: sortBy,
        tab: activeTab === 'media' ? 'media' : 'all',
        q: appliedSearch,
      });
      queryClient.setQueryData(cacheKey, data);
      setPosts(data);
      if (currentUser?._id) {
        const next = new Set<string>();
        data.forEach((p) => {
          if (p.author?.followers?.includes(currentUser._id)) next.add(p.author._id);
        });
        setFollowingIds(next);
      }
    } catch (error) {
      console.error('Error fetching community posts:', error);
      if (!cached) toast('error', 'Failed to load community posts.');
    } finally {
      setLoadingPosts(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityId, activeTab, sortBy, appliedSearch, currentUser?._id]);

  useEffect(() => {
    fetchCommunityDetails();
  }, [fetchCommunityDetails]);

  useEffect(() => {
    fetchCommunityPosts();
  }, [fetchCommunityPosts]);

  const handleToggleJoin = async () => {
    if (!community) return;
    try {
      const result = await communityService.toggleJoin(community._id);
      setCommunity({ ...community, members: result.members });
      toast('success', result.isJoined ? `Joined ${community.name}` : `Left ${community.name}`);
    } catch {
      toast('error', 'Could not update membership.');
    }
  };

  const handleToggleFollow = async (targetUserId: string) => {
    try {
      const res = await socialService.followUser(targetUserId);
      setFollowingIds((prev) => {
        const next = new Set(prev);
        if (res.isFollowing) next.add(targetUserId);
        else next.delete(targetUserId);
        return next;
      });
    } catch {
      toast('error', 'Could not update follow status.');
    }
  };

  const openEditModal = () => {
    if (!community) return;
    setEditDesc(community.description);
    setEditCategory(community.category || 'General');
    setEditTags((community.tags || []).join(', '));
    setEditRules((community.rules || []).join('\n'));
    setEditColor(community.accentColor || '#00D4FF');
    setIsEditOpen(true);
  };

  const handleSaveCommunityEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!community || !editDesc.trim() || savingEdit) return;
    try {
      setSavingEdit(true);
      const updated = await communityService.updateCommunity(community._id, {
        description: editDesc.trim(),
        category: editCategory,
        tags: editTags
          .split(',')
          .map((t) => t.trim().replace(/^#/, ''))
          .filter(Boolean)
          .slice(0, 5),
        rules: editRules
          .split('\n')
          .map((r) => r.trim())
          .filter(Boolean)
          .slice(0, 8),
        accentColor: editColor,
      });
      setCommunity(updated);
      setIsEditOpen(false);
      toast('success', 'Community updated');
    } catch {
      toast('error', 'Failed to update community');
    } finally {
      setSavingEdit(false);
    }
  };

  if (loading) {
    return <div className="min-h-[60vh]" />;
  }

  if (!community) {
    return (
      <PageWrapper>
        <div className="py-12 text-center flex flex-col gap-4 max-w-md mx-auto">
          <h2 className="text-display text-text-primary font-sans font-semibold">
            Community Not Found
          </h2>
          <p className="text-body text-text-secondary font-sans">
            The community you are looking for does not exist or has been removed.
          </p>
          <Link to="/community/explore" className="text-accent font-sans font-medium hover:underline">
            ← Return to Communities
          </Link>
        </div>
      </PageWrapper>
    );
  }

  const membersList: Author[] = Array.isArray(community.members)
    ? (community.members.filter((m) => typeof m !== 'string') as Author[])
    : [];
  const memberCount = Array.isArray(community.members) ? community.members.length : 0;
  const joined = currentUser
    ? (community.members as any[]).some(
        (m) => (typeof m === 'string' ? m : m._id).toString() === currentUser._id.toString(),
      )
    : false;
  const isCreator =
    currentUser &&
    (typeof community.creator === 'string'
      ? community.creator === currentUser._id
      : community.creator?._id === currentUser._id);
  const accent = community.accentColor || '#00D4FF';

  const filteredMembers = membersList
    .filter((m) => !memberSearch.trim() || m.name.toLowerCase().includes(memberSearch.toLowerCase()))
    .sort((a, b) => (b.readinessIndex?.overall ?? 0) - (a.readinessIndex?.overall ?? 0));

  return (
    <PageWrapper className="max-w-[1160px] px-4 md:px-8 py-4">
      <div className="flex flex-col gap-5">
        {/* Breadcrumb */}
        <Link
          to="/community/explore"
          className="inline-flex items-center gap-1.5 text-caption text-text-secondary hover:text-text-primary font-sans transition-colors self-start"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          All Communities
        </Link>

        {/* Community Hero Card */}
        <div className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden">
          <div
            className="h-24 md:h-28 px-6 flex items-end justify-between pb-3"
            style={{
              background: `linear-gradient(135deg, ${accent}33, ${accent}08 60%, transparent)`,
              borderBottom: '1px solid var(--color-border-subtle)',
            }}
          >
            <div className="translate-y-7 flex items-end gap-3">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-title font-mono font-bold border-4 border-bg-surface shadow-md"
                style={{ backgroundColor: accent, color: '#0A0B0E' }}
              >
                {community.name.slice(0, 2).toUpperCase()}
              </div>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-bg-surface/90 border border-border-subtle text-text-secondary">
              {community.category || 'General'}
            </span>
          </div>

          <div className="p-6 pt-9 flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="flex flex-col gap-2 min-w-0">
              <h1 className="text-display text-text-primary font-sans font-bold leading-tight">
                {community.name}
              </h1>
              <p className="text-body text-text-secondary font-sans leading-relaxed max-w-2xl">
                {community.description}
              </p>
              <div className="flex flex-wrap items-center gap-3 text-caption text-text-muted font-mono pt-1">
                <span>{formatCompactCount(memberCount)} members</span>
                <span>·</span>
                <span>{formatCompactCount(community.postsCount ?? posts.length)} posts</span>
                {community.creator && (
                  <>
                    <span>·</span>
                    <span className="font-sans">
                      Created by{' '}
                      <span className="text-text-secondary font-semibold">
                        {(community.creator as Author).name}
                      </span>
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isCreator && (
                <button
                  type="button"
                  onClick={openEditModal}
                  className="px-4 py-2 rounded-full text-caption font-sans font-semibold border border-border-default text-text-secondary hover:text-text-primary hover:bg-bg-overlay transition-colors cursor-pointer"
                >
                  Edit Info
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleJoin}
                className={`px-6 py-2 rounded-full text-caption font-sans font-bold transition-colors cursor-pointer border ${
                  joined
                    ? 'bg-accent-dim border-accent-border text-accent hover:bg-accent/20'
                    : 'bg-accent border-accent text-text-inverse hover:opacity-90'
                }`}
              >
                {joined ? '✓ Joined' : 'Join Community'}
              </button>
            </div>
          </div>

          {/* Community Tabs */}
          <div className="flex items-center justify-between gap-4 border-t border-border-subtle px-4 bg-bg-base/40 flex-wrap">
            <div className="flex items-center">
              {([
                { id: 'discussion', label: 'Discussion' },
                { id: 'media', label: 'Media & Code' },
                { id: 'members', label: `Members (${memberCount})` },
              ] as { id: CommunityTab; label: string }[]).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-3 text-caption font-sans font-semibold transition-colors cursor-pointer relative ${
                    activeTab === tab.id
                      ? 'text-text-primary'
                      : 'text-text-muted hover:text-text-secondary'
                  }`}
                >
                  {tab.label}
                  {activeTab === tab.id && (
                    <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-accent rounded-full" />
                  )}
                </button>
              ))}
            </div>

            {activeTab !== 'members' && (
              <div className="flex items-center gap-2 py-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setAppliedSearch(searchInput.trim());
                  }}
                  className="relative"
                >
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search posts..."
                    className="bg-bg-surface border border-border-subtle rounded-full pl-8 pr-6 py-1 text-[11px] text-text-primary focus:outline-none focus:border-accent font-sans w-44"
                  />
                  <svg
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted"
                    width="12"
                    height="12"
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
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary text-[10px] cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </form>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'latest' | 'top')}
                  className="bg-bg-surface border border-border-subtle rounded-full px-3 py-1 text-[11px] text-text-primary font-sans focus:outline-none focus:border-accent cursor-pointer"
                >
                  <option value="latest">Latest</option>
                  <option value="top">Top</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Main 2-Column Body */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
          {/* Left Column */}
          <div className="flex flex-col gap-4 min-w-0">
            {activeTab === 'members' ? (
              <div className="bg-bg-surface border border-border-subtle rounded-xl p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <h3 className="text-heading text-text-primary font-sans font-semibold">
                    Community Members
                  </h3>
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Filter members..."
                    className="bg-bg-elevated border border-border-subtle rounded-full px-3.5 py-1.5 text-caption text-text-primary focus:outline-none focus:border-accent font-sans w-56"
                  />
                </div>

                {filteredMembers.length === 0 ? (
                  <p className="text-caption text-text-muted text-center py-8">
                    No matching members found.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {filteredMembers.map((member) => (
                      <button
                        key={member._id}
                        type="button"
                        onClick={() => setProfileUserId(member._id)}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-bg-elevated/50 border border-border-subtle hover:border-accent/50 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={member.name} imageUrl={member.avatarUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="text-caption text-text-primary font-sans font-semibold truncate">
                              {member.name}
                            </p>
                            <p className="text-[10px] text-text-muted font-mono truncate">
                              {toHandle(member.name, (member as any).prepId)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[11px] font-mono font-semibold text-accent">
                            {member.readinessIndex?.overall ?? 0}
                          </span>
                          {member.streak !== undefined && member.streak > 0 && (
                            <p className="text-[10px] font-mono text-warning">{member.streak}d</p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                {joined ? (
                  <PostComposer
                    currentUser={currentUser}
                    communityId={community._id}
                    defaultCategory={community.category}
                    showTopicSelector={false}
                    placeholder={`Share a solution, question, or code snippet in ${community.name}...`}
                    onPostCreated={(newPost) => {
                      setPosts((prev) => [newPost, ...prev]);
                      setCommunity((prev) =>
                        prev ? { ...prev, postsCount: (prev.postsCount || 0) + 1 } : prev,
                      );
                    }}
                  />
                ) : (
                  <div className="bg-bg-surface border border-border-subtle rounded-xl p-4 flex items-center justify-between gap-4">
                    <p className="text-caption text-text-secondary font-sans">
                      Join <span className="text-text-primary font-semibold">{community.name}</span> to post, share code snippets, and vote in polls.
                    </p>
                    <button
                      type="button"
                      onClick={handleToggleJoin}
                      className="px-4 py-1.5 rounded-full bg-accent text-text-inverse text-caption font-sans font-bold shrink-0 cursor-pointer hover:opacity-90"
                    >
                      Join
                    </button>
                  </div>
                )}

                {loadingPosts ? (
                  <div className="min-h-[220px]" />
                ) : posts.length === 0 ? (
                  <div className="bg-bg-surface border border-border-subtle rounded-xl p-12 text-center flex flex-col gap-2">
                    <p className="text-heading text-text-primary font-sans font-semibold">
                      {activeTab === 'media'
                        ? 'No media or code snippets yet'
                        : appliedSearch
                          ? `No posts matching "${appliedSearch}"`
                          : 'No posts in this community yet'}
                    </p>
                    <p className="text-caption text-text-secondary font-sans">
                      {joined
                        ? 'Start the conversation with a question, snippet, or poll!'
                        : 'Join this community to post the first discussion.'}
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
                        canPinOverride={Boolean(isCreator)}
                        onHashtagClick={(tag) => {
                          setSearchInput(`#${tag}`);
                          setAppliedSearch(tag);
                        }}
                        onAuthorClick={(uid) => setProfileUserId(uid)}
                        onFollowToggle={handleToggleFollow}
                        onQuotePost={(p) => setQuoteTarget(p)}
                        onPostUpdated={(updated) =>
                          setPosts((prev) =>
                            prev.map((item) => (item._id === updated._id ? updated : item)),
                          )
                        }
                        onPostDeleted={(deletedId) => {
                          setPosts((prev) => prev.filter((item) => item._id !== deletedId));
                          setCommunity((prev) =>
                            prev
                              ? { ...prev, postsCount: Math.max(0, (prev.postsCount || 1) - 1) }
                              : prev,
                          );
                        }}
                        onMediaPreview={(url) => setLightboxUrl(url)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right Community Info Sidebar */}
          <aside className="flex flex-col gap-4 lg:sticky lg:top-20">
            {/* About & Tags */}
            <div className="ps-card rounded-xl p-4 flex flex-col gap-3">
              <h3 className="text-heading text-text-primary font-sans font-semibold">About</h3>
              <p className="text-caption text-text-secondary font-sans leading-relaxed">
                {community.description}
              </p>
              {community.tags && community.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {community.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] px-2.5 py-0.5 rounded-full bg-bg-elevated border border-border-subtle text-text-secondary font-mono"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
              <div className="text-[11px] text-text-muted font-mono border-t border-border-subtle pt-3">
                Created {new Date(community.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
              </div>
            </div>

            {/* Rules */}
            <div className="ps-card rounded-xl p-4 flex flex-col gap-2.5">
              <h3 className="text-heading text-text-primary font-sans font-semibold">
                Study Guidelines
              </h3>
              {community.rules && community.rules.length > 0 ? (
                <ol className="flex flex-col gap-2 text-caption text-text-secondary font-sans list-decimal pl-4">
                  {community.rules.map((rule, idx) => (
                    <li key={idx} className="leading-snug">
                      {rule}
                    </li>
                  ))}
                </ol>
              ) : (
                <ul className="flex flex-col gap-1.5 text-caption text-text-secondary font-sans list-disc pl-4">
                  <li>Share your thought process or attempt alongside questions.</li>
                  <li>Use code snippets for readability when reviewing solutions.</li>
                  <li>Keep feedback constructive and peer-focused.</li>
                </ul>
              )}
            </div>

            {/* Top Members Preview */}
            {membersList.length > 0 && (
              <div className="ps-card rounded-xl p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-heading text-text-primary font-sans font-semibold">
                    Top Peers
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('members')}
                    className="text-[11px] text-accent hover:underline font-sans font-medium cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                <div className="flex flex-col gap-2.5">
                  {filteredMembers.slice(0, 5).map((member) => (
                    <button
                      key={member._id}
                      type="button"
                      onClick={() => setProfileUserId(member._id)}
                      className="flex items-center justify-between gap-2 hover:bg-bg-overlay/40 -mx-2 px-2 py-1.5 rounded-lg transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={member.name} imageUrl={member.avatarUrl} size="sm" />
                        <span className="text-caption text-text-primary font-sans font-medium truncate">
                          {member.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-accent font-semibold shrink-0">
                        {member.readinessIndex?.overall ?? 0}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* Edit Community Modal (Creator) */}
      {isEditOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => !savingEdit && setIsEditOpen(false)}
        >
          <div
            className="bg-bg-surface border border-border-default rounded-2xl max-w-lg w-full p-6 flex flex-col gap-4 shadow-2xl max-h-[90vh] overflow-y-auto animate-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h3 className="text-heading text-text-primary font-sans font-semibold">
                Edit Community Info
              </h3>
              <button
                type="button"
                onClick={() => !savingEdit && setIsEditOpen(false)}
                className="text-text-muted hover:text-text-primary cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveCommunityEdit} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-caption text-text-secondary font-sans font-medium">
                    Category
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                  >
                    {COMMUNITY_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-caption text-text-secondary font-sans font-medium">
                    Accent Color
                  </label>
                  <div className="flex items-center gap-2 h-[34px]">
                    {COMMUNITY_ACCENT_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setEditColor(color)}
                        className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                          editColor === color ? 'scale-125 ring-2 ring-text-primary' : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Description *
                </label>
                <textarea
                  required
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  maxLength={500}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-24 resize-none font-sans"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-mono"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Rules (one per line)
                </label>
                <textarea
                  value={editRules}
                  onChange={(e) => setEditRules(e.target.value)}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-24 resize-none font-sans"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="px-4 py-2 border border-border-subtle hover:bg-bg-overlay text-text-secondary rounded-full text-caption font-sans font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!editDesc.trim() || savingEdit}
                  className="px-5 py-2 bg-accent disabled:opacity-40 text-text-inverse rounded-full text-caption font-sans font-semibold cursor-pointer"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quote Post Modal (to Community) */}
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
              <h3 className="text-heading text-text-primary font-sans font-semibold">
                Quote in {community.name}
              </h3>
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
              communityId={community._id}
              defaultCategory={community.category}
              showTopicSelector={false}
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

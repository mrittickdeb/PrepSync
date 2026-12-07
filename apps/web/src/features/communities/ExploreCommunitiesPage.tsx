import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import PageWrapper from '@/components/layout/PageWrapper';
import { useToast } from '@/components/ui/Toast';
import { queryClient } from '@/lib/queryClient';
import {
  COMMUNITY_ACCENT_COLORS,
  COMMUNITY_CATEGORIES,
  CommunityInfo,
  communityService,
} from '@/services/community.service';
import { formatCompactCount, formatRelativeTime } from '@/features/feed/feedUtils';
import { useAuthStore } from '@/stores/authStore';

export default function ExploreCommunitiesPage() {
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const initialCache = queryClient.getQueryData<CommunityInfo[]>([
    'explore-communities',
    '',
    'All',
    'all',
    'active',
  ]);
  const [communities, setCommunities] = useState<CommunityInfo[]>(initialCache || []);
  const [loading, setLoading] = useState(!initialCache);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [filterTab, setFilterTab] = useState<'all' | 'joined'>('all');
  const [sortBy, setSortBy] = useState<'active' | 'members' | 'newest'>('active');

  // Create modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createCategory, setCreateCategory] = useState<string>('DSA');
  const [createTags, setCreateTags] = useState('');
  const [createRules, setCreateRules] = useState('');
  const [createColor, setCreateColor] = useState<string>(COMMUNITY_ACCENT_COLORS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState('');

  const fetchCommunities = useCallback(async () => {
    const cacheKey = ['explore-communities', appliedSearch, selectedCategory, filterTab, sortBy];
    const cached = queryClient.getQueryData<CommunityInfo[]>(cacheKey);
    if (cached) {
      setCommunities(cached);
      setLoading(false);
    } else if (communities.length === 0) {
      setLoading(true);
    }
    try {
      const data = await communityService.listCommunities({
        search: appliedSearch,
        category: selectedCategory,
        filter: filterTab,
        sort: sortBy,
      });
      queryClient.setQueryData(cacheKey, data);
      setCommunities(data);
    } catch (error) {
      console.error('Error fetching communities:', error);
      if (!cached) toast('error', 'Failed to load communities.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedSearch, selectedCategory, filterTab, sortBy]);

  useEffect(() => {
    fetchCommunities();
  }, [fetchCommunities]);

  const handleToggleJoin = async (communityId: string) => {
    try {
      const result = await communityService.toggleJoin(communityId);
      setCommunities((prev) =>
        prev
          .map((c) => (c._id === communityId ? { ...c, members: result.members } : c))
          .filter((c) => !(filterTab === 'joined' && !result.isJoined && c._id === communityId)),
      );
      toast('success', result.isJoined ? 'Joined community' : 'Left community');
    } catch {
      toast('error', 'Could not update membership.');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim() || !createDesc.trim() || submitting) return;

    try {
      setSubmitting(true);
      setCreateError('');
      const tags = createTags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 5);
      const rules = createRules
        .split('\n')
        .map((r) => r.trim())
        .filter(Boolean)
        .slice(0, 8);

      const newCommunity = await communityService.createCommunity({
        name: createName.trim(),
        description: createDesc.trim(),
        category: createCategory,
        tags,
        rules,
        accentColor: createColor,
      });

      setCommunities((prev) => [newCommunity, ...prev]);
      setCreateName('');
      setCreateDesc('');
      setCreateTags('');
      setCreateRules('');
      setCreateCategory('DSA');
      setIsCreateOpen(false);
      toast('success', `Created ${newCommunity.name}!`);
    } catch (error: any) {
      const message = error?.response?.data?.message || 'Failed to create community';
      setCreateError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const isMember = (community: CommunityInfo) => {
    if (!currentUser) return false;
    return (community.members as any[]).some(
      (m) => (typeof m === 'string' ? m : m._id).toString() === currentUser._id.toString(),
    );
  };

  return (
    <PageWrapper className="max-w-[1160px] px-4 md:px-8 py-5">
      <div className="flex flex-col gap-5">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-subtle pb-5">
          <div>
            <h1 className="text-display text-text-primary font-sans font-semibold mb-1">
              Peer Communities
            </h1>
            <p className="text-body text-text-secondary font-sans">
              Focused study hubs for DSA, System Design, Placements, and developer peer groups.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="px-5 py-2.5 bg-accent hover:opacity-90 text-text-inverse rounded-full text-caption font-sans font-bold transition-opacity cursor-pointer self-start md:self-auto shrink-0"
          >
            + Create Community
          </button>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Joined vs Discover Tabs */}
            <div className="inline-flex bg-bg-surface border border-border-subtle rounded-full p-1 self-start">
              {([
                { id: 'all', label: 'Discover' },
                { id: 'joined', label: 'My Communities' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-4 py-1.5 rounded-full text-caption font-sans font-semibold transition-colors cursor-pointer ${
                    filterTab === tab.id
                      ? 'bg-accent text-text-inverse'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search + Sort */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setAppliedSearch(searchInput.trim());
                }}
                className="relative flex-1 min-w-[220px]"
              >
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search communities or tags..."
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

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'active' | 'members' | 'newest')}
                className="bg-bg-surface border border-border-subtle rounded-full px-3.5 py-2 text-caption text-text-primary font-sans focus:outline-none focus:border-accent cursor-pointer"
              >
                <option value="active">Most Active</option>
                <option value="members">Most Members</option>
                <option value="newest">Newest</option>
              </select>
            </div>
          </div>

          {/* Category Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {COMMUNITY_CATEGORIES.map((cat) => (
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

        {/* Grid */}
        {loading ? (
          <div className="min-h-[260px]" />
        ) : communities.length === 0 ? (
          <div className="bg-bg-surface border border-border-subtle rounded-xl p-14 text-center flex flex-col items-center gap-2">
            <p className="text-heading text-text-primary font-sans font-semibold">
              {filterTab === 'joined' ? 'You have not joined any communities yet' : 'No communities found'}
            </p>
            <p className="text-caption text-text-secondary font-sans max-w-md">
              {filterTab === 'joined'
                ? 'Switch to Discover to join study groups or create your own community.'
                : 'Try clearing your filters or create a new community for your study group.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {communities.map((community) => {
              const joined = isMember(community);
              const memberCount = Array.isArray(community.members) ? community.members.length : 0;
              const accent = community.accentColor || '#00D4FF';

              return (
                <div
                  key={community._id}
                  className="ps-card ps-card-interactive rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    {/* Accent Banner Strip */}
                    <div
                      className="h-14 px-4 flex items-end justify-between pb-2 relative"
                      style={{
                        background: `linear-gradient(135deg, ${accent}28, transparent)`,
                        borderBottom: '1px solid var(--color-border-subtle)',
                      }}
                    >
                      <div className="flex items-center gap-2.5 translate-y-4">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-body font-mono font-bold border-2 border-bg-surface shadow-sm"
                          style={{ backgroundColor: accent, color: '#0A0B0E' }}
                        >
                          {community.name.slice(0, 2).toUpperCase()}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-bg-surface/90 border border-border-subtle text-text-secondary">
                        {community.category || 'General'}
                      </span>
                    </div>

                    {/* Content */}
                    <div className="p-4 pt-6 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/community/explore/${community._id}`}
                          className="text-heading text-text-primary font-sans font-semibold hover:text-accent transition-colors leading-snug"
                        >
                          {community.name}
                        </Link>
                      </div>

                      <p className="text-caption text-text-secondary font-sans leading-relaxed line-clamp-2 min-h-[34px]">
                        {community.description}
                      </p>

                      {community.tags && community.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {community.tags.slice(0, 4).map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] px-2 py-0.5 rounded-full bg-bg-elevated text-text-muted font-mono"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-3 text-[11px] font-mono text-text-muted pt-1">
                        <span>{formatCompactCount(memberCount)} members</span>
                        <span>·</span>
                        <span>{formatCompactCount(community.postsCount || 0)} posts</span>
                        {community.lastActivityAt && (
                          <>
                            <span>·</span>
                            <span>{formatRelativeTime(community.lastActivityAt)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="px-4 pb-4 pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleJoin(community._id)}
                      className={`flex-1 py-2 rounded-full text-caption font-sans font-semibold transition-colors cursor-pointer border ${
                        joined
                          ? 'bg-accent-dim border-accent-border text-accent hover:bg-accent/20'
                          : 'bg-bg-elevated hover:bg-bg-overlay border-border-subtle text-text-primary'
                      }`}
                    >
                      {joined ? '✓ Joined' : 'Join'}
                    </button>
                    <Link
                      to={`/community/explore/${community._id}`}
                      className="px-4 py-2 rounded-full text-caption font-sans font-semibold bg-bg-elevated hover:bg-bg-overlay border border-border-subtle text-text-secondary hover:text-text-primary transition-colors"
                    >
                      Open →
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Community Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => !submitting && setIsCreateOpen(false)}
        >
          <div
            className="bg-bg-surface border border-border-default rounded-2xl max-w-lg w-full p-6 flex flex-col gap-4 shadow-2xl max-h-[90vh] overflow-y-auto animate-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h3 className="text-heading text-text-primary font-sans font-semibold">
                Create Peer Community
              </h3>
              <button
                type="button"
                onClick={() => !submitting && setIsCreateOpen(false)}
                className="text-text-muted hover:text-text-primary cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Community Name *
                </label>
                <input
                  type="text"
                  required
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. System Design Wizards"
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                  disabled={submitting}
                  maxLength={60}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-caption text-text-secondary font-sans font-medium">
                    Category
                  </label>
                  <select
                    value={createCategory}
                    onChange={(e) => setCreateCategory(e.target.value)}
                    disabled={submitting}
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
                        onClick={() => setCreateColor(color)}
                        className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                          createColor === color ? 'scale-125 ring-2 ring-text-primary' : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: color }}
                        aria-label={`Select color ${color}`}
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
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                  placeholder="What do members discuss, solve, or share here?"
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-24 resize-none font-sans"
                  disabled={submitting}
                  maxLength={500}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Tags (comma-separated, up to 5)
                </label>
                <input
                  type="text"
                  value={createTags}
                  onChange={(e) => setCreateTags(e.target.value)}
                  placeholder="e.g. graphs, dynamic-programming, leetcode"
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-mono"
                  disabled={submitting}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Community Rules (optional, one per line)
                </label>
                <textarea
                  value={createRules}
                  onChange={(e) => setCreateRules(e.target.value)}
                  placeholder={"Share your approach before asking for hints\nKeep discussions constructive"}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-20 resize-none font-sans"
                  disabled={submitting}
                />
              </div>

              {createError && (
                <p className="text-[11px] text-danger font-sans font-medium">{createError}</p>
              )}

              <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  disabled={submitting}
                  className="px-4 py-2 border border-border-subtle hover:bg-bg-overlay text-text-secondary rounded-full text-caption font-sans font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!createName.trim() || !createDesc.trim() || submitting}
                  className="px-5 py-2 bg-accent disabled:opacity-40 text-text-inverse rounded-full text-caption font-sans font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {submitting ? 'Creating...' : 'Create Community'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PageWrapper>
  );
}

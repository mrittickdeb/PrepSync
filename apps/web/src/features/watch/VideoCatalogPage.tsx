import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import PageWrapper from '@/components/layout/PageWrapper';
import Avatar from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import { queryClient } from '@/lib/queryClient';
import {
  VideoFeedTab,
  VideoInfo,
  VideoSortOption,
  videoService,
} from '@/services/video.service';
import { uploadToCloudinary, validateFile } from '@/services/upload.service';
import { formatCompactCount, formatRelativeTime } from '@/features/feed/feedUtils';
import PeerProfileModal from '@/features/feed/PeerProfileModal';
import { useAuthStore } from '@/stores/authStore';
import { VIDEO_CATEGORIES, deriveVideoThumbnail, parseChaptersText } from './videoUtils';

const FEED_TABS: { id: VideoFeedTab; label: string }[] = [
  { id: 'all', label: 'Explore' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'saved', label: 'Watch Later' },
  { id: 'mine', label: 'My Uploads' },
];

export default function VideoCatalogPage() {
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const initialCache = queryClient.getQueryData<VideoInfo[]>(['watch-videos', '', 'All', 'latest', 'all']);
  const [videos, setVideos] = useState<VideoInfo[]>(initialCache || []);
  const [loading, setLoading] = useState(!initialCache);
  const [activeTab, setActiveTab] = useState<VideoFeedTab>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<VideoSortOption>('latest');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  // Upload modal
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDesc, setUploadDesc] = useState('');
  const [uploadCategory, setUploadCategory] = useState<string>('DSA');
  const [uploadTags, setUploadTags] = useState<string[]>([]);
  const [uploadChapters, setUploadChapters] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [submittingVideo, setSubmittingVideo] = useState(false);

  const fetchVideos = useCallback(async () => {
    const cacheKey = ['watch-videos', appliedSearch, selectedCategory, sortBy, activeTab];
    const cached = queryClient.getQueryData<VideoInfo[]>(cacheKey);
    if (cached) {
      setVideos(cached);
      setLoading(false);
    } else if (videos.length === 0) {
      setLoading(true);
    }
    try {
      const data = await videoService.listVideos(
        appliedSearch,
        undefined,
        selectedCategory,
        sortBy,
        activeTab,
      );
      queryClient.setQueryData(cacheKey, data);
      setVideos(data);
    } catch (error) {
      console.error('Error fetching videos:', error);
      if (!cached) toast('error', 'Failed to load videos.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedSearch, selectedCategory, sortBy, activeTab]);

  useEffect(() => {
    fetchVideos();
  }, [fetchVideos]);

  const handleTagToggle = (tag: string) => {
    setUploadTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleQuickSave = async (e: React.MouseEvent, videoId: string) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const res = await videoService.toggleSaveVideo(videoId);
      setVideos((prev) =>
        prev
          .map((v) => (v._id === videoId ? { ...v, savedBy: res.savedBy } : v))
          .filter((v) => !(activeTab === 'saved' && !res.isSaved && v._id === videoId)),
      );
      toast('success', res.isSaved ? 'Added to Watch Later' : 'Removed from Watch Later');
    } catch {
      toast('error', 'Could not update Watch Later.');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTitle.trim() || !uploadFile || submittingVideo) return;

    try {
      setSubmittingVideo(true);
      setUploadProgress(0);

      const uploadResult = await uploadToCloudinary(uploadFile, (progress) => {
        setUploadProgress(progress);
      });

      let thumbUrl = '';
      if (thumbFile) {
        const thumbRes = await uploadToCloudinary(thumbFile);
        thumbUrl = thumbRes.url;
      } else {
        thumbUrl = deriveVideoThumbnail(uploadResult.url);
      }

      let durationStr = '00:00';
      if (uploadResult.duration) {
        const mins = Math.floor(uploadResult.duration / 60);
        const secs = Math.floor(uploadResult.duration % 60);
        durationStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      }

      const chapters = parseChaptersText(uploadChapters);
      const newVideo = await videoService.createVideo({
        title: uploadTitle.trim(),
        description: uploadDesc.trim(),
        url: uploadResult.url,
        thumbnailUrl: thumbUrl,
        duration: durationStr,
        tags: uploadTags,
        category: uploadCategory,
        chapters,
      });

      setVideos((prev) => [newVideo, ...prev]);
      setUploadTitle('');
      setUploadDesc('');
      setUploadTags([]);
      setUploadChapters('');
      setUploadFile(null);
      setThumbFile(null);
      setUploadProgress(null);
      setIsUploadOpen(false);
      toast('success', 'Video published!');
    } catch (error) {
      console.error('Error uploading video:', error);
      toast('error', 'Failed to upload video. Please check Cloudinary settings.');
    } finally {
      setSubmittingVideo(false);
    }
  };

  return (
    <PageWrapper className="max-w-[1280px] px-4 md:px-8 py-5">
      <div className="flex flex-col gap-5">
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-subtle pb-5">
          <div>
            <h1 className="text-display text-text-primary font-sans font-semibold mb-1">
              PrepSync Watch
            </h1>
            <p className="text-body text-text-secondary font-sans">
              Walkthroughs, system design breakdowns, and peer mock interview recordings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsUploadOpen(true)}
            className="px-5 py-2.5 bg-accent hover:opacity-90 text-text-inverse rounded-full text-caption font-sans font-bold transition-opacity cursor-pointer self-start md:self-auto flex items-center gap-2 shrink-0"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            Upload Video
          </button>
        </div>

        {/* Navigation + Search + Sort */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* YouTube-style Feed Tabs */}
            <div className="inline-flex bg-bg-surface border border-border-subtle rounded-full p-1 self-start overflow-x-auto max-w-full">
              {FEED_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-1.5 rounded-full text-caption font-sans font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === tab.id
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
                className="relative flex-1 min-w-[230px]"
              >
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search videos, topics, creators..."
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
                onChange={(e) => setSortBy(e.target.value as VideoSortOption)}
                className="bg-bg-surface border border-border-subtle rounded-full px-3.5 py-2 text-caption text-text-primary font-sans focus:outline-none focus:border-accent cursor-pointer"
              >
                <option value="latest">Latest</option>
                <option value="trending">Trending</option>
                <option value="popular">Most Viewed</option>
              </select>
            </div>
          </div>

          {/* Category Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {VIDEO_CATEGORIES.map((cat) => (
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

        {/* Video Grid */}
        {loading ? (
          <div className="min-h-[260px]" />
        ) : videos.length === 0 ? (
          <div className="bg-bg-surface border border-border-subtle rounded-xl p-14 text-center flex flex-col items-center gap-2">
            <p className="text-heading text-text-primary font-sans font-semibold">
              {activeTab === 'subscriptions'
                ? 'No videos from subscriptions yet'
                : activeTab === 'saved'
                  ? 'Your Watch Later list is empty'
                  : 'No videos found'}
            </p>
            <p className="text-caption text-text-secondary font-sans max-w-md">
              {activeTab === 'subscriptions'
                ? 'Subscribe to developers on Watch or follow peers in the feed to see their uploads here.'
                : activeTab === 'saved'
                  ? 'Click the bookmark icon on any video to save it for later.'
                  : 'Try adjusting your filters or upload the first walkthrough!'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-7">
            {videos.map((video) => {
              const thumb = deriveVideoThumbnail(video.url, video.thumbnailUrl);
              const isSaved = currentUser?._id
                ? (video.savedBy || []).includes(currentUser._id)
                : false;

              return (
                <Link
                  key={video._id}
                  to={`/community/watch/${video._id}`}
                  className="flex flex-col gap-3 group"
                >
                  {/* 16:9 Thumbnail */}
                  <div className="aspect-video bg-bg-elevated border border-border-subtle rounded-xl relative overflow-hidden group-hover:border-accent/60 transition-all shadow-sm group-hover:shadow-lg">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={video.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <video
                        src={video.url}
                        preload="metadata"
                        muted
                        className="w-full h-full object-cover opacity-85"
                      />
                    )}

                    {/* Subtle gradient overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 pointer-events-none" />

                    {/* Top-left Category */}
                    {video.category && video.category !== 'General' && (
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 backdrop-blur-sm text-[10px] font-mono font-semibold text-white">
                        {video.category}
                      </span>
                    )}

                    {/* Top-right Watch Later Button */}
                    <button
                      type="button"
                      onClick={(e) => handleQuickSave(e, video._id)}
                      className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-sm transition-all cursor-pointer ${
                        isSaved
                          ? 'bg-accent text-text-inverse opacity-100'
                          : 'bg-black/70 text-white opacity-0 group-hover:opacity-100 hover:bg-black/90'
                      }`}
                      title={isSaved ? 'Saved in Watch Later' : 'Save to Watch Later'}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill={isSaved ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                      </svg>
                    </button>

                    {/* Center Play Pill on Hover */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-12 h-12 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 group-hover:scale-105 group-hover:bg-accent group-hover:text-text-inverse transition-all duration-200">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                      </div>
                    </div>

                    {/* Bottom-right Duration */}
                    <span className="absolute bottom-2 right-2 bg-black/85 px-1.5 py-0.5 rounded text-[11px] font-mono text-white font-medium">
                      {video.duration || '00:00'}
                    </span>
                  </div>

                  {/* Metadata */}
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setProfileUserId(video.author._id);
                      }}
                      className="shrink-0 mt-0.5 cursor-pointer"
                    >
                      <Avatar name={video.author.name} imageUrl={video.author.avatarUrl} size="sm" />
                    </button>
                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <h4 className="text-body text-text-primary font-sans font-semibold line-clamp-2 leading-snug group-hover:text-accent transition-colors">
                        {video.title}
                      </h4>
                      <div className="flex items-center gap-1.5 text-caption text-text-secondary font-sans">
                        <span className="truncate hover:text-text-primary">{video.author.name}</span>
                        {video.author.readinessIndex?.overall !== undefined && (
                          <span className="text-[9px] bg-accent-dim text-accent px-1.5 py-0.2 rounded-full font-mono font-semibold shrink-0">
                            {video.author.readinessIndex.overall}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-text-muted font-mono">
                        {formatCompactCount(video.views)} views · {formatRelativeTime(video.createdAt)}
                      </p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Upload Video Modal */}
      {isUploadOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => !submittingVideo && setIsUploadOpen(false)}
        >
          <div
            className="bg-bg-surface border border-border-default rounded-2xl max-w-lg w-full p-6 flex flex-col gap-4 shadow-2xl max-h-[90vh] overflow-y-auto animate-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h3 className="text-heading text-text-primary font-sans font-semibold">
                Publish Video
              </h3>
              <button
                type="button"
                onClick={() => !submittingVideo && setIsUploadOpen(false)}
                className="text-text-muted hover:text-text-primary cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. Consistent Hashing Deep Dive (Code + Tradeoffs)"
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                  disabled={submittingVideo}
                  maxLength={100}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-caption text-text-secondary font-sans font-medium">
                    Category
                  </label>
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value)}
                    disabled={submittingVideo}
                    className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                  >
                    {VIDEO_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-caption text-text-secondary font-sans font-medium">
                    Thumbnail (optional)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
                    disabled={submittingVideo}
                    className="text-[11px] text-text-secondary font-sans pt-1"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Description
                </label>
                <textarea
                  value={uploadDesc}
                  onChange={(e) => setUploadDesc(e.target.value)}
                  placeholder="Explain the problem, complexity, or link resources. Timestamps like 02:15 become clickable!"
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-20 resize-none font-sans"
                  disabled={submittingVideo}
                  maxLength={2000}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Chapters (optional, one per line: `MM:SS Label`)
                </label>
                <textarea
                  value={uploadChapters}
                  onChange={(e) => setUploadChapters(e.target.value)}
                  placeholder={"00:00 Problem Statement\n02:30 Brute Force\n06:15 Optimal Solution"}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-20 resize-none font-mono"
                  disabled={submittingVideo}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Tags
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {VIDEO_CATEGORIES.filter((tag) => tag !== 'All').map((tag) => {
                    const isSelected = uploadTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleTagToggle(tag)}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-sans font-semibold border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-accent-dim border-accent-border text-accent'
                            : 'bg-bg-elevated hover:bg-bg-overlay border-border-subtle text-text-secondary'
                        }`}
                        disabled={submittingVideo}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">
                  Video File * (max 50 MB)
                </label>
                <input
                  type="file"
                  required
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={(e) => {
                    const files = e.target.files;
                    if (files && files.length > 0) {
                      const file = files[0];
                      const validationError = validateFile(file);
                      if (validationError) {
                        toast('error', validationError);
                        e.target.value = '';
                        setUploadFile(null);
                        return;
                      }
                      setUploadFile(file);
                    }
                  }}
                  className="text-caption text-text-secondary font-sans"
                  disabled={submittingVideo}
                />
              </div>

              {uploadProgress !== null && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[10px] text-text-muted font-mono font-medium">
                    <span>Uploading video...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-bg-elevated rounded-full overflow-hidden">
                    <div
                      className="h-full bg-accent transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setIsUploadOpen(false)}
                  disabled={submittingVideo}
                  className="px-4 py-2 border border-border-subtle hover:bg-bg-overlay text-text-secondary rounded-full text-caption font-sans font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!uploadTitle.trim() || !uploadFile || submittingVideo}
                  className="px-5 py-2 bg-accent disabled:opacity-40 text-text-inverse rounded-full text-caption font-sans font-semibold cursor-pointer"
                >
                  {submittingVideo ? 'Publishing...' : 'Publish Video'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Channel / Peer Profile Modal */}
      <PeerProfileModal
        userId={profileUserId}
        currentUserId={currentUser?._id}
        onClose={() => setProfileUserId(null)}
        onFollowToggled={() => {
          if (activeTab === 'subscriptions') fetchVideos();
        }}
      />
    </PageWrapper>
  );
}

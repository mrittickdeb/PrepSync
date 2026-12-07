import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageWrapper from '@/components/layout/PageWrapper';
import Spinner from '@/components/ui/Spinner';
import Avatar from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import { queryClient } from '@/lib/queryClient';
import { videoService, VideoInfo, CommentInfo } from '@/services/video.service';
import { socialService } from '@/services/social.service';
import { useAuthStore } from '@/stores/authStore';
import PeerProfileModal from '@/features/feed/PeerProfileModal';
import { formatCompactCount, formatRelativeTime } from '@/features/feed/feedUtils';
import {
  VIDEO_CATEGORIES,
  chaptersToText,
  deriveVideoThumbnail,
  formatTimestamp,
  parseChaptersText,
  parseTimestampToSeconds,
} from './videoUtils';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

export default function VideoDetailPage() {
  const { videoId } = useParams<{ videoId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const videoRef = useRef<HTMLVideoElement>(null);

  const cachedVideoBundle = videoId
    ? queryClient.getQueryData<{ video: VideoInfo; comments: CommentInfo[]; recommended: VideoInfo[] }>([
        'video-detail',
        videoId,
      ])
    : undefined;

  const [video, setVideo] = useState<VideoInfo | null>(cachedVideoBundle?.video || null);
  const [comments, setComments] = useState<CommentInfo[]>(cachedVideoBundle?.comments || []);
  const [recommended, setRecommended] = useState<VideoInfo[]>(cachedVideoBundle?.recommended || []);
  const [loading, setLoading] = useState(!cachedVideoBundle);
  const [loadingComments, setLoadingComments] = useState(!cachedVideoBundle);

  const [theaterMode, setTheaterMode] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [showFullDesc, setShowFullDesc] = useState(false);

  const [subscriberCount, setSubscriberCount] = useState(0);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  // Comments
  const [commentSort, setCommentSort] = useState<'top' | 'newest'>('top');
  const [commentInput, setCommentInput] = useState('');
  const [replyingTo, setReplyingTo] = useState<CommentInfo | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);

  // Author edit/delete
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCategory, setEditCategory] = useState('General');
  const [editChapters, setEditChapters] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (videoId) {
      fetchAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  const fetchAll = async () => {
    if (!videoId) return;
    const cacheKey = ['video-detail', videoId];
    const cached = queryClient.getQueryData<{
      video: VideoInfo;
      comments: CommentInfo[];
      recommended: VideoInfo[];
    }>(cacheKey);
    if (cached) {
      setVideo(cached.video);
      setComments(cached.comments);
      setRecommended(cached.recommended);
      setLoading(false);
      setLoadingComments(false);
    } else {
      setLoading(true);
      setLoadingComments(true);
    }
    try {
      const [videoData, commentsData, recommendedData] = await Promise.all([
        videoService.getVideo(videoId),
        videoService.getVideoComments(videoId),
        videoService.getRecommendedVideos(videoId),
      ]);

      queryClient.setQueryData(cacheKey, {
        video: videoData,
        comments: commentsData,
        recommended: recommendedData,
      });
      setVideo(videoData);
      setComments(commentsData);
      setRecommended(recommendedData);

      if (videoData.author.followers) {
        setSubscriberCount(videoData.author.followers.length);
        setIsSubscribed(videoData.author.followers.includes(currentUser?._id || ''));
      }
    } catch (error) {
      console.error('Error fetching video:', error);
      if (!cached) toast('error', 'Failed to load video.');
    } finally {
      setLoading(false);
      setLoadingComments(false);
    }
  };

  // Seek to ?t= query param or resume saved playback position
  const handleLoadedMetadata = () => {
    if (!videoRef.current || !video) return;
    const tParam = searchParams.get('t');
    if (tParam) {
      const secs = Number(tParam);
      if (!Number.isNaN(secs) && secs > 0) {
        videoRef.current.currentTime = secs;
      }
    } else {
      const saved = localStorage.getItem(`prepsync_watch_pos_${video._id}`);
      const savedSecs = saved ? Number(saved) : 0;
      if (!Number.isNaN(savedSecs) && savedSecs > 5 && savedSecs < (videoRef.current.duration || Infinity) - 5) {
        videoRef.current.currentTime = savedSecs;
      }
    }
    videoRef.current.playbackRate = playbackRate;
  };

  const seekTo = (seconds: number) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, seconds);
    videoRef.current.play().catch(() => {});
  };

  const handleSpeedChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const handleLike = async () => {
    if (!video) return;
    try {
      const result = await videoService.likeVideo(video._id);
      setVideo({ ...video, likes: result.likes, dislikes: result.dislikes });
    } catch {
      toast('error', 'Could not update like.');
    }
  };

  const handleDislike = async () => {
    if (!video) return;
    try {
      const result = await videoService.dislikeVideo(video._id);
      setVideo({ ...video, likes: result.likes, dislikes: result.dislikes });
    } catch {
      toast('error', 'Could not update reaction.');
    }
  };

  const handleSaveVideo = async () => {
    if (!video) return;
    try {
      const res = await videoService.toggleSaveVideo(video._id);
      setVideo({ ...video, savedBy: res.savedBy });
      toast('success', res.isSaved ? 'Saved to Watch Later' : 'Removed from Watch Later');
    } catch {
      toast('error', 'Could not update Watch Later.');
    }
  };

  const handleSubscribe = async () => {
    if (!video) return;
    try {
      const result = await videoService.subscribeToChannel(video.author._id);
      setIsSubscribed(result.isSubscribed);
      setSubscriberCount(result.subscriberCount);
      toast('success', result.isSubscribed ? `Subscribed to ${video.author.name}` : 'Unsubscribed');
    } catch {
      toast('error', 'Could not update subscription.');
    }
  };

  const handleShare = async (withTimestamp = false) => {
    const baseUrl = `${window.location.origin}/community/watch/${video?._id}`;
    const url = withTimestamp && currentTime > 1 ? `${baseUrl}?t=${Math.floor(currentTime)}` : baseUrl;
    try {
      await navigator.clipboard.writeText(url);
      toast('success', withTimestamp ? 'Timestamp link copied!' : 'Video link copied!');
    } catch {
      toast('warning', 'Copy failed.');
    }
  };

  const handleDeleteVideo = async () => {
    if (!video) return;
    try {
      await videoService.deleteVideo(video._id);
      toast('success', 'Video deleted');
      navigate('/community/watch');
    } catch {
      toast('error', 'Failed to delete video.');
    }
  };

  const openEditModal = () => {
    if (!video) return;
    setEditTitle(video.title);
    setEditDesc(video.description || '');
    setEditCategory(video.category || 'General');
    setEditChapters(chaptersToText(video.chapters));
    setIsEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!video || !editTitle.trim() || savingEdit) return;
    try {
      setSavingEdit(true);
      const updated = await videoService.updateVideo(video._id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        category: editCategory,
        chapters: parseChaptersText(editChapters),
      });
      setVideo(updated);
      setIsEditOpen(false);
      toast('success', 'Video updated');
    } catch {
      toast('error', 'Failed to update video');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!video || !commentInput.trim() || submittingComment) return;

    try {
      setSubmittingComment(true);
      const newComment = await videoService.addVideoComment(
        video._id,
        commentInput.trim(),
        replyingTo?._id,
      );
      setComments((prev) => [newComment, ...prev]);
      setCommentInput('');
      setReplyingTo(null);
      setVideo({ ...video, commentsCount: video.commentsCount + 1 });
    } catch {
      toast('error', 'Failed to post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleLikeComment = async (commentId: string) => {
    try {
      const res = await socialService.likeComment(commentId);
      setComments((prev) =>
        prev.map((c) => (c._id === commentId ? { ...c, likes: res.likes } : c)),
      );
    } catch {
      toast('error', 'Could not like comment.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const res = await socialService.deleteComment(commentId);
      setComments((prev) =>
        prev.filter((c) => c._id !== commentId && c.parentComment !== commentId),
      );
      if (video) {
        setVideo({
          ...video,
          commentsCount: Math.max(0, video.commentsCount - (res.deletedCount || 1)),
        });
      }
    } catch {
      toast('error', 'Failed to delete comment.');
    }
  };

  const renderTextWithTimestamps = (text: string) => {
    const parts = text.split(/(\b\d{1,2}:\d{2}(?::\d{2})?\b)/g);
    return parts.map((part, i) => {
      if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(part)) {
        const secs = parseTimestampToSeconds(part);
        if (secs !== null) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => seekTo(secs)}
              className="text-accent hover:underline font-mono font-semibold cursor-pointer"
            >
              {part}
            </button>
          );
        }
      }
      return <span key={i}>{part}</span>;
    });
  };

  if (loading) {
    return <div className="min-h-[60vh]" />;
  }

  if (!video) {
    return (
      <PageWrapper>
        <div className="py-12 text-center flex flex-col gap-4 max-w-md mx-auto">
          <h2 className="text-display text-text-primary font-sans font-semibold">Video Not Found</h2>
          <Link to="/community/watch" className="text-accent font-sans font-medium hover:underline">
            ← Back to Watch
          </Link>
        </div>
      </PageWrapper>
    );
  }

  const hasLiked = video.likes.includes(currentUser?._id || '');
  const hasDisliked = (video.dislikes || []).includes(currentUser?._id || '');
  const hasSaved = (video.savedBy || []).includes(currentUser?._id || '');
  const totalReactions = video.likes.length + (video.dislikes || []).length;
  const likePercent = totalReactions > 0 ? Math.round((video.likes.length / totalReactions) * 100) : 100;
  const isOwnVideo = video.author._id === currentUser?._id;
  const posterUrl = deriveVideoThumbnail(video.url, video.thumbnailUrl);

  const sortedTopLevelComments = comments
    .filter((c) => !c.parentComment)
    .sort((a, b) => {
      if (commentSort === 'top') {
        return (b.likes?.length || 0) - (a.likes?.length || 0);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const repliesByParent = comments.reduce<Record<string, CommentInfo[]>>((acc, c) => {
    if (c.parentComment) {
      acc[c.parentComment] = acc[c.parentComment] || [];
      acc[c.parentComment].push(c);
    }
    return acc;
  }, {});

  const playerBlock = (
    <div className="flex flex-col gap-2">
      <div
        className={`bg-black rounded-2xl overflow-hidden border border-border-subtle shadow-lg ${
          theaterMode ? 'w-full max-h-[72vh] aspect-video' : 'aspect-video'
        }`}
      >
        <video
          ref={videoRef}
          src={video.url}
          poster={posterUrl || undefined}
          controls
          autoPlay
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setCurrentTime(t);
            if (video && Math.floor(t) % 5 === 0) {
              localStorage.setItem(`prepsync_watch_pos_${video._id}`, String(Math.floor(t)));
            }
          }}
          className="w-full h-full object-contain"
        />
      </div>

      {/* Developer Playback Controls Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap bg-bg-surface border border-border-subtle rounded-xl px-3.5 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => seekTo(currentTime - 10)}
            className="px-2.5 py-1 rounded-md bg-bg-elevated hover:bg-bg-overlay text-[11px] font-mono text-text-secondary hover:text-text-primary cursor-pointer"
          >
            -10s
          </button>
          <button
            type="button"
            onClick={() => seekTo(currentTime + 10)}
            className="px-2.5 py-1 rounded-md bg-bg-elevated hover:bg-bg-overlay text-[11px] font-mono text-text-secondary hover:text-text-primary cursor-pointer"
          >
            +10s
          </button>
          <span className="text-[11px] font-mono text-text-muted ml-2">
            {formatTimestamp(currentTime)}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1">
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => handleSpeedChange(rate)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                  playbackRate === rate
                    ? 'bg-accent text-text-inverse font-semibold'
                    : 'bg-bg-elevated text-text-muted hover:text-text-primary'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setTheaterMode((v) => !v)}
            className={`px-2.5 py-1 rounded-md text-[11px] font-sans font-medium border cursor-pointer transition-colors ${
              theaterMode
                ? 'bg-accent-dim border-accent-border text-accent'
                : 'bg-bg-elevated border-border-subtle text-text-secondary hover:text-text-primary'
            }`}
          >
            {theaterMode ? 'Default view' : 'Theater mode'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <PageWrapper className="max-w-[1320px] px-4 md:px-8 py-4">
      <div className="flex flex-col gap-5">
        <Link
          to="/community/watch"
          className="inline-flex items-center gap-1.5 text-caption text-text-secondary hover:text-text-primary font-sans transition-colors self-start"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          Back to Watch
        </Link>

        {/* In Theater Mode, Player Spans Full Width Above Columns */}
        {theaterMode && playerBlock}

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_370px] gap-6 items-start">
          {/* ═══ Main Column ═══ */}
          <div className="flex flex-col gap-4 min-w-0">
            {!theaterMode && playerBlock}

            {/* Title */}
            <h1 className="text-display text-text-primary font-sans font-bold leading-tight">
              {video.title}
            </h1>

            {/* Channel + Action Bar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setProfileUserId(video.author._id)}
                  className="cursor-pointer shrink-0"
                >
                  <Avatar name={video.author.name} imageUrl={video.author.avatarUrl} size="md" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setProfileUserId(video.author._id)}
                      className="text-body text-text-primary font-sans font-bold hover:underline cursor-pointer truncate"
                    >
                      {video.author.name}
                    </button>
                    {video.author.readinessIndex?.overall !== undefined && (
                      <span className="text-[10px] bg-accent-dim text-accent px-1.5 py-0.2 rounded-full font-mono font-semibold">
                        {video.author.readinessIndex.overall}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-muted font-mono">
                    {formatCompactCount(subscriberCount)} subscribers
                  </p>
                </div>

                {!isOwnVideo && (
                  <button
                    type="button"
                    onClick={handleSubscribe}
                    className={`ml-2 px-5 py-2 rounded-full text-caption font-sans font-bold transition-colors cursor-pointer ${
                      isSubscribed
                        ? 'bg-bg-elevated text-text-secondary hover:bg-bg-overlay border border-border-subtle'
                        : 'bg-text-primary text-bg-base hover:opacity-90'
                    }`}
                  >
                    {isSubscribed ? 'Subscribed' : 'Subscribe'}
                  </button>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center bg-bg-surface border border-border-subtle rounded-full overflow-hidden">
                  <button
                    type="button"
                    onClick={handleLike}
                    className={`flex items-center gap-1.5 px-4 py-2 text-caption font-sans font-semibold transition-colors cursor-pointer border-r border-border-subtle ${
                      hasLiked ? 'text-accent bg-accent-dim/30' : 'text-text-primary hover:bg-bg-overlay'
                    }`}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill={hasLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                      <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
                    </svg>
                    {formatCompactCount(video.likes.length)}
                  </button>
                  <button
                    type="button"
                    onClick={handleDislike}
                    className={`flex items-center gap-1.5 px-3.5 py-2 text-caption font-sans font-semibold transition-colors cursor-pointer ${
                      hasDisliked ? 'text-danger bg-danger-dim/40' : 'text-text-primary hover:bg-bg-overlay'
                    }`}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill={hasDisliked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" className="rotate-180">
                      <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
                    </svg>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSaveVideo}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-caption font-sans font-semibold border transition-colors cursor-pointer ${
                    hasSaved
                      ? 'bg-accent-dim border-accent-border text-accent'
                      : 'bg-bg-surface border-border-subtle text-text-primary hover:bg-bg-overlay'
                  }`}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill={hasSaved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                  </svg>
                  {hasSaved ? 'Saved' : 'Save'}
                </button>

                <button
                  type="button"
                  onClick={() => handleShare(true)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-bg-surface border border-border-subtle rounded-full text-caption text-text-primary font-sans font-semibold hover:bg-bg-overlay transition-colors cursor-pointer"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                    <polyline points="16 6 12 2 8 6" />
                    <line x1="12" y1="2" x2="12" y2="15" />
                  </svg>
                  Share
                </button>

                {isOwnVideo && !confirmDelete && (
                  <>
                    <button
                      type="button"
                      onClick={openEditModal}
                      className="px-3.5 py-2 bg-bg-surface border border-border-subtle rounded-full text-caption text-text-secondary hover:text-text-primary cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="px-3.5 py-2 bg-bg-surface border border-border-subtle rounded-full text-caption text-danger hover:bg-danger-dim cursor-pointer"
                    >
                      Delete
                    </button>
                  </>
                )}

                {isOwnVideo && confirmDelete && (
                  <div className="flex items-center gap-2 bg-danger-dim border border-danger/30 rounded-full px-3 py-1.5 text-caption">
                    <span className="text-danger font-semibold">Delete video?</span>
                    <button type="button" onClick={handleDeleteVideo} className="text-danger font-bold hover:underline cursor-pointer">
                      Yes
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(false)} className="text-text-secondary cursor-pointer">
                      No
                    </button>
                  </div>
                )}
              </div>
            </div>

            {totalReactions > 0 && (
              <div className="h-0.5 bg-bg-elevated rounded-full overflow-hidden">
                <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${likePercent}%` }} />
              </div>
            )}

            {/* Chapters Strip */}
            {video.chapters && video.chapters.length > 0 && (
              <div className="bg-bg-surface border border-border-subtle rounded-xl p-3.5 flex flex-col gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-text-muted">
                  Chapters
                </span>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {video.chapters.map((ch, i) => {
                    const nextStart = video.chapters?.[i + 1]?.timeSeconds ?? Infinity;
                    const isActive = currentTime >= ch.timeSeconds && currentTime < nextStart;
                    return (
                      <button
                        key={`${ch.timeSeconds}-${i}`}
                        type="button"
                        onClick={() => seekTo(ch.timeSeconds)}
                        className={`px-3 py-1.5 rounded-lg border text-left shrink-0 cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-accent-dim border-accent-border text-accent'
                            : 'bg-bg-elevated/60 border-border-subtle text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        <span className="text-[10px] font-mono block">{formatTimestamp(ch.timeSeconds)}</span>
                        <span className="text-caption font-sans font-medium">{ch.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Description Box */}
            <div className="bg-bg-surface border border-border-subtle rounded-xl p-4">
              <div className="flex items-center gap-2.5 mb-2 text-caption text-text-primary font-mono font-semibold flex-wrap">
                <span>{formatCompactCount(video.views)} views</span>
                <span>·</span>
                <span>{formatRelativeTime(video.createdAt)}</span>
                {video.category && video.category !== 'General' && (
                  <>
                    <span>·</span>
                    <span className="text-accent font-sans">{video.category}</span>
                  </>
                )}
              </div>
              {video.description ? (
                <>
                  <p
                    className={`text-caption text-text-secondary font-sans leading-relaxed whitespace-pre-wrap ${
                      !showFullDesc ? 'line-clamp-3' : ''
                    }`}
                  >
                    {renderTextWithTimestamps(video.description)}
                  </p>
                  {video.description.length > 160 && (
                    <button
                      type="button"
                      onClick={() => setShowFullDesc((v) => !v)}
                      className="text-caption text-text-primary font-sans font-bold mt-2 cursor-pointer hover:underline"
                    >
                      {showFullDesc ? 'Show less' : '...more'}
                    </button>
                  )}
                </>
              ) : (
                <p className="text-caption text-text-muted italic">No description provided.</p>
              )}

              {video.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {video.tags.map((tag) => (
                    <span key={tag} className="text-[11px] px-2 py-0.5 rounded-full bg-bg-elevated text-accent font-mono">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Comments Section */}
            <div className="flex flex-col gap-4 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="text-heading text-text-primary font-sans font-bold">
                  {formatCompactCount(video.commentsCount)} Comments
                </h3>
                <div className="flex items-center gap-1.5">
                  {(['top', 'newest'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setCommentSort(mode)}
                      className={`px-3 py-1 rounded-full text-[11px] font-sans font-semibold cursor-pointer ${
                        commentSort === mode
                          ? 'bg-accent-dim text-accent'
                          : 'text-text-muted hover:text-text-primary'
                      }`}
                    >
                      {mode === 'top' ? 'Top' : 'Newest'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Add Comment */}
              <form onSubmit={handleAddComment} className="flex items-start gap-3">
                <Avatar name={currentUser?.name || 'User'} imageUrl={currentUser?.avatarUrl} size="sm" />
                <div className="flex-1 flex flex-col gap-2">
                  {replyingTo && (
                    <div className="flex items-center justify-between text-[11px] text-accent">
                      <span>Replying to {replyingTo.author.name}</span>
                      <button type="button" onClick={() => setReplyingTo(null)} className="text-text-muted cursor-pointer">
                        Cancel
                      </button>
                    </div>
                  )}
                  <input
                    type="text"
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    placeholder={
                      replyingTo
                        ? `Reply to ${replyingTo.author.name}...`
                        : 'Add a comment (timestamps like 02:30 become clickable)...'
                    }
                    maxLength={500}
                    className="w-full bg-transparent border-b border-border-subtle px-0 py-2 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                  />
                  {commentInput.trim() && (
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCommentInput('');
                          setReplyingTo(null);
                        }}
                        className="px-4 py-1.5 text-caption text-text-secondary font-sans font-semibold rounded-full hover:bg-bg-overlay cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submittingComment}
                        className="px-4 py-1.5 bg-accent text-text-inverse text-caption font-sans font-bold rounded-full hover:opacity-90 cursor-pointer disabled:opacity-40"
                      >
                        {submittingComment ? 'Posting...' : 'Comment'}
                      </button>
                    </div>
                  )}
                </div>
              </form>

              {loadingComments ? (
                <div className="flex items-center justify-center py-8">
                  <Spinner size="sm" />
                </div>
              ) : sortedTopLevelComments.length === 0 ? (
                <p className="text-caption text-text-muted font-sans italic py-4">
                  No comments yet. Ask a question or share a timestamp tip!
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {sortedTopLevelComments.map((comment) => {
                    const replies = repliesByParent[comment._id] || [];
                    const isLiked = currentUser?._id
                      ? (comment.likes || []).includes(currentUser._id)
                      : false;
                    return (
                      <div key={comment._id} className="flex flex-col gap-2.5">
                        <div className="flex gap-3">
                          <button
                            type="button"
                            onClick={() => setProfileUserId(comment.author._id)}
                            className="shrink-0 cursor-pointer"
                          >
                            <Avatar name={comment.author.name} imageUrl={comment.author.avatarUrl} size="sm" />
                          </button>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setProfileUserId(comment.author._id)}
                                className="text-caption text-text-primary font-sans font-semibold hover:underline cursor-pointer"
                              >
                                {comment.author.name}
                              </button>
                              <span className="text-[10px] text-text-muted font-mono">
                                {formatRelativeTime(comment.createdAt)}
                              </span>
                            </div>
                            <p className="text-caption text-text-secondary font-sans mt-0.5 whitespace-pre-wrap">
                              {renderTextWithTimestamps(comment.content)}
                            </p>
                            <div className="flex items-center gap-3 mt-1 text-[11px] font-mono text-text-muted">
                              <button
                                type="button"
                                onClick={() => handleLikeComment(comment._id)}
                                className={`hover:text-accent cursor-pointer ${isLiked ? 'text-accent font-semibold' : ''}`}
                              >
                                ▲ {(comment.likes || []).length || ''}
                              </button>
                              <button
                                type="button"
                                onClick={() => setReplyingTo(comment)}
                                className="hover:text-accent cursor-pointer"
                              >
                                Reply
                              </button>
                              {comment.author._id === currentUser?._id && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(comment._id)}
                                  className="hover:text-danger cursor-pointer"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {replies.length > 0 && (
                          <div className="ml-10 pl-3 border-l border-border-subtle flex flex-col gap-2">
                            {replies.map((reply) => (
                              <div key={reply._id} className="flex gap-2">
                                <Avatar name={reply.author.name} imageUrl={reply.author.avatarUrl} size="sm" />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-caption text-text-primary font-semibold">
                                      {reply.author.name}
                                    </span>
                                    <span className="text-[10px] text-text-muted font-mono">
                                      {formatRelativeTime(reply.createdAt)}
                                    </span>
                                  </div>
                                  <p className="text-caption text-text-secondary whitespace-pre-wrap">
                                    {renderTextWithTimestamps(reply.content)}
                                  </p>
                                  {reply.author._id === currentUser?._id && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteComment(reply._id)}
                                      className="text-[10px] font-mono text-text-muted hover:text-danger cursor-pointer mt-0.5"
                                    >
                                      Delete
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ═══ Up Next / Recommended Sidebar ═══ */}
          <aside className="flex flex-col gap-3">
            <h4 className="text-heading text-text-primary font-sans font-semibold">Up Next</h4>
            {recommended.length === 0 ? (
              <p className="text-caption text-text-muted font-sans italic">No recommendations yet.</p>
            ) : (
              recommended.map((rec) => {
                const recThumb = deriveVideoThumbnail(rec.url, rec.thumbnailUrl);
                return (
                  <Link
                    key={rec._id}
                    to={`/community/watch/${rec._id}`}
                    className="flex gap-3 group hover:bg-bg-surface rounded-xl p-1.5 -mx-1.5 transition-colors"
                  >
                    <div className="w-[168px] aspect-video bg-bg-elevated border border-border-subtle rounded-lg overflow-hidden shrink-0 relative">
                      {recThumb ? (
                        <img src={recThumb} alt={rec.title} className="w-full h-full object-cover" />
                      ) : (
                        <video src={rec.url} preload="metadata" muted className="w-full h-full object-cover opacity-80" />
                      )}
                      <span className="absolute bottom-1 right-1 bg-black/85 text-white text-[10px] font-mono px-1 rounded">
                        {rec.duration || '00:00'}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <h5 className="text-caption text-text-primary font-sans font-semibold line-clamp-2 leading-snug group-hover:text-accent transition-colors">
                        {rec.title}
                      </h5>
                      <p className="text-[11px] text-text-secondary font-sans truncate">{rec.author.name}</p>
                      <p className="text-[10px] text-text-muted font-mono">
                        {formatCompactCount(rec.views)} views · {formatRelativeTime(rec.createdAt)}
                      </p>
                    </div>
                  </Link>
                );
              })
            )}
          </aside>
        </div>
      </div>

      {/* Edit Video Modal */}
      {isEditOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => !savingEdit && setIsEditOpen(false)}
        >
          <div
            className="bg-bg-surface border border-border-default rounded-2xl max-w-lg w-full p-6 flex flex-col gap-4 shadow-2xl animate-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h3 className="text-heading text-text-primary font-sans font-semibold">Edit Video</h3>
              <button type="button" onClick={() => setIsEditOpen(false)} className="text-text-muted cursor-pointer">
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">Title *</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={100}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">Category</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent"
                >
                  {VIDEO_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">Description</label>
                <textarea
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  maxLength={2000}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-24 resize-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-caption text-text-secondary font-sans font-medium">Chapters (`MM:SS Label`)</label>
                <textarea
                  value={editChapters}
                  onChange={(e) => setEditChapters(e.target.value)}
                  className="bg-bg-elevated border border-border-subtle rounded-lg px-3 py-2 text-caption text-text-primary focus:outline-none focus:border-accent h-20 resize-none font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="px-4 py-2 border border-border-subtle rounded-full text-caption text-text-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!editTitle.trim() || savingEdit}
                  className="px-5 py-2 bg-accent disabled:opacity-40 text-text-inverse rounded-full text-caption font-semibold cursor-pointer"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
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
        onFollowToggled={(_uid, nextState) => {
          if (video && _uid === video.author._id) {
            setIsSubscribed(nextState);
          }
        }}
      />
    </PageWrapper>
  );
}

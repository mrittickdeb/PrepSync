import { useState } from 'react';
import Avatar from '@/components/ui/Avatar';
import Spinner from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { CommentInfo, PostInfo, socialService } from '@/services/social.service';
import { CodeSubmissionResult, submitCode } from '@/services/code.service';
import {
  formatCompactCount,
  formatPollTimeRemaining,
  formatRelativeTime,
  toHandle,
} from './feedUtils';

interface PostCardProps {
  post: PostInfo;
  currentUserId?: string;
  currentUserName?: string;
  currentUserAvatar?: string;
  isFollowingAuthor: boolean;
  isHighlighted?: boolean;
  canPinOverride?: boolean;
  onHashtagClick: (tag: string) => void;
  onAuthorClick: (userId: string) => void;
  onFollowToggle: (userId: string) => void;
  onQuotePost: (post: PostInfo) => void;
  onPostUpdated: (updated: PostInfo) => void;
  onPostDeleted: (postId: string) => void;
  onMediaPreview: (url: string) => void;
}

export default function PostCard({
  post,
  currentUserId,
  currentUserName = 'User',
  currentUserAvatar,
  isFollowingAuthor,
  isHighlighted = false,
  canPinOverride = false,
  onHashtagClick,
  onAuthorClick,
  onFollowToggle,
  onQuotePost,
  onPostUpdated,
  onPostDeleted,
  onMediaPreview,
}: PostCardProps) {
  const { toast } = useToast();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommentInfo[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [replyingTo, setReplyingTo] = useState<CommentInfo | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [runningCode, setRunningCode] = useState(false);
  const [codeOutput, setCodeOutput] = useState<CodeSubmissionResult | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(post.content);
  const [savingEdit, setSavingEdit] = useState(false);

  const isOwnPost = post.author._id === currentUserId;
  const hasLiked = currentUserId ? post.likes.includes(currentUserId) : false;
  const hasBookmarked = currentUserId ? (post.bookmarks || []).includes(currentUserId) : false;
  const hasReposted = currentUserId ? (post.reposts || []).includes(currentUserId) : false;

  const handleLike = async () => {
    if (!currentUserId) return;
    const optimisticLikes = hasLiked
      ? post.likes.filter((id) => id !== currentUserId)
      : [...post.likes, currentUserId];
    onPostUpdated({ ...post, likes: optimisticLikes });
    try {
      const res = await socialService.likePost(post._id);
      onPostUpdated({ ...post, likes: res.likes });
    } catch {
      onPostUpdated(post);
      toast('error', 'Could not update like.');
    }
  };

  const handleRepost = async () => {
    if (!currentUserId) return;
    const optimistic = hasReposted
      ? (post.reposts || []).filter((id) => id !== currentUserId)
      : [...(post.reposts || []), currentUserId];
    onPostUpdated({ ...post, reposts: optimistic });
    try {
      const res = await socialService.repostPost(post._id);
      onPostUpdated({ ...post, reposts: res.reposts });
    } catch {
      onPostUpdated(post);
      toast('error', 'Could not repost.');
    }
  };

  const handleBookmark = async () => {
    if (!currentUserId) return;
    const optimistic = hasBookmarked
      ? (post.bookmarks || []).filter((id) => id !== currentUserId)
      : [...(post.bookmarks || []), currentUserId];
    onPostUpdated({ ...post, bookmarks: optimistic });
    try {
      const res = await socialService.bookmarkPost(post._id);
      onPostUpdated({ ...post, bookmarks: res.bookmarks });
      toast('success', res.isBookmarked ? 'Saved to Bookmarks' : 'Removed from Bookmarks');
    } catch {
      onPostUpdated(post);
      toast('error', 'Could not update bookmark.');
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/community/feed?post=${post._id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('success', 'Post link copied to clipboard');
    } catch {
      toast('warning', 'Unable to copy automatically.');
    }
  };

  const handleDelete = async () => {
    try {
      await socialService.deletePost(post._id);
      onPostDeleted(post._id);
      toast('success', 'Post deleted');
    } catch {
      toast('error', 'Failed to delete post');
    }
  };

  const handleSaveEdit = async () => {
    if (!editText.trim() || savingEdit) return;
    try {
      setSavingEdit(true);
      const updated = await socialService.updatePost(post._id, editText.trim());
      onPostUpdated(updated);
      setIsEditing(false);
      toast('success', 'Post updated');
    } catch {
      toast('error', 'Failed to update post');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTogglePin = async () => {
    try {
      const res = await socialService.togglePinPost(post._id);
      onPostUpdated({ ...post, isPinned: res.isPinned });
      toast('success', res.isPinned ? 'Pinned to your profile' : 'Unpinned');
    } catch {
      toast('error', 'Failed to toggle pin');
    }
  };

  const handleVotePoll = async (optionIndex: number) => {
    try {
      const res = await socialService.votePoll(post._id, optionIndex);
      onPostUpdated({ ...post, poll: res.poll });
    } catch (error: any) {
      toast('error', error?.response?.data?.message || 'Failed to vote');
    }
  };

  const handleToggleComments = async () => {
    const next = !commentsOpen;
    setCommentsOpen(next);
    if (next && comments.length === 0) {
      try {
        setLoadingComments(true);
        const data = await socialService.getComments(post._id);
        setComments(data);
      } catch {
        toast('error', 'Could not load replies');
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleAddComment = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!commentInput.trim() || submittingComment) return;
    try {
      setSubmittingComment(true);
      const created = await socialService.addComment(
        post._id,
        commentInput.trim(),
        replyingTo?._id,
      );
      setComments((prev) => [...prev, created]);
      setCommentInput('');
      setReplyingTo(null);
      onPostUpdated({ ...post, commentsCount: post.commentsCount + 1 });
    } catch {
      toast('error', 'Failed to post reply');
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
      toast('error', 'Could not like reply');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const res = await socialService.deleteComment(commentId);
      setComments((prev) =>
        prev.filter((c) => c._id !== commentId && c.parentComment !== commentId),
      );
      onPostUpdated({
        ...post,
        commentsCount: Math.max(0, post.commentsCount - (res.deletedCount || 1)),
      });
    } catch {
      toast('error', 'Failed to delete reply');
    }
  };

  const handleCopyCode = async () => {
    if (!post.codeSnippet?.code) return;
    try {
      await navigator.clipboard.writeText(post.codeSnippet.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      toast('warning', 'Copy failed');
    }
  };

  const RUNNABLE_LANGS = new Set(['javascript', 'typescript', 'python', 'java', 'cpp', 'c', 'go', 'rust']);

  const handleRunCode = async () => {
    if (!post.codeSnippet?.code || runningCode) return;
    try {
      setRunningCode(true);
      const res = await submitCode(post.codeSnippet.code, post.codeSnippet.language);
      setCodeOutput(res);
    } catch (error: any) {
      toast('error', error?.response?.data?.error || 'Code execution failed.');
    } finally {
      setRunningCode(false);
    }
  };

  const renderRichText = (text: string) => {
    const tokens = text.split(/(#\w+|https?:\/\/[^\s]+)/g);
    return tokens.map((token, i) => {
      if (token.startsWith('#')) {
        const tag = token.slice(1).toLowerCase();
        return (
          <button
            key={i}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onHashtagClick(tag);
            }}
            className="text-accent hover:underline cursor-pointer font-medium"
          >
            {token}
          </button>
        );
      }
      if (/^https?:\/\//.test(token)) {
        return (
          <a
            key={i}
            href={token}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline break-all"
          >
            {token}
          </a>
        );
      }
      return <span key={i}>{token}</span>;
    });
  };

  const totalPollVotes = post.poll
    ? post.poll.options.reduce((sum, opt) => sum + opt.votes.length, 0)
    : 0;
  const userVotedPoll = post.poll && currentUserId
    ? post.poll.options.some((opt) => opt.votes.includes(currentUserId))
    : false;
  const pollExpired = post.poll?.expiresAt ? new Date(post.poll.expiresAt) <= new Date() : false;

  const topLevelComments = comments.filter((c) => !c.parentComment);
  const repliesByParent = comments.reduce<Record<string, CommentInfo[]>>((acc, c) => {
    if (c.parentComment) {
      acc[c.parentComment] = acc[c.parentComment] || [];
      acc[c.parentComment].push(c);
    }
    return acc;
  }, {});

  return (
    <article
      id={`post-${post._id}`}
      className={`p-4 md:p-5 flex flex-col gap-3 transition-colors ${
        isHighlighted
          ? 'bg-accent-dim/20 ring-1 ring-accent/40'
          : 'hover:bg-bg-overlay/25'
      }`}
    >
      {/* Context Badges (Pinned / Reposted) */}
      {(post.isPinned || hasReposted) && (
        <div className="flex items-center gap-4 pl-11 text-[11px] text-text-muted font-sans font-medium">
          {post.isPinned && (
            <span className="flex items-center gap-1 text-accent">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5v6l1 1 1-1v-6h5v-2l-2-2z" />
              </svg>
              Pinned
            </span>
          )}
          {hasReposted && (
            <span className="flex items-center gap-1">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="17 1 21 5 17 9" />
                <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                <polyline points="7 23 3 19 7 15" />
                <path d="M21 13v2a4 4 0 0 1-4 4H3" />
              </svg>
              You reposted
            </span>
          )}
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onAuthorClick(post.author._id)}
            className="shrink-0 cursor-pointer"
          >
            <Avatar name={post.author.name} imageUrl={post.author.avatarUrl} size="sm" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onAuthorClick(post.author._id)}
                className="text-body text-text-primary font-sans font-semibold hover:underline cursor-pointer truncate"
              >
                {post.author.name}
              </button>
              {post.author.readinessIndex?.overall !== undefined && (
                <span
                  className="text-[10px] bg-accent-dim text-accent border border-accent-border px-1.5 py-0.2 rounded-full font-mono font-semibold"
                  title="Readiness Score"
                >
                  {post.author.readinessIndex.overall}
                </span>
              )}
              <span className="text-caption text-text-muted font-mono truncate">
                {toHandle(post.author.name, post.author.prepId)}
              </span>
              <span className="text-caption text-text-muted font-mono">
                · {formatRelativeTime(post.createdAt)}
              </span>
              {post.isEdited && (
                <span className="text-[10px] text-text-muted font-mono">(edited)</span>
              )}
            </div>

            <div className="flex items-center gap-2 mt-0.5">
              {post.category && post.category !== 'General' && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-bg-elevated border border-border-subtle text-text-secondary font-sans font-medium">
                  {post.category}
                </span>
              )}
              {post.author.streak !== undefined && post.author.streak > 0 && (
                <span className="text-[10px] text-warning font-mono">
                  {post.author.streak}d streak
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isOwnPost && (
            <button
              type="button"
              onClick={() => onFollowToggle(post.author._id)}
              className={`px-3 py-1 rounded-full text-[11px] font-sans font-semibold border transition-colors cursor-pointer ${
                isFollowingAuthor
                  ? 'border-border-subtle text-text-secondary hover:border-danger hover:text-danger'
                  : 'border-accent-border bg-accent-dim text-accent hover:bg-accent hover:text-text-inverse'
              }`}
            >
              {isFollowingAuthor ? 'Following' : 'Follow'}
            </button>
          )}

          {!isOwnPost && canPinOverride && (
            <button
              type="button"
              onClick={handleTogglePin}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                post.isPinned ? 'text-accent' : 'text-text-muted hover:text-text-primary'
              }`}
              title={post.isPinned ? 'Unpin from community' : 'Pin in community'}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5v6l1 1 1-1v-6h5v-2l-2-2z" />
              </svg>
            </button>
          )}

          {isOwnPost && !confirmDelete && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleTogglePin}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  post.isPinned ? 'text-accent' : 'text-text-muted hover:text-text-primary'
                }`}
                title={post.isPinned ? 'Unpin post' : 'Pin post'}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5v6l1 1 1-1v-6h5v-2l-2-2z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditText(post.content);
                  setIsEditing((v) => !v);
                }}
                className="p-1.5 rounded-md text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                title="Edit post"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="p-1.5 rounded-md text-text-muted hover:text-danger transition-colors cursor-pointer"
                title="Delete post"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
              </button>
            </div>
          )}

          {isOwnPost && confirmDelete && (
            <div className="flex items-center gap-1.5 bg-danger-dim border border-danger/30 rounded-full px-2.5 py-1">
              <span className="text-[10px] text-danger font-sans font-semibold">Delete?</span>
              <button
                type="button"
                onClick={handleDelete}
                className="text-[10px] text-danger font-bold hover:underline cursor-pointer"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-[10px] text-text-secondary hover:text-text-primary cursor-pointer"
              >
                No
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="pl-11 flex flex-col gap-3">
        {isEditing ? (
          <div className="flex flex-col gap-2">
            <textarea
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              rows={3}
              maxLength={1000}
              className="w-full bg-bg-elevated border border-border-default rounded-lg p-2.5 text-body text-text-primary focus:outline-none focus:border-accent resize-y font-sans"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-1 rounded-full text-caption text-text-secondary hover:bg-bg-overlay cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={!editText.trim() || savingEdit}
                className="px-4 py-1 rounded-full text-caption bg-accent text-text-inverse font-semibold disabled:opacity-40 cursor-pointer"
              >
                {savingEdit ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-body text-text-primary font-sans leading-relaxed whitespace-pre-wrap break-words">
            {renderRichText(post.content)}
          </p>
        )}

        {/* Code Snippet Card */}
        {post.codeSnippet?.code && (
          <div className="rounded-xl border border-border-default bg-bg-base overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 bg-bg-elevated border-b border-border-subtle">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-accent-dim text-accent font-semibold">
                  {post.codeSnippet.language}
                </span>
                {post.codeSnippet.title && (
                  <span className="text-caption text-text-primary font-sans font-medium truncate">
                    {post.codeSnippet.title}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {RUNNABLE_LANGS.has(post.codeSnippet.language) && (
                  <button
                    type="button"
                    onClick={handleRunCode}
                    disabled={runningCode}
                    className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-success-dim text-success hover:opacity-90 cursor-pointer disabled:opacity-50"
                  >
                    {runningCode ? 'Running...' : '▶ Run'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="text-[11px] font-mono text-text-secondary hover:text-accent cursor-pointer shrink-0"
                >
                  {copiedCode ? '✓ Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <pre className="p-3.5 text-[12px] font-mono text-text-primary overflow-x-auto leading-relaxed max-h-72">
              <code>{post.codeSnippet.code}</code>
            </pre>
            {codeOutput && (
              <div className="border-t border-border-subtle bg-bg-surface/80 p-3 text-[11px] font-mono flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span
                    className={
                      codeOutput.status === 'Accepted'
                        ? 'text-success font-semibold'
                        : 'text-danger font-semibold'
                    }
                  >
                    {codeOutput.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCodeOutput(null)}
                    className="text-text-muted hover:text-text-primary cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
                {codeOutput.compileOutput && (
                  <pre className="text-warning whitespace-pre-wrap break-all">{codeOutput.compileOutput}</pre>
                )}
                {codeOutput.stdout && (
                  <pre className="text-text-primary whitespace-pre-wrap break-all">{codeOutput.stdout}</pre>
                )}
                {codeOutput.stderr && (
                  <pre className="text-danger whitespace-pre-wrap break-all">{codeOutput.stderr}</pre>
                )}
                {!codeOutput.stdout && !codeOutput.stderr && !codeOutput.compileOutput && (
                  <span className="text-text-muted italic">(no output)</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Media Gallery */}
        {post.attachments && post.attachments.length > 0 && (
          <div
            className={`grid gap-1.5 rounded-xl overflow-hidden ${
              post.attachments.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
            }`}
          >
            {post.attachments.map((att, i) =>
              att.type === 'image' ? (
                <button
                  key={i}
                  type="button"
                  onClick={() => onMediaPreview(att.url)}
                  className="block w-full overflow-hidden rounded-lg border border-border-subtle cursor-zoom-in"
                >
                  <img
                    src={att.url}
                    alt="Post media"
                    loading="lazy"
                    decoding="async"
                    className={`w-full object-cover hover:scale-[1.01] transition-transform ${
                      post.attachments.length === 1 ? 'max-h-96' : 'h-48'
                    }`}
                  />
                </button>
              ) : (
                <video
                  key={i}
                  src={att.url}
                  controls
                  className="w-full max-h-96 rounded-lg border border-border-subtle bg-black"
                />
              ),
            )}
          </div>
        )}

        {/* Poll */}
        {post.postType === 'poll' && post.poll && (() => {
          const selectedIdx = currentUserId
            ? post.poll.options.findIndex((opt) => opt.votes.includes(currentUserId))
            : -1;
          return (
            <div className="flex flex-col gap-2">
              {post.poll.options.map((opt, i) => {
                const votePercent = totalPollVotes > 0 ? Math.round((opt.votes.length / totalPollVotes) * 100) : 0;
                const userVotedThis = selectedIdx === i;
                const showResults = userVotedPoll || pollExpired;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => !pollExpired && handleVotePoll(i)}
                    disabled={pollExpired}
                    title={pollExpired ? undefined : userVotedThis ? 'Click to unselect vote' : 'Select option'}
                    className={`relative w-full text-left px-4 py-2.5 rounded-lg border overflow-hidden transition-all ${
                      pollExpired ? 'cursor-default' : 'cursor-pointer'
                    } ${
                      showResults
                        ? userVotedThis
                          ? 'border-accent bg-accent-dim/30 hover:bg-accent-dim/45'
                          : 'border-border-subtle hover:border-accent/60'
                        : 'border-border-subtle hover:border-accent hover:bg-accent-dim/20'
                    }`}
                  >
                    {showResults && (
                      <div
                        className={`absolute inset-y-0 left-0 transition-all ${
                          userVotedThis ? 'bg-accent/20' : 'bg-bg-overlay/60'
                        }`}
                        style={{ width: `${votePercent}%` }}
                      />
                    )}
                    <div className="relative flex items-center justify-between gap-2">
                      <span className="text-caption text-text-primary font-sans font-medium flex items-center gap-1.5">
                        {userVotedThis && <span className="text-accent font-bold">✓</span>}
                        {opt.text}
                      </span>
                      {showResults && (
                        <span className="text-[11px] text-text-secondary font-mono font-semibold">
                          {votePercent}%
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-text-muted font-mono">
                  {formatCompactCount(totalPollVotes)} {totalPollVotes === 1 ? 'vote' : 'votes'} ·{' '}
                  {formatPollTimeRemaining(post.poll.expiresAt)}
                </p>
                {selectedIdx !== -1 && !pollExpired && (
                  <button
                    type="button"
                    onClick={() => handleVotePoll(selectedIdx)}
                    className="text-[11px] font-sans text-accent hover:underline cursor-pointer"
                  >
                    Unselect vote
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Quoted Post */}
        {post.quotedPost && post.quotedPost.author && (
          <div className="border border-border-default rounded-xl p-3 bg-bg-elevated/40 flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Avatar
                name={post.quotedPost.author.name}
                imageUrl={post.quotedPost.author.avatarUrl}
                size="sm"
              />
              <button
                type="button"
                onClick={() => onAuthorClick(post.quotedPost!.author._id)}
                className="text-caption font-semibold text-text-primary hover:underline cursor-pointer"
              >
                {post.quotedPost.author.name}
              </button>
              <span className="text-[11px] text-text-muted font-mono">
                {toHandle(post.quotedPost.author.name, post.quotedPost.author.prepId)} · {formatRelativeTime(post.quotedPost.createdAt)}
              </span>
            </div>
            <p className="text-caption text-text-secondary whitespace-pre-wrap line-clamp-4">
              {post.quotedPost.content}
            </p>
          </div>
        )}

        {/* Action Row */}
        <div className="flex items-center justify-between pt-1 text-text-muted max-w-lg">
          {/* Comment */}
          <button
            type="button"
            onClick={handleToggleComments}
            className={`flex items-center gap-1.5 text-[12px] font-mono transition-colors cursor-pointer group ${
              commentsOpen ? 'text-accent font-semibold' : 'hover:text-accent'
            }`}
            title="Replies"
          >
            <span className="p-1.5 rounded-full group-hover:bg-accent-dim transition-colors">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </span>
            {post.commentsCount > 0 && <span>{formatCompactCount(post.commentsCount)}</span>}
          </button>

          {/* Repost */}
          <button
            type="button"
            onClick={handleRepost}
            className={`flex items-center gap-1.5 text-[12px] font-mono transition-colors cursor-pointer group ${
              hasReposted ? 'text-success font-semibold' : 'hover:text-success'
            }`}
            title="Repost"
          >
            <span className="p-1.5 rounded-full group-hover:bg-success-dim transition-colors">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="17 1 21 5 17 9" />
                <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                <polyline points="7 23 3 19 7 15" />
                <path d="M21 13v2a4 4 0 0 1-4 4H3" />
              </svg>
            </span>
            {(post.reposts || []).length > 0 && <span>{formatCompactCount(post.reposts.length)}</span>}
          </button>

          {/* Quote Post */}
          <button
            type="button"
            onClick={() => onQuotePost(post)}
            className="flex items-center gap-1 text-[12px] font-mono hover:text-accent transition-colors cursor-pointer group"
            title="Quote Post"
          >
            <span className="p-1.5 rounded-full group-hover:bg-accent-dim transition-colors">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z" />
                <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z" />
              </svg>
            </span>
          </button>

          {/* Like */}
          <button
            type="button"
            onClick={handleLike}
            className={`flex items-center gap-1.5 text-[12px] font-mono transition-colors cursor-pointer group ${
              hasLiked ? 'text-danger font-semibold' : 'hover:text-danger'
            }`}
            title="Like"
          >
            <span className="p-1.5 rounded-full group-hover:bg-danger-dim transition-colors">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill={hasLiked ? 'currentColor' : 'none'}
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </span>
            {post.likes.length > 0 && <span>{formatCompactCount(post.likes.length)}</span>}
          </button>

          {/* Views */}
          <span className="flex items-center gap-1 text-[12px] text-text-muted font-mono" title="Impressions">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            {formatCompactCount(post.impressions || 0)}
          </span>

          {/* Bookmark & Share */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={handleBookmark}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                hasBookmarked ? 'text-accent' : 'hover:text-accent hover:bg-accent-dim'
              }`}
              title={hasBookmarked ? 'Remove bookmark' : 'Bookmark'}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill={hasBookmarked ? 'currentColor' : 'none'}
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="p-1.5 rounded-full hover:text-accent hover:bg-accent-dim transition-colors cursor-pointer"
              title="Copy link"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                <polyline points="16 6 12 2 8 6" />
                <line x1="12" y1="2" x2="12" y2="15" />
              </svg>
            </button>
          </div>
        </div>

        {/* Thread / Replies */}
        {commentsOpen && (
          <div className="border-t border-border-subtle/70 pt-3 flex flex-col gap-3">
            {loadingComments ? (
              <div className="flex items-center justify-center py-4">
                <Spinner size="sm" />
              </div>
            ) : topLevelComments.length === 0 ? (
              <p className="text-caption text-text-muted font-sans italic">
                No replies yet. Start the thread!
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {topLevelComments.map((comment) => {
                  const childReplies = repliesByParent[comment._id] || [];
                  const commentLiked = currentUserId
                    ? (comment.likes || []).includes(currentUserId)
                    : false;
                  return (
                    <div key={comment._id} className="flex flex-col gap-2">
                      <div className="flex gap-2.5">
                        <button
                          type="button"
                          onClick={() => onAuthorClick(comment.author._id)}
                          className="shrink-0 cursor-pointer"
                        >
                          <Avatar name={comment.author.name} imageUrl={comment.author.avatarUrl} size="sm" />
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onAuthorClick(comment.author._id)}
                              className="text-caption text-text-primary font-sans font-semibold hover:underline cursor-pointer"
                            >
                              {comment.author.name}
                            </button>
                            {comment.author.readinessIndex?.overall !== undefined && (
                              <span className="text-[9px] bg-accent-dim text-accent px-1.5 py-0.2 rounded-full font-mono font-semibold">
                                {comment.author.readinessIndex.overall}
                              </span>
                            )}
                            <span className="text-[10px] text-text-muted font-mono">
                              · {formatRelativeTime(comment.createdAt)}
                            </span>
                          </div>
                          <p className="text-caption text-text-secondary font-sans mt-0.5 whitespace-pre-wrap">
                            {comment.content}
                          </p>
                          <div className="flex items-center gap-3 mt-1 text-[11px] font-mono text-text-muted">
                            <button
                              type="button"
                              onClick={() => handleLikeComment(comment._id)}
                              className={`hover:text-danger cursor-pointer ${commentLiked ? 'text-danger font-semibold' : ''}`}
                            >
                              ♥ {(comment.likes || []).length || ''}
                            </button>
                            <button
                              type="button"
                              onClick={() => setReplyingTo(comment)}
                              className="hover:text-accent cursor-pointer"
                            >
                              Reply
                            </button>
                            {comment.author._id === currentUserId && (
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

                      {/* Nested replies */}
                      {childReplies.length > 0 && (
                        <div className="ml-8 pl-3 border-l border-border-subtle flex flex-col gap-2">
                          {childReplies.map((reply) => {
                            const replyLiked = currentUserId
                              ? (reply.likes || []).includes(currentUserId)
                              : false;
                            return (
                              <div key={reply._id} className="flex gap-2">
                                <Avatar
                                  name={reply.author.name}
                                  imageUrl={reply.author.avatarUrl}
                                  size="sm"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-caption text-text-primary font-semibold">
                                      {reply.author.name}
                                    </span>
                                    <span className="text-[10px] text-text-muted font-mono">
                                      · {formatRelativeTime(reply.createdAt)}
                                    </span>
                                  </div>
                                  <p className="text-caption text-text-secondary whitespace-pre-wrap">
                                    {reply.content}
                                  </p>
                                  <div className="flex items-center gap-3 mt-0.5 text-[10px] font-mono text-text-muted">
                                    <button
                                      type="button"
                                      onClick={() => handleLikeComment(reply._id)}
                                      className={`hover:text-danger cursor-pointer ${replyLiked ? 'text-danger font-semibold' : ''}`}
                                    >
                                      ♥ {(reply.likes || []).length || ''}
                                    </button>
                                    {reply.author._id === currentUserId && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteComment(reply._id)}
                                        className="hover:text-danger cursor-pointer"
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Reply Composer */}
            <form onSubmit={handleAddComment} className="flex flex-col gap-1.5 mt-1">
              {replyingTo && (
                <div className="flex items-center justify-between text-[11px] text-accent font-sans px-2">
                  <span>Replying to {replyingTo.author.name}</span>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    className="text-text-muted hover:text-text-primary cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <Avatar name={currentUserName} imageUrl={currentUserAvatar} size="sm" />
                <input
                  type="text"
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder={replyingTo ? `Reply to ${replyingTo.author.name}...` : 'Post your reply...'}
                  maxLength={500}
                  className="flex-1 bg-bg-elevated border border-border-subtle rounded-full px-4 py-1.5 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                />
                <button
                  type="submit"
                  disabled={!commentInput.trim() || submittingComment}
                  className="px-4 py-1.5 bg-accent disabled:opacity-40 text-text-inverse rounded-full text-caption font-sans font-bold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Reply
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}

import { useState, useRef } from 'react';
import Avatar from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import { Attachment, CodeSnippet, PostInfo, socialService } from '@/services/social.service';
import { communityService } from '@/services/community.service';
import { uploadToCloudinary, getAttachmentType, validateFile } from '@/services/upload.service';
import { CODE_LANGUAGES, FEED_CATEGORIES, formatRelativeTime, toHandle } from './feedUtils';

interface PostComposerProps {
  currentUser: {
    _id: string;
    name: string;
    avatarUrl?: string;
  } | null;
  onPostCreated: (post: PostInfo) => void;
  quotedPost?: PostInfo | null;
  onClearQuote?: () => void;
  compact?: boolean;
  communityId?: string;
  placeholder?: string;
  defaultCategory?: string;
  showTopicSelector?: boolean;
}

const POLL_DURATIONS = [
  { label: '12h', hours: 12 },
  { label: '24h', hours: 24 },
  { label: '3d', hours: 72 },
  { label: '7d', hours: 168 },
];

export default function PostComposer({
  currentUser,
  onPostCreated,
  quotedPost = null,
  onClearQuote,
  compact = false,
  communityId,
  placeholder,
  defaultCategory = 'General',
  showTopicSelector = true,
}: PostComposerProps) {
  const { toast } = useToast();
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<string>(defaultCategory);
  const [submitting, setSubmitting] = useState(false);

  // Media attachments (max 4)
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  // Poll mode
  const [isPollMode, setIsPollMode] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollHours, setPollHours] = useState(24);

  // Code snippet mode
  const [isCodeMode, setIsCodeMode] = useState(false);
  const [codeTitle, setCodeTitle] = useState('');
  const [codeLanguage, setCodeLanguage] = useState<string>('typescript');
  const [codeBody, setCodeBody] = useState('');

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (pendingAttachments.length >= 4) {
      toast('warning', 'You can attach up to 4 media items per post.');
      return;
    }

    const file = files[0];
    const validationError = validateFile(file);
    if (validationError) {
      toast('error', validationError);
      return;
    }

    try {
      setUploading(true);
      setUploadProgress(0);
      const result = await uploadToCloudinary(file, (p) => setUploadProgress(p));
      const fileType = getAttachmentType(file);
      setIsPollMode(false);
      setPendingAttachments((prev) => [
        ...prev.slice(0, 3),
        { type: fileType === 'image' ? 'image' : 'video', url: result.url },
      ]);
    } catch {
      toast('error', 'Media upload failed. Please try again.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  const togglePollMode = () => {
    const next = !isPollMode;
    setIsPollMode(next);
    if (next) {
      setPendingAttachments([]);
      setIsCodeMode(false);
    }
  };

  const toggleCodeMode = () => {
    const next = !isCodeMode;
    setIsCodeMode(next);
    if (next) {
      setIsPollMode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || submitting || uploading) return;

    let poll: { options: string[]; expiresAt: string } | undefined;
    if (isPollMode) {
      const validOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (validOptions.length < 2) {
        toast('warning', 'Add at least 2 poll options.');
        return;
      }
      poll = {
        options: validOptions,
        expiresAt: new Date(Date.now() + pollHours * 60 * 60 * 1000).toISOString(),
      };
    }

    let codeSnippet: CodeSnippet | undefined;
    if (isCodeMode && codeBody.trim()) {
      codeSnippet = {
        language: codeLanguage,
        code: codeBody.trim(),
        title: codeTitle.trim() || undefined,
      };
    }

    try {
      setSubmitting(true);
      const newPost = communityId
        ? await communityService.createCommunityPost(communityId, content.trim(), pendingAttachments, poll, {
            codeSnippet,
            category,
            quotedPostId: quotedPost?._id,
          })
        : await socialService.createPost(content.trim(), pendingAttachments, poll, {
            codeSnippet,
            category,
            quotedPostId: quotedPost?._id,
          });
      onPostCreated(newPost);
      setContent('');
      setPendingAttachments([]);
      setIsPollMode(false);
      setPollOptions(['', '']);
      setIsCodeMode(false);
      setCodeTitle('');
      setCodeBody('');
      setCategory('General');
      onClearQuote?.();
      toast('success', quotedPost ? 'Quote posted!' : 'Post published!');
    } catch {
      toast('error', 'Failed to publish post.');
    } finally {
      setSubmitting(false);
    }
  };

  const charRatio = Math.min(1, content.length / 1000);
  const ringStroke =
    content.length > 900
      ? 'var(--color-danger)'
      : content.length > 750
        ? 'var(--color-warning)'
        : 'var(--color-accent)';

  return (
    <form
      onSubmit={handleSubmit}
      className={
        compact
          ? 'flex flex-col gap-3'
          : 'ps-card rounded-xl p-4 flex flex-col gap-3'
      }
    >
      <div className="flex items-start gap-3">
        <Avatar name={currentUser?.name || 'User'} imageUrl={currentUser?.avatarUrl} size="sm" />
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={
              quotedPost
                ? 'Add your thoughts on this post...'
                : placeholder || 'Share a DSA insight, system design note, or prep milestone... (#hashtags supported)'
            }
            rows={compact ? 3 : 2}
            className="w-full bg-transparent border-0 resize-none text-body text-text-primary focus:outline-none focus:ring-0 placeholder:text-text-muted pt-1 font-sans leading-relaxed"
            maxLength={1000}
          />

          {/* Topic category pills */}
          {showTopicSelector && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono uppercase tracking-wider text-text-muted mr-1">
                Topic:
              </span>
              {FEED_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-sans font-medium border transition-colors cursor-pointer ${
                    category === cat
                      ? 'bg-accent-dim border-accent-border text-accent'
                      : 'bg-bg-elevated/60 border-border-subtle text-text-muted hover:text-text-secondary'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Media Preview */}
      {pendingAttachments.length > 0 && (
        <div className="flex gap-2 flex-wrap pl-11">
          {pendingAttachments.map((att, i) => (
            <div key={i} className="relative group">
              {att.type === 'image' ? (
                <img
                  src={att.url}
                  alt="Attachment preview"
                  className="w-24 h-24 object-cover rounded-lg border border-border-subtle"
                />
              ) : (
                <video
                  src={att.url}
                  className="w-24 h-24 object-cover rounded-lg border border-border-subtle"
                />
              )}
              <button
                type="button"
                onClick={() => setPendingAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger text-white rounded-full flex items-center justify-center text-[11px] opacity-90 hover:opacity-100 cursor-pointer"
                aria-label="Remove attachment"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Upload Progress */}
      {uploading && (
        <div className="pl-11">
          <div className="h-1.5 bg-bg-elevated rounded-full overflow-hidden">
            <div
              className="h-full bg-accent rounded-full transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
          <p className="text-[10px] text-text-muted font-mono mt-1">{uploadProgress}% uploading...</p>
        </div>
      )}

      {/* Code Snippet Editor */}
      {isCodeMode && (
        <div className="pl-11">
          <div className="border border-border-default rounded-xl p-3 bg-bg-base flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <input
                type="text"
                value={codeTitle}
                onChange={(e) => setCodeTitle(e.target.value)}
                placeholder="Snippet title (e.g. LRU Cache O(1) Solution)"
                maxLength={120}
                className="flex-1 min-w-[180px] bg-bg-elevated border border-border-subtle rounded-md px-2.5 py-1.5 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
              />
              <select
                value={codeLanguage}
                onChange={(e) => setCodeLanguage(e.target.value)}
                className="bg-bg-elevated border border-border-subtle rounded-md px-2.5 py-1.5 text-caption text-text-primary font-mono focus:outline-none focus:border-accent cursor-pointer"
              >
                {CODE_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsCodeMode(false)}
                className="text-text-muted hover:text-text-primary px-1.5 py-1 text-caption cursor-pointer"
                aria-label="Remove code snippet"
                title="Remove code snippet"
              >
                ✕
              </button>
            </div>
            <textarea
              value={codeBody}
              onChange={(e) => setCodeBody(e.target.value)}
              placeholder="Paste your code snippet..."
              rows={5}
              maxLength={4000}
              className="w-full bg-bg-surface border border-border-subtle rounded-md p-2.5 text-[12px] font-mono text-text-primary focus:outline-none focus:border-accent resize-y"
            />
          </div>
        </div>
      )}

      {/* Poll Creator */}
      {isPollMode && (
        <div className="pl-11">
          <div className="border border-accent-border rounded-xl p-3 bg-accent-dim/30 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-accent font-sans font-semibold">Poll Options</span>
              <div className="flex items-center gap-1.5">
                {POLL_DURATIONS.map((d) => (
                  <button
                    key={d.hours}
                    type="button"
                    onClick={() => setPollHours(d.hours)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition-colors ${
                      pollHours === d.hours
                        ? 'bg-accent text-text-inverse font-semibold'
                        : 'bg-bg-elevated text-text-muted hover:text-text-primary'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setIsPollMode(false);
                    setPollOptions(['', '']);
                  }}
                  className="ml-1 px-2 py-0.5 rounded text-[10px] font-sans text-text-muted hover:text-danger hover:bg-bg-elevated cursor-pointer transition-colors"
                  aria-label="Remove poll"
                  title="Remove poll"
                >
                  ✕ Remove
                </button>
              </div>
            </div>
            {pollOptions.map((opt, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const updated = [...pollOptions];
                    updated[i] = e.target.value;
                    setPollOptions(updated);
                  }}
                  placeholder={`Choice ${i + 1}`}
                  className="flex-1 bg-bg-elevated border border-border-subtle rounded-md px-3 py-1.5 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
                  maxLength={60}
                />
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => prev.filter((_, idx) => idx !== i))}
                    className="text-text-muted hover:text-danger cursor-pointer px-1.5 text-body"
                    aria-label="Remove option"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {pollOptions.length < 4 && (
              <button
                type="button"
                onClick={() => setPollOptions((prev) => [...prev, ''])}
                className="text-[11px] text-accent font-sans font-semibold hover:underline cursor-pointer self-start mt-0.5"
              >
                + Add choice
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quoted Post Preview */}
      {quotedPost && (
        <div className="pl-11">
          <div className="border border-border-default rounded-xl p-3 bg-bg-elevated/50 relative">
            {onClearQuote && (
              <button
                type="button"
                onClick={onClearQuote}
                className="absolute top-2 right-2 text-text-muted hover:text-text-primary cursor-pointer text-caption"
                aria-label="Remove quote"
              >
                ✕
              </button>
            )}
            <div className="flex items-center gap-2 mb-1">
              <Avatar name={quotedPost.author.name} imageUrl={quotedPost.author.avatarUrl} size="sm" />
              <span className="text-caption font-semibold text-text-primary">{quotedPost.author.name}</span>
              <span className="text-[11px] text-text-muted font-mono">{toHandle(quotedPost.author.name, quotedPost.author.prepId)}</span>
              <span className="text-[11px] text-text-muted font-mono">· {formatRelativeTime(quotedPost.createdAt)}</span>
            </div>
            <p className="text-caption text-text-secondary line-clamp-3 whitespace-pre-wrap">
              {quotedPost.content}
            </p>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between border-t border-border-subtle/60 pt-2.5 pl-11">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            disabled={uploading || pendingAttachments.length >= 4}
            className="p-2 rounded-lg hover:bg-accent-dim text-accent transition-colors cursor-pointer disabled:opacity-35"
            title="Attach image or video (max 4)"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
          </button>
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={handleMediaUpload}
          />

          <button
            type="button"
            onClick={toggleCodeMode}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              isCodeMode ? 'bg-accent-dim text-accent border border-accent-border' : 'hover:bg-accent-dim text-accent'
            }`}
            title={isCodeMode ? 'Remove code snippet' : 'Attach code snippet'}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="16 18 22 12 16 6" />
              <polyline points="8 6 2 12 8 18" />
            </svg>
          </button>

          <button
            type="button"
            onClick={togglePollMode}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              isPollMode ? 'bg-accent-dim text-accent border border-accent-border' : 'hover:bg-accent-dim text-accent'
            }`}
            title={isPollMode ? 'Remove poll' : 'Create poll'}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="6" height="18" rx="1" />
              <rect x="11" y="8" width="6" height="13" rx="1" />
              <rect x="19" y="13" width="2" height="8" rx="1" />
            </svg>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-7 h-7" title={`${content.length}/1000`}>
            <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="none"
                stroke="var(--color-border-subtle)"
                strokeWidth="2.5"
              />
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="none"
                stroke={ringStroke}
                strokeWidth="2.5"
                strokeDasharray={`${charRatio * 94.2} 94.2`}
                strokeLinecap="round"
              />
            </svg>
            {content.length > 800 && (
              <span
                className={`absolute inset-0 flex items-center justify-center text-[8px] font-mono font-bold ${
                  content.length > 900 ? 'text-danger' : 'text-text-muted'
                }`}
              >
                {1000 - content.length}
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={!content.trim() || submitting || uploading}
            className="px-5 py-1.5 bg-accent disabled:opacity-40 text-text-inverse rounded-full text-caption font-sans font-bold hover:opacity-90 transition-opacity cursor-pointer"
          >
            {submitting ? 'Posting...' : quotedPost ? 'Quote Post' : 'Post'}
          </button>
        </div>
      </div>
    </form>
  );
}

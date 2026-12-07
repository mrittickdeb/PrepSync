import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Avatar from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import { PeerProfileInfo, PostInfo, socialService } from '@/services/social.service';
import { createDMThread, sendDMMessage } from '@/services/dm.service';
import { createRoom } from '@/services/room.service';
import { formatCompactCount, formatRelativeTime, toHandle } from './feedUtils';

interface PeerProfileModalProps {
  userId: string | null;
  currentUserId?: string;
  onClose: () => void;
  onFollowToggled: (userId: string, isFollowing: boolean) => void;
}

const DOMAIN_BADGES: Record<string, string> = {
  dsa: 'DSA',
  systemDesign: 'System Design',
  backend: 'Backend',
  conceptual: 'Conceptual CS',
  behavioural: 'Behavioural',
};

export default function PeerProfileModal({
  userId,
  currentUserId,
  onClose,
  onFollowToggled,
}: PeerProfileModalProps) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [profile, setProfile] = useState<PeerProfileInfo | null>(null);
  const [posts, setPosts] = useState<PostInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState<'dm' | 'room' | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setLoading(true);

    Promise.all([socialService.getPeerProfile(userId), socialService.getUserPosts(userId)])
      .then(([prof, userPosts]) => {
        if (!active) return;
        setProfile(prof);
        setPosts(userPosts);
      })
      .catch((err) => {
        console.error('Error loading peer profile:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [userId]);

  if (!userId) return null;

  const handleToggleFollow = async () => {
    if (!profile) return;
    try {
      const res = await socialService.followUser(profile._id);
      setProfile({
        ...profile,
        isFollowing: res.isFollowing,
        followersCount: res.followersCount,
      });
      onFollowToggled(profile._id, res.isFollowing);
    } catch {
      toast('error', 'Could not update follow status.');
    }
  };

  const handleMessagePeer = async () => {
    if (!profile || actionBusy) return;
    try {
      setActionBusy('dm');
      const { threadId } = await createDMThread(profile._id);
      onClose();
      navigate(`/dms/${threadId}`);
    } catch {
      toast('error', 'Could not start DM conversation.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleInviteToPeerRoom = async () => {
    if (!profile || actionBusy) return;
    try {
      setActionBusy('room');
      const room = await createRoom();
      const { threadId } = await createDMThread(profile._id);
      const joinUrl = `${window.location.origin}/room/${room.inviteCode}`;
      await sendDMMessage(
        threadId,
        `Hey ${profile.name}! Want to do a 1-on-1 mock interview together? Join my Peer Room: ${joinUrl}`,
      );
      toast('success', `Invite sent to ${profile.name}! Opening Peer Room...`);
      onClose();
      navigate(`/peer-room/${room.inviteCode}`);
    } catch {
      toast('error', 'Could not create Peer Room invite.');
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-bg-surface border border-border-default rounded-2xl max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl animate-modal-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border-subtle">
          <h3 className="text-heading text-text-primary font-sans font-semibold">Peer Profile</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-text-muted hover:text-text-primary hover:bg-bg-overlay cursor-pointer"
            aria-label="Close profile"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {loading || !profile ? (
          <div className="py-16 flex items-center justify-center">
            <p className="text-caption text-text-muted font-sans">Loading peer profile...</p>
          </div>
        ) : (
          <div className="overflow-y-auto p-5 flex flex-col gap-5">
            {/* Identity & Follow */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <Avatar name={profile.name} imageUrl={profile.avatarUrl} size="lg" />
                <div className="min-w-0">
                  <h4 className="text-title text-text-primary font-sans font-semibold truncate">
                    {profile.name}
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      const tag = toHandle(profile.name, profile.prepId);
                      navigator.clipboard?.writeText(tag);
                      toast('success', `Copied ${tag}`);
                    }}
                    className="text-caption text-accent font-mono hover:underline cursor-pointer text-left"
                    title="Click to copy PrepSync ID"
                  >
                    {toHandle(profile.name, profile.prepId)} 📋
                  </button>
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    {profile.goal && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-bg-elevated border border-border-subtle text-text-secondary font-sans capitalize">
                        Goal: {profile.goal}
                      </span>
                    )}
                    {profile.streak > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-warning-dim text-warning font-mono font-semibold">
                        {profile.streak}d streak
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {profile._id !== currentUserId && (
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  className={`px-4 py-1.5 rounded-full text-caption font-sans font-semibold border transition-colors cursor-pointer shrink-0 ${
                    profile.isFollowing
                      ? 'border-border-default text-text-secondary hover:border-danger hover:text-danger'
                      : 'border-accent bg-accent text-text-inverse hover:opacity-90'
                  }`}
                >
                  {profile.isFollowing ? 'Following' : 'Follow'}
                </button>
              )}
            </div>

            {/* Bio & Social Links */}
            {(profile.bio || profile.githubUrl || profile.linkedinUrl) && (
              <div className="flex flex-col gap-2">
                {profile.bio && (
                  <p className="text-caption text-text-secondary font-sans leading-relaxed">
                    {profile.bio}
                  </p>
                )}
                {(profile.githubUrl || profile.linkedinUrl) && (
                  <div className="flex items-center gap-3 text-[11px] font-mono">
                    {profile.githubUrl && (
                      <a
                        href={profile.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline"
                      >
                        GitHub ↗
                      </a>
                    )}
                    {profile.linkedinUrl && (
                      <a
                        href={profile.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline"
                      >
                        LinkedIn ↗
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Peer Collaboration Actions */}
            {profile._id !== currentUserId && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleMessagePeer}
                  disabled={Boolean(actionBusy)}
                  className="py-2 px-3 rounded-xl bg-bg-elevated hover:bg-bg-overlay border border-border-default text-caption font-sans font-semibold text-text-primary transition-colors cursor-pointer disabled:opacity-50"
                >
                  {actionBusy === 'dm' ? 'Opening...' : 'Message (DM)'}
                </button>
                <button
                  type="button"
                  onClick={handleInviteToPeerRoom}
                  disabled={Boolean(actionBusy)}
                  className="py-2 px-3 rounded-xl bg-accent-dim hover:bg-accent/20 border border-accent-border text-caption font-sans font-semibold text-accent transition-colors cursor-pointer disabled:opacity-50"
                >
                  {actionBusy === 'room' ? 'Inviting...' : 'Invite to Peer Room'}
                </button>
              </div>
            )}

            {/* Stats Row */}
            <div className="grid grid-cols-5 gap-2 bg-bg-elevated/60 border border-border-subtle rounded-xl p-3 text-center">
              <div>
                <p className="text-heading text-accent font-mono font-semibold">
                  {profile.readinessIndex?.overall ?? 0}
                </p>
                <p className="text-[10px] text-text-muted font-sans uppercase">Readiness</p>
              </div>
              <div>
                <p className="text-heading text-text-primary font-mono font-semibold">
                  {formatCompactCount(profile.followersCount)}
                </p>
                <p className="text-[10px] text-text-muted font-sans uppercase">Followers</p>
              </div>
              <div>
                <p className="text-heading text-text-primary font-mono font-semibold">
                  {formatCompactCount(profile.followingCount)}
                </p>
                <p className="text-[10px] text-text-muted font-sans uppercase">Following</p>
              </div>
              <div>
                <p className="text-heading text-text-primary font-mono font-semibold">
                  {formatCompactCount(profile.postsCount)}
                </p>
                <p className="text-[10px] text-text-muted font-sans uppercase">Posts</p>
              </div>
              <div>
                <p className="text-heading text-text-primary font-mono font-semibold">
                  {formatCompactCount(profile.videosCount)}
                </p>
                <p className="text-[10px] text-text-muted font-sans uppercase">Videos</p>
              </div>
            </div>

            {/* Target Domains */}
            {profile.targetDomains && profile.targetDomains.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-text-muted font-mono mr-1">Focus:</span>
                {profile.targetDomains.map((d) => (
                  <span
                    key={d}
                    className="text-[11px] px-2.5 py-0.5 rounded-full bg-accent-dim text-accent border border-accent-border font-sans font-medium"
                  >
                    {DOMAIN_BADGES[d] || d}
                  </span>
                ))}
              </div>
            )}

            {/* Recent Posts */}
            <div className="flex flex-col gap-2">
              <h5 className="text-caption font-mono uppercase tracking-wider text-text-muted">
                Recent Posts
              </h5>
              {posts.length === 0 ? (
                <p className="text-caption text-text-muted italic py-4 text-center border border-border-subtle rounded-xl">
                  No public posts yet.
                </p>
              ) : (
                <div className="border border-border-subtle rounded-xl divide-y divide-border-subtle">
                  {posts.slice(0, 8).map((p) => (
                    <div key={p._id} className="p-3.5 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[11px] text-text-muted font-mono">
                        <span>{p.category || 'General'}</span>
                        <span>{formatRelativeTime(p.createdAt)}</span>
                      </div>
                      <p className="text-caption text-text-primary whitespace-pre-wrap">{p.content}</p>
                      <div className="flex items-center gap-4 text-[11px] text-text-muted font-mono pt-1">
                        <span>♥ {p.likes.length}</span>
                        <span>↻ {(p.reposts || []).length}</span>
                        <span>💬 {p.commentsCount}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

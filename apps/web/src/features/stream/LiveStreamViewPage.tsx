import '@livekit/components-styles';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useTracks,
  useChat,
  TrackToggle,
  useParticipants,
  VideoTrack,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import PageWrapper from '@/components/layout/PageWrapper';
import Spinner from '@/components/ui/Spinner';
import Avatar from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import { streamService, StreamInfo } from '@/services/stream.service';
import { socialService } from '@/services/social.service';
import { getLiveKitToken } from '@/services/livekit.service';
import api, { setAccessToken } from '@/services/api';
import PeerProfileModal from '@/features/feed/PeerProfileModal';
import { formatCompactCount } from '@/features/feed/feedUtils';
import { useAuthStore } from '@/stores/authStore';

const LIVEKIT_URL = import.meta.env.VITE_LIVEKIT_URL || 'wss://your-livekit-server-url';
const QUICK_EMOTES = ['🔥', '👏', '💡', '🚀', '✅'] as const;

function formatElapsed(startedAt: string): string {
  const diffSecs = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  const hrs = Math.floor(diffSecs / 3600);
  const mins = Math.floor((diffSecs % 3600) / 60);
  const secs = diffSecs % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function LiveStreamViewPage() {
  const { streamId } = useParams<{ streamId: string }>();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const { toast } = useToast();

  const [stream, setStream] = useState<StreamInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState('');
  const [tokenLoading, setTokenLoading] = useState(false);
  const [ended, setEnded] = useState(false);

  const [chatOpen, setChatOpen] = useState(true);
  const [isFollowingHost, setIsFollowingHost] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [elapsed, setElapsed] = useState('00:00');
  const [liveCount, setLiveCount] = useState(0);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!streamId) return;
    const hashToken = window.location.hash.match(/token=([^&]+)/)?.[1];
    if (hashToken) {
      setAccessToken(decodeURIComponent(hashToken));
      if (!currentUser) {
        api
          .get('/users/me')
          .then(({ data }) => setUser(data))
          .catch(() => {});
      }
    }
    fetchStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamId]);

  useEffect(() => {
    if (!stream || ended) return;
    setElapsed(formatElapsed(stream.createdAt));
    const interval = setInterval(() => {
      setElapsed(formatElapsed(stream.createdAt));
    }, 1000);
    return () => clearInterval(interval);
  }, [stream, ended]);

  const fetchStream = async () => {
    if (!streamId) return;
    try {
      setLoading(true);
      const data = await streamService.getStream(streamId);
      setStream(data);
      setLiveCount(data.viewers || 1);
      if (currentUser?._id && data.host?.followers) {
        setIsFollowingHost(data.host.followers.includes(currentUser._id));
      }

      if (data.status === 'ended') {
        setEnded(true);
        return;
      }

      setTokenLoading(true);
      const { token: tk } = await getLiveKitToken(data.roomName);
      setToken(tk);
    } catch (error) {
      console.error('Error fetching stream:', error);
      toast('error', 'Could not connect to live stream.');
    } finally {
      setLoading(false);
      setTokenLoading(false);
    }
  };

  const handleEndStream = async () => {
    if (!stream) return;
    try {
      await streamService.endStream(stream._id);
      setEnded(true);
      toast('success', 'Stream ended');
    } catch {
      toast('error', 'Failed to end stream.');
    }
  };

  const handleShareStream = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast('success', 'Stream link copied!');
    } catch {
      toast('warning', 'Copy failed.');
    }
  };

  const handleFollowHost = async () => {
    if (!stream) return;
    try {
      const res = await socialService.followUser(stream.host._id);
      setIsFollowingHost(res.isFollowing);
      toast('success', res.isFollowing ? `Following ${stream.host.name}` : 'Unfollowed');
    } catch {
      toast('error', 'Could not update follow status.');
    }
  };

  const isHost = Boolean(stream && currentUser && stream.host._id === currentUser._id);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-base">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!stream) {
    return (
      <PageWrapper>
        <div className="py-12 text-center flex flex-col gap-4 max-w-md mx-auto">
          <h2 className="text-display text-text-primary font-sans font-semibold">Stream Not Found</h2>
          <p className="text-body text-text-secondary font-sans">
            This stream does not exist or has been removed.
          </p>
          <Link to="/community/live" className="text-accent font-sans font-medium hover:underline">
            ← Back to Live Directory
          </Link>
        </div>
      </PageWrapper>
    );
  }

  if (ended) {
    return (
      <PageWrapper>
        <div className="py-16 text-center flex flex-col items-center gap-4 max-w-md mx-auto">
          <div className="w-16 h-16 rounded-full bg-bg-surface border border-border-subtle flex items-center justify-center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-text-muted">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
          </div>
          <h2 className="text-display text-text-primary font-sans font-semibold">Broadcast Ended</h2>
          <p className="text-body text-text-secondary font-sans">
            "{stream.title}" by {stream.host.name} has concluded.
          </p>
          {stream.peakViewers !== undefined && (
            <p className="text-caption font-mono text-text-muted">
              Peak concurrent viewers: {formatCompactCount(stream.peakViewers)}
            </p>
          )}
          <Link
            to="/community/live"
            className="mt-2 px-5 py-2 rounded-full bg-accent text-text-inverse text-caption font-sans font-bold hover:opacity-90"
          >
            ← Back to Live Directory
          </Link>
        </div>
      </PageWrapper>
    );
  }

  if (tokenLoading || !token) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-bg-base gap-4">
        <Spinner size="lg" />
        <p className="text-caption text-text-secondary font-sans">Connecting to broadcast studio...</p>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-bg-base overflow-hidden">
      {/* Top Kick-style Broadcast Header */}
      <header className="h-14 flex items-center justify-between gap-3 px-4 border-b border-border-subtle bg-bg-surface shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/community/live')}
            className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-overlay transition-colors cursor-pointer shrink-0"
            title="Back to Live Directory"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <span className="flex items-center gap-1.5 bg-danger text-white px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </span>
          <span className="text-[11px] font-mono text-text-muted hidden sm:inline shrink-0">
            {elapsed}
          </span>
          <h1 className="text-body text-text-primary font-sans font-semibold truncate">
            {stream.title}
          </h1>
          {stream.category && stream.category !== 'General' && (
            <span className="hidden md:inline text-[10px] px-2 py-0.5 rounded-full bg-accent-dim text-accent border border-accent-border font-mono font-semibold shrink-0">
              {stream.category}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-[11px] text-text-primary font-mono bg-bg-elevated border border-border-subtle px-2.5 py-1 rounded-full flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-success" />
            {formatCompactCount(liveCount)} watching
          </span>

          <button
            type="button"
            onClick={handleShareStream}
            className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-bg-elevated hover:bg-bg-overlay border border-border-subtle text-caption text-text-secondary hover:text-text-primary font-sans font-medium cursor-pointer"
          >
            Share
          </button>

          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-caption font-sans font-semibold border cursor-pointer transition-colors ${
              chatOpen
                ? 'bg-accent-dim border-accent-border text-accent'
                : 'bg-bg-elevated border-border-subtle text-text-secondary hover:text-text-primary'
            }`}
          >
            {chatOpen ? 'Hide Chat' : 'Show Chat'}
          </button>

          {isHost && !confirmEnd && (
            <button
              type="button"
              onClick={() => setConfirmEnd(true)}
              className="px-3.5 py-1.5 bg-danger hover:opacity-90 text-white rounded-full text-caption font-sans font-bold cursor-pointer"
            >
              End Stream
            </button>
          )}

          {isHost && confirmEnd && (
            <div className="flex items-center gap-2 bg-danger-dim border border-danger/40 rounded-full px-3 py-1 text-caption">
              <span className="text-danger font-semibold">End?</span>
              <button type="button" onClick={handleEndStream} className="text-danger font-bold hover:underline cursor-pointer">
                Yes
              </button>
              <button type="button" onClick={() => setConfirmEnd(false)} className="text-text-secondary cursor-pointer">
                No
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main LiveKit Room */}
      <LiveKitRoom
        token={token}
        serverUrl={LIVEKIT_URL}
        connect={true}
        audio={isHost}
        video={isHost}
        className="flex-1 flex overflow-hidden"
        onDisconnected={() => {
          if (!isHost) {
            toast('warning', 'Disconnected from stream.');
          }
        }}
      >
        <RoomAudioRenderer />
        <StreamTheaterContent
          stream={stream}
          isHost={isHost}
          chatOpen={chatOpen}
          isFollowingHost={isFollowingHost}
          onCloseChat={() => setChatOpen(false)}
          onFollowHost={handleFollowHost}
          onHostClick={() => setProfileUserId(stream.host._id)}
          onViewerCountChange={(count) => setLiveCount(count)}
          onPinUpdated={(msg) => setStream((prev) => (prev ? { ...prev, pinnedMessage: msg } : prev))}
        />
      </LiveKitRoom>

      <PeerProfileModal
        userId={profileUserId}
        currentUserId={currentUser?._id}
        onClose={() => setProfileUserId(null)}
        onFollowToggled={(_uid, nextState) => setIsFollowingHost(nextState)}
      />
    </div>
  );
}

interface StreamTheaterContentProps {
  stream: StreamInfo;
  isHost: boolean;
  chatOpen: boolean;
  isFollowingHost: boolean;
  onCloseChat: () => void;
  onFollowHost: () => void;
  onHostClick: () => void;
  onViewerCountChange: (count: number) => void;
  onPinUpdated: (msg: string) => void;
}

function StreamTheaterContent({
  stream,
  isHost,
  chatOpen,
  isFollowingHost,
  onCloseChat,
  onFollowHost,
  onHostClick,
  onViewerCountChange,
  onPinUpdated,
}: StreamTheaterContentProps) {
  const { toast } = useToast();
  const stageRef = useRef<HTMLDivElement>(null);
  const participants = useParticipants();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );

  const { chatMessages, send: sendChat } = useChat();
  const [chatInput, setChatInput] = useState('');
  const [pinDraft, setPinDraft] = useState('');
  const [showPinInput, setShowPinInput] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  // Sync live participant count with header & backend (host syncs DB)
  useEffect(() => {
    const count = Math.max(1, participants.length);
    onViewerCountChange(count);

    if (!isHost) return;
    const timer = setTimeout(() => {
      streamService.syncViewers(stream._id, count).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [participants.length, isHost, stream._id]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChat(chatInput.trim());
    setChatInput('');
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await streamService.pinMessage(stream._id, pinDraft.trim());
      onPinUpdated(res.pinnedMessage);
      setShowPinInput(false);
      setPinDraft('');
      toast('success', res.pinnedMessage ? 'Pinned message updated' : 'Pinned message cleared');
    } catch {
      toast('error', 'Failed to update pinned message');
    }
  };

  const toggleFullscreen = () => {
    if (!stageRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      stageRef.current.requestFullscreen().catch(() => {});
    }
  };

  const screenTrack = tracks.find(
    (t) => t.source === Track.Source.ScreenShare && t.publication?.track,
  );
  const cameraTrack = tracks.find(
    (t) => t.source === Track.Source.Camera && t.publication?.track,
  );
  const mainTrack = screenTrack || cameraTrack;

  return (
    <div className="flex-1 flex overflow-hidden relative">
      {/* Left Stage + Info Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Video Stage */}
        <div
          ref={stageRef}
          className="relative bg-black w-full aspect-video lg:aspect-auto lg:flex-1 min-h-[260px] flex items-center justify-center overflow-hidden"
        >
          {mainTrack && mainTrack.publication?.track ? (
            <VideoTrack
              trackRef={{ ...mainTrack, publication: mainTrack.publication }}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 p-6 text-center">
              <Avatar name={stream.host.name} imageUrl={stream.host.avatarUrl} size="lg" />
              <p className="text-caption text-text-secondary font-sans">
                {isHost
                  ? 'Turn on your camera or share your screen using the controls below.'
                  : `Waiting for ${stream.host.name} to share camera or screen...`}
              </p>
            </div>
          )}

          {/* Host Camera Picture-in-Picture when Screen Sharing */}
          {screenTrack && cameraTrack && cameraTrack.publication?.track && (
            <div className="absolute bottom-16 right-4 w-36 sm:w-48 aspect-video rounded-xl overflow-hidden border-2 border-accent shadow-2xl bg-black z-10">
              <VideoTrack
                trackRef={{ ...cameraTrack, publication: cameraTrack.publication }}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="absolute top-3 right-3 px-2.5 py-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white text-[11px] font-mono cursor-pointer transition-colors"
            title="Toggle fullscreen"
          >
            Fullscreen
          </button>

          {/* Host Broadcast Controls */}
          {isHost && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2.5 bg-bg-surface/90 backdrop-blur-md border border-border-default rounded-full px-4 py-2 shadow-xl z-20">
              <TrackToggle
                source={Track.Source.Microphone}
                className="w-10 h-10 rounded-full bg-bg-elevated hover:bg-bg-overlay border border-border-subtle flex items-center justify-center text-text-primary transition-colors cursor-pointer"
              />
              <TrackToggle
                source={Track.Source.Camera}
                className="w-10 h-10 rounded-full bg-bg-elevated hover:bg-bg-overlay border border-border-subtle flex items-center justify-center text-text-primary transition-colors cursor-pointer"
              />
              <TrackToggle
                source={Track.Source.ScreenShare}
                className="w-10 h-10 rounded-full bg-bg-elevated hover:bg-bg-overlay border border-border-subtle flex items-center justify-center text-text-primary transition-colors cursor-pointer"
              />
            </div>
          )}
        </div>

        {/* Stream Info Deck Below Stage */}
        <div className="bg-bg-surface border-t border-border-subtle p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <button type="button" onClick={onHostClick} className="cursor-pointer shrink-0">
              <Avatar name={stream.host.name} imageUrl={stream.host.avatarUrl} size="md" />
            </button>
            <div className="min-w-0 flex flex-col gap-1">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={onHostClick}
                  className="text-body text-text-primary font-sans font-bold hover:underline cursor-pointer"
                >
                  {stream.host.name}
                </button>
                {stream.host.readinessIndex?.overall !== undefined && (
                  <span className="text-[10px] bg-accent-dim text-accent border border-accent-border px-1.5 py-0.2 rounded-full font-mono font-semibold">
                    Score {stream.host.readinessIndex.overall}
                  </span>
                )}
              </div>
              {stream.description && (
                <p className="text-caption text-text-secondary font-sans line-clamp-2">
                  {stream.description}
                </p>
              )}
              {stream.tags && stream.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {stream.tags.map((tag) => (
                    <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full bg-bg-elevated text-text-muted font-mono">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {!isHost && (
            <button
              type="button"
              onClick={onFollowHost}
              className={`px-5 py-2 rounded-full text-caption font-sans font-bold border transition-colors cursor-pointer shrink-0 self-start sm:self-auto ${
                isFollowingHost
                  ? 'border-border-default text-text-secondary hover:border-danger hover:text-danger'
                  : 'border-accent bg-accent text-text-inverse hover:opacity-90'
              }`}
            >
              {isFollowingHost ? 'Following' : 'Follow Host'}
            </button>
          )}
        </div>
      </div>

      {/* Kick-style Live Chat Panel */}
      {chatOpen && (
        <aside className="fixed inset-y-14 right-0 w-full sm:w-80 lg:static lg:inset-auto border-l border-border-subtle bg-bg-surface flex flex-col shrink-0 z-30">
          <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between">
            <h4 className="text-caption text-text-primary font-sans font-bold flex items-center gap-2 uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-success" />
              Stream Chat
            </h4>
            <div className="flex items-center gap-2">
              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    setPinDraft(stream.pinnedMessage || '');
                    setShowPinInput((v) => !v);
                  }}
                  className="text-[11px] font-mono text-accent hover:underline cursor-pointer"
                >
                  Pin
                </button>
              )}
              <button
                type="button"
                onClick={onCloseChat}
                className="lg:hidden text-text-muted hover:text-text-primary cursor-pointer"
                aria-label="Close chat"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Host Pin Editor */}
          {isHost && showPinInput && (
            <form onSubmit={handleSavePin} className="p-3 border-b border-border-subtle bg-bg-elevated/60 flex flex-col gap-2">
              <input
                type="text"
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value)}
                placeholder="Pin a problem link or note (empty to clear)..."
                maxLength={300}
                className="bg-bg-surface border border-border-subtle rounded-md px-2.5 py-1.5 text-[11px] text-text-primary focus:outline-none focus:border-accent font-sans"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPinInput(false)}
                  className="text-[11px] text-text-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-accent text-text-inverse text-[11px] font-semibold cursor-pointer"
                >
                  Save Pin
                </button>
              </div>
            </form>
          )}

          {/* Pinned Banner */}
          {stream.pinnedMessage && (
            <div className="px-3.5 py-2.5 bg-accent-dim/40 border-b border-accent-border text-[11px] text-text-primary font-sans">
              <span className="text-accent font-mono font-bold uppercase mr-1.5">Pinned:</span>
              <span className="break-words">{stream.pinnedMessage}</span>
            </div>
          )}

          {/* Chat Feed */}
          <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-2.5">
            {chatMessages.length === 0 ? (
              <p className="text-caption text-text-muted font-sans italic text-center py-8">
                Welcome to the live chat! Say hi or drop a question.
              </p>
            ) : (
              chatMessages.map((msg, i) => {
                const msgIsHost = msg.from?.identity === stream.host._id;
                return (
                  <div key={i} className="flex flex-col gap-0.5 text-caption leading-snug break-words">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {msgIsHost && (
                        <span className="px-1.5 py-0.2 rounded bg-danger text-white text-[9px] font-mono font-bold uppercase">
                          HOST
                        </span>
                      )}
                      <span className={`font-sans font-bold ${msgIsHost ? 'text-danger' : 'text-accent'}`}>
                        {msg.from?.name || 'Peer'}
                      </span>
                      <span className="text-[9px] text-text-muted font-mono">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-text-primary font-sans">{msg.message}</p>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Emotes + Input */}
          <div className="border-t border-border-subtle p-3 flex flex-col gap-2 bg-bg-base/40">
            <div className="flex items-center justify-between px-1">
              {QUICK_EMOTES.map((emote) => (
                <button
                  key={emote}
                  type="button"
                  onClick={() => sendChat(emote)}
                  className="px-2 py-1 rounded-md hover:bg-bg-overlay text-body cursor-pointer transition-transform hover:scale-110"
                >
                  {emote}
                </button>
              ))}
            </div>

            <form onSubmit={handleSendChat} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Send a message..."
                maxLength={400}
                className="flex-1 bg-bg-elevated border border-border-subtle rounded-full px-3.5 py-1.5 text-caption text-text-primary focus:outline-none focus:border-accent font-sans"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="px-3.5 py-1.5 bg-accent disabled:opacity-40 text-text-inverse rounded-full text-caption font-sans font-bold cursor-pointer"
              >
                Chat
              </button>
            </form>
          </div>
        </aside>
      )}
    </div>
  );
}

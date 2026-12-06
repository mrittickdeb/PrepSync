import { useEffect, useRef, useState, useCallback } from 'react';
import { Avatar } from '@/components/ui';
import { connectSocket } from '@/services/socket';

export interface DMCallProps {
  threadId: string;
  partnerId?: string;
  partnerName: string;
  partnerPrepId?: string;
  partnerAvatar?: string;
  mode: 'audio' | 'video';
  isCaller: boolean;
  callId: string;
  currentUserId: string;
  onClose: (reason?: string) => void;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    ...(import.meta.env.VITE_TURN_URL
      ? [
          {
            urls: import.meta.env.VITE_TURN_URL,
            ...(import.meta.env.VITE_TURN_USERNAME
              ? { username: import.meta.env.VITE_TURN_USERNAME }
              : {}),
            ...(import.meta.env.VITE_TURN_CREDENTIAL
              ? { credential: import.meta.env.VITE_TURN_CREDENTIAL }
              : {}),
          },
        ]
      : []),
  ],
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export default function DMCallModal({
  threadId,
  partnerId,
  partnerName,
  partnerPrepId,
  partnerAvatar,
  mode,
  isCaller,
  callId,
  currentUserId,
  onClose,
}: DMCallProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const mediaPromiseRef = useRef<Promise<void> | null>(null);
  const remoteConnectedRef = useRef(false);

  const [status, setStatus] = useState<'ringing' | 'connecting' | 'connected'>(
    isCaller ? 'ringing' : 'connecting',
  );
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(mode === 'video');
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');

  const cleanup = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    const socket = connectSocket();
    socket.emit('dm:call-leave', { threadId });
    socket.off('dm:call-accept');
    socket.off('dm:call-decline');
    socket.off('dm:call-end');
    socket.off('dm:call-peer-joined');
    socket.off('dm:call-peer-left');
    socket.off('dm:webrtc-offer');
    socket.off('dm:webrtc-answer');
    socket.off('dm:webrtc-ice');
  }, [threadId]);

  const createPeerConnection = useCallback(async () => {
    if (pcRef.current) return pcRef.current;

    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcRef.current = pc;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }

    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      if (event.track.kind === 'video') {
        setHasRemoteVideo(true);
      }
      const tracks = stream.getTracks();
      if (!tracks.includes(event.track)) {
        stream.addTrack(event.track);
      }
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = new MediaStream(stream.getTracks());
        remoteVideoRef.current.play().catch(() => {});
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = stream;
        remoteAudioRef.current.play().catch(() => {});
      }
      remoteConnectedRef.current = true;
      setStatus('connected');
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        connectSocket().emit('dm:webrtc-ice', {
          threadId,
          candidate: event.candidate,
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        remoteConnectedRef.current = true;
        setStatus('connected');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setError('Peer connection interrupted.');
      }
    };

    return pc;
  }, [threadId]);

  const initiateOffer = useCallback(async () => {
    try {
      setStatus('connecting');
      if (mediaPromiseRef.current) await mediaPromiseRef.current;
      const pc = await createPeerConnection();
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      connectSocket().emit('dm:webrtc-offer', { threadId, offer });
    } catch (err) {
      console.error('[DM WebRTC] Offer failed:', err);
    }
  }, [createPeerConnection, threadId]);

  useEffect(() => {
    const startMedia = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          'Camera/microphone requires HTTPS or localhost in this browser. Signaling is still active.',
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video:
            mode === 'video'
              ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
              : false,
        });
        localStreamRef.current = stream;
        if (localVideoRef.current && mode === 'video') {
          localVideoRef.current.srcObject = stream;
        }
      } catch {
        setError('Microphone or camera permission was denied.');
      }
    };

    mediaPromiseRef.current = startMedia();

    const socket = connectSocket();
    socket.emit('dm:call-join', { threadId, userId: currentUserId });

    socket.on('dm:call-accept', async (data: { callId: string }) => {
      if (data.callId && data.callId !== callId) return;
      await initiateOffer();
    });

    socket.on('dm:call-peer-joined', async () => {
      if (isCaller) {
        await initiateOffer();
      }
    });

    socket.on('dm:call-decline', (data: { callId: string }) => {
      if (data.callId && data.callId !== callId) return;
      cleanup();
      onClose(`${partnerName} declined the call.`);
    });

    socket.on('dm:call-end', () => {
      cleanup();
      onClose('Call ended.');
    });

    socket.on('dm:call-peer-left', () => {
      if (remoteConnectedRef.current) {
        cleanup();
        onClose(`${partnerName} left the call.`);
      }
    });

    socket.on('dm:webrtc-offer', async (data: { offer: RTCSessionDescriptionInit }) => {
      try {
        setStatus('connecting');
        if (mediaPromiseRef.current) await mediaPromiseRef.current;
        const pc = await createPeerConnection();
        await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('dm:webrtc-answer', { threadId, answer });
      } catch (err) {
        console.error('[DM WebRTC] Answer failed:', err);
      }
    });

    socket.on('dm:webrtc-answer', async (data: { answer: RTCSessionDescriptionInit }) => {
      try {
        const pc = pcRef.current;
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
        }
      } catch (err) {
        console.error('[DM WebRTC] Set answer failed:', err);
      }
    });

    socket.on('dm:webrtc-ice', async (data: { candidate: RTCIceCandidateInit }) => {
      try {
        const pc = pcRef.current;
        if (pc && data.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
      } catch (err) {
        console.error('[DM WebRTC] ICE error:', err);
      }
    });

    return () => {
      cleanup();
    };
  }, [callId, cleanup, createPeerConnection, currentUserId, initiateOffer, isCaller, mode, onClose, partnerName, threadId]);

  useEffect(() => {
    if (status !== 'connected') return;
    const timer = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => {
    if (videoEnabled && localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = new MediaStream(
        localStreamRef.current.getVideoTracks().concat(localStreamRef.current.getAudioTracks()),
      );
      localVideoRef.current.play().catch(() => {});
    }
  }, [videoEnabled]);

  useEffect(() => {
    if (hasRemoteVideo && remoteVideoRef.current?.srcObject) {
      remoteVideoRef.current.play().catch(() => {});
    }
  }, [hasRemoteVideo]);

  const handleToggleAudio = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setAudioEnabled(track.enabled);
    }
  };

  const handleToggleVideo = async () => {
    const existing = localStreamRef.current?.getVideoTracks()[0];
    if (existing) {
      const nextEnabled = !existing.enabled;
      existing.enabled = nextEnabled;
      setVideoEnabled(nextEnabled);
      if (nextEnabled && localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
        localVideoRef.current.play().catch(() => {});
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access requires HTTPS or localhost in this browser.');
      return;
    }

    try {
      setError('');
      let camStream: MediaStream;
      try {
        camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        });
      } catch {
        camStream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) {
        setError('No camera device found.');
        return;
      }
      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream();
      }
      localStreamRef.current.addTrack(newTrack);
      setVideoEnabled(true);

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = new MediaStream(localStreamRef.current.getTracks());
        localVideoRef.current.play().catch(() => {});
      }
      if (pcRef.current) {
        pcRef.current.addTrack(newTrack, localStreamRef.current);
        const offer = await pcRef.current.createOffer();
        await pcRef.current.setLocalDescription(offer);
        connectSocket().emit('dm:webrtc-offer', { threadId, offer });
      }
    } catch {
      setError('Could not enable camera. Check browser camera permissions.');
    }
  };

  const handleHangUp = () => {
    connectSocket().emit('dm:call-end', {
      threadId,
      targetUserId: partnerId,
      callId,
    });
    cleanup();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <audio ref={remoteAudioRef} autoPlay playsInline />
      <div className="w-full max-w-2xl bg-bg-surface border border-border-default rounded-3xl overflow-hidden shadow-2xl flex flex-col">
        {/* Top bar */}
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={partnerName} imageUrl={partnerAvatar} size="sm" />
            <div className="min-w-0">
              <p className="text-body font-semibold text-text-primary truncate">{partnerName}</p>
              <p className="text-caption text-accent font-mono truncate">
                {partnerPrepId ? `${partnerPrepId} · ` : ''}
                {status === 'connected'
                  ? `Connected · ${formatDuration(elapsed)}`
                  : status === 'ringing'
                    ? `Calling (${mode})...`
                    : 'Connecting...'}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-bg-elevated border border-border-default text-text-secondary uppercase">
            {videoEnabled || hasRemoteVideo ? 'Video Chat' : 'Audio Call'}
          </span>
        </div>

        {/* Media stage */}
        <div className="relative bg-bg-base min-h-[320px] sm:min-h-[380px] flex items-center justify-center overflow-hidden">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={
              hasRemoteVideo
                ? 'w-full h-full max-h-[60vh] object-cover'
                : 'hidden'
            }
          />

          {!hasRemoteVideo && (
            <div className="flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="relative">
                <Avatar name={partnerName} imageUrl={partnerAvatar} size="lg" />
                {status !== 'connected' && (
                  <span className="absolute -inset-2 rounded-full border-2 border-accent/40 animate-ping" />
                )}
              </div>
              <p className="text-heading font-semibold text-text-primary">{partnerName}</p>
              <p className="text-caption text-text-muted">
                {status === 'connected'
                  ? `Audio connected · ${formatDuration(elapsed)}`
                  : status === 'ringing'
                    ? 'Ringing peer...'
                    : 'Establishing secure WebRTC link...'}
              </p>
            </div>
          )}

          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={
              videoEnabled
                ? 'absolute bottom-3 right-3 w-28 sm:w-36 aspect-[3/4] sm:aspect-video rounded-2xl object-cover border border-border-default shadow-lg bg-black -scale-x-100'
                : 'hidden'
            }
          />

          {error && (
            <div className="absolute top-3 left-3 right-3 px-3.5 py-2 rounded-xl bg-danger/15 border border-danger/40 text-xs text-danger text-center">
              {error}
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="px-6 py-4 bg-bg-surface border-t border-border-subtle flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={handleToggleAudio}
            className={`px-4 py-2.5 rounded-full text-sm font-medium border transition-colors cursor-pointer ${
              audioEnabled
                ? 'bg-bg-elevated border-border-default text-text-primary hover:border-accent'
                : 'bg-danger/15 border-danger text-danger'
            }`}
          >
            {audioEnabled ? '🎙️ Mute' : '🔇 Unmute'}
          </button>

          <button
            type="button"
            onClick={handleToggleVideo}
            className={`px-4 py-2.5 rounded-full text-sm font-medium border transition-colors cursor-pointer ${
              videoEnabled
                ? 'bg-accent/15 border-accent text-accent'
                : 'bg-bg-elevated border-border-default text-text-primary hover:border-accent'
            }`}
          >
            {videoEnabled ? '📹 Cam On' : '📷 Cam Off'}
          </button>

          <button
            type="button"
            onClick={handleHangUp}
            className="px-5 py-2.5 rounded-full text-sm font-semibold bg-danger text-white hover:opacity-90 transition-opacity cursor-pointer"
          >
            End Call
          </button>
        </div>
      </div>
    </div>
  );
}

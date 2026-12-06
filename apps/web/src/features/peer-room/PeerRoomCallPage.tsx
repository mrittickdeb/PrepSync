import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { setAccessToken } from '@/services/api';
import { getRoomByCode } from '@/services/room.service';
import { connectSocket } from '@/services/socket';
import { useAuthStore } from '@/stores/authStore';
import { Spinner } from '@/components/ui';
import VideoCall from './VideoCall';

export default function PeerRoomCallPage() {
  const { inviteCode = '' } = useParams<{ inviteCode: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [roomId, setRoomId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const hashToken = window.location.hash.match(/token=([^&]+)/)?.[1];
      if (hashToken) {
        setAccessToken(decodeURIComponent(hashToken));
      }
      try {
        if (!user) {
          const { data: me } = await api.get('/users/me');
          if (mounted) setUser(me);
        }
        const room = await getRoomByCode(inviteCode.toUpperCase());
        if (mounted) {
          setRoomId(room.roomId);
          const socket = connectSocket();
          socket.emit('room:join', {
            roomId: room.roomId,
            displayName: user?.name || 'Peer',
          });
        }
      } catch {
        if (mounted) setError('Could not connect to Peer Room video call.');
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, [inviteCode, user, setUser]);

  if (error) {
    return (
      <div className="min-h-screen bg-bg-base flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-danger text-sm">{error}</p>
        <button
          type="button"
          onClick={() => navigate('/peer-room')}
          className="px-4 py-2 rounded-lg bg-accent text-text-inverse text-sm font-semibold"
        >
          Back to Peer Room
        </button>
      </div>
    );
  }

  if (!roomId) {
    return (
      <div className="min-h-screen bg-bg-base flex flex-col items-center justify-center gap-3 text-text-secondary">
        <Spinner size="lg" />
        <p className="text-sm font-sans">Joining Peer Room {inviteCode} video...</p>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-bg-base p-3 flex flex-col">
      <div className="flex items-center justify-between mb-2 px-1">
        <span className="text-sm font-mono text-accent">Peer Room: {inviteCode}</span>
        <button
          type="button"
          onClick={() => navigate(`/peer-room/${inviteCode}`)}
          className="px-3 py-1 rounded-lg bg-bg-elevated border border-border-default text-xs text-text-primary"
        >
          Open Full Web Room
        </button>
      </div>
      <div className="flex-1 min-h-0">
        <VideoCall roomId={roomId} displayName={user?.name || 'Peer'} />
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { setAccessToken } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { Spinner } from '@/components/ui';
import GroupCall from './GroupCall';

export default function GroupCallPage() {
  const { groupId = 'dsa' } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [ready, setReady] = useState(false);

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
      } catch {
        // GroupCall handles unauthorized fallback
      } finally {
        if (mounted) setReady(true);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, [user, setUser]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-bg-base flex flex-col items-center justify-center gap-3 text-text-secondary">
        <Spinner size="lg" />
        <p className="text-sm font-sans">Joining {groupId} Study Lounge call...</p>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-bg-base overflow-hidden flex flex-col">
      <GroupCall
        roomName={`group-${groupId}`}
        onLeave={() => navigate(`/groups/${groupId}`)}
      />
    </div>
  );
}

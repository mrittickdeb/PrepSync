import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { setAccessToken } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { listDMThreads, type DMPartner } from '@/services/dm.service';
import DMCallModal from './DMCallModal';
import { Spinner } from '@/components/ui';

export default function DMCallPage() {
  const { threadId = '' } = useParams<{ threadId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const [partner, setPartner] = useState<DMPartner | null>(null);
  const [ready, setReady] = useState(false);

  const mode = searchParams.get('mode') === 'audio' ? 'audio' : 'video';
  const isCaller = searchParams.get('role') !== 'callee';
  const callId = searchParams.get('callId') || `call-${threadId}`;

  useEffect(() => {
    let mounted = true;
    const bootstrap = async () => {
      // Support opening a live mobile Chrome Custom Tab DM call with #token=...
      const hashToken = window.location.hash.match(/token=([^&]+)/)?.[1];
      if (hashToken) {
        setAccessToken(decodeURIComponent(hashToken));
      }

      try {
        if (!user) {
          const { data: me } = await api.get('/users/me');
          if (mounted) setUser(me);
        }
        const { threads } = await listDMThreads();
        const found = threads.find((t) => t.threadId === threadId);
        if (mounted && found?.partner) {
          setPartner(found.partner);
        }
      } catch {
        // Leave fallback partner label
      } finally {
        if (mounted) setReady(true);
      }
    };

    bootstrap();
    return () => {
      mounted = false;
    };
  }, [threadId, user, setUser]);

  if (!ready || !user) {
    return (
      <div className="min-h-screen bg-bg-base flex flex-col items-center justify-center gap-3 text-text-secondary">
        <Spinner size="lg" />
        <p className="text-sm font-sans">Joining live DM call...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-base">
      <DMCallModal
        threadId={threadId}
        partnerId={partner?._id}
        partnerName={partner?.name || 'Peer'}
        partnerPrepId={partner?.prepId}
        partnerAvatar={partner?.avatarUrl}
        mode={mode}
        isCaller={isCaller}
        callId={callId}
        currentUserId={user._id}
        onClose={() => navigate(threadId ? `/dms/${threadId}` : '/dms')}
      />
    </div>
  );
}

import { Suspense, useState, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { SessionConfigModal } from '@/features/ai-room';
import { Avatar } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { useNotificationStore } from '@/stores/notificationStore';
import { useThemeStore } from '@/stores/themeStore';
import { connectSocket } from '@/services/socket';
import { prefetchCoreRoutes } from '@/routes';

interface IncomingCall {
  threadId: string;
  callId: string;
  mode: 'audio' | 'video';
  caller: { _id: string; name: string; prepId?: string; avatarUrl?: string };
}

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/ai-room': 'AI Interview',
  '/peer-room': 'Peer Room',
  '/groups': 'Domain Groups',
  '/dms': 'Messages',
  '/history': 'Session History',
  '/settings': 'Settings',
};

export default function AppLayout() {
  const location = useLocation();
  useThemeStore();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [groupCallActive, setGroupCallActive] = useState(false);
  const [showSessionConfig, setShowSessionConfig] = useState(false);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();

  // Auto-collapse sidebar on smaller screens
  useEffect(() => {
    function handleResize() {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!groupCallActive) {
        setSidebarCollapsed(window.innerWidth < 1200 && !mobile);
      }
      if (!mobile) {
        setMobileMenuOpen(false);
      }
    }
    handleResize();
    window.addEventListener('resize', handleResize);

    const handleOpenModal = () => setShowSessionConfig(true);
    document.addEventListener('open-new-session', handleOpenModal);

    return () => {
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('open-new-session', handleOpenModal);
    };
  }, [groupCallActive]);

  // Listen for group-call-mode events to collapse/expand sidebar
  useEffect(() => {
    function handleCallMode(e: Event) {
      const active = (e as CustomEvent).detail?.active ?? false;
      setGroupCallActive(active);
      if (active) {
        setSidebarCollapsed(true);
      } else {
        // Restore based on screen width
        setSidebarCollapsed(window.innerWidth < 1200);
      }
    }
    window.addEventListener('group-call-mode', handleCallMode);
    return () => window.removeEventListener('group-call-mode', handleCallMode);
  }, []);

  // Establish global socket connection for presence and notifications
  useEffect(() => {
    if (user?._id) {
      prefetchCoreRoutes();
      const fetchNotifications = useNotificationStore.getState().fetchNotifications;
      const initSocket = useNotificationStore.getState().initSocket;

      fetchNotifications();
      const socket = connectSocket();

      const onConnect = () => {
        socket.emit('user:setup', { userId: user._id });
      };

      if (socket.connected) {
        onConnect();
      }

      const onInvite = (data: IncomingCall) => {
        if (data?.caller?._id && data.caller._id !== user._id) {
          setIncomingCall(data);
        }
      };
      const onCallEnd = (data: { callId?: string }) => {
        setIncomingCall((prev) =>
          prev && (!data?.callId || prev.callId === data.callId) ? null : prev,
        );
      };

      socket.on('connect', onConnect);
      socket.on('dm:call-invite', onInvite);
      socket.on('dm:call-end', onCallEnd);
      const cleanSocket = initSocket(socket);

      return () => {
        socket.off('connect', onConnect);
        socket.off('dm:call-invite', onInvite);
        socket.off('dm:call-end', onCallEnd);
        cleanSocket();
      };
    }
  }, [user?._id]);

  const pageTitle =
    PAGE_TITLES[location.pathname] ||
    Object.entries(PAGE_TITLES).find(([path]) =>
      location.pathname.startsWith(path),
    )?.[1] ||
    'PrepSync';

  return (
    <div className="min-h-screen bg-bg-base ps-ambient-bg">
      <Sidebar
        userName={user?.name || 'User'}
        userAvatar={user?.avatarUrl}
        readinessScore={user?.readinessIndex?.overall}
        collapsed={sidebarCollapsed && !isMobile}
        mobileOpen={mobileMenuOpen}
        onMobileClose={() => setMobileMenuOpen(false)}
        onNewSession={() => setShowSessionConfig(true)}
        onToggle={() => setSidebarCollapsed((v) => !v)}
      />
      <div
        className="transition-all duration-200 min-w-0"
        style={{ marginLeft: isMobile ? 0 : (sidebarCollapsed ? 64 : 256) }}
      >
        <TopBar 
          title={pageTitle} 
          userName={user?.name || 'User'} 
          userAvatar={user?.avatarUrl}
          onLogout={async () => {
            await logout();
            navigate('/login');
          }}
          onMenuClick={isMobile ? () => setMobileMenuOpen(true) : undefined}
        />
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </div>

      {/* AI Interview Session Config Modal */}
      <SessionConfigModal
        isOpen={showSessionConfig}
        onClose={() => setShowSessionConfig(false)}
      />

      {/* Global Incoming DM Audio / Video Call Alert */}
      {incomingCall && (
        <div className="fixed bottom-5 right-5 z-50 w-80 max-w-[calc(100vw-2rem)] bg-bg-surface border border-accent/60 rounded-2xl p-4 shadow-2xl animate-modal-enter">
          <div className="flex items-center gap-3 mb-3">
            <Avatar
              name={incomingCall.caller.name}
              imageUrl={incomingCall.caller.avatarUrl}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold text-text-primary truncate">
                {incomingCall.caller.name}
              </p>
              <p className="text-caption font-mono text-accent truncate">
                {incomingCall.caller.prepId || 'Peer'} · Incoming{' '}
                {incomingCall.mode === 'video' ? 'Video Chat' : 'Audio Call'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                connectSocket().emit('dm:call-decline', {
                  threadId: incomingCall.threadId,
                  targetUserId: incomingCall.caller._id,
                  callId: incomingCall.callId,
                });
                setIncomingCall(null);
              }}
              className="flex-1 py-2 rounded-xl bg-danger/15 border border-danger/40 text-danger text-xs font-semibold cursor-pointer hover:bg-danger/25"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => {
                const call = incomingCall;
                setIncomingCall(null);
                connectSocket().emit('dm:call-accept', {
                  threadId: call.threadId,
                  targetUserId: call.caller._id,
                  callId: call.callId,
                  mode: call.mode,
                  acceptor: { _id: user?._id, name: user?.name, prepId: user?.prepId },
                });
                navigate(
                  `/dms/${call.threadId}?call=1&mode=${call.mode}&role=callee&callId=${encodeURIComponent(call.callId)}`,
                );
              }}
              className="flex-1 py-2 rounded-xl bg-success text-white text-xs font-semibold cursor-pointer hover:opacity-90"
            >
              Accept {incomingCall.mode === 'video' ? '📹' : '📞'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { Suspense, useState, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import CommunitySidebar from './CommunitySidebar';
import TopBar from './TopBar';
import { useAuthStore } from '@/stores/authStore';
import { useNotificationStore } from '@/stores/notificationStore';
import { useThemeStore } from '@/stores/themeStore';
import { connectSocket, disconnectSocket } from '@/services/socket';
import { prefetchCoreRoutes } from '@/routes';

const COMMUNITY_PAGE_TITLES: Record<string, string> = {
  '/community/feed': 'Feed',
  '/community/explore': 'Communities',
  '/community/watch': 'Watch',
  '/community/live': 'Live',
};

export default function CommunityLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  useThemeStore();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    function handleResize() {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      setSidebarCollapsed(window.innerWidth < 1200 && !mobile);
      if (!mobile) {
        setMobileMenuOpen(false);
      }
    }
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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

      socket.on('connect', onConnect);
      const cleanSocket = initSocket(socket);

      return () => {
        socket.off('connect', onConnect);
        cleanSocket();
        disconnectSocket();
      };
    }
  }, [user?._id]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const pageTitle =
    COMMUNITY_PAGE_TITLES[location.pathname] ||
    Object.entries(COMMUNITY_PAGE_TITLES).find(([path]) =>
      location.pathname.startsWith(path),
    )?.[1] ||
    'PrepSync Hub';

  return (
    <div className="min-h-screen bg-bg-base ps-ambient-bg">
      <CommunitySidebar
        userName={user?.name || 'User'}
        userAvatar={user?.avatarUrl}
        readinessScore={user?.readinessIndex?.overall}
        streak={user?.streak}
        collapsed={sidebarCollapsed && !isMobile}
        mobileOpen={mobileMenuOpen}
        onMobileClose={() => setMobileMenuOpen(false)}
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
          onLogout={handleLogout}
          onMenuClick={isMobile ? () => setMobileMenuOpen(true) : undefined}
        />
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  );
}

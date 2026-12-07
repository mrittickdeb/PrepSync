import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { clsx } from 'clsx';
import Avatar from '../ui/Avatar';
import { streamService } from '@/services/stream.service';
import { prefetchRoute } from '@/routes';

interface CommunitySidebarProps {
  userName?: string;
  userAvatar?: string;
  readinessScore?: number;
  streak?: number;
  onToggle?: () => void;
  collapsed?: boolean;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

interface NavItem {
  label: string;
  subtitle: string;
  path: string;
  badge?: string;
  icon: React.ReactNode;
}

function FeedIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 11a9 9 0 0 1 9 9" />
      <path d="M4 4a16 16 0 0 1 16 16" />
      <circle cx="5" cy="19" r="1.5" fill="currentColor" />
    </svg>
  );
}

function ExploreIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" y1="9" x2="20" y2="9" />
      <line x1="4" y1="15" x2="20" y2="15" />
      <line x1="10" y1="3" x2="8" y2="21" />
      <line x1="16" y1="3" x2="14" y2="21" />
    </svg>
  );
}

function WatchIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="3" />
      <polygon points="10 8.5 16 12 10 15.5 10 8.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function LiveIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      <path d="M16.24 7.76a6 6 0 0 1 0 8.49" />
      <path d="M7.76 16.24a6 6 0 0 1 0-8.49" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      <path d="M4.93 19.07a10 10 0 0 1 0-14.14" />
    </svg>
  );
}

const communityNavItems: NavItem[] = [
  { label: 'Social Feed', subtitle: 'Peer posts & code', path: '/community/feed', icon: <FeedIcon /> },
  { label: 'Communities', subtitle: 'Topic peer rooms', path: '/community/explore', icon: <ExploreIcon /> },
  { label: 'Watch Video', subtitle: 'Talks & reviews', path: '/community/watch', icon: <WatchIcon /> },
  { label: 'Live Stream', subtitle: 'Live coding', path: '/community/live', badge: 'LIVE', icon: <LiveIcon /> },
];

export default function CommunitySidebar({
  userName = 'User',
  userAvatar,
  readinessScore,
  streak,
  onToggle,
  collapsed = false,
  mobileOpen = false,
  onMobileClose,
}: CommunitySidebarProps) {
  const location = useLocation();
  const [liveCount, setLiveCount] = useState(0);

  useEffect(() => {
    let active = true;
    const fetchLiveCount = () => {
      streamService
        .listActiveStreams(undefined, undefined, 'live')
        .then((streams) => {
          if (active) setLiveCount(streams.length);
        })
        .catch(() => {});
    };
    fetchLiveCount();
    const timer = setInterval(fetchLiveCount, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (mobileOpen && onMobileClose) {
      onMobileClose();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  return (
    <>
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/60 z-40"
          onClick={onMobileClose}
        />
      )}

      <aside
        className={clsx(
          'fixed left-0 top-0 h-screen bg-bg-surface border-r border-border-subtle flex flex-col z-50 transition-transform duration-200',
          collapsed ? 'w-16' : 'w-64',
          'md:translate-x-0',
          mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full',
        )}
      >
        {/* Logo + Toggle */}
        <div className={clsx('flex items-center h-16 border-b border-border-subtle shrink-0', collapsed ? 'justify-center px-2' : 'justify-between px-5')}>
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-accent flex items-center justify-center shrink-0">
              <span className="text-[11px] font-bold text-text-inverse font-mono">PS</span>
            </div>
            {!collapsed && (
              <div className="flex items-baseline gap-1.5">
                <span className="text-heading text-text-primary font-sans font-semibold">
                  PrepSync
                </span>
                <span className="text-[10px] font-mono font-semibold text-accent uppercase tracking-wider">
                  Hub
                </span>
              </div>
            )}
          </div>
          {onToggle && !collapsed && (
            <button
              onClick={onToggle}
              className="w-8 h-8 rounded-md flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-bg-overlay transition-colors cursor-pointer"
              title="Collapse sidebar"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
          )}
        </div>

        {onToggle && collapsed && (
          <button
            onClick={onToggle}
            className="mx-auto mt-2 w-10 h-8 rounded-md flex items-center justify-center text-text-muted hover:text-accent hover:bg-bg-overlay transition-colors cursor-pointer"
            title="Expand sidebar"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        )}

        {/* User Profile Card */}
        {!collapsed && (
          <div className="px-4 py-3.5 border-b border-border-subtle">
            <div className="flex items-center gap-3">
              <Avatar name={userName} imageUrl={userAvatar} size="sm" />
              <div className="flex-1 min-w-0">
                <p className="text-body text-text-primary font-sans font-medium truncate">{userName}</p>
                <div className="flex items-center gap-2 text-[10px] font-mono text-text-muted">
                  {readinessScore !== undefined && (
                    <span className="text-accent font-semibold">Score {readinessScore}</span>
                  )}
                  {streak !== undefined && streak > 0 && (
                    <span>· {streak}d streak</span>
                  )}
                  {readinessScore === undefined && !streak && (
                    <span className="text-accent uppercase tracking-wider">Peer Hub</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 py-3 px-2 overflow-y-auto">
          {!collapsed && (
            <p className="px-3 pb-2 text-[10px] font-mono uppercase tracking-wider text-text-muted">
              Creator & Peer Hub
            </p>
          )}
          <ul className="flex flex-col gap-1">
            {communityNavItems.map((item) => {
              const isActive = location.pathname === item.path || location.pathname.startsWith(item.path + '/');
              return (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    onMouseEnter={() => prefetchRoute(item.path)}
                    onFocus={() => prefetchRoute(item.path)}
                    onTouchStart={() => prefetchRoute(item.path)}
                    className={clsx(
                      'flex items-center gap-3 px-3 py-2.5 rounded-lg text-body font-sans transition-colors duration-150 relative',
                      isActive
                        ? 'text-accent bg-accent-dim font-medium'
                        : 'text-text-secondary hover:text-text-primary hover:bg-bg-overlay',
                      collapsed && 'justify-center px-0',
                    )}
                    title={collapsed ? item.label : undefined}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-accent rounded-r-sm" />
                    )}
                    <span className="shrink-0">{item.icon}</span>
                    {!collapsed && (
                      <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="leading-tight truncate">{item.label}</div>
                          <div className="text-[10px] text-text-muted font-normal truncate">{item.subtitle}</div>
                        </div>
                        {item.badge && (
                          <span className="px-1.5 py-0.5 rounded bg-danger/15 text-danger text-[9px] font-mono font-bold tracking-wider">
                            {item.path === '/community/live' && liveCount > 0
                              ? `${liveCount} LIVE`
                              : item.badge}
                          </span>
                        )}
                      </div>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Return to Workspace Switcher */}
        <div className={clsx('px-3 pb-4', collapsed && 'px-2')}>
          <NavLink
            to="/dashboard"
            onMouseEnter={() => prefetchRoute('/dashboard')}
            onFocus={() => prefetchRoute('/dashboard')}
            onTouchStart={() => prefetchRoute('/dashboard')}
            className={clsx(
              'flex items-center gap-3 px-3 py-[10px] rounded-md text-caption font-sans border border-border-subtle hover:border-text-secondary hover:bg-bg-overlay text-text-secondary transition-colors duration-150',
              collapsed && 'justify-center px-0',
            )}
            title={collapsed ? 'Back to Workspace' : undefined}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            {!collapsed && <span className="font-medium">Back to Workspace</span>}
          </NavLink>
        </div>
      </aside>
    </>
  );
}

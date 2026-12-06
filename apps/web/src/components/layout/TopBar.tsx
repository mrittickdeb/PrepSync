import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { clsx } from 'clsx';
import Avatar from '../ui/Avatar';
import { useNotificationStore } from '@/stores/notificationStore';
import { useThemeStore } from '@/stores/themeStore';
import { useAuthStore } from '@/stores/authStore';

interface TopBarProps {
  title: string;
  userName?: string;
  userAvatar?: string;
  onLogout?: () => void;
  onMenuClick?: () => void;
}

export default function TopBar({
  title,
  userName = 'User',
  userAvatar,
  onLogout,
  onMenuClick,
}: TopBarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useThemeStore();
  const storeLogout = useAuthStore((s) => s.logout);

  const { notifications, markAsRead, markAllAsRead, deleteNotification } = useNotificationStore();
  const unreadCount = notifications.filter((n) => !n.read).length;
  const isCommunityMode = location.pathname.startsWith('/community');

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(e.target as Node)) {
        setNotificationsOpen(false);
      }
    }
    if (dropdownOpen || notificationsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [dropdownOpen, notificationsOpen]);

  return (
    <header className="h-16 sticky top-0 z-30 ps-glass border-b border-border-subtle flex items-center justify-between gap-4 px-4 md:px-8 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        {onMenuClick && (
          <button
            onClick={onMenuClick}
            className="p-2 -ml-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-overlay transition-colors cursor-pointer"
            aria-label="Open menu"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
        )}
        <h1 className="text-heading md:text-title text-text-primary font-sans font-semibold tracking-tight truncate">
          {title}
        </h1>
      </div>

      {/* Mode Switcher Pill */}
      <div className="hidden sm:inline-flex items-center bg-bg-surface/90 border border-border-subtle rounded-full p-0.5">
        <Link
          to="/dashboard"
          className={clsx(
            'px-3.5 py-1 rounded-full text-[11px] font-sans font-semibold transition-all',
            !isCommunityMode
              ? 'bg-accent text-text-inverse shadow-sm'
              : 'text-text-secondary hover:text-text-primary',
          )}
        >
          Workspace
        </Link>
        <Link
          to="/community/feed"
          className={clsx(
            'px-3.5 py-1 rounded-full text-[11px] font-sans font-semibold transition-all',
            isCommunityMode
              ? 'bg-accent text-text-inverse shadow-sm'
              : 'text-text-secondary hover:text-text-primary',
          )}
        >
          Community Hub
        </Link>
      </div>

      <div className="flex items-center gap-2">
        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-bg-overlay/70 transition-colors cursor-pointer"
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="5" />
              <line x1="12" y1="1" x2="12" y2="3" />
              <line x1="12" y1="21" x2="12" y2="23" />
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
              <line x1="1" y1="12" x2="3" y2="12" />
              <line x1="21" y1="12" x2="23" y2="12" />
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
            </svg>
          ) : (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>

        {/* Notification bell dropdown */}
        <div className="relative" ref={notificationsRef}>
          <button
            onClick={() => {
              setNotificationsOpen((prev) => !prev);
              setDropdownOpen(false);
            }}
            className="w-9 h-9 text-text-muted hover:text-text-primary transition-colors rounded-lg hover:bg-bg-overlay/70 relative flex items-center justify-center cursor-pointer"
            aria-label="Notifications"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 bg-danger text-white text-[9px] font-bold rounded-full flex items-center justify-center border border-bg-base">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 top-full mt-2 w-80 ps-card rounded-xl shadow-2xl py-1 z-50 max-h-96 overflow-y-auto animate-modal-enter">
              <div className="px-4 py-2.5 border-b border-border-subtle flex items-center justify-between">
                <span className="font-semibold text-caption uppercase tracking-wider font-mono text-text-secondary">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <button
                    onClick={() => markAllAsRead()}
                    className="text-[11px] text-accent hover:underline font-medium cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="divide-y divide-border-subtle">
                {notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center text-caption text-text-muted">
                    You&apos;re all caught up
                  </div>
                ) : (
                  notifications.map((notif) => (
                    <div
                      key={notif._id}
                      onClick={() => {
                        markAsRead(notif._id);
                        navigate(notif.link);
                        setNotificationsOpen(false);
                      }}
                      className={clsx(
                        'px-4 py-3 hover:bg-bg-overlay/60 transition-colors cursor-pointer flex gap-3 items-start',
                        !notif.read && 'bg-accent-dim/30',
                      )}
                    >
                      <div className="w-2 h-2 rounded-full mt-1.5 shrink-0 bg-accent" style={{ opacity: notif.read ? 0.2 : 1 }} />
                      <div className="flex-1 min-w-0">
                        <p className={clsx('text-caption text-text-primary font-sans truncate', !notif.read && 'font-semibold')}>
                          {notif.title}
                        </p>
                        <p className="text-[11px] text-text-muted font-sans line-clamp-2 mt-0.5">
                          {notif.body}
                        </p>
                        <span className="text-[10px] font-mono text-text-muted block mt-1">
                          {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNotification(notif._id);
                        }}
                        className="text-text-muted hover:text-danger p-0.5 rounded cursor-pointer"
                        title="Delete"
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User avatar dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => {
              setDropdownOpen((prev) => !prev);
              setNotificationsOpen(false);
            }}
            className="flex items-center gap-2 p-1 pr-2 rounded-full hover:bg-bg-overlay/70 border border-transparent hover:border-border-subtle transition-colors cursor-pointer"
          >
            <Avatar name={userName} imageUrl={userAvatar} size="sm" />
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={clsx('text-text-muted transition-transform duration-150', dropdownOpen && 'rotate-180')}
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 top-full mt-2 w-52 ps-card rounded-xl shadow-2xl py-1 z-50 animate-modal-enter">
              <div className="px-4 py-2.5 border-b border-border-subtle">
                <p className="text-caption font-semibold text-text-primary font-sans truncate">{userName}</p>
              </div>
              <Link
                to="/settings"
                onClick={() => setDropdownOpen(false)}
                className="flex items-center gap-2.5 px-4 py-2 text-caption text-text-secondary hover:text-text-primary hover:bg-bg-overlay/60 transition-colors"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                Settings
              </Link>
              <button
                type="button"
                onClick={async () => {
                  setDropdownOpen(false);
                  if (onLogout) {
                    await onLogout();
                  } else {
                    await storeLogout();
                    navigate('/login', { replace: true });
                  }
                }}
                className="flex items-center gap-2.5 w-full px-4 py-2 text-caption text-danger hover:bg-danger-dim/60 transition-colors cursor-pointer"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

import { useState, useRef } from 'react';
import { PageWrapper } from '@/components/layout';
import { Avatar, Button } from '@/components/ui';
import { useToast } from '@/components/ui/Toast';
import { clsx } from 'clsx';
import { useAuthStore } from '@/stores/authStore';
import { useThemeStore } from '@/stores/themeStore';
import { uploadToCloudinary, validateFile } from '@/services/upload.service';
import api from '@/services/api';

type SettingsTab = 'profile' | 'security' | 'preferences';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const setUser = useAuthStore((s) => s.setUser);
  const { theme, toggleTheme } = useThemeStore();
  const { toast } = useToast();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Profile form state
  const [name, setName] = useState(user?.name || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [githubUrl, setGithubUrl] = useState(user?.githubUrl || '');
  const [linkedinUrl, setLinkedinUrl] = useState(user?.linkedinUrl || '');
  const [goal, setGoal] = useState(user?.goal || 'placement');
  const [targetDomains, setTargetDomains] = useState<string[]>(user?.targetDomains || []);
  const [weeklyGoal, setWeeklyGoal] = useState(user?.weeklyGoal || 5);

  // Security & preferences state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [soundEffects, setSoundEffects] = useState(
    () => localStorage.getItem('prepsync_pref_sound') === 'true',
  );
  const [emailNotifications, setEmailNotifications] = useState(
    () => localStorage.getItem('prepsync_pref_email') !== 'false',
  );

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 8) {
      toast('warning', 'New password must be at least 8 characters.');
      return;
    }
    setUpdatingPassword(true);
    try {
      await api.patch('/users/me/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      toast('success', 'Password updated successfully.');
    } catch (err: any) {
      toast('error', err?.response?.data?.error || 'Failed to update password.');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevokingSessions(true);
    try {
      const { data } = await api.post('/users/me/revoke-sessions');
      toast('success', data?.message || 'Other sessions revoked.');
    } catch {
      toast('error', 'Failed to revoke other sessions.');
    } finally {
      setRevokingSessions(false);
    }
  };

  const toggleSoundEffects = () => {
    const next = !soundEffects;
    setSoundEffects(next);
    localStorage.setItem('prepsync_pref_sound', String(next));
    toast('success', `Sound effects ${next ? 'enabled' : 'disabled'}.`);
  };

  const toggleEmailNotifications = () => {
    const next = !emailNotifications;
    setEmailNotifications(next);
    localStorage.setItem('prepsync_pref_email', String(next));
    toast('success', `Email notifications ${next ? 'enabled' : 'disabled'}.`);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateFile(file);
    if (err) {
      toast('error', err);
      return;
    }
    try {
      setUploadingAvatar(true);
      const result = await uploadToCloudinary(file);
      setAvatarUrl(result.url);
      toast('success', 'Avatar uploaded! Click Save Changes to apply.');
    } catch {
      toast('error', 'Avatar upload failed. Check Cloudinary configuration.');
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const toggleDomain = (domain: string) => {
    setTargetDomains((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain],
    );
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    setSaveSuccess(false);
    try {
      const { data } = await api.patch('/users/me', {
        name: name.trim(),
        avatarUrl: avatarUrl.trim(),
        bio: bio.trim(),
        githubUrl: githubUrl.trim(),
        linkedinUrl: linkedinUrl.trim(),
        goal,
        targetDomains,
        weeklyGoal,
      });
      setUser(data);
      setSaveSuccess(true);
      toast('success', 'Profile saved!');
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch {
      toast('error', 'Failed to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const tabs: { key: SettingsTab; label: string; icon: string }[] = [
    { key: 'profile', label: 'Profile', icon: '👤' },
    { key: 'security', label: 'Security', icon: '🔒' },
    { key: 'preferences', label: 'Preferences', icon: '⚙️' },
  ];

  return (
    <PageWrapper>
      <div className="mb-6">
        <h1 className="text-display text-text-primary font-sans mb-1">Settings</h1>
        <p className="text-body text-text-secondary font-sans">Manage your account and preferences.</p>
      </div>

      <div className="flex flex-col md:flex-row gap-6">
        {/* Sidebar Tabs */}
        <div className="w-full md:w-48 shrink-0">
          <div className="flex flex-col gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={clsx(
                  'flex items-center gap-2 px-3 py-2.5 rounded-md text-body font-sans transition-colors text-left',
                  activeTab === tab.key
                    ? 'bg-accent/10 text-accent'
                    : 'text-text-secondary hover:text-text-primary hover:bg-bg-overlay',
                )}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="mt-8 pt-4 border-t border-border-subtle">
            <Button variant="danger" className="w-full" onClick={logout}>
              Sign Out
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 max-w-xl">
          {activeTab === 'profile' && (
            <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
              <h3 className="text-heading text-text-primary font-sans font-semibold mb-6">Profile</h3>

              <div className="flex items-center gap-4 mb-6">
                <Avatar name={name || 'User'} imageUrl={avatarUrl} size="lg" />
                <div className="flex-1 min-w-0">
                  <p className="text-body text-text-primary font-sans font-medium truncate">{name}</p>
                  <p className="text-caption text-text-muted font-sans truncate">{user?.email}</p>
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={uploadingAvatar}
                      className="px-3 py-1 rounded-full bg-bg-elevated border border-border-default text-[11px] font-sans font-medium text-text-primary hover:border-accent cursor-pointer disabled:opacity-50"
                    >
                      {uploadingAvatar ? 'Uploading...' : 'Change Avatar'}
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl('')}
                        className="text-[11px] text-text-muted hover:text-danger cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleAvatarUpload}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-caption text-text-secondary font-sans block mb-1.5">Display Name</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={60}
                    className="w-full bg-bg-elevated border border-border-default rounded-md px-4 py-2.5 text-body font-sans text-text-primary focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="text-caption text-text-secondary font-sans block mb-1.5">
                    Developer Bio <span className="text-text-muted">({bio.length}/240)</span>
                  </label>
                  <textarea
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={240}
                    rows={2}
                    placeholder="Final year CS student prepping for backend & distributed systems roles..."
                    className="w-full bg-bg-elevated border border-border-default rounded-md px-4 py-2 text-body font-sans text-text-primary focus:outline-none focus:border-accent resize-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-caption text-text-secondary font-sans block mb-1.5">GitHub URL</label>
                    <input
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/username"
                      className="w-full bg-bg-elevated border border-border-default rounded-md px-3 py-2 text-caption font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="text-caption text-text-secondary font-sans block mb-1.5">LinkedIn URL</label>
                    <input
                      value={linkedinUrl}
                      onChange={(e) => setLinkedinUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/username"
                      className="w-full bg-bg-elevated border border-border-default rounded-md px-3 py-2 text-caption font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-caption text-text-secondary font-sans block mb-1.5">Primary Goal</label>
                  <select
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    className="w-full bg-bg-elevated border border-border-default rounded-md px-3 py-2 text-body font-sans text-text-primary focus:outline-none focus:border-accent"
                  >
                    <option value="placement">On-campus placements</option>
                    <option value="switch">Off-campus applications</option>
                    <option value="practice">Job switch</option>
                  </select>
                </div>
                <div>
                  <label className="text-caption text-text-secondary font-sans block mb-1.5">Weekly Session Goal</label>
                  <input
                    type="range"
                    min={1}
                    max={14}
                    value={weeklyGoal}
                    onChange={(e) => setWeeklyGoal(Number(e.target.value))}
                    className="w-full accent-accent"
                  />
                  <p className="text-caption text-text-muted font-sans mt-1">
                    {weeklyGoal} sessions per week
                  </p>
                </div>
                <div>
                  <label className="text-caption text-text-secondary font-sans block mb-1.5">Target Domains</label>
                  <div className="flex flex-wrap gap-2">
                    {['dsa', 'systemDesign', 'backend', 'conceptual', 'behavioural'].map((d) => {
                      const labels: Record<string, string> = {
                        dsa: 'DSA', systemDesign: 'System Design',
                        backend: 'Backend', conceptual: 'Conceptual', behavioural: 'Behavioural',
                      };
                      const isActive = targetDomains.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleDomain(d)}
                          className={clsx(
                            'px-3 py-1.5 rounded-full text-caption font-sans transition-colors border cursor-pointer',
                            isActive
                              ? 'border-accent bg-accent/10 text-accent font-semibold'
                              : 'border-border-subtle text-text-muted hover:border-border-default',
                          )}
                        >
                          {labels[d]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                {saveSuccess && (
                  <span className="text-caption text-green-400 font-sans">✓ Saved!</span>
                )}
                <Button onClick={handleSaveProfile} isLoading={saving}>
                  Save Changes
                </Button>
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-4">
              <form onSubmit={handleUpdatePassword} className="ps-card rounded-xl p-6">
                <h3 className="text-heading text-text-primary font-sans font-semibold mb-4">Change Password</h3>
                <div className="space-y-3">
                  <div>
                    <label className="text-caption text-text-secondary font-sans block mb-1.5">Current Password</label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="w-full bg-bg-elevated border border-border-default rounded-md px-4 py-2.5 text-body font-sans text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="text-caption text-text-secondary font-sans block mb-1.5">New Password</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      minLength={8}
                      className="w-full bg-bg-elevated border border-border-default rounded-md px-4 py-2.5 text-body font-sans text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                  <Button type="submit" variant="secondary" isLoading={updatingPassword}>
                    Update Password
                  </Button>
                </div>
              </form>

              <div className="ps-card rounded-xl p-6">
                <h3 className="text-heading text-text-primary font-sans font-semibold mb-2">Active Sessions</h3>
                <p className="text-caption text-text-muted font-sans mb-4">Manage your logged-in devices.</p>
                <div className="bg-bg-overlay rounded-md px-4 py-3 flex items-center justify-between mb-3">
                  <div>
                    <p className="text-body text-text-primary font-sans">Current Device</p>
                    <p className="text-caption text-text-muted font-sans">Active now</p>
                  </div>
                  <span className="w-2 h-2 rounded-full bg-success" />
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  isLoading={revokingSessions}
                  onClick={handleRevokeOtherSessions}
                >
                  Revoke All Other Sessions
                </Button>
              </div>
            </div>
          )}

          {activeTab === 'preferences' && (
            <div className="ps-card rounded-xl p-6">
              <h3 className="text-heading text-text-primary font-sans font-semibold mb-6">Preferences</h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between py-2">
                  <div>
                    <p className="text-body text-text-primary font-sans">Dark Mode</p>
                    <p className="text-caption text-text-muted font-sans">Toggle between dark and light themes</p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className={clsx(
                      "w-11 h-6 rounded-full flex items-center p-0.5 transition-colors duration-200 outline-none cursor-pointer",
                      theme === 'dark' ? "bg-accent" : "bg-bg-overlay border border-border-subtle"
                    )}
                    aria-label="Toggle dark mode"
                  >
                    <div
                      className={clsx(
                        "w-5 h-5 bg-white rounded-full shadow-sm transform transition-transform duration-200",
                        theme === 'dark' ? "translate-x-5" : "translate-x-0"
                      )}
                    />
                  </button>
                </div>
                <div className="flex items-center justify-between py-2">
                  <div>
                    <p className="text-body text-text-primary font-sans">Sound Effects</p>
                    <p className="text-caption text-text-muted font-sans">Play sounds for notifications and events</p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleSoundEffects}
                    className={clsx(
                      "w-11 h-6 rounded-full flex items-center p-0.5 transition-colors duration-200 outline-none cursor-pointer",
                      soundEffects ? "bg-accent" : "bg-bg-overlay border border-border-subtle"
                    )}
                    aria-label="Toggle sound effects"
                  >
                    <div
                      className={clsx(
                        "w-5 h-5 rounded-full shadow-sm transform transition-transform duration-200",
                        soundEffects ? "translate-x-5 bg-white" : "translate-x-0 bg-text-muted"
                      )}
                    />
                  </button>
                </div>
                <div className="flex items-center justify-between py-2">
                  <div>
                    <p className="text-body text-text-primary font-sans">Email Notifications</p>
                    <p className="text-caption text-text-muted font-sans">Receive weekly progress reports via email</p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleEmailNotifications}
                    className={clsx(
                      "w-11 h-6 rounded-full flex items-center p-0.5 transition-colors duration-200 outline-none cursor-pointer",
                      emailNotifications ? "bg-accent" : "bg-bg-overlay border border-border-subtle"
                    )}
                    aria-label="Toggle email notifications"
                  >
                    <div
                      className={clsx(
                        "w-5 h-5 rounded-full shadow-sm transform transition-transform duration-200",
                        emailNotifications ? "translate-x-5 bg-white" : "translate-x-0 bg-text-muted"
                      )}
                    />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </PageWrapper>
  );
}

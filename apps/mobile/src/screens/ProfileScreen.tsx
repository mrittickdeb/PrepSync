import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ALL_DOMAINS, DOMAIN_LABELS, type Domain } from '@prepsync/shared';
import Screen from '@/components/Screen';
import SmartImage from '@/components/SmartImage';
import { CameraIcon, ImageIcon } from '@/components/Icons';
import { capturePhotoFromCamera, pickImageFromLibrary, type PickedMedia } from '@/services/mediaPicker';
import { uploadMobileMedia } from '@/services/upload';
import api, { API_BASE_URL, getRefreshToken } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';

type SettingsTab = 'profile' | 'security' | 'preferences';

interface NetworkPeer {
  _id: string;
  name: string;
  prepId?: string;
  avatarUrl?: string;
  streak?: number;
  readinessIndex?: { overall?: number };
}

export default function ProfileScreen({ navigation }: { navigation: any }) {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const refreshUser = useAuthStore((s) => s.refreshUser);
  const logout = useAuthStore((s) => s.logout);

  const [followersList, setFollowersList] = useState<NetworkPeer[]>([]);
  const [followingList, setFollowingList] = useState<NetworkPeer[]>([]);
  const [networkLoaded, setNetworkLoaded] = useState(false);
  const [networkModal, setNetworkModal] = useState<'followers' | 'following' | null>(null);
  const [togglingPeerId, setTogglingPeerId] = useState<string | null>(null);

  const loadNetwork = useCallback(async () => {
    const dedupePeers = (list: NetworkPeer[] = []) => {
      const seen = new Set<string>();
      return list.filter((p) => {
        if (!p?._id || seen.has(p._id)) return false;
        seen.add(p._id);
        return true;
      });
    };
    try {
      const { data } = await api.get<{ followers: NetworkPeer[]; following: NetworkPeer[] }>(
        '/users/me/network',
      );
      setFollowersList(dedupePeers(data.followers));
      setFollowingList(dedupePeers(data.following));
      setNetworkLoaded(true);
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshUser();
      loadNetwork();
    }, [refreshUser, loadNetwork]),
  );

  const [tab, setTab] = useState<SettingsTab>('profile');
  const [name, setName] = useState(user?.name || '');
  const [prepId, setPrepId] = useState(user?.prepId || '');

  useEffect(() => {
    if (!prepId && user?.prepId) {
      setPrepId(user.prepId);
    }
  }, [user?.prepId, prepId]);
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [githubUrl, setGithubUrl] = useState(user?.githubUrl || '');
  const [linkedinUrl, setLinkedinUrl] = useState(user?.linkedinUrl || '');
  const [domains, setDomains] = useState<Domain[]>(
    (user?.targetDomains as Domain[]) || ['dsa'],
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [updatingPass, setUpdatingPass] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const [soundEffects, setSoundEffects] = useState(true);
  const [emailNotifications, setEmailNotifications] = useState(true);

  const toggleDomain = (d: Domain) => {
    setDomains((prev) =>
      prev.includes(d) ? (prev.length > 1 ? prev.filter((item) => item !== d) : prev) : [...prev, d],
    );
  };

  const pickAvatarFromModal = async (picker: () => Promise<PickedMedia | null>) => {
    setAvatarPickerOpen(false);
    await new Promise((r) => setTimeout(r, 150));
    try {
      const media = await picker();
      await handleAvatarSelection(media);
    } catch (err: any) {
      Alert.alert('Picker Error', err?.message || 'Could not open camera or gallery.');
    }
  };

  const handleAvatarSelection = async (media: PickedMedia | null) => {
    setAvatarPickerOpen(false);
    if (!media) return;
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadMobileMedia({
        uri: media.uri,
        mimeType: media.mimeType,
        filename: media.filename,
        folder: 'prepsync/avatars',
        resourceType: 'image',
      });
      setAvatarUrl(uploaded.url);
      await updateProfile({ avatarUrl: uploaded.url });
      Alert.alert('Updated', 'Profile photo updated.');
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.message || 'Could not update avatar.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      await updateProfile({
        name: name.trim(),
        ...(prepId.trim() ? { prepId: prepId.trim() } : {}),
        avatarUrl: avatarUrl || undefined,
        bio: bio.trim(),
        githubUrl: githubUrl.trim(),
        linkedinUrl: linkedinUrl.trim(),
        targetDomains: domains,
      });
      Alert.alert('Saved', 'Your profile settings were updated.');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.error || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (newPassword.length < 8) {
      Alert.alert('Invalid Password', 'New password must be at least 8 characters.');
      return;
    }
    setUpdatingPass(true);
    try {
      await api.patch('/users/me/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      Alert.alert('Updated', 'Your password has been updated.');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.error || 'Failed to update password.');
    } finally {
      setUpdatingPass(false);
    }
  };

  const handleRevokeOthers = async () => {
    setRevoking(true);
    try {
      const { data } = await api.post<{ message: string }>('/users/me/revoke-sessions', {
        refreshToken: getRefreshToken(),
      });
      Alert.alert('Sessions Updated', data?.message || 'All other sessions were revoked.');
    } catch {
      Alert.alert('Error', 'Could not revoke sessions.');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <Screen edges={['top']} keyboardAvoiding>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.heading}>Account & Settings</Text>

        <View style={styles.tabRow}>
          {(['profile', 'security', 'preferences'] as SettingsTab[]).map((t) => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tabBtn, tab === t && styles.tabBtnActive]}
            >
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>

        {tab === 'profile' ? (
          <View style={styles.card}>
            <View style={styles.avatarRow}>
              <Pressable onPress={() => setAvatarPickerOpen(true)} style={styles.avatarWrap}>
                {avatarUrl ? (
                  <SmartImage
                    uri={avatarUrl}
                    style={styles.avatarImg}
                    fallback={
                      <Text style={styles.avatarInitial}>
                        {(name || user?.name || 'P').charAt(0).toUpperCase()}
                      </Text>
                    }
                  />
                ) : (
                  <Text style={styles.avatarInitial}>
                    {(name || user?.name || 'P').charAt(0).toUpperCase()}
                  </Text>
                )}
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{name || user?.name}</Text>
                {user?.prepId ? (
                  <Pressable
                    onPress={() => Share.share({ message: user.prepId || '' }).catch(() => {})}
                    style={{ marginTop: 4 }}
                  >
                    <Text selectable style={{ color: COLORS.accent, fontSize: 13, fontWeight: '700' }}>
                      ID: {user.prepId} (Tap to share)
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setAvatarPickerOpen(true)}
                  disabled={uploadingAvatar}
                  style={styles.uploadAvatarBtn}
                >
                  <Text style={styles.uploadAvatarText}>
                    {uploadingAvatar ? 'Uploading photo...' : 'Change Photo (Camera / Gallery)'}
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.statsStrip}>
              <Pressable
                onPress={() => {
                  loadNetwork();
                  setNetworkModal('followers');
                }}
                style={styles.statBox}
              >
                <Text style={styles.statNum}>
                  {networkLoaded ? followersList.length : new Set(user?.followers || []).size}
                </Text>
                <Text style={styles.statLabel}>Followers</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  loadNetwork();
                  setNetworkModal('following');
                }}
                style={styles.statBox}
              >
                <Text style={styles.statNum}>
                  {networkLoaded ? followingList.length : new Set(user?.following || []).size}
                </Text>
                <Text style={styles.statLabel}>Following</Text>
              </Pressable>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: COLORS.accent }]}>
                  {user?.readinessIndex?.overall ?? 0}
                </Text>
                <Text style={styles.statLabel}>Readiness</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: COLORS.warning }]}>
                  {user?.streak ?? 0}d
                </Text>
                <Text style={styles.statLabel}>Streak</Text>
              </View>
            </View>

            <Text style={styles.label}>Name</Text>
            <TextInput value={name} onChangeText={setName} style={styles.input} />

            <Text style={styles.label}>PrepSync ID (Discord-style handle)</Text>
            <TextInput
              value={prepId}
              onChangeText={(t) => setPrepId(t.toLowerCase())}
              autoCapitalize="none"
              placeholder="username#1234"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
            />

            <Text style={styles.label}>Bio</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              multiline
              placeholder="Tell peers what you are prepping for"
              placeholderTextColor={COLORS.textMuted}
              style={[styles.input, { minHeight: 72 }]}
            />

            <Text style={styles.label}>GitHub URL</Text>
            <TextInput
              value={githubUrl}
              onChangeText={setGithubUrl}
              autoCapitalize="none"
              placeholder="https://github.com/username"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
            />

            <Text style={styles.label}>LinkedIn URL</Text>
            <TextInput
              value={linkedinUrl}
              onChangeText={setLinkedinUrl}
              autoCapitalize="none"
              placeholder="https://linkedin.com/in/username"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
            />

            <Text style={styles.label}>Target Domains</Text>
            <View style={styles.chipWrap}>
              {ALL_DOMAINS.map((d) => {
                const active = domains.includes(d);
                return (
                  <Pressable
                    key={d}
                    onPress={() => toggleDomain(d)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {DOMAIN_LABELS[d]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable onPress={handleSaveProfile} disabled={saving} style={styles.primaryBtn}>
              {saving ? (
                <ActivityIndicator color={COLORS.bgBase} />
              ) : (
                <Text style={styles.primaryBtnText}>Save Changes</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {tab === 'security' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Change Password</Text>
            <Text style={styles.label}>Current Password</Text>
            <TextInput
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secureTextEntry
              style={styles.input}
            />
            <Text style={styles.label}>New Password</Text>
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              placeholder="At least 8 characters"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
            />
            <Pressable onPress={handleUpdatePassword} disabled={updatingPass} style={styles.primaryBtn}>
              {updatingPass ? (
                <ActivityIndicator color={COLORS.bgBase} />
              ) : (
                <Text style={styles.primaryBtnText}>Update Password</Text>
              )}
            </Pressable>

            <View style={styles.divider} />
            <Text style={styles.cardTitle}>Active Sessions</Text>
            <Text style={styles.meta}>Keep this device logged in and sign out everywhere else.</Text>
            <Pressable onPress={handleRevokeOthers} disabled={revoking} style={styles.dangerBtn}>
              <Text style={styles.dangerText}>
                {revoking ? 'Revoking...' : 'Revoke All Other Sessions'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {tab === 'preferences' ? (
          <View style={styles.card}>
            <View style={styles.prefRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.prefTitle}>Sound Effects</Text>
                <Text style={styles.meta}>Play sounds for messages & interview timers</Text>
              </View>
              <Switch
                value={soundEffects}
                onValueChange={setSoundEffects}
                trackColor={{ false: COLORS.bgOverlay, true: COLORS.accent }}
              />
            </View>
            <View style={styles.prefRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.prefTitle}>Email Notifications</Text>
                <Text style={styles.meta}>Receive weekly readiness progress reports</Text>
              </View>
              <Switch
                value={emailNotifications}
                onValueChange={setEmailNotifications}
                trackColor={{ false: COLORS.bgOverlay, true: COLORS.accent }}
              />
            </View>
            <View style={styles.divider} />
            <Text style={styles.meta}>Signed in as {user?.email}</Text>
            <Text style={styles.meta}>Connected API: {API_BASE_URL}</Text>
          </View>
        ) : null}

        <Pressable onPress={logout} style={styles.logoutBtn}>
          <Text style={styles.dangerText}>Sign Out</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={avatarPickerOpen} transparent animationType="fade" onRequestClose={() => setAvatarPickerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setAvatarPickerOpen(false)}>
          <View style={styles.sheetCard}>
            <Text style={styles.cardTitle}>Update Profile Photo</Text>
            <Pressable
              onPress={() =>
                pickAvatarFromModal(() => capturePhotoFromCamera({ allowsEditing: true, aspect: [1, 1] }))
              }
              style={styles.sheetItem}
            >
              <CameraIcon color={COLORS.accent} size={20} />
              <Text style={styles.sheetItemText}>Take Selfie / Photo</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                pickAvatarFromModal(() => pickImageFromLibrary({ allowsEditing: true, aspect: [1, 1] }))
              }
              style={styles.sheetItem}
            >
              <ImageIcon color={COLORS.purple} size={20} />
              <Text style={styles.sheetItemText}>Choose from Gallery</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal
        visible={Boolean(networkModal)}
        transparent
        animationType="slide"
        onRequestClose={() => setNetworkModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.sheetCard}>
            <View style={styles.networkHead}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  onPress={() => setNetworkModal('followers')}
                  style={[styles.networkTab, networkModal === 'followers' && styles.networkTabActive]}
                >
                  <Text
                    style={[
                      styles.networkTabText,
                      networkModal === 'followers' && styles.networkTabTextActive,
                    ]}
                  >
                    Followers ({followersList.length})
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setNetworkModal('following')}
                  style={[styles.networkTab, networkModal === 'following' && styles.networkTabActive]}
                >
                  <Text
                    style={[
                      styles.networkTabText,
                      networkModal === 'following' && styles.networkTabTextActive,
                    ]}
                  >
                    Following ({followingList.length})
                  </Text>
                </Pressable>
              </View>
              <Pressable onPress={() => setNetworkModal(null)}>
                <Text style={{ color: COLORS.accent, fontWeight: '700' }}>Close</Text>
              </Pressable>
            </View>

            <FlatList
              key={networkModal || 'none'}
              data={networkModal === 'followers' ? followersList : followingList}
              keyExtractor={(p, index) => `${p._id}-${index}`}
              style={{ minHeight: 220, maxHeight: 340 }}
              ListEmptyComponent={
                <Text style={styles.meta}>
                  {networkModal === 'followers'
                    ? 'No followers yet.'
                    : 'Not following anyone yet. Discover peers in Community Hub!'}
                </Text>
              }
              renderItem={({ item }) => {
                const isFollowingPeer = followingList.some((f) => f._id === item._id);
                return (
                  <View style={styles.networkRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.prefTitle}>{item.name}</Text>
                      <Text style={{ color: COLORS.accent, fontSize: 12 }}>
                        {item.prepId || `Readiness ${item.readinessIndex?.overall ?? 0}`}
                      </Text>
                    </View>
                    <Pressable
                      onPress={async () => {
                        try {
                          const { data } = await api.post<{ threadId: string }>('/dms', {
                            recipientId: item._id,
                          });
                          setNetworkModal(null);
                          navigation.navigate('DMs', { openThreadId: data.threadId });
                        } catch {
                          Alert.alert('Error', 'Could not open DM.');
                        }
                      }}
                      style={styles.dmMiniBtn}
                    >
                      <Text style={styles.dmMiniText}>DM</Text>
                    </Pressable>
                    <Pressable
                      disabled={togglingPeerId === item._id}
                      onPress={async () => {
                        if (togglingPeerId) return;
                        setTogglingPeerId(item._id);
                        try {
                          await api.post('/users/follow', { targetUserId: item._id });
                          await Promise.all([loadNetwork(), refreshUser()]);
                        } catch {
                          // Ignore errors
                        } finally {
                          setTogglingPeerId(null);
                        }
                      }}
                      style={[
                        styles.followMiniBtn,
                        togglingPeerId === item._id && { opacity: 0.6 },
                      ]}
                    >
                      <Text style={styles.followMiniText}>
                        {togglingPeerId === item._id
                          ? '...'
                          : isFollowingPeer
                            ? 'Following'
                            : 'Follow'}
                      </Text>
                    </Pressable>
                  </View>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 18, paddingBottom: 36 },
  heading: { color: COLORS.textPrimary, fontSize: 22, fontWeight: '700', marginBottom: 14 },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
  },
  tabBtnActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  tabText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  tabTextActive: { color: COLORS.accent, fontWeight: '700' },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 18,
  },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 },
  avatarWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.accentDim,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: 64, height: 64, borderRadius: 32 },
  avatarInitial: { color: COLORS.accent, fontSize: 24, fontWeight: '800' },
  uploadAvatarBtn: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.accentDim,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 4,
  },
  uploadAvatarText: { color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  cardTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 6 },
  label: { color: COLORS.textSecondary, fontSize: 12, marginTop: 10, marginBottom: 6 },
  input: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bgElevated,
  },
  chipActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  chipText: { color: COLORS.textSecondary, fontSize: 12 },
  chipTextActive: { color: COLORS.accent, fontWeight: '600' },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 14 },
  divider: { height: 1, backgroundColor: COLORS.borderSubtle, marginVertical: 16 },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  prefTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600' },
  meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  dangerBtn: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderColor: 'rgba(239,68,68,0.35)',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  logoutBtn: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderColor: 'rgba(239,68,68,0.35)',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  dangerText: { color: COLORS.danger, fontSize: 14, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheetCard: {
    backgroundColor: COLORS.bgSurface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 12,
  },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  sheetItemText: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600' },
  statsStrip: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  statBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  statNum: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800' },
  statLabel: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  networkHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  networkTab: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
  },
  networkTabActive: { backgroundColor: COLORS.accentDim },
  networkTabText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  networkTabTextActive: { color: COLORS.accent, fontWeight: '700' },
  networkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  dmMiniBtn: {
    backgroundColor: COLORS.accentDim,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  dmMiniText: { color: COLORS.accent, fontSize: 12, fontWeight: '700' },
  followMiniBtn: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  followMiniText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
});

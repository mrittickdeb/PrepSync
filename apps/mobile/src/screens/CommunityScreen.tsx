import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import Screen from '@/components/Screen';
import SmartImage from '@/components/SmartImage';
import { CameraIcon, ImageIcon, VideoIcon } from '@/components/Icons';
import {
  capturePhotoFromCamera,
  pickImageFromLibrary,
  pickVideoFromLibrary,
  recordVideoFromCamera,
  type PickedMedia,
} from '@/services/mediaPicker';
import { uploadMobileMedia } from '@/services/upload';
import api, { getAccessToken, WEB_BASE_URL } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';

type HubTab = 'feed' | 'communities' | 'videos' | 'live';
type FeedFilter = 'foryou' | 'following' | 'bookmarks' | 'top';
type VideoTab = 'all' | 'subscriptions' | 'saved' | 'mine';
type StreamTab = 'live' | 'ended';

interface PostAttachment {
  type: 'image' | 'video';
  url: string;
}

interface FeedPost {
  _id: string;
  content: string;
  category?: string;
  postType?: string;
  author?: { _id: string; name: string; prepId?: string; avatarUrl?: string };
  attachments?: PostAttachment[];
  codeSnippet?: { language: string; code: string; title?: string };
  poll?: { options: Array<{ text: string; votes: string[] }> };
  likes?: string[];
  reposts?: string[];
  bookmarks?: string[];
  commentsCount?: number;
}

interface CommentItem {
  _id: string;
  content: string;
  author?: { name: string };
}

interface CommunityItem {
  _id: string;
  name: string;
  description: string;
  category: string;
  members?: string[];
}

interface VideoItem {
  _id: string;
  title: string;
  description?: string;
  url: string;
  thumbnailUrl?: string;
  duration?: string;
  category?: string;
  tags?: string[];
  views?: number;
  likes?: string[];
  dislikes?: string[];
  savedBy?: string[];
  commentsCount?: number;
  author?: { _id?: string; name: string; prepId?: string; followers?: string[] };
}

interface StreamItem {
  _id: string;
  title: string;
  description?: string;
  category?: string;
  status?: 'live' | 'ended';
  viewers?: number;
  viewerCount?: number;
  host?: { _id?: string; name: string; prepId?: string };
}

function formatDurationSec(totalSec?: number): string {
  if (!totalSec || totalSec <= 0) return '00:00';
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function deriveThumbUrl(url: string, explicitThumb?: string): string | null {
  if (explicitThumb) return explicitThumb;
  if (url.includes('/video/upload/')) {
    return url
      .replace('/video/upload/', '/video/upload/so_1,f_jpg/')
      .replace(/\.[a-z0-9]+(\?.*)?$/i, '.jpg');
  }
  return null;
}

interface PeerProfile {
  _id: string;
  name: string;
  prepId?: string;
  avatarUrl?: string;
  bio?: string;
  goal?: string;
  streak: number;
  readinessIndex?: { overall: number };
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
}

const FEED_CATEGORIES = ['General', 'DSA', 'System Design', 'Backend', 'Interview Prep'] as const;

export default function CommunityScreen({ navigation }: { navigation: any }) {
  const user = useAuthStore((s) => s.user);
  const [hubTab, setHubTab] = useState<HubTab>('feed');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('foryou');
  const [videoTab, setVideoTab] = useState<VideoTab>('all');
  const [streamTab, setStreamTab] = useState<StreamTab>('live');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [communities, setCommunities] = useState<CommunityItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [streams, setStreams] = useState<StreamItem[]>([]);

  const [composerOpen, setComposerOpen] = useState(false);
  const [postText, setPostText] = useState('');
  const [postCategory, setPostCategory] = useState<string>('General');
  const [postImages, setPostImages] = useState<string[]>([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [showPollBuilder, setShowPollBuilder] = useState(false);
  const [pollOpts, setPollOpts] = useState(['', '']);
  const [showCodeBuilder, setShowCodeBuilder] = useState(false);
  const [codeSnippet, setCodeSnippet] = useState('');
  const [posting, setPosting] = useState(false);

  const [commentPost, setCommentPost] = useState<FeedPost | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentDraft, setCommentDraft] = useState('');

  const [createClubOpen, setCreateClubOpen] = useState(false);
  const [clubName, setClubName] = useState('');
  const [clubDesc, setClubDesc] = useState('');

  const [peerProfile, setPeerProfile] = useState<PeerProfile | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  // Club Detail modal states
  const [clubDetail, setClubDetail] = useState<{
    _id: string;
    name: string;
    description: string;
    category: string;
    members: Array<{
      _id: string;
      name: string;
      prepId?: string;
      readinessIndex?: { overall?: number };
    }>;
  } | null>(null);
  const [clubPosts, setClubPosts] = useState<FeedPost[]>([]);
  const [clubTab, setClubTab] = useState<'posts' | 'members'>('posts');
  const [clubPostDraft, setClubPostDraft] = useState('');
  const [postingClub, setPostingClub] = useState(false);

  // YouTube-style Video Upload & Detail states
  const [uploadVideoOpen, setUploadVideoOpen] = useState(false);
  const [videoFile, setVideoFile] = useState<PickedMedia | null>(null);
  const [thumbFile, setThumbFile] = useState<PickedMedia | null>(null);
  const [videoTitle, setVideoTitle] = useState('');
  const [videoDesc, setVideoDesc] = useState('');
  const [videoCategory, setVideoCategory] = useState<string>('DSA');
  const [videoTags, setVideoTags] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);

  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [videoComments, setVideoComments] = useState<CommentItem[]>([]);
  const [videoCommentDraft, setVideoCommentDraft] = useState('');

  // Kick-style Go Live states
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const [streamTitle, setStreamTitle] = useState('');
  const [streamDesc, setStreamDesc] = useState('');
  const [streamCategory, setStreamCategory] = useState<string>('DSA');
  const [streamTags, setStreamTags] = useState('');
  const [startingStream, setStartingStream] = useState(false);

  const loadData = useCallback(async () => {
    try {
      if (hubTab === 'feed') {
        const q = searchQuery.trim() ? `&q=${encodeURIComponent(searchQuery.trim())}` : '';
        const { data } = await api.get<{ posts: FeedPost[] } | FeedPost[]>(
          `/posts/feed?paginated=true&tab=${feedFilter}${q}`,
        );
        setPosts(Array.isArray(data) ? data : data.posts || []);
      } else if (hubTab === 'communities') {
        const q = searchQuery.trim() ? `?search=${encodeURIComponent(searchQuery.trim())}` : '';
        const { data } = await api.get<CommunityItem[]>(`/communities${q}`);
        setCommunities(Array.isArray(data) ? data : []);
      } else if (hubTab === 'videos') {
        const params = new URLSearchParams({ tab: videoTab });
        if (searchQuery.trim()) params.set('search', searchQuery.trim());
        const { data } = await api.get<{ videos: VideoItem[] } | VideoItem[]>(
          `/videos?${params.toString()}`,
        );
        setVideos(Array.isArray(data) ? data : data.videos || []);
      } else {
        const params = new URLSearchParams({ status: streamTab });
        if (searchQuery.trim()) params.set('search', searchQuery.trim());
        const { data } = await api.get<{ streams: StreamItem[] } | StreamItem[]>(
          `/streams?${params.toString()}`,
        );
        setStreams(Array.isArray(data) ? data : data.streams || []);
      }
    } catch {
      // Ignore transient errors
    }
  }, [hubTab, feedFilter, videoTab, streamTab, searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleAttachPostImage = async (media: PickedMedia | null) => {
    if (!media) return;
    setUploadingImg(true);
    try {
      const uploaded = await uploadMobileMedia({
        uri: media.uri,
        mimeType: media.mimeType,
        filename: media.filename,
        folder: 'prepsync/posts',
        resourceType: 'image',
      });
      setPostImages((prev) => [...prev, uploaded.url]);
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.message || 'Could not upload image.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleCreatePost = async () => {
    if (!postText.trim() || posting) return;
    const cleanPoll = showPollBuilder
      ? pollOpts.map((o) => o.trim()).filter(Boolean)
      : [];
    if (showPollBuilder && cleanPoll.length < 2) {
      Alert.alert('Poll', 'Add at least 2 poll options.');
      return;
    }

    setPosting(true);
    try {
      const { data } = await api.post<FeedPost>('/posts', {
        content: postText.trim(),
        category: postCategory,
        attachments: postImages.map((url) => ({ type: 'image', url })),
        postType: cleanPoll.length >= 2 ? 'poll' : showCodeBuilder && codeSnippet.trim() ? 'code' : postImages.length ? 'media' : 'text',
        ...(cleanPoll.length >= 2 ? { poll: { options: cleanPoll } } : {}),
        ...(showCodeBuilder && codeSnippet.trim()
          ? { codeSnippet: { language: 'javascript', code: codeSnippet.trim() } }
          : {}),
      });
      setPosts((prev) => [data, ...prev]);
      setPostText('');
      setPostImages([]);
      setShowPollBuilder(false);
      setPollOpts(['', '']);
      setShowCodeBuilder(false);
      setCodeSnippet('');
      setComposerOpen(false);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      Alert.alert('Error', 'Could not publish post.');
    } finally {
      setPosting(false);
    }
  };

  const handleCreateClub = async () => {
    if (!clubName.trim()) return;
    try {
      await api.post('/communities', {
        name: clubName.trim(),
        description: clubDesc.trim() || 'PrepSync study club',
        category: 'General',
      });
      setClubName('');
      setClubDesc('');
      setCreateClubOpen(false);
      await loadData();
    } catch {
      Alert.alert('Error', 'Could not create community.');
    }
  };

  const handleLike = async (postId: string) => {
    await Haptics.selectionAsync().catch(() => {});
    try {
      const { data } = await api.post<{ likes: string[] }>(`/posts/${postId}/like`);
      setPosts((prev) => prev.map((p) => (p._id === postId ? { ...p, likes: data.likes } : p)));
    } catch {
      // Ignore errors
    }
  };

  const handleRepost = async (postId: string) => {
    await Haptics.selectionAsync().catch(() => {});
    try {
      const { data } = await api.post<{ reposts: string[] }>(`/posts/${postId}/repost`);
      setPosts((prev) =>
        prev.map((p) => (p._id === postId ? { ...p, reposts: data.reposts } : p)),
      );
    } catch {
      // Ignore errors
    }
  };

  const handleBookmark = async (postId: string) => {
    await Haptics.selectionAsync().catch(() => {});
    try {
      const { data } = await api.post<{ bookmarks: string[] }>(`/posts/${postId}/bookmark`);
      setPosts((prev) =>
        prev.map((p) => (p._id === postId ? { ...p, bookmarks: data.bookmarks } : p)),
      );
    } catch {
      // Ignore errors
    }
  };

  const handleVotePostPoll = async (postId: string, optionIndex: number) => {
    await Haptics.selectionAsync().catch(() => {});
    try {
      const { data } = await api.post<{ poll: FeedPost['poll'] }>(`/posts/${postId}/poll/vote`, {
        optionIndex,
      });
      if (data.poll) {
        setPosts((prev) => prev.map((p) => (p._id === postId ? { ...p, poll: data.poll } : p)));
      }
    } catch {
      // Ignore errors
    }
  };

  const handleOpenPeer = async (userId?: string) => {
    if (!userId) return;
    try {
      const { data } = await api.get<PeerProfile>(`/users/${userId}/profile`);
      setPeerProfile(data);
    } catch {
      // Ignore errors
    }
  };

  const handleToggleFollow = async () => {
    if (!peerProfile) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      const { data } = await api.post<{ isFollowing: boolean; followersCount: number }>(
        '/users/follow',
        { targetUserId: peerProfile._id },
      );
      setPeerProfile((prev) =>
        prev
          ? { ...prev, isFollowing: data.isFollowing, followersCount: data.followersCount }
          : null,
      );
    } catch {
      // Ignore errors
    }
  };

  const handleMessagePeer = async () => {
    if (!peerProfile) return;
    try {
      const { data } = await api.post<{ threadId: string }>('/dms', {
        recipientId: peerProfile._id,
      });
      setPeerProfile(null);
      navigation.navigate('DMs', { openThreadId: data.threadId });
    } catch {
      Alert.alert('Error', 'Could not open DM.');
    }
  };

  const handleOpenComments = async (post: FeedPost) => {
    setCommentPost(post);
    try {
      const { data } = await api.get<CommentItem[]>(`/posts/${post._id}/comments`);
      setComments(Array.isArray(data) ? data : []);
    } catch {
      setComments([]);
    }
  };

  const handleAddComment = async () => {
    if (!commentPost || !commentDraft.trim()) return;
    const text = commentDraft.trim();
    setCommentDraft('');
    try {
      const { data } = await api.post<CommentItem>(`/posts/${commentPost._id}/comments`, {
        content: text,
      });
      setComments((prev) => [...prev, data]);
      setPosts((prev) =>
        prev.map((p) =>
          p._id === commentPost._id ? { ...p, commentsCount: (p.commentsCount || 0) + 1 } : p,
        ),
      );
    } catch {
      // Ignore errors
    }
  };

  const handleJoinCommunity = async (id: string) => {
    try {
      await api.post(`/communities/${id}/join`);
      await loadData();
    } catch {
      // Ignore errors
    }
  };

  const handleOpenClub = async (communityId: string) => {
    setClubTab('posts');
    setClubPostDraft('');
    try {
      const [detailRes, postsRes] = await Promise.all([
        api.get(`/communities/${communityId}`),
        api.get<FeedPost[] | { posts: FeedPost[] }>(`/communities/${communityId}/posts`),
      ]);
      setClubDetail(detailRes.data);
      const rawPosts = postsRes.data;
      setClubPosts(Array.isArray(rawPosts) ? rawPosts : rawPosts?.posts || []);
    } catch {
      Alert.alert('Error', 'Could not load club details.');
    }
  };

  const handlePostInClub = async () => {
    if (!clubDetail || !clubPostDraft.trim() || postingClub) return;
    setPostingClub(true);
    try {
      const { data } = await api.post<FeedPost>(`/communities/${clubDetail._id}/posts`, {
        content: clubPostDraft.trim(),
        category: clubDetail.category || 'General',
      });
      setClubPosts((prev) => [data, ...prev]);
      setClubPostDraft('');
    } catch {
      Alert.alert('Error', 'Could not post in club (make sure you have joined).');
    } finally {
      setPostingClub(false);
    }
  };

  const handlePublishVideo = async () => {
    if (!videoTitle.trim() || !videoFile || uploadingVideo) {
      Alert.alert('Missing Info', 'Pick a video and enter a title.');
      return;
    }
    setUploadingVideo(true);
    try {
      const uploadedVid = await uploadMobileMedia({
        uri: videoFile.uri,
        mimeType: videoFile.mimeType,
        filename: videoFile.filename,
        folder: 'prepsync/videos',
        resourceType: 'video',
      });
      let thumbnailUrl = '';
      if (thumbFile) {
        const uploadedThumb = await uploadMobileMedia({
          uri: thumbFile.uri,
          mimeType: thumbFile.mimeType,
          filename: thumbFile.filename,
          folder: 'prepsync/thumbnails',
          resourceType: 'image',
        });
        thumbnailUrl = uploadedThumb.url;
      }
      const cleanTags = videoTags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 8);

      const { data } = await api.post<VideoItem>('/videos', {
        title: videoTitle.trim(),
        description: videoDesc.trim(),
        url: uploadedVid.url,
        thumbnailUrl,
        duration: formatDurationSec(videoFile.durationSec),
        category: videoCategory,
        tags: cleanTags,
      });

      setVideos((prev) => [data, ...prev]);
      setUploadVideoOpen(false);
      setVideoFile(null);
      setThumbFile(null);
      setVideoTitle('');
      setVideoDesc('');
      setVideoTags('');
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert('Uploaded', 'Your video is now live on PrepSync!');
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.response?.data?.message || err?.message || 'Could not upload video.');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleOpenVideoDetail = async (video: VideoItem) => {
    setActiveVideo(video);
    try {
      const [detailRes, commentsRes] = await Promise.all([
        api.get<VideoItem>(`/videos/${video._id}`),
        api.get<CommentItem[]>(`/videos/${video._id}/comments`),
      ]);
      setActiveVideo(detailRes.data);
      setVideoComments(Array.isArray(commentsRes.data) ? commentsRes.data : []);
    } catch {
      setVideoComments([]);
    }
  };

  const handleToggleVideoReaction = async (action: 'like' | 'dislike' | 'save') => {
    if (!activeVideo) return;
    await Haptics.selectionAsync().catch(() => {});
    try {
      const { data } = await api.post<{
        likes?: string[];
        dislikes?: string[];
        savedBy?: string[];
      }>(`/videos/${activeVideo._id}/${action}`);
      const updated = {
        ...activeVideo,
        ...(data.likes ? { likes: data.likes } : {}),
        ...(data.dislikes ? { dislikes: data.dislikes } : {}),
        ...(data.savedBy ? { savedBy: data.savedBy } : {}),
      };
      setActiveVideo(updated);
      setVideos((prev) => prev.map((v) => (v._id === updated._id ? updated : v)));
    } catch {
      // Ignore errors
    }
  };

  const handleSubscribeCreator = async () => {
    const channelId = activeVideo?.author?._id;
    if (!channelId) return;
    try {
      const { data } = await api.post<{ isSubscribed: boolean; subscribersCount: number }>(
        `/videos/channel/${channelId}/subscribe`,
      );
      Alert.alert('Channel', data.isSubscribed ? 'Subscribed!' : 'Unsubscribed');
    } catch {
      // Ignore errors
    }
  };

  const handleAddVideoComment = async () => {
    if (!activeVideo || !videoCommentDraft.trim()) return;
    try {
      const { data } = await api.post<CommentItem>(`/videos/${activeVideo._id}/comments`, {
        content: videoCommentDraft.trim(),
      });
      setVideoComments((prev) => [data, ...prev]);
      setVideoCommentDraft('');
    } catch {
      // Ignore errors
    }
  };

  const openStreamTheater = async (streamId: string) => {
    const token = getAccessToken() || '';
    const url = `${WEB_BASE_URL}/stream-view/${streamId}${token ? `#token=${encodeURIComponent(token)}` : ''}`;
    await WebBrowser.openBrowserAsync(url).catch(() => {
      Alert.alert('Error', 'Could not open stream viewer.');
    });
  };

  const handleStartLiveStream = async () => {
    if (!streamTitle.trim() || startingStream) {
      Alert.alert('Title Required', 'Enter a stream title to go live.');
      return;
    }
    setStartingStream(true);
    try {
      const tags = streamTags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 6);
      const { data } = await api.post<StreamItem>('/streams', {
        title: streamTitle.trim(),
        description: streamDesc.trim(),
        category: streamCategory,
        tags,
      });
      setGoLiveOpen(false);
      setStreamTitle('');
      setStreamDesc('');
      setStreamTags('');
      await loadData();
      await openStreamTheater(data._id);
    } catch (err: any) {
      const existingId = err?.response?.data?.existingStreamId;
      Alert.alert('Stream Notice', err?.response?.data?.message || 'Could not start stream.');
      if (existingId) {
        setGoLiveOpen(false);
        await openStreamTheater(existingId);
      }
    } finally {
      setStartingStream(false);
    }
  };

  const handleEndMyStream = async (streamId: string) => {
    try {
      await api.post(`/streams/${streamId}/end`);
      await loadData();
    } catch {
      Alert.alert('Error', 'Could not end stream.');
    }
  };

  return (
    <Screen edges={['top']}>
      <View style={styles.topRow}>
        <Text style={styles.heading}>Community Hub</Text>
        {hubTab === 'feed' ? (
          <Pressable onPress={() => setComposerOpen(true)} style={styles.composePill}>
            <Text style={styles.composePillText}>+ Post</Text>
          </Pressable>
        ) : hubTab === 'communities' ? (
          <Pressable onPress={() => setCreateClubOpen(true)} style={styles.composePill}>
            <Text style={styles.composePillText}>+ Club</Text>
          </Pressable>
        ) : hubTab === 'videos' ? (
          <Pressable onPress={() => setUploadVideoOpen(true)} style={styles.composePill}>
            <Text style={styles.composePillText}>+ Upload</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => setGoLiveOpen(true)}
            style={[styles.composePill, { borderColor: COLORS.danger, backgroundColor: 'rgba(239,68,68,0.16)' }]}
          >
            <Text style={[styles.composePillText, { color: COLORS.danger }]}>● Go Live</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.tabsRow}>
        {(['feed', 'communities', 'videos', 'live'] as HubTab[]).map((t) => (
          <Pressable
            key={t}
            onPress={() => setHubTab(t)}
            style={[styles.tabPill, hubTab === t && styles.tabPillActive]}
          >
            <Text style={[styles.tabText, hubTab === t && styles.tabTextActive]}>
              {t === 'feed'
                ? 'Feed'
                : t === 'communities'
                  ? 'Clubs'
                  : t === 'videos'
                    ? 'Videos'
                    : 'Live'}
            </Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={`Search ${hubTab}...`}
        placeholderTextColor={COLORS.textMuted}
        style={styles.searchInput}
      />

      {hubTab === 'feed' ? (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.subFilterScroll}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
          >
            {(
              [
                ['foryou', 'For You'],
                ['following', 'Following'],
                ['top', 'Top'],
                ['bookmarks', 'Saved'],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                onPress={() => setFeedFilter(key)}
                style={[styles.filterChip, feedFilter === key && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    feedFilter === key && styles.filterChipTextActive,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <FlatList
            data={posts}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listPad}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
            }
            ListEmptyComponent={<Text style={styles.emptyText}>No posts found.</Text>}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <View style={styles.cardHead}>
                  <Pressable
                    onPress={() => handleOpenPeer(item.author?._id)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
                  >
                    {item.author?.avatarUrl ? (
                      <SmartImage
                        uri={item.author.avatarUrl}
                        style={styles.postAvatar}
                        fallback={
                          <View style={styles.postAvatarPlaceholder}>
                            <Text style={styles.postAvatarText}>
                              {(item.author?.name || 'P').charAt(0).toUpperCase()}
                            </Text>
                          </View>
                        }
                      />
                    ) : (
                      <View style={styles.postAvatarPlaceholder}>
                        <Text style={styles.postAvatarText}>
                          {(item.author?.name || 'P').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.author}>{item.author?.name || 'PrepSync Member'}</Text>
                      {item.author?.prepId ? (
                        <Text style={{ color: COLORS.accent, fontSize: 11 }}>{item.author.prepId}</Text>
                      ) : null}
                    </View>
                  </Pressable>
                  {item.category ? <Text style={styles.category}>{item.category}</Text> : null}
                </View>

                <Text style={styles.content}>{item.content}</Text>

                {item.attachments?.map((att, idx) =>
                  att.type === 'image' ? (
                    <Pressable key={idx} onPress={() => setPreviewImg(att.url)}>
                      <SmartImage uri={att.url} style={styles.postImage} />
                    </Pressable>
                  ) : null,
                )}

                {item.codeSnippet?.code ? (
                  <View style={styles.codeBox}>
                    <Text style={styles.codeLang}>{item.codeSnippet.language}</Text>
                    <Text style={styles.codeText}>{item.codeSnippet.code}</Text>
                  </View>
                ) : null}

                {item.poll?.options?.length ? (
                  <View style={{ marginBottom: 10, gap: 6 }}>
                    {item.poll.options.map((opt, idx) => (
                      <Pressable
                        key={idx}
                        onPress={() => handleVotePostPoll(item._id, idx)}
                        style={styles.pollOptionCard}
                      >
                        <Text style={styles.pollOptionText}>{opt.text}</Text>
                        <Text style={styles.category}>{opt.votes?.length ?? 0}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                <View style={styles.actions}>
                  <Pressable onPress={() => handleLike(item._id)} hitSlop={8}>
                    <Text style={styles.actionText}>♥ {item.likes?.length ?? 0}</Text>
                  </Pressable>
                  <Pressable onPress={() => handleOpenComments(item)} hitSlop={8}>
                    <Text style={styles.actionText}>💬 {item.commentsCount ?? 0}</Text>
                  </Pressable>
                  <Pressable onPress={() => handleRepost(item._id)} hitSlop={8}>
                    <Text style={styles.actionText}>↻ {item.reposts?.length ?? 0}</Text>
                  </Pressable>
                  <Pressable onPress={() => handleBookmark(item._id)} hitSlop={8}>
                    <Text style={styles.actionText}>🔖 {item.bookmarks?.length ?? 0}</Text>
                  </Pressable>
                </View>
              </View>
            )}
          />
        </>
      ) : null}

      {hubTab === 'communities' ? (
        <FlatList
          data={communities}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listPad}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
          }
          ListEmptyComponent={<Text style={styles.emptyText}>No communities found.</Text>}
          renderItem={({ item }) => (
            <Pressable onPress={() => handleOpenClub(item._id)} style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.author}>{item.name}</Text>
                <Text style={styles.category}>{item.category}</Text>
              </View>
              <Text style={styles.content}>{item.description}</Text>
              <View style={styles.cardHead}>
                <Text style={styles.actionText}>{item.members?.length ?? 0} members</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => handleOpenClub(item._id)}
                    style={styles.smallActionBtn}
                  >
                    <Text style={styles.composePillText}>Open Club</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleJoinCommunity(item._id)}
                    style={styles.smallActionBtn}
                  >
                    <Text style={styles.composePillText}>Join / Leave</Text>
                  </Pressable>
                </View>
              </View>
            </Pressable>
          )}
        />
      ) : null}

      {hubTab === 'videos' ? (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.subFilterScroll}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
          >
            {(
              [
                ['all', 'Explore'],
                ['subscriptions', 'Subscriptions'],
                ['saved', 'Watch Later'],
                ['mine', 'My Uploads'],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                onPress={() => setVideoTab(key)}
                style={[styles.filterChip, videoTab === key && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    videoTab === key && styles.filterChipTextActive,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <FlatList
            data={videos}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listPad}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
            }
            ListEmptyComponent={
              <Text style={styles.emptyText}>No videos yet. Tap + Upload to share a walkthrough!</Text>
            }
            renderItem={({ item }) => {
              const thumb = deriveThumbUrl(item.url, item.thumbnailUrl);
              return (
                <Pressable onPress={() => handleOpenVideoDetail(item)} style={styles.card}>
                  {thumb ? (
                    <View style={styles.thumbWrap}>
                      <SmartImage uri={thumb} style={styles.videoThumb} />
                      <View style={styles.durationBadge}>
                        <Text style={styles.durationText}>{item.duration || 'Video'}</Text>
                      </View>
                    </View>
                  ) : null}
                  <Text style={styles.author}>{item.title}</Text>
                  <Text style={styles.meta}>
                    {item.author?.name || 'Creator'}
                    {item.author?.prepId ? ` (${item.author.prepId})` : ''} · {item.category || 'Prep'} ·{' '}
                    {item.views ?? 0} views · {item.likes?.length ?? 0} likes
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Pressable onPress={() => handleOpenVideoDetail(item)} style={[styles.watchBtn, { flex: 1 }]}>
                      <Text style={styles.watchBtnText}>▶ Watch & Discuss</Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            }}
          />
        </>
      ) : null}

      {hubTab === 'live' ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 6 }}>
            {(
              [
                ['live', '● Live Now'],
                ['ended', 'Past Streams'],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                onPress={() => setStreamTab(key)}
                style={[styles.filterChip, streamTab === key && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    streamTab === key && styles.filterChipTextActive,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>

          <FlatList
            data={streams}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listPad}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
            }
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                {streamTab === 'live'
                  ? 'No live streams active right now. Tap ● Go Live to start broadcasting!'
                  : 'No past streams recorded yet.'}
              </Text>
            }
            renderItem={({ item }) => {
              const isHost = item.host?._id && item.host._id === user?._id;
              return (
                <View style={styles.card}>
                  <View style={styles.cardHead}>
                    <Text style={styles.author}>{item.title}</Text>
                    <Text
                      style={{
                        color: item.status === 'ended' ? COLORS.textMuted : COLORS.danger,
                        fontSize: 11,
                        fontWeight: '700',
                      }}
                    >
                      {item.status === 'ended' ? 'ENDED' : '● LIVE'}
                    </Text>
                  </View>
                  <Text style={styles.meta}>
                    Host: {item.host?.name || 'Mentor'}
                    {item.host?.prepId ? ` (${item.host.prepId})` : ''} ·{' '}
                    {item.viewers ?? item.viewerCount ?? 0} watching · {item.category || 'General'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable
                      onPress={() => openStreamTheater(item._id)}
                      style={[styles.watchBtn, { flex: 1 }]}
                    >
                      <Text style={styles.watchBtnText}>
                        {isHost && item.status !== 'ended' ? 'Open Studio' : 'Watch Stream'}
                      </Text>
                    </Pressable>
                    {isHost && item.status !== 'ended' ? (
                      <Pressable
                        onPress={() => handleEndMyStream(item._id)}
                        style={[styles.smallActionBtn, { backgroundColor: 'rgba(239,68,68,0.16)', justifyContent: 'center' }]}
                      >
                        <Text style={{ color: COLORS.danger, fontWeight: '700', fontSize: 12 }}>
                          End
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            }}
          />
        </>
      ) : null}

      {/* X-Grade Post Composer */}
      <Modal visible={composerOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.cardHead}>
                <Text style={styles.modalTitle}>New Community Post</Text>
                <Pressable onPress={() => setComposerOpen(false)}>
                  <Text style={styles.composePillText}>Cancel</Text>
                </Pressable>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 6 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {FEED_CATEGORIES.map((cat) => (
                    <Pressable
                      key={cat}
                      onPress={() => setPostCategory(cat)}
                      style={[styles.filterChip, postCategory === cat && styles.filterChipActive]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          postCategory === cat && styles.filterChipTextActive,
                        ]}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>

              <TextInput
                value={postText}
                onChangeText={setPostText}
                multiline
                placeholder="Share a problem insight, interview tip, or question..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.composerInput}
              />

              {postImages.length > 0 ? (
                <ScrollView horizontal style={{ marginTop: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {postImages.map((uri) => (
                      <SmartImage key={uri} uri={uri} style={styles.previewThumb} />
                    ))}
                  </View>
                </ScrollView>
              ) : null}

              {showPollBuilder ? (
                <View style={{ marginTop: 10, gap: 6 }}>
                  {pollOpts.map((opt, idx) => (
                    <TextInput
                      key={idx}
                      value={opt}
                      onChangeText={(txt) =>
                        setPollOpts((prev) => prev.map((v, i) => (i === idx ? txt : v)))
                      }
                      placeholder={`Poll option ${idx + 1}`}
                      placeholderTextColor={COLORS.textMuted}
                      style={styles.searchInputModal}
                    />
                  ))}
                </View>
              ) : null}

              {showCodeBuilder ? (
                <TextInput
                  value={codeSnippet}
                  onChangeText={setCodeSnippet}
                  multiline
                  autoCapitalize="none"
                  placeholder="// Paste code snippet..."
                  placeholderTextColor={COLORS.textMuted}
                  style={[styles.composerInput, { fontFamily: 'monospace', minHeight: 90 }]}
                />
              ) : null}

              <View style={styles.composerToolbar}>
                <Pressable
                  onPress={async () => handleAttachPostImage(await capturePhotoFromCamera())}
                  style={styles.toolIconBtn}
                >
                  <CameraIcon color={COLORS.accent} size={18} />
                </Pressable>
                <Pressable
                  onPress={async () => handleAttachPostImage(await pickImageFromLibrary())}
                  style={styles.toolIconBtn}
                >
                  <ImageIcon color={COLORS.purple} size={18} />
                </Pressable>
                <Pressable
                  onPress={() => setShowPollBuilder((v) => !v)}
                  style={[styles.filterChip, showPollBuilder && styles.filterChipActive]}
                >
                  <Text style={styles.filterChipText}>Poll</Text>
                </Pressable>
                <Pressable
                  onPress={() => setShowCodeBuilder((v) => !v)}
                  style={[styles.filterChip, showCodeBuilder && styles.filterChipActive]}
                >
                  <Text style={styles.filterChipText}>Code</Text>
                </Pressable>
                {uploadingImg ? <ActivityIndicator size="small" color={COLORS.accent} /> : null}
              </View>

              <Pressable onPress={handleCreatePost} disabled={posting} style={styles.primaryBtn}>
                <Text style={styles.watchBtnText}>{posting ? 'Posting...' : 'Publish Post'}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={createClubOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.cardHead}>
              <Text style={styles.modalTitle}>Create Community Club</Text>
              <Pressable onPress={() => setCreateClubOpen(false)}>
                <Text style={styles.composePillText}>Cancel</Text>
              </Pressable>
            </View>
            <TextInput
              value={clubName}
              onChangeText={setClubName}
              placeholder="Club name (e.g. System Design India)"
              placeholderTextColor={COLORS.textMuted}
              style={styles.searchInputModal}
            />
            <TextInput
              value={clubDesc}
              onChangeText={setClubDesc}
              multiline
              placeholder="Describe what members practice together..."
              placeholderTextColor={COLORS.textMuted}
              style={styles.composerInput}
            />
            <Pressable onPress={handleCreateClub} style={styles.primaryBtn}>
              <Text style={styles.watchBtnText}>Create Club</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Peer Profile Modal */}
      <Modal visible={Boolean(peerProfile)} transparent animationType="slide" onRequestClose={() => setPeerProfile(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.cardHead}>
              <View>
                <Text style={styles.modalTitle}>{peerProfile?.name}</Text>
                {peerProfile?.prepId ? (
                  <Text selectable style={{ color: COLORS.accent, fontSize: 12, marginTop: 2 }}>
                    {peerProfile.prepId}
                  </Text>
                ) : null}
              </View>
              <Pressable onPress={() => setPeerProfile(null)}>
                <Text style={styles.composePillText}>Close</Text>
              </Pressable>
            </View>
            <Text style={styles.content}>{peerProfile?.bio || 'PrepSync community member'}</Text>
            <Text style={styles.meta}>
              Readiness: {peerProfile?.readinessIndex?.overall ?? 0}/100 · Streak:{' '}
              {peerProfile?.streak ?? 0}d · Followers: {peerProfile?.followersCount ?? 0}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={handleToggleFollow}
                style={[styles.watchBtn, { flex: 1 }]}
              >
                <Text style={styles.watchBtnText}>
                  {peerProfile?.isFollowing ? 'Following ✓' : 'Follow'}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleMessagePeer}
                style={[styles.smallActionBtn, { flex: 1, alignItems: 'center', justifyContent: 'center' }]}
              >
                <Text style={styles.composePillText}>Message</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(commentPost)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.cardHead}>
              <Text style={styles.modalTitle}>Comments</Text>
              <Pressable onPress={() => setCommentPost(null)}>
                <Text style={styles.composePillText}>Close</Text>
              </Pressable>
            </View>
            <FlatList
              data={comments}
              keyExtractor={(c) => c._id}
              style={{ maxHeight: 240 }}
              ListEmptyComponent={<Text style={styles.meta}>Be the first to comment.</Text>}
              renderItem={({ item }) => (
                <View style={styles.commentItem}>
                  <Text style={styles.commentAuthor}>{item.author?.name || 'Member'}</Text>
                  <Text style={styles.commentText}>{item.content}</Text>
                </View>
              )}
            />
            <View style={styles.commentRow}>
              <TextInput
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder="Write a comment..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.commentInput}
              />
              <Pressable onPress={handleAddComment} style={styles.smallPrimaryBtn}>
                <Text style={styles.watchBtnText}>Send</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(previewImg)} transparent onRequestClose={() => setPreviewImg(null)}>
        <Pressable style={styles.lightboxBackdrop} onPress={() => setPreviewImg(null)}>
          {previewImg ? (
            <SmartImage uri={previewImg} style={styles.lightboxImg} resizeMode="contain" />
          ) : null}
        </Pressable>
      </Modal>

      {/* YouTube-Style Video Upload Modal */}
      <Modal visible={uploadVideoOpen} transparent animationType="slide" onRequestClose={() => setUploadVideoOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.cardHead}>
                <Text style={styles.modalTitle}>Upload Prep Video</Text>
                <Pressable onPress={() => setUploadVideoOpen(false)}>
                  <Text style={styles.composePillText}>Cancel</Text>
                </Pressable>
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                <Pressable
                  onPress={async () => {
                    const picked = await pickVideoFromLibrary();
                    if (picked) setVideoFile(picked);
                  }}
                  style={[styles.smallActionBtn, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}
                >
                  <Text style={styles.composePillText}>🎬 Gallery Video</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    const rec = await recordVideoFromCamera();
                    if (rec) setVideoFile(rec);
                  }}
                  style={[styles.smallActionBtn, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}
                >
                  <Text style={styles.composePillText}>📹 Record Video</Text>
                </Pressable>
              </View>

              {videoFile ? (
                <Text style={[styles.meta, { color: COLORS.success, marginTop: 8 }]}>
                  Selected: {videoFile.filename} ({formatDurationSec(videoFile.durationSec)})
                </Text>
              ) : null}

              <Pressable
                onPress={async () => {
                  const picked = await pickImageFromLibrary({ allowsEditing: true, aspect: [16, 9] });
                  if (picked) setThumbFile(picked);
                }}
                style={[styles.filterChip, { alignSelf: 'flex-start', marginTop: 8 }]}
              >
                <Text style={styles.filterChipText}>
                  {thumbFile ? `🖼 Thumbnail: ${thumbFile.filename}` : '+ Optional Thumbnail'}
                </Text>
              </Pressable>

              <TextInput
                value={videoTitle}
                onChangeText={setVideoTitle}
                placeholder="Video title (e.g. LRU Cache in 8 mins)..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.searchInputModal}
              />
              <TextInput
                value={videoDesc}
                onChangeText={setVideoDesc}
                multiline
                placeholder="Description or key takeaways..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.composerInput}
              />
              <TextInput
                value={videoTags}
                onChangeText={setVideoTags}
                placeholder="Tags (comma separated, e.g. dsa, graphs, python)"
                placeholderTextColor={COLORS.textMuted}
                style={styles.searchInputModal}
              />

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {FEED_CATEGORIES.map((cat) => (
                    <Pressable
                      key={cat}
                      onPress={() => setVideoCategory(cat)}
                      style={[styles.filterChip, videoCategory === cat && styles.filterChipActive]}
                    >
                      <Text style={[styles.filterChipText, videoCategory === cat && styles.filterChipTextActive]}>
                        {cat}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>

              <Pressable onPress={handlePublishVideo} disabled={uploadingVideo} style={styles.primaryBtn}>
                {uploadingVideo ? (
                  <ActivityIndicator color={COLORS.bgBase} />
                ) : (
                  <Text style={styles.watchBtnText}>Upload & Publish Video</Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Video Detail & Comments Modal */}
      <Modal visible={Boolean(activeVideo)} transparent animationType="slide" onRequestClose={() => setActiveVideo(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.cardHead}>
                <Text style={styles.modalTitle} numberOfLines={2}>
                  {activeVideo?.title}
                </Text>
                <Pressable onPress={() => setActiveVideo(null)}>
                  <Text style={styles.composePillText}>Close</Text>
                </Pressable>
              </View>
              <Text style={styles.meta}>
                {activeVideo?.author?.name || 'Creator'}
                {activeVideo?.author?.prepId ? ` (${activeVideo.author.prepId})` : ''} ·{' '}
                {activeVideo?.views ?? 0} views
              </Text>
              {activeVideo?.description ? (
                <Text style={styles.content}>{activeVideo.description}</Text>
              ) : null}

              <Pressable
                onPress={() =>
                  activeVideo?.url &&
                  WebBrowser.openBrowserAsync(activeVideo.url).catch(() => Linking.openURL(activeVideo.url))
                }
                style={styles.watchBtn}
              >
                <Text style={styles.watchBtnText}>▶ Play Video</Text>
              </Pressable>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Pressable onPress={() => handleToggleVideoReaction('like')} style={styles.smallActionBtn}>
                  <Text style={styles.composePillText}>👍 {activeVideo?.likes?.length ?? 0}</Text>
                </Pressable>
                <Pressable onPress={() => handleToggleVideoReaction('dislike')} style={styles.smallActionBtn}>
                  <Text style={styles.composePillText}>👎 {activeVideo?.dislikes?.length ?? 0}</Text>
                </Pressable>
                <Pressable onPress={() => handleToggleVideoReaction('save')} style={styles.smallActionBtn}>
                  <Text style={styles.composePillText}>🔖 Save</Text>
                </Pressable>
                {activeVideo?.author?._id && activeVideo.author._id !== user?._id ? (
                  <Pressable onPress={handleSubscribeCreator} style={styles.smallActionBtn}>
                    <Text style={styles.composePillText}>Subscribe</Text>
                  </Pressable>
                ) : null}
              </View>

              <Text style={[styles.modalTitle, { fontSize: 14, marginTop: 14, marginBottom: 6 }]}>
                Comments ({videoComments.length})
              </Text>
              {videoComments.map((c) => (
                <View key={c._id} style={styles.commentItem}>
                  <Text style={styles.commentAuthor}>{c.author?.name || 'Member'}</Text>
                  <Text style={styles.commentText}>{c.content}</Text>
                </View>
              ))}

              <View style={styles.commentRow}>
                <TextInput
                  value={videoCommentDraft}
                  onChangeText={setVideoCommentDraft}
                  placeholder="Add a comment..."
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.commentInput}
                />
                <Pressable onPress={handleAddVideoComment} style={styles.smallPrimaryBtn}>
                  <Text style={styles.watchBtnText}>Post</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Kick-Style Go Live Modal */}
      <Modal visible={goLiveOpen} transparent animationType="slide" onRequestClose={() => setGoLiveOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.cardHead}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <VideoIcon color={COLORS.danger} size={18} />
                <Text style={styles.modalTitle}>Go Live (Study Broadcast)</Text>
              </View>
              <Pressable onPress={() => setGoLiveOpen(false)}>
                <Text style={styles.composePillText}>Cancel</Text>
              </Pressable>
            </View>
            <TextInput
              value={streamTitle}
              onChangeText={setStreamTitle}
              placeholder="Stream title (e.g. Live System Design Mock)..."
              placeholderTextColor={COLORS.textMuted}
              style={styles.searchInputModal}
            />
            <TextInput
              value={streamDesc}
              onChangeText={setStreamDesc}
              multiline
              placeholder="What will you cover?"
              placeholderTextColor={COLORS.textMuted}
              style={styles.composerInput}
            />
            <TextInput
              value={streamTags}
              onChangeText={setStreamTags}
              placeholder="Tags (comma separated)"
              placeholderTextColor={COLORS.textMuted}
              style={styles.searchInputModal}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {FEED_CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat}
                    onPress={() => setStreamCategory(cat)}
                    style={[styles.filterChip, streamCategory === cat && styles.filterChipActive]}
                  >
                    <Text style={[styles.filterChipText, streamCategory === cat && styles.filterChipTextActive]}>
                      {cat}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <Pressable
              onPress={handleStartLiveStream}
              disabled={startingStream}
              style={[styles.primaryBtn, { backgroundColor: COLORS.danger }]}
            >
              <Text style={[styles.watchBtnText, { color: '#FFFFFF' }]}>
                {startingStream ? 'Starting Studio...' : '● Start Live Stream'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Club Detail Feed & Members Roster Modal */}
      <Modal
        visible={Boolean(clubDetail)}
        transparent
        animationType="slide"
        onRequestClose={() => setClubDetail(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.cardHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{clubDetail?.name}</Text>
                <Text style={styles.meta}>
                  {clubDetail?.category} · {clubDetail?.members?.length ?? 0} members
                </Text>
              </View>
              <Pressable onPress={() => setClubDetail(null)}>
                <Text style={styles.composePillText}>Close</Text>
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <Pressable
                onPress={() => setClubTab('posts')}
                style={[styles.filterChip, clubTab === 'posts' && styles.filterChipActive]}
              >
                <Text style={[styles.filterChipText, clubTab === 'posts' && styles.filterChipTextActive]}>
                  Club Feed ({clubPosts.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setClubTab('members')}
                style={[styles.filterChip, clubTab === 'members' && styles.filterChipActive]}
              >
                <Text style={[styles.filterChipText, clubTab === 'members' && styles.filterChipTextActive]}>
                  Members ({clubDetail?.members?.length ?? 0})
                </Text>
              </Pressable>
            </View>

            {clubTab === 'posts' ? (
              <>
                <View style={styles.commentRow}>
                  <TextInput
                    value={clubPostDraft}
                    onChangeText={setClubPostDraft}
                    placeholder="Share a post with this club..."
                    placeholderTextColor={COLORS.textMuted}
                    style={styles.commentInput}
                  />
                  <Pressable
                    onPress={handlePostInClub}
                    disabled={postingClub}
                    style={styles.smallPrimaryBtn}
                  >
                    <Text style={styles.watchBtnText}>{postingClub ? '...' : 'Post'}</Text>
                  </Pressable>
                </View>

                <FlatList
                  data={clubPosts}
                  keyExtractor={(p) => p._id}
                  style={{ maxHeight: 320, marginTop: 10 }}
                  ListEmptyComponent={<Text style={styles.meta}>No posts in this club yet.</Text>}
                  renderItem={({ item }) => (
                    <View style={styles.commentItem}>
                      <Text style={styles.commentAuthor}>
                        {item.author?.name || 'Member'}
                        {item.author?.prepId ? ` (${item.author.prepId})` : ''}
                      </Text>
                      <Text style={styles.commentText}>{item.content}</Text>
                      {item.attachments?.map((att, idx) =>
                        att.type === 'image' ? (
                          <Pressable key={idx} onPress={() => setPreviewImg(att.url)}>
                            <SmartImage uri={att.url} style={styles.postImage} />
                          </Pressable>
                        ) : null,
                      )}
                    </View>
                  )}
                />
              </>
            ) : (
              <FlatList
                data={clubDetail?.members || []}
                keyExtractor={(m) => m._id}
                style={{ maxHeight: 340 }}
                ListEmptyComponent={<Text style={styles.meta}>No members yet.</Text>}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => {
                      setClubDetail(null);
                      handleOpenPeer(item._id);
                    }}
                    style={styles.commentItem}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View>
                        <Text style={styles.commentAuthor}>{item.name}</Text>
                        {item.prepId ? (
                          <Text style={{ color: COLORS.accent, fontSize: 11 }}>{item.prepId}</Text>
                        ) : null}
                      </View>
                      <Text style={styles.meta}>Score {item.readinessIndex?.overall ?? 0}</Text>
                    </View>
                  </Pressable>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 8,
  },
  heading: { color: COLORS.textPrimary, fontSize: 22, fontWeight: '800' },
  composePill: {
    backgroundColor: COLORS.accentDim,
    borderColor: COLORS.borderAccent,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  composePillText: { color: COLORS.accent, fontSize: 13, fontWeight: '600' },
  tabsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 8 },
  tabPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
  },
  tabPillActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  tabText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: COLORS.accent },
  searchInput: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
  },
  searchInputModal: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    marginTop: 8,
  },
  subFilterScroll: { maxHeight: 38, marginBottom: 4 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  filterChipActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  filterChipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  filterChipTextActive: { color: COLORS.accent },
  listPad: { padding: 16, gap: 12, paddingBottom: 32 },
  emptyText: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center', marginTop: 40 },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  cardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  postAvatar: { width: 32, height: 32, borderRadius: 16 },
  postAvatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.accentDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postAvatarText: { color: COLORS.accent, fontWeight: '700', fontSize: 13 },
  author: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 15, flex: 1 },
  category: { color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  content: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 20, marginBottom: 10 },
  postImage: { width: '100%', height: 210, borderRadius: 12, marginBottom: 10 },
  codeBox: {
    backgroundColor: COLORS.bgBase,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  codeLang: { color: COLORS.accent, fontSize: 11, fontWeight: '700', marginBottom: 4 },
  codeText: { color: COLORS.textPrimary, fontFamily: 'monospace', fontSize: 12 },
  pollOptionCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  pollOptionText: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '500' },
  meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 4, marginBottom: 12 },
  actions: { flexDirection: 'row', gap: 18 },
  actionText: { color: COLORS.textMuted, fontSize: 13 },
  smallActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.accentDim,
  },
  watchBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  watchBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 13 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: {
    maxHeight: '85%',
    backgroundColor: COLORS.bgSurface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  modalTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700' },
  composerInput: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    padding: 12,
    minHeight: 110,
    textAlignVertical: 'top',
    marginTop: 10,
  },
  previewThumb: { width: 72, height: 72, borderRadius: 10 },
  composerToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  toolIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  commentItem: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  commentAuthor: { color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  commentText: { color: COLORS.textPrimary, fontSize: 13, marginTop: 2 },
  commentRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  commentInput: {
    flex: 1,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 10,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  smallPrimaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxImg: { width: '95%', height: '80%' },
  thumbWrap: { position: 'relative', marginBottom: 10 },
  videoThumb: { width: '100%', height: 185, borderRadius: 12, backgroundColor: COLORS.bgBase },
  durationBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    backgroundColor: 'rgba(0,0,0,0.8)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  durationText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
});

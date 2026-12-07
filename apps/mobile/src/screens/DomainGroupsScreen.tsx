import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Linking,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import Screen from '@/components/Screen';
import SmartImage from '@/components/SmartImage';
import VoicePlayer from '@/components/VoicePlayer';
import {
  CameraIcon,
  ImageIcon,
  MicIcon,
  PaperclipIcon,
  StopIcon,
  VideoIcon,
} from '@/components/Icons';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import {
  capturePhotoFromCamera,
  pickAnyDocument,
  pickAudioDocument,
  pickImageFromLibrary,
  pickVideoFromLibrary,
  recordVideoFromCamera,
  type PickedMedia,
} from '@/services/mediaPicker';
import { uploadMobileMedia } from '@/services/upload';
import api, { getAccessToken, WEB_BASE_URL } from '@/services/api';
import { connectSocket } from '@/services/socket';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';

interface DomainGroup {
  groupId: string;
  name: string;
  color: string;
  lastMessage?: { content?: string };
}

interface GroupAttachment {
  type: 'image' | 'video' | 'audio' | 'document' | 'voice';
  url: string;
  filename: string;
  filesize: number;
  duration?: number;
}

interface GroupMsg {
  _id: string;
  content?: string;
  type: string;
  userId?: { _id: string; name: string; prepId?: string };
  attachments?: GroupAttachment[];
  replyTo?: { messageId: string; senderName: string; content: string };
  poll?: {
    question: string;
    options: { text: string; votes: string[] }[];
  };
  createdAt?: string;
}

interface LoungeUser {
  socketId: string;
  displayName: string;
}

interface LoungeMsg {
  id: string;
  user: string;
  text: string;
  time: string;
  isSystem?: boolean;
}

const SENDER_PALETTE = ['#00D4FF', '#34D399', '#F59E0B', '#A78BFA', '#F472B6', '#60A5FA'];

function getSenderColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) % SENDER_PALETTE.length;
  }
  return SENDER_PALETTE[Math.abs(hash) % SENDER_PALETTE.length];
}

export default function DomainGroupsScreen({ navigation }: { navigation: any }) {
  const user = useAuthStore((s) => s.user);
  const { isRecording, elapsedSec, startRecording, stopRecording, cancelRecording } =
    useVoiceRecorder();

  const [groups, setGroups] = useState<DomainGroup[]>([]);
  const [activeGroup, setActiveGroup] = useState<DomainGroup | null>(null);
  const [groupMode, setGroupMode] = useState<'chat' | 'lounge'>('chat');
  const [messages, setMessages] = useState<GroupMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const [typingUser, setTypingUser] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [msgSearch, setMsgSearch] = useState('');
  const [replyTo, setReplyTo] = useState<GroupMsg | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<GroupMsg | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);

  // Study Lounge state (syncs with Web StudyLounge room `lounge:${groupId}`)
  const [loungeUsers, setLoungeUsers] = useState<LoungeUser[]>([]);
  const [loungeMsgs, setLoungeMsgs] = useState<LoungeMsg[]>([]);
  const [loungeDraft, setLoungeDraft] = useState('');

  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatListRef = useRef<FlatList<GroupMsg>>(null);
  const loungeListRef = useRef<FlatList<LoungeMsg>>(null);

  const loadGroups = useCallback(async () => {
    try {
      const { data } = await api.get<{ groups: DomainGroup[] }>('/groups');
      setGroups(data.groups || []);
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  // Group Chat Socket.IO subscription
  useEffect(() => {
    if (!activeGroup) return;
    const socket = connectSocket();
    socket.emit('group:join', { groupId: activeGroup.groupId });

    const onMsg = (msg: GroupMsg) => {
      setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
    };

    const onTyping = (data: { displayName: string }) => {
      setTypingUser(`${data.displayName} is typing...`);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => setTypingUser(''), 2500);
    };

    socket.on('group:message', onMsg);
    socket.on('group:typing', onTyping);
    return () => {
      socket.emit('group:leave', { groupId: activeGroup.groupId });
      socket.off('group:message', onMsg);
      socket.off('group:typing', onTyping);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, [activeGroup]);

  // Study Lounge Socket.IO subscription when viewing Lounge tab
  useEffect(() => {
    if (!activeGroup || groupMode !== 'lounge') return;
    const socket = connectSocket();
    const roomId = `lounge:${activeGroup.groupId}`;
    const displayName = user?.name || 'Member';

    socket.emit('room:join', { roomId, displayName });

    const onParticipants = (data: { participants: LoungeUser[] }) => {
      setLoungeUsers(data.participants || []);
    };
    const onJoined = (data: LoungeUser) => {
      setLoungeUsers((prev) =>
        prev.some((u) => u.socketId === data.socketId) ? prev : [...prev, data],
      );
      setLoungeMsgs((prev) => [
        ...prev,
        {
          id: `sys-j-${Date.now()}-${Math.random()}`,
          user: 'System',
          text: `${data.displayName} joined the lounge`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isSystem: true,
        },
      ]);
    };
    const onLeft = (data: { socketId?: string; displayName: string }) => {
      setLoungeUsers((prev) =>
        prev.filter((u) =>
          data.socketId ? u.socketId !== data.socketId : u.displayName !== data.displayName,
        ),
      );
      setLoungeMsgs((prev) => [
        ...prev,
        {
          id: `sys-l-${Date.now()}-${Math.random()}`,
          user: 'System',
          text: `${data.displayName || 'Someone'} left the lounge`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isSystem: true,
        },
      ]);
    };
    const onLoungeMsg = (msg: { id?: string; content: string; displayName: string }) => {
      setLoungeMsgs((prev) => [
        ...prev,
        {
          id: msg.id || `lm-${Date.now()}-${Math.random()}`,
          user: msg.displayName,
          text: msg.content,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    };

    socket.on('room:participants', onParticipants);
    socket.on('room:user-joined', onJoined);
    socket.on('room:user-left', onLeft);
    socket.on('room:message', onLoungeMsg);

    return () => {
      socket.emit('room:leave', { roomId });
      socket.off('room:participants', onParticipants);
      socket.off('room:user-joined', onJoined);
      socket.off('room:user-left', onLeft);
      socket.off('room:message', onLoungeMsg);
      setLoungeUsers([]);
    };
  }, [activeGroup, groupMode, user?.name]);

  // Auto-scroll to latest message & on keyboard open
  useEffect(() => {
    if (!activeGroup || groupMode !== 'chat' || msgSearch.trim()) return;
    const t = setTimeout(() => chatListRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [messages.length, activeGroup, groupMode, msgSearch]);

  useEffect(() => {
    if (!activeGroup || groupMode !== 'lounge') return;
    const t = setTimeout(() => loungeListRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [loungeMsgs.length, activeGroup, groupMode]);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      setTimeout(() => {
        if (groupMode === 'lounge') {
          loungeListRef.current?.scrollToEnd({ animated: true });
        } else {
          chatListRef.current?.scrollToEnd({ animated: true });
        }
      }, 100);
    });
    return () => sub.remove();
  }, [groupMode]);

  const openGroup = async (group: DomainGroup) => {
    setActiveGroup(group);
    setGroupMode('chat');
    setReplyTo(null);
    setMsgSearch('');
    setSearchOpen(false);
    setLoungeMsgs([]);
    try {
      const { data } = await api.get<{ messages: GroupMsg[] }>(
        `/groups/${group.groupId}/messages`,
      );
      setMessages(data.messages || []);
    } catch {
      setMessages([]);
    }
  };

  const handleJoinGroupVideoCall = async () => {
    if (!activeGroup) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const token = getAccessToken() || '';
    const url = `${WEB_BASE_URL}/group-call/${activeGroup.groupId}${token ? `#token=${encodeURIComponent(token)}` : ''}`;
    await WebBrowser.openBrowserAsync(url).catch(() => {
      Alert.alert('Error', 'Could not launch Study Lounge video call.');
    });
  };

  const handleDraftChange = (text: string) => {
    setDraft(text);
    if (activeGroup && text.trim()) {
      const socket = connectSocket();
      socket.emit('group:typing', {
        groupId: activeGroup.groupId,
        displayName: user?.name || 'Member',
      });
    }
  };

  const handleSend = async () => {
    if (!activeGroup || !draft.trim()) return;
    const content = draft.trim();
    const replyPayload = replyTo
      ? {
          messageId: replyTo._id,
          senderName:
            replyTo.userId?._id === user?._id ? 'You' : replyTo.userId?.name || 'Member',
          content: replyTo.content || 'Attachment',
        }
      : undefined;
    setDraft('');
    setReplyTo(null);
    await Haptics.selectionAsync().catch(() => {});
    try {
      const { data } = await api.post<GroupMsg>(`/groups/${activeGroup.groupId}/messages`, {
        content,
        type: 'text',
        replyTo: replyPayload,
      });
      setMessages((prev) => (prev.some((m) => m._id === data._id) ? prev : [...prev, data]));
    } catch {
      Alert.alert('Error', 'Could not send message.');
    }
  };

  const handleSendLoungeMsg = () => {
    if (!activeGroup || !loungeDraft.trim()) return;
    connectSocket().emit('room:message', {
      roomId: `lounge:${activeGroup.groupId}`,
      content: loungeDraft.trim(),
      displayName: user?.name || 'Member',
    });
    setLoungeDraft('');
  };

  const pickAndSendFromModal = async (picker: () => Promise<PickedMedia | null>) => {
    setAttachOpen(false);
    await new Promise((r) => setTimeout(r, 150));
    try {
      const media = await picker();
      await uploadAndSendFile(media);
    } catch (err: any) {
      Alert.alert('Picker Error', err?.message || 'Could not open media picker.');
    }
  };

  const uploadAndSendFile = async (media: PickedMedia | null) => {
    setAttachOpen(false);
    if (!media || !activeGroup) return;
    setUploading(true);
    try {
      const resourceType: 'image' | 'video' | 'raw' =
        media.kind === 'image'
          ? 'image'
          : media.kind === 'video' || media.kind === 'audio'
            ? 'video'
            : 'raw';
      const uploaded = await uploadMobileMedia({
        uri: media.uri,
        mimeType: media.mimeType,
        filename: media.filename,
        folder: 'prepsync/groups',
        resourceType,
      });
      const apiAttType = media.kind === 'pdf' ? 'document' : media.kind;
      const { data } = await api.post<GroupMsg>(`/groups/${activeGroup.groupId}/messages`, {
        type: 'file',
        content: media.kind === 'image' || media.kind === 'video' ? '' : media.filename,
        attachments: [
          {
            type: apiAttType,
            url: uploaded.url,
            filename: media.filename,
            filesize: uploaded.bytes || 1,
            mimeType: media.mimeType,
            duration: media.durationSec ?? uploaded.duration,
          },
        ],
      });
      setMessages((prev) => (prev.some((m) => m._id === data._id) ? prev : [...prev, data]));
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.message || 'Could not share file.');
    } finally {
      setUploading(false);
    }
  };

  const handleMicPress = async () => {
    if (!activeGroup) return;
    if (!isRecording) {
      const ok = await startRecording();
      if (!ok) {
        Alert.alert('Microphone Permission', 'Please allow microphone access to record voice notes.');
      }
      return;
    }

    const rec = await stopRecording();
    if (!rec) return;

    setUploading(true);
    try {
      const uploaded = await uploadMobileMedia({
        uri: rec.uri,
        mimeType: 'audio/mp4',
        filename: `group_voice_${Date.now()}.m4a`,
        folder: 'prepsync/voice',
        resourceType: 'video',
      });
      const { data } = await api.post<GroupMsg>(`/groups/${activeGroup.groupId}/messages`, {
        type: 'voice',
        attachments: [
          {
            type: 'voice',
            url: uploaded.url,
            filename: uploaded.originalFilename,
            filesize: uploaded.bytes || 1,
            duration: rec.durationSec,
          },
        ],
      });
      setMessages((prev) => (prev.some((m) => m._id === data._id) ? prev : [...prev, data]));
    } catch (err: any) {
      Alert.alert('Voice Note Failed', err?.message || 'Could not send voice note.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreatePoll = async () => {
    if (!activeGroup) return;
    const valid = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || valid.length < 2) {
      Alert.alert('Invalid Poll', 'Enter a question and at least 2 options.');
      return;
    }
    try {
      const { data } = await api.post<GroupMsg>(`/groups/${activeGroup.groupId}/polls`, {
        question: pollQuestion.trim(),
        options: valid,
      });
      setMessages((prev) => [...prev, data]);
      setPollOpen(false);
      setPollQuestion('');
      setPollOptions(['', '']);
    } catch {
      Alert.alert('Error', 'Could not launch poll.');
    }
  };

  const handleVote = async (pollId: string, optionIndex: number) => {
    if (!activeGroup) return;
    await Haptics.selectionAsync().catch(() => {});
    try {
      await api.post(`/groups/${activeGroup.groupId}/polls/${pollId}/vote`, { optionIndex });
      const { data } = await api.get<{ messages: GroupMsg[] }>(
        `/groups/${activeGroup.groupId}/messages`,
      );
      setMessages(data.messages || []);
    } catch {
      // Ignore errors
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    if (!activeGroup) return;
    setSelectedMsg(null);
    try {
      await api.delete(`/groups/${activeGroup.groupId}/messages/${msgId}`);
      setMessages((prev) => prev.filter((m) => m._id !== msgId));
    } catch {
      Alert.alert('Error', 'Could not delete message.');
    }
  };

  const handleOpenPeerDM = async (senderId?: string) => {
    if (!senderId || senderId === user?._id) return;
    try {
      const { data } = await api.post<{ threadId: string }>('/dms', {
        recipientId: senderId,
      });
      navigation.navigate('Tabs', {
        screen: 'DMs',
        params: { openThreadId: data.threadId },
      });
    } catch {
      // Ignore DM creation errors
    }
  };

  if (activeGroup) {
    const q = msgSearch.trim().toLowerCase();
    const visibleMessages = q
      ? messages.filter(
          (m) =>
            (m.content || '').toLowerCase().includes(q) ||
            (m.userId?.name || '').toLowerCase().includes(q) ||
            (m.userId?.prepId || '').toLowerCase().includes(q) ||
            (m.poll?.question || '').toLowerCase().includes(q),
        )
      : messages;

    return (
      <Screen edges={['bottom']} keyboardAvoiding>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              cancelRecording();
              setActiveGroup(null);
            }}
            hitSlop={10}
          >
            <Text style={styles.backText}>← Groups</Text>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {activeGroup.name}
            </Text>
            {typingUser ? (
              <Text style={styles.typingText}>{typingUser}</Text>
            ) : (
              <Text style={styles.subMeta}>Tap member name to DM · Hold msg to reply</Text>
            )}
          </View>
          <Pressable
            onPress={() => {
              setSearchOpen((v) => !v);
              setMsgSearch('');
            }}
            style={styles.headerIconBtn}
            hitSlop={6}
          >
            <Text style={{ fontSize: 15 }}>🔍</Text>
          </Pressable>
          <Pressable
            onPress={handleJoinGroupVideoCall}
            style={styles.videoCallBtn}
            hitSlop={6}
          >
            <VideoIcon color={COLORS.accent} size={17} />
          </Pressable>
        </View>

        {/* Chat vs Study Lounge Sub-Tabs */}
        <View style={styles.modeBar}>
          <Pressable
            onPress={() => setGroupMode('chat')}
            style={[styles.modeTab, groupMode === 'chat' && styles.modeTabActive]}
          >
            <Text style={[styles.modeTabText, groupMode === 'chat' && styles.modeTabTextActive]}>
              💬 Group Chat
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setGroupMode('lounge')}
            style={[styles.modeTab, groupMode === 'lounge' && styles.modeTabActive]}
          >
            <Text style={[styles.modeTabText, groupMode === 'lounge' && styles.modeTabTextActive]}>
              🎧 Study Lounge
            </Text>
          </Pressable>
          {groupMode === 'chat' ? (
            <Pressable onPress={() => setPollOpen(true)} style={styles.pollBtn}>
              <Text style={styles.backText}>+ Poll</Text>
            </Pressable>
          ) : (
            <Pressable onPress={handleJoinGroupVideoCall} style={styles.pollBtn}>
              <Text style={styles.backText}>📹 Video</Text>
            </Pressable>
          )}
        </View>

        {searchOpen && groupMode === 'chat' ? (
          <View style={styles.searchBarWrap}>
            <TextInput
              value={msgSearch}
              onChangeText={setMsgSearch}
              placeholder="Search group messages, polls, or member..."
              placeholderTextColor={COLORS.textMuted}
              style={styles.searchInput}
              autoFocus
            />
          </View>
        ) : null}

        {groupMode === 'chat' ? (
          <>
            <FlatList
              ref={chatListRef}
              data={visibleMessages}
              keyExtractor={(item) => item._id}
              contentContainerStyle={styles.listPad}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => {
                if (!msgSearch.trim()) {
                  chatListRef.current?.scrollToEnd({ animated: false });
                }
              }}
              renderItem={({ item }) => {
                const isMine = item.userId?._id === user?._id;
                const senderColor = getSenderColor(item.userId?._id || item.userId?.name || 'm');

                return (
                  <Pressable
                    onLongPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setSelectedMsg(item);
                    }}
                    style={[styles.msgCard, isMine ? styles.msgMine : styles.msgTheirs]}
                  >
                    {!isMine ? (
                      <Pressable onPress={() => handleOpenPeerDM(item.userId?._id)}>
                        <Text style={[styles.sender, { color: senderColor }]}>
                          {item.userId?.name || 'Member'}
                          {item.userId?.prepId ? (
                            <Text style={styles.senderTag}> · {item.userId.prepId}</Text>
                          ) : null}
                        </Text>
                      </Pressable>
                    ) : null}

                    {item.replyTo ? (
                      <View style={styles.replyQuoteBox}>
                        <Text style={styles.replyQuoteSender}>{item.replyTo.senderName}</Text>
                        <Text style={styles.replyQuoteText} numberOfLines={2}>
                          {item.replyTo.content}
                        </Text>
                      </View>
                    ) : null}

                    {item.attachments?.map((att, idx) => {
                      if (att.type === 'image') {
                        return (
                          <Pressable key={idx} onPress={() => setPreviewImage(att.url)}>
                            <SmartImage uri={att.url} style={styles.msgImage} />
                          </Pressable>
                        );
                      }
                      if (att.type === 'video') {
                        return (
                          <Pressable
                            key={idx}
                            onPress={() => Linking.openURL(att.url)}
                            style={styles.pdfBadge}
                          >
                            <Text style={styles.msgText}>
                              🎬 {att.filename || 'Video clip'}
                              {att.duration ? ` (${Math.round(att.duration)}s)` : ''} · Tap to play
                            </Text>
                          </Pressable>
                        );
                      }
                      if (att.type === 'voice' || att.type === 'audio') {
                        return <VoicePlayer key={idx} url={att.url} durationSec={att.duration} />;
                      }
                      return (
                        <Pressable
                          key={idx}
                          onPress={() => Linking.openURL(att.url)}
                          style={styles.pdfBadge}
                        >
                          <Text style={styles.msgText}>📄 {att.filename}</Text>
                        </Pressable>
                      );
                    })}

                    {item.poll ? (
                      <View style={{ marginTop: 4 }}>
                        <Text style={styles.pollQ}>📊 {item.poll.question}</Text>
                        {item.poll.options.map((opt, idx) => (
                          <Pressable
                            key={idx}
                            onPress={() => handleVote(item._id, idx)}
                            style={styles.pollOpt}
                          >
                            <Text style={styles.msgText}>{opt.text}</Text>
                            <Text style={styles.voteCount}>{opt.votes?.length ?? 0}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : item.content ? (
                      <Text style={styles.msgText}>{item.content}</Text>
                    ) : null}

                    <View style={styles.msgFooter}>
                      <Text style={styles.msgTime}>
                        {item.createdAt
                          ? new Date(item.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                        {isMine ? '  ✓' : ''}
                      </Text>
                    </View>
                  </Pressable>
                );
              }}
            />

            {replyTo ? (
              <View style={styles.replyBar}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.replyQuoteSender}>
                    Replying to{' '}
                    {replyTo.userId?._id === user?._id ? 'Yourself' : replyTo.userId?.name || 'Member'}
                  </Text>
                  <Text style={styles.replyQuoteText} numberOfLines={1}>
                    {replyTo.content || 'Attachment / Poll'}
                  </Text>
                </View>
                <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                  <Text style={styles.backText}>✕</Text>
                </Pressable>
              </View>
            ) : null}

            {uploading ? (
              <View style={styles.uploadingBanner}>
                <ActivityIndicator size="small" color={COLORS.accent} />
                <Text style={styles.typingText}>Uploading media...</Text>
              </View>
            ) : null}

            <View style={styles.composeRow}>
              <Pressable onPress={() => setAttachOpen(true)} hitSlop={8} style={styles.iconActionBtn}>
                <PaperclipIcon color={COLORS.textSecondary} size={20} />
              </Pressable>

              {isRecording ? (
                <View style={styles.recordingBar}>
                  <View style={styles.recDot} />
                  <Text style={styles.recText}>Recording {elapsedSec}s...</Text>
                  <Pressable onPress={cancelRecording} hitSlop={8}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </Pressable>
                </View>
              ) : (
                <TextInput
                  value={draft}
                  onChangeText={handleDraftChange}
                  onFocus={() => setTimeout(() => chatListRef.current?.scrollToEnd({ animated: true }), 150)}
                  placeholder="Message group..."
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                  style={styles.composeInput}
                />
              )}

              {draft.trim() ? (
                <Pressable onPress={handleSend} style={styles.sendBtn}>
                  <Text style={styles.sendText}>Send</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={handleMicPress}
                  style={[styles.micBtn, isRecording && styles.micBtnRecording]}
                >
                  {isRecording ? (
                    <StopIcon color="#fff" size={18} />
                  ) : (
                    <MicIcon color={COLORS.bgBase} size={18} />
                  )}
                </Pressable>
              )}
            </View>
          </>
        ) : (
          /* Study Lounge + Video Huddle View */
          <>
            <View style={styles.loungeHeader}>
              <Text style={styles.loungeOnlineText}>
                ● {loungeUsers.length} {loungeUsers.length === 1 ? 'peer' : 'peers'} in Study Lounge
              </Text>
              <Pressable onPress={handleJoinGroupVideoCall} style={styles.loungeCallCta}>
                <VideoIcon color={COLORS.bgBase} size={14} />
                <Text style={styles.loungeCallCtaText}>Join Video Call</Text>
              </Pressable>
            </View>

            {loungeUsers.length > 0 ? (
              <View style={styles.loungeUsersRow}>
                {loungeUsers.map((u) => (
                  <View key={u.socketId} style={styles.loungeUserPill}>
                    <View style={styles.onlineDot} />
                    <Text style={styles.loungeUserName}>{u.displayName}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <FlatList
              ref={loungeListRef}
              data={loungeMsgs}
              keyExtractor={(m) => m.id}
              contentContainerStyle={styles.listPad}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  Drop in to study with group peers or tap "Join Video Call" above for live cam/mic.
                </Text>
              }
              renderItem={({ item }) => {
                if (item.isSystem) {
                  return <Text style={styles.loungeSystem}>{item.text}</Text>;
                }
                const isMine = item.user === (user?.name || '');
                return (
                  <View style={[styles.msgCard, isMine ? styles.msgMine : styles.msgTheirs]}>
                    {!isMine ? <Text style={styles.sender}>{item.user}</Text> : null}
                    <Text style={styles.msgText}>{item.text}</Text>
                    <View style={styles.msgFooter}>
                      <Text style={styles.msgTime}>{item.time}</Text>
                    </View>
                  </View>
                );
              }}
            />

            <View style={styles.composeRow}>
              <TextInput
                value={loungeDraft}
                onChangeText={setLoungeDraft}
                onFocus={() => setTimeout(() => loungeListRef.current?.scrollToEnd({ animated: true }), 150)}
                placeholder="Chat in Study Lounge..."
                placeholderTextColor={COLORS.textMuted}
                multiline
                style={styles.composeInput}
              />
              <Pressable onPress={handleSendLoungeMsg} style={styles.sendBtn}>
                <Text style={styles.sendText}>Send</Text>
              </Pressable>
            </View>
          </>
        )}

        <Modal visible={attachOpen} transparent animationType="fade" onRequestClose={() => setAttachOpen(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setAttachOpen(false)}>
            <View style={styles.sheetCard}>
              <Text style={styles.headerTitle}>Share in {activeGroup.name}</Text>
              <Pressable
                onPress={() => pickAndSendFromModal(capturePhotoFromCamera)}
                style={styles.sheetItem}
              >
                <CameraIcon color={COLORS.accent} size={20} />
                <Text style={styles.sheetItemText}>Take Photo</Text>
              </Pressable>
              <Pressable
                onPress={() => pickAndSendFromModal(pickImageFromLibrary)}
                style={styles.sheetItem}
              >
                <ImageIcon color={COLORS.purple} size={20} />
                <Text style={styles.sheetItemText}>Photo Library</Text>
              </Pressable>
              <Pressable
                onPress={() => pickAndSendFromModal(recordVideoFromCamera)}
                style={styles.sheetItem}
              >
                <VideoIcon color={COLORS.warning} size={20} />
                <Text style={styles.sheetItemText}>Record Video</Text>
              </Pressable>
              <Pressable
                onPress={() => pickAndSendFromModal(pickVideoFromLibrary)}
                style={styles.sheetItem}
              >
                <VideoIcon color={COLORS.accent} size={20} />
                <Text style={styles.sheetItemText}>Video Library</Text>
              </Pressable>
              <Pressable
                onPress={() => pickAndSendFromModal(pickAudioDocument)}
                style={styles.sheetItem}
              >
                <MicIcon color={COLORS.warning} size={20} />
                <Text style={styles.sheetItemText}>Audio File</Text>
              </Pressable>
              <Pressable
                onPress={() => pickAndSendFromModal(pickAnyDocument)}
                style={styles.sheetItem}
              >
                <PaperclipIcon color={COLORS.success} size={20} />
                <Text style={styles.sheetItemText}>Document / Any File</Text>
              </Pressable>
            </View>
          </Pressable>
        </Modal>

        <Modal visible={Boolean(selectedMsg)} transparent animationType="fade" onRequestClose={() => setSelectedMsg(null)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setSelectedMsg(null)}>
            <View style={styles.sheetCard}>
              <Pressable
                onPress={() => {
                  setReplyTo(selectedMsg);
                  setSelectedMsg(null);
                }}
                style={styles.sheetItem}
              >
                <Text style={styles.sheetItemText}>↩ Reply to Message</Text>
              </Pressable>
              {selectedMsg?.content ? (
                <Pressable
                  onPress={() => {
                    const txt = selectedMsg.content || '';
                    setSelectedMsg(null);
                    Share.share({ message: txt }).catch(() => {});
                  }}
                  style={styles.sheetItem}
                >
                  <Text style={styles.sheetItemText}>📋 Share / Copy Text</Text>
                </Pressable>
              ) : null}
              {selectedMsg?.userId?._id === user?._id ? (
                <Pressable
                  onPress={() => selectedMsg && handleDeleteMsg(selectedMsg._id)}
                  style={styles.sheetItem}
                >
                  <Text style={[styles.sheetItemText, { color: COLORS.danger }]}>🗑 Delete Message</Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        </Modal>

        <Modal visible={Boolean(previewImage)} transparent onRequestClose={() => setPreviewImage(null)}>
          <Pressable style={styles.lightboxBackdrop} onPress={() => setPreviewImage(null)}>
            {previewImage ? (
              <SmartImage uri={previewImage} style={styles.lightboxImg} resizeMode="contain" />
            ) : null}
          </Pressable>
        </Modal>

        <Modal visible={pollOpen} transparent animationType="slide" onRequestClose={() => setPollOpen(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.sheetCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={styles.headerTitle}>Create Group Poll</Text>
                <Pressable onPress={() => setPollOpen(false)}>
                  <Text style={styles.backText}>Cancel</Text>
                </Pressable>
              </View>
              <TextInput
                value={pollQuestion}
                onChangeText={setPollQuestion}
                placeholder="Ask the group..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.modalInput}
              />
              {pollOptions.map((opt, idx) => (
                <TextInput
                  key={idx}
                  value={opt}
                  onChangeText={(txt) =>
                    setPollOptions((prev) => prev.map((v, i) => (i === idx ? txt : v)))
                  }
                  placeholder={`Option ${idx + 1}`}
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.modalInput}
                />
              ))}
              <Pressable onPress={handleCreatePoll} style={styles.primaryModalBtn}>
                <Text style={styles.sendText}>Launch Poll</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <FlatList
        data={groups}
        keyExtractor={(item) => item.groupId}
        contentContainerStyle={styles.listPad}
        renderItem={({ item }) => (
          <Pressable onPress={() => openGroup(item)} style={styles.groupCard}>
            <View style={[styles.dot, { backgroundColor: item.color || COLORS.accent }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.groupName}>{item.name}</Text>
              <Text style={styles.preview} numberOfLines={1}>
                {item.lastMessage?.content || 'Tap to join group chat & Study Lounge'}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listPad: { padding: 14, gap: 10, paddingBottom: 20 },
  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  groupName: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
  preview: { color: COLORS.textSecondary, fontSize: 13, marginTop: 3 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bgSurface,
  },
  backText: { color: COLORS.accent, fontSize: 13, fontWeight: '600' },
  headerTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
  subMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 1 },
  typingText: { color: COLORS.accent, fontSize: 12 },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoCallBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.accentDim,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.bgSurface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: COLORS.accentDim,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
  },
  modeTabText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  modeTabTextActive: { color: COLORS.accent, fontWeight: '700' },
  pollBtn: {
    backgroundColor: COLORS.accentDim,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  searchBarWrap: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: COLORS.bgSurface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  searchInput: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 10,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  msgCard: {
    maxWidth: '82%',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
  },
  msgMine: {
    alignSelf: 'flex-end',
    backgroundColor: 'rgba(0,212,255,0.14)',
    borderColor: COLORS.borderAccent,
  },
  msgTheirs: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
  },
  sender: { color: COLORS.accent, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  senderTag: { color: COLORS.textMuted, fontSize: 11, fontWeight: '500' },
  replyQuoteBox: {
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accent,
    paddingLeft: 8,
    marginBottom: 6,
    opacity: 0.9,
  },
  replyQuoteSender: { color: COLORS.accent, fontSize: 11, fontWeight: '700' },
  replyQuoteText: { color: COLORS.textSecondary, fontSize: 12 },
  msgText: { color: COLORS.textPrimary, fontSize: 14, lineHeight: 20 },
  msgFooter: { alignItems: 'flex-end', marginTop: 3 },
  msgTime: { color: COLORS.textMuted, fontSize: 10.5 },
  msgImage: { width: 220, height: 175, borderRadius: 10, marginBottom: 6 },
  pdfBadge: { backgroundColor: COLORS.bgElevated, borderRadius: 8, padding: 9, marginBottom: 4 },
  pollQ: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700', marginBottom: 6 },
  pollOpt: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bgElevated,
    borderRadius: 8,
    padding: 9,
    marginTop: 5,
    gap: 14,
  },
  voteCount: { color: COLORS.accent, fontWeight: '700', fontSize: 12 },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: COLORS.bgElevated,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
  },
  uploadingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: COLORS.bgSurface,
  },
  composeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 10,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bgSurface,
  },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composeInput: {
    flex: 1,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 20,
    color: COLORS.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    maxHeight: 96,
  },
  recordingBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.danger },
  recText: { flex: 1, color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  cancelText: { color: COLORS.danger, fontSize: 12, fontWeight: '700' },
  sendBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  sendText: { color: COLORS.bgBase, fontWeight: '700' },
  micBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnRecording: { backgroundColor: COLORS.danger },
  loungeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.bgSurface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  loungeOnlineText: { color: COLORS.success, fontSize: 13, fontWeight: '700' },
  loungeCallCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  loungeCallCtaText: { color: COLORS.bgBase, fontSize: 12, fontWeight: '800' },
  loungeUsersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: COLORS.bgBase,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  loungeUserPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.success },
  loungeUserName: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '600' },
  loungeSystem: {
    alignSelf: 'center',
    color: COLORS.textMuted,
    fontSize: 12,
    fontStyle: 'italic',
    marginVertical: 4,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 40,
    paddingHorizontal: 24,
  },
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
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxImg: { width: '95%', height: '80%' },
  modalInput: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  primaryModalBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
});

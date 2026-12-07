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
  PhoneIcon,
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

interface ThreadSummary {
  threadId: string;
  partner: { _id: string; name: string; prepId?: string; avatarUrl?: string } | null;
  lastMessagePreview?: string;
}

interface DMAttachment {
  type: 'image' | 'video' | 'audio' | 'document' | 'pdf' | 'voice';
  url: string;
  filename: string;
  filesize: number;
  mimeType?: string;
  duration?: number;
}

interface MessageItem {
  _id: string;
  content?: string;
  type?: 'text' | 'file' | 'voice' | 'system';
  senderId?: { _id: string; name: string; prepId?: string };
  attachments?: DMAttachment[];
  reactions?: Array<{ emoji: string; users: string[] }>;
  replyTo?: { messageId: string; senderName: string; content: string };
  readBy?: string[];
  createdAt?: string;
}

interface SuggestedPeer {
  _id: string;
  name: string;
  prepId?: string;
  goal?: string;
  readinessIndex?: { overall?: number };
}

const REACTION_EMOJIS = ['❤️', '👍', '🔥', '😂', '🎯'] as const;

export default function DMsScreen({ navigation, route }: { navigation: any; route?: any }) {
  const user = useAuthStore((s) => s.user);
  const { isRecording, elapsedSec, startRecording, stopRecording, cancelRecording } =
    useVoiceRecorder();

  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [threadSearch, setThreadSearch] = useState('');
  const [activeThread, setActiveThread] = useState<ThreadSummary | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState('');
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [reactingMsg, setReactingMsg] = useState<MessageItem | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [peerQuery, setPeerQuery] = useState('');
  const [searchingPeers, setSearchingPeers] = useState(false);
  const [peers, setPeers] = useState<SuggestedPeer[]>([]);
  const [inlinePeers, setInlinePeers] = useState<SuggestedPeer[]>([]);
  const [searchingInline, setSearchingInline] = useState(false);
  const [outgoingCall, setOutgoingCall] = useState<{
    mode: 'audio' | 'video';
    callId: string;
    status: string;
  } | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatListRef = useRef<FlatList<MessageItem>>(null);

  const loadThreads = useCallback(async (): Promise<ThreadSummary[]> => {
    try {
      const { data } = await api.get<{ threads: ThreadSummary[] }>('/dms');
      const list = data.threads || [];
      setThreads(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    loadThreads();
    api
      .get<{ users: SuggestedPeer[] }>('/users/search', { params: { limit: 20 } })
      .then(({ data }) => {
        if (data.users?.length) setPeers(data.users);
      })
      .catch(() => {});
  }, [loadThreads]);

  useEffect(() => {
    if (!newOpen) return;
    let cancelled = false;
    const trimmed = peerQuery.trim();
    const run = async () => {
      if (trimmed.length > 0) {
        setSearchingPeers(true);
      }
      try {
        const { data } = await api.get<{ users: SuggestedPeer[] }>('/users/search', {
          params: trimmed ? { q: trimmed, limit: 25 } : { limit: 20 },
        });
        if (!cancelled) setPeers(data.users || []);
      } catch {
        if (!cancelled) setPeers([]);
      } finally {
        if (!cancelled) setSearchingPeers(false);
      }
    };
    const t = setTimeout(run, trimmed ? 220 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [newOpen, peerQuery]);

  useEffect(() => {
    const q = threadSearch.trim();
    if (!q) {
      setInlinePeers([]);
      setSearchingInline(false);
      return;
    }
    let cancelled = false;
    setSearchingInline(true);
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get<{ users: SuggestedPeer[] }>('/users/search', {
          params: { q, limit: 15 },
        });
        if (!cancelled) setInlinePeers(data.users || []);
      } catch {
        if (!cancelled) setInlinePeers([]);
      } finally {
        if (!cancelled) setSearchingInline(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [threadSearch]);

  const openThread = useCallback(async (thread: ThreadSummary) => {
    setActiveThread(thread);
    setReplyTo(null);
    try {
      const { data } = await api.get<{ messages: MessageItem[] }>(
        `/dms/${thread.threadId}/messages`,
      );
      setMessages(data.messages || []);
    } catch {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    const targetId = route?.params?.openThreadId as string | undefined;
    if (!targetId) return;
    loadThreads().then((list) => {
      const match = list.find((t) => t.threadId === targetId);
      if (match) openThread(match);
    });
  }, [route?.params?.openThreadId, loadThreads, openThread]);

  useEffect(() => {
    if (!activeThread) return;
    const t = setTimeout(() => chatListRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [messages.length, activeThread]);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      setTimeout(() => chatListRef.current?.scrollToEnd({ animated: true }), 100);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!activeThread) return;
    const socket = connectSocket();
    socket.emit('dm:join', { threadId: activeThread.threadId });

    const onMessage = (msg: MessageItem) => {
      setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
    };

    const onTyping = (data: { displayName: string }) => {
      setPartnerTyping(`${data.displayName} is typing...`);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => setPartnerTyping(''), 2500);
    };

    const onReaction = (data: { messageId: string; reactions: MessageItem['reactions'] }) => {
      setMessages((prev) =>
        prev.map((m) => (m._id === data.messageId ? { ...m, reactions: data.reactions } : m)),
      );
    };

    const onCallDecline = (data: { callId?: string }) => {
      setOutgoingCall((prev) => {
        if (!prev || (data.callId && prev.callId !== data.callId)) return prev;
        Alert.alert('Call Declined', `${activeThread.partner?.name || 'Peer'} declined the call.`);
        return null;
      });
    };

    const onCallAccept = async (data: { callId?: string; mode?: 'audio' | 'video' }) => {
      setOutgoingCall((prev) => (prev ? { ...prev, status: 'Peer accepted! Launching call...' } : prev));
      const mode = data.mode || 'video';
      const token = getAccessToken() || '';
      const callUrl = `${WEB_BASE_URL}/dm-call/${activeThread.threadId}?mode=${mode}&role=caller&callId=${encodeURIComponent(data.callId || `dmcall-${Date.now()}`)}${token ? `#token=${encodeURIComponent(token)}` : ''}`;
      setOutgoingCall(null);
      await WebBrowser.openBrowserAsync(callUrl).catch(() => {});
    };

    socket.on('dm:message', onMessage);
    socket.on('dm:typing', onTyping);
    socket.on('dm:reaction', onReaction);
    socket.on('dm:call-decline', onCallDecline);
    socket.on('dm:call-accept', onCallAccept);

    return () => {
      socket.emit('dm:leave', { threadId: activeThread.threadId });
      socket.off('dm:message', onMessage);
      socket.off('dm:typing', onTyping);
      socket.off('dm:reaction', onReaction);
      socket.off('dm:call-decline', onCallDecline);
      socket.off('dm:call-accept', onCallAccept);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, [activeThread]);

  const handleOpenNewDM = () => {
    setPeerQuery('');
    setNewOpen(true);
  };

  const handleStartThread = async (peer: SuggestedPeer) => {
    try {
      const { data } = await api.post<{ threadId: string; partner?: ThreadSummary['partner'] }>(
        '/dms',
        { recipientId: peer._id },
      );
      const targetThread: ThreadSummary = {
        threadId: data.threadId,
        partner: data.partner || { _id: peer._id, name: peer.name, prepId: peer.prepId },
      };
      await openThread(targetThread);
      setNewOpen(false);
      setThreadSearch('');
      loadThreads();
    } catch {
      Alert.alert('Error', 'Could not open DM thread.');
    }
  };

  const handleStartByExactPrepId = async () => {
    const cleaned = peerQuery.trim();
    if (!cleaned) return;
    try {
      const { data } = await api.post<{ threadId: string; partner?: ThreadSummary['partner'] }>(
        '/dms',
        { recipientPrepId: cleaned },
      );
      if (data.partner) {
        await openThread({ threadId: data.threadId, partner: data.partner });
      }
      setNewOpen(false);
      setPeerQuery('');
      loadThreads();
    } catch (err: any) {
      Alert.alert(
        'User Not Found',
        err?.response?.data?.message || 'No user found with that PrepSync ID (e.g. alex#4821).',
      );
    }
  };

  const handleDraftChange = (text: string) => {
    setDraft(text);
    if (activeThread && text.trim()) {
      const socket = connectSocket();
      socket.emit('dm:typing', {
        threadId: activeThread.threadId,
        displayName: user?.name || 'Peer',
      });
    }
  };

  const handleSendText = async () => {
    if (!activeThread || !draft.trim()) return;
    const content = draft.trim();
    const replyPayload = replyTo
      ? {
          messageId: replyTo._id,
          senderName: replyTo.senderId?.name || 'Member',
          content: replyTo.content || 'Attachment',
        }
      : undefined;
    setDraft('');
    setReplyTo(null);
    await Haptics.selectionAsync().catch(() => {});
    try {
      const { data } = await api.post<MessageItem>(
        `/dms/${activeThread.threadId}/messages`,
        { content, type: 'text', replyTo: replyPayload },
      );
      setMessages((prev) => (prev.some((m) => m._id === data._id) ? prev : [...prev, data]));
    } catch {
      Alert.alert('Error', 'Could not send message.');
    }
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
    if (!media || !activeThread) return;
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
        folder: 'prepsync/dms',
        resourceType,
      });

      const { data } = await api.post<MessageItem>(
        `/dms/${activeThread.threadId}/messages`,
        {
          type: 'file',
          content: media.kind === 'image' || media.kind === 'video' ? '' : media.filename,
          attachments: [
            {
              type: media.kind,
              url: uploaded.url,
              filename: media.filename,
              filesize: uploaded.bytes || 1,
              mimeType: media.mimeType,
              duration: media.durationSec ?? uploaded.duration,
            },
          ],
        },
      );
      setMessages((prev) => (prev.some((m) => m._id === data._id) ? prev : [...prev, data]));
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.message || 'Could not upload file.');
    } finally {
      setUploading(false);
    }
  };

  const handleMicPress = async () => {
    if (!activeThread) return;
    if (!isRecording) {
      const ok = await startRecording();
      if (!ok) {
        Alert.alert('Microphone Permission', 'Please allow microphone access to send voice notes.');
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
        filename: `voice_${Date.now()}.m4a`,
        folder: 'prepsync/voice',
        resourceType: 'video',
      });
      const { data } = await api.post<MessageItem>(
        `/dms/${activeThread.threadId}/messages`,
        {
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
        },
      );
      setMessages((prev) => (prev.some((m) => m._id === data._id) ? prev : [...prev, data]));
    } catch (err: any) {
      Alert.alert('Voice Note Failed', err?.message || 'Could not upload voice note.');
    } finally {
      setUploading(false);
    }
  };

  const handleReact = async (emoji: string) => {
    if (!activeThread || !reactingMsg) return;
    const msgId = reactingMsg._id;
    setReactingMsg(null);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      const { data } = await api.post<{ reactions: MessageItem['reactions'] }>(
        `/dms/${activeThread.threadId}/messages/${msgId}/react`,
        { emoji },
      );
      setMessages((prev) =>
        prev.map((m) => (m._id === msgId ? { ...m, reactions: data.reactions } : m)),
      );
    } catch {
      // Ignore errors
    }
  };

  const handleStartCall = async (mode: 'audio' | 'video') => {
    if (!activeThread || !activeThread.partner?._id || !user?._id) return;
    const callId = `dmcall-${Date.now()}`;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    connectSocket().emit('dm:call-invite', {
      threadId: activeThread.threadId,
      targetUserId: activeThread.partner._id,
      callId,
      mode,
      caller: {
        _id: user._id,
        name: user.name,
        prepId: user.prepId,
        avatarUrl: user.avatarUrl,
      },
    });
    setOutgoingCall({
      mode,
      callId,
      status: `Ringing ${activeThread.partner.name}...`,
    });
    try {
      const { data } = await api.post<MessageItem>(`/dms/${activeThread.threadId}/messages`, {
        content: mode === 'video' ? '📹 Started a DM video chat' : '📞 Started a DM audio call',
        type: 'text',
      });
      setMessages((prev) => (prev.some((m) => m._id === data._id) ? prev : [...prev, data]));
    } catch {
      // Ignore call log message errors
    }
  };

  const handleCancelCall = () => {
    if (!outgoingCall || !activeThread) return;
    connectSocket().emit('dm:call-end', {
      threadId: activeThread.threadId,
      targetUserId: activeThread.partner?._id,
      callId: outgoingCall.callId,
    });
    setOutgoingCall(null);
  };

  const handleOpenLiveCallBrowser = async () => {
    if (!outgoingCall || !activeThread) return;
    const token = getAccessToken() || '';
    const callUrl = `${WEB_BASE_URL}/dm-call/${activeThread.threadId}?mode=${outgoingCall.mode}&role=caller&callId=${encodeURIComponent(outgoingCall.callId)}${token ? `#token=${encodeURIComponent(token)}` : ''}`;
    setOutgoingCall(null);
    await WebBrowser.openBrowserAsync(callUrl).catch(() => {});
  };

  const handleStartPeerRoom = async () => {
    if (!activeThread) return;
    try {
      const { data: room } = await api.post<{ inviteCode: string }>('/rooms', {});
      const msg = await api.post<MessageItem>(`/dms/${activeThread.threadId}/messages`, {
        content: `🎯 Created a Peer Room! Code: ${room.inviteCode}`,
        type: 'text',
      });
      setMessages((prev) => [...prev, msg.data]);
      navigation.navigate('PeerRoom', { inviteCode: room.inviteCode });
    } catch {
      Alert.alert('Error', 'Could not create Peer Room.');
    }
  };

  if (activeThread) {
    return (
      <Screen edges={['top']} keyboardAvoiding>
        <View style={styles.chatHeader}>
          <Pressable
            onPress={() => {
              cancelRecording();
              setActiveThread(null);
            }}
            hitSlop={10}
          >
            <Text style={styles.backText}>← Back</Text>
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.chatTitle} numberOfLines={1}>
              {activeThread.partner?.name || 'Direct Message'}
            </Text>
            {partnerTyping ? (
              <Text style={styles.typingText}>{partnerTyping}</Text>
            ) : activeThread.partner?.prepId ? (
              <Text
                style={styles.partnerIdSub}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                selectable
              >
                {activeThread.partner.prepId}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={() => handleStartCall('audio')}
            style={styles.callIconBtn}
            hitSlop={6}
          >
            <PhoneIcon color={COLORS.textPrimary} size={16} />
          </Pressable>
          <Pressable
            onPress={() => handleStartCall('video')}
            style={styles.callIconBtnAccent}
            hitSlop={6}
          >
            <VideoIcon color={COLORS.accent} size={16} />
          </Pressable>
          <Pressable onPress={handleStartPeerRoom} style={styles.roomBtn}>
            <Text style={styles.roomBtnText}>Room</Text>
          </Pressable>
        </View>

        <FlatList
          ref={chatListRef}
          data={messages}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listPad}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => chatListRef.current?.scrollToEnd({ animated: false })}
          renderItem={({ item }) => {
            const isMine = item.senderId?._id === user?._id;
            return (
              <Pressable
                onLongPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setReactingMsg(item);
                }}
                style={[styles.msgCard, isMine ? styles.msgMine : styles.msgTheirs]}
              >
                {item.replyTo ? (
                  <View style={styles.replyPreview}>
                    <Text style={styles.replySender}>{item.replyTo.senderName}</Text>
                    <Text style={styles.replySnippet} numberOfLines={1}>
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
                        <Text style={styles.pdfText}>
                          🎬 {att.filename || 'Video clip'}
                          {att.duration ? ` (${Math.round(att.duration)}s)` : ''} · Tap to play
                        </Text>
                      </Pressable>
                    );
                  }
                  if (att.type === 'voice' || att.type === 'audio') {
                    return (
                      <VoicePlayer key={idx} url={att.url} durationSec={att.duration} />
                    );
                  }
                  return (
                    <Pressable
                      key={idx}
                      onPress={() => Linking.openURL(att.url)}
                      style={styles.pdfBadge}
                    >
                      <Text style={styles.pdfText}>📄 {att.filename}</Text>
                    </Pressable>
                  );
                })}

                {item.content ? <Text style={styles.msgBody}>{item.content}</Text> : null}

                <View style={styles.msgFooter}>
                  <Text style={styles.msgTime}>
                    {item.createdAt
                      ? new Date(item.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                    {isMine ? ((item.readBy?.length || 0) > 1 ? '  ✓✓' : '  ✓') : ''}
                  </Text>
                </View>

                {item.reactions?.length ? (
                  <View style={styles.reactionRow}>
                    {item.reactions.map((r) => (
                      <View key={r.emoji} style={styles.reactionPill}>
                        <Text style={styles.reactionText}>
                          {r.emoji} {r.users.length}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </Pressable>
            );
          }}
        />

        {replyTo ? (
          <View style={styles.replyBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.replySender}>Replying to {replyTo.senderId?.name || 'Peer'}</Text>
              <Text style={styles.replySnippet} numberOfLines={1}>
                {replyTo.content || 'Attachment'}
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
          <Pressable
            onPress={() => setAttachOpen(true)}
            hitSlop={8}
            style={styles.iconActionBtn}
          >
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
              placeholder="Message..."
              placeholderTextColor={COLORS.textMuted}
              multiline
              style={styles.composeInput}
            />
          )}

          {draft.trim() ? (
            <Pressable onPress={handleSendText} style={styles.sendBtn}>
              <Text style={styles.sendBtnText}>Send</Text>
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

        <Modal visible={attachOpen} transparent animationType="fade" onRequestClose={() => setAttachOpen(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setAttachOpen(false)}>
            <View style={styles.sheetCard}>
              <Text style={styles.sheetTitle}>Share in Chat</Text>
              <Pressable
                onPress={() => pickAndSendFromModal(capturePhotoFromCamera)}
                style={styles.sheetItem}
              >
                <CameraIcon color={COLORS.accent} size={20} />
                <Text style={styles.sheetItemText}>Take Photo (Camera)</Text>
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
                <Text style={styles.sheetItemText}>Record Video (Camera)</Text>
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

        <Modal visible={Boolean(reactingMsg)} transparent animationType="fade" onRequestClose={() => setReactingMsg(null)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setReactingMsg(null)}>
            <View style={styles.reactionSheet}>
              <View style={styles.emojiBar}>
                {REACTION_EMOJIS.map((em) => (
                  <Pressable key={em} onPress={() => handleReact(em)} style={styles.emojiBtn}>
                    <Text style={{ fontSize: 24 }}>{em}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                onPress={() => {
                  setReplyTo(reactingMsg);
                  setReactingMsg(null);
                }}
                style={styles.replyOptionBtn}
              >
                <Text style={styles.sheetItemText}>↩ Reply to Message</Text>
              </Pressable>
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

        <Modal visible={Boolean(outgoingCall)} transparent animationType="fade">
          <View style={styles.callBackdrop}>
            <View style={styles.callCard}>
              <Text style={styles.callBadge}>
                {outgoingCall?.mode === 'video' ? '📹 DM VIDEO CHAT' : '📞 DM AUDIO CALL'}
              </Text>
              <Text style={styles.callName}>{activeThread.partner?.name}</Text>
              <Text style={styles.callSub}>{outgoingCall?.status}</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 18, width: '100%' }}>
                <Pressable onPress={handleCancelCall} style={[styles.callBtn, { backgroundColor: COLORS.danger }]}>
                  <Text style={styles.callBtnText}>End</Text>
                </Pressable>
                <Pressable onPress={handleOpenLiveCallBrowser} style={[styles.callBtn, { backgroundColor: COLORS.accent }]}>
                  <Text style={[styles.callBtnText, { color: COLORS.bgBase }]}>Join Call UI</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </Screen>
    );
  }

  const filteredThreads = threads.filter((t) => {
    const q = threadSearch.toLowerCase();
    return (
      (t.partner?.name || '').toLowerCase().includes(q) ||
      (t.partner?.prepId || '').toLowerCase().includes(q)
    );
  });

  return (
    <Screen edges={['top']}>
      <View style={styles.topRow}>
        <Text style={styles.heading}>Messages</Text>
        <Pressable onPress={handleOpenNewDM} style={styles.newBtn}>
          <Text style={styles.newBtnText}>+ New</Text>
        </Pressable>
      </View>

      {user?.prepId ? (
        <Pressable
          onPress={() => Share.share({ message: user.prepId || '' }).catch(() => {})}
          style={styles.myIdBanner}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.myIdCaption}>YOUR PREPSYNC ID</Text>
            <Text style={styles.myIdLabel} selectable>
              {user.prepId}
            </Text>
          </View>
          <Text style={styles.myIdCopy}>Share</Text>
        </Pressable>
      ) : null}

      <TextInput
        value={threadSearch}
        onChangeText={setThreadSearch}
        placeholder="Search DMs or ID (e.g. name#1234)..."
        placeholderTextColor={COLORS.textMuted}
        autoCapitalize="none"
        style={styles.searchInput}
      />

      <FlatList
        data={filteredThreads}
        keyExtractor={(item) => item.threadId}
        contentContainerStyle={styles.listPad}
        ListEmptyComponent={
          !threadSearch.trim() ? (
            <Text style={styles.emptyText}>No DM threads yet. Search an ID above or tap + New.</Text>
          ) : undefined
        }
        ListFooterComponent={
          threadSearch.trim() ? (
            <View style={{ marginTop: 12, gap: 8 }}>
              <Text style={styles.sectionMiniLabel}>PEERS MATCHING "{threadSearch.trim()}"</Text>
              {searchingInline ? (
                <ActivityIndicator color={COLORS.accent} style={{ marginVertical: 12 }} />
              ) : inlinePeers.length === 0 ? (
                <Text style={styles.emptyText}>No users found matching that name or PrepSync ID.</Text>
              ) : (
                inlinePeers.map((peer) => (
                  <Pressable
                    key={peer._id}
                    onPress={() => handleStartThread(peer)}
                    style={styles.threadCard}
                  >
                    <View style={styles.avatarCircle}>
                      <Text style={styles.avatarInitial}>
                        {(peer.name || 'P').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.threadName}>{peer.name}</Text>
                      {peer.prepId ? (
                        <Text style={styles.partnerIdSub} selectable>
                          {peer.prepId}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.backText}>Message</Text>
                  </Pressable>
                ))
              )}
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => openThread(item)} style={styles.threadCard}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarInitial}>
                {(item.partner?.name || 'P').charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.threadName} numberOfLines={1}>
                {item.partner?.name || 'PrepSync Member'}
              </Text>
              {item.partner?.prepId ? (
                <Text style={styles.partnerIdSub} selectable>
                  {item.partner.prepId}
                </Text>
              ) : null}
              <Text style={styles.threadPreview} numberOfLines={1}>
                {item.lastMessagePreview || 'Open conversation'}
              </Text>
            </View>
          </Pressable>
        )}
      />

      <Modal visible={newOpen} transparent animationType="fade" onRequestClose={() => setNewOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { paddingHorizontal: 18, paddingTop: 18 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View>
                <Text style={styles.chatTitle}>Find Peer by PrepSync ID</Text>
                {user?.prepId ? (
                  <Text style={styles.partnerIdSub}>Your ID: {user.prepId}</Text>
                ) : null}
              </View>
              <Pressable onPress={() => setNewOpen(false)}>
                <Text style={styles.backText}>Close</Text>
              </Pressable>
            </View>

            <TextInput
              value={peerQuery}
              onChangeText={setPeerQuery}
              placeholder="Search alex#4821, name, or email..."
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              style={[styles.searchInput, { marginHorizontal: 0, marginBottom: 10 }]}
            />

            {/#\d{4,5}$/.test(peerQuery.trim()) ? (
              <Pressable onPress={handleStartByExactPrepId} style={styles.exactConnectBtn}>
                <Text style={styles.newBtnText}>Connect directly to {peerQuery.trim()}</Text>
              </Pressable>
            ) : null}

            {searchingPeers && peers.length === 0 ? (
              <View style={{ minHeight: 260, justifyContent: 'center', alignItems: 'center' }}>
                <ActivityIndicator color={COLORS.accent} />
              </View>
            ) : (
              <FlatList
                data={peers}
                keyExtractor={(p) => p._id}
                style={{ minHeight: 260, maxHeight: 320 }}
                ListEmptyComponent={
                  <Text style={styles.emptyText}>No matching peers found. Try their ID (e.g. alex#4821).</Text>
                }
                renderItem={({ item }) => (
                  <Pressable onPress={() => handleStartThread(item)} style={styles.peerRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.threadName}>
                        {item.name}{' '}
                        {item.prepId ? <Text style={styles.partnerIdSub}>{item.prepId}</Text> : null}
                      </Text>
                      <Text style={styles.threadPreview}>
                        {item.goal ? `${item.goal} · ` : ''}Readiness {item.readinessIndex?.overall ?? 0}
                      </Text>
                    </View>
                    <Text style={styles.backText}>Message</Text>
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
    paddingTop: 12,
    paddingBottom: 8,
  },
  heading: { color: COLORS.textPrimary, fontSize: 22, fontWeight: '800' },
  newBtn: {
    backgroundColor: COLORS.accentDim,
    borderColor: COLORS.borderAccent,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  newBtnText: { color: COLORS.accent, fontSize: 13, fontWeight: '700' },
  searchInput: {
    marginHorizontal: 16,
    marginBottom: 6,
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  listPad: { padding: 16, gap: 10 },
  emptyText: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center', marginTop: 32 },
  threadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.accentDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: { color: COLORS.accent, fontWeight: '800', fontSize: 16 },
  threadName: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600' },
  threadPreview: { color: COLORS.textSecondary, fontSize: 13, marginTop: 3 },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
    backgroundColor: COLORS.bgSurface,
  },
  backText: { color: COLORS.accent, fontSize: 14, fontWeight: '600' },
  chatTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
  typingText: { color: COLORS.accent, fontSize: 12, marginTop: 1 },
  roomBtn: {
    backgroundColor: COLORS.accentDim,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  roomBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '700' },
  msgCard: {
    maxWidth: '82%',
    borderRadius: 14,
    padding: 11,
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
  replyPreview: {
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accent,
    paddingLeft: 8,
    marginBottom: 6,
    opacity: 0.9,
  },
  replySender: { color: COLORS.accent, fontSize: 11, fontWeight: '700' },
  replySnippet: { color: COLORS.textSecondary, fontSize: 12 },
  msgImage: { width: 220, height: 180, borderRadius: 10, marginBottom: 6 },
  pdfBadge: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 8,
    padding: 9,
    marginBottom: 4,
  },
  pdfText: { color: COLORS.textPrimary, fontSize: 13 },
  msgBody: { color: COLORS.textPrimary, fontSize: 14, lineHeight: 20 },
  msgFooter: { alignItems: 'flex-end', marginTop: 4 },
  msgTime: { color: COLORS.textMuted, fontSize: 10.5 },
  reactionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  reactionPill: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  reactionText: { color: COLORS.textPrimary, fontSize: 12 },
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
  },
  sendBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 13 },
  micBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnRecording: { backgroundColor: COLORS.danger },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: COLORS.bgSurface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 24,
  },
  sheetCard: {
    backgroundColor: COLORS.bgSurface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 14,
  },
  sheetTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  sheetItemText: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600' },
  reactionSheet: {
    backgroundColor: COLORS.bgSurface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 14,
  },
  emojiBar: { flexDirection: 'row', justifyContent: 'space-around' },
  emojiBtn: { padding: 8 },
  replyOptionBtn: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 12,
    padding: 13,
    alignItems: 'center',
  },
  peerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxImg: { width: '95%', height: '80%' },
  myIdBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.accentDim,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  myIdCaption: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  myIdLabel: { color: COLORS.accent, fontSize: 13, fontWeight: '700', marginTop: 1 },
  myIdCopy: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '700' },
  partnerIdSub: { color: COLORS.accent, fontSize: 12, fontWeight: '600', marginTop: 1 },
  sectionMiniLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginTop: 4,
  },
  callIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callIconBtnAccent: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.accentDim,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exactConnectBtn: {
    backgroundColor: COLORS.accentDim,
    borderColor: COLORS.borderAccent,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    alignItems: 'center',
  },
  callBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  callCard: {
    width: '100%',
    maxWidth: 350,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.accent,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  callBadge: { color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  callName: { color: COLORS.textPrimary, fontSize: 21, fontWeight: '800', marginTop: 4 },
  callSub: { color: COLORS.textSecondary, fontSize: 13 },
  callBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  callBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
});

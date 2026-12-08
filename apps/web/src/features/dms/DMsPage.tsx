import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Avatar } from '@/components/ui';
import { useToast } from '@/components/ui/Toast';
import { clsx } from 'clsx';
import {
  listDMThreads,
  createDMThread,
  searchPeers,
  getDMMessages,
  sendDMMessage,
  sendDMVoiceMessage,
  type DMThreadData,
  type DMMessageData,
  type DMAttachmentData,
  type PeerSearchResult,
} from '@/services/dm.service';
import { createRoom } from '@/services/room.service';
import {
  uploadToCloudinary,
  getAttachmentType,
  validateFile,
  formatFileSize,
  getFileDownloadUrl,
  FILE_ACCEPT,
} from '@/services/upload.service';
import { useAuthStore } from '@/stores/authStore';
import { queryClient } from '@/lib/queryClient';
import { connectSocket } from '@/services/socket';
import DMCallModal from './DMCallModal';

function NewDMButton({
  myPrepId,
  onThreadCreated,
}: {
  myPrepId?: string;
  onThreadCreated: (threadId: string) => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [peers, setPeers] = useState<PeerSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [startingKey, setStartingKey] = useState<string | null>(null);

  useEffect(() => {
    searchPeers('')
      .then((data) => setPeers(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const trimmed = query.trim();
    const run = async () => {
      if (trimmed.length > 0) {
        setLoading(true);
      }
      try {
        const data = await searchPeers(trimmed);
        if (!cancelled) setPeers(data);
      } catch {
        if (!cancelled) toast('error', 'Failed to search peers.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    const t = setTimeout(run, trimmed ? 220 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [open, query, toast]);

  const handleOpen = () => {
    setQuery('');
    setOpen(true);
  };

  const handleStart = async (target: { recipientId?: string; recipientPrepId?: string }) => {
    const key = target.recipientId || target.recipientPrepId || '';
    if (!key || startingKey) return;
    setStartingKey(key);
    try {
      const thread = await createDMThread(target);
      setOpen(false);
      setQuery('');
      onThreadCreated(thread.threadId);
    } catch (err: any) {
      toast('error', err?.response?.data?.message || 'No user found with that PrepSync ID.');
    } finally {
      setStartingKey(null);
    }
  };

  const hasExactTagQuery = /^@?[a-z0-9_]{3,20}#\d{4,5}$/i.test(query.trim());

  return (
    <>
      <button
        onClick={handleOpen}
        className="px-2.5 py-1 rounded-md text-xs font-medium bg-accent/15 text-accent hover:bg-accent/25 transition-colors cursor-pointer"
        title="Find peers by PrepSync ID (e.g. alex#4821)"
      >
        + New
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="ps-card w-full max-w-md rounded-2xl p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-heading font-sans font-semibold text-text-primary">
                  Find Peer & Start DM
                </h3>
                {myPrepId && (
                  <p className="text-[11px] font-mono text-accent mt-0.5">
                    Your ID: {myPrepId}
                  </p>
                )}
              </div>
              <button
                onClick={() => setOpen(false)}
                className="p-1 text-text-muted hover:text-text-primary cursor-pointer"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Discord-style ID (alex#4821), name, or email..."
              className="w-full bg-bg-elevated border border-border-default rounded-lg px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent mb-3"
              autoFocus
            />

            {hasExactTagQuery && (
              <button
                type="button"
                onClick={() => handleStart({ recipientPrepId: query.trim() })}
                disabled={!!startingKey}
                className="w-full mb-3 py-2 px-3 rounded-xl bg-accent/15 border border-accent/40 text-accent text-xs font-mono font-semibold hover:bg-accent/25 cursor-pointer flex items-center justify-between"
              >
                <span>Connect directly to {query.trim()}</span>
                <span>{startingKey ? 'Opening...' : 'Message →'}</span>
              </button>
            )}

            <div className="min-h-[260px] max-h-72 overflow-y-auto space-y-1.5">
              {loading ? (
                <p className="text-sm text-text-muted text-center py-6">Searching peers...</p>
              ) : peers.length === 0 ? (
                <p className="text-sm text-text-muted text-center py-6">
                  No matching peers found. Ask your peer for their PrepSync ID (e.g. alex#4821).
                </p>
              ) : (
                peers.map((peer) => (
                  <button
                    key={peer._id}
                    onClick={() => handleStart({ recipientId: peer._id })}
                    disabled={startingKey === peer._id}
                    className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-bg-elevated transition-colors text-left cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar imageUrl={peer.avatarUrl} name={peer.name} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-text-primary truncate">
                          {peer.name}{' '}
                          {peer.prepId && (
                            <span className="text-xs font-mono text-accent">{peer.prepId}</span>
                          )}
                        </p>
                        <p className="text-xs text-text-muted truncate">
                          {peer.goal ? `${peer.goal} · ` : ''}Readiness {peer.readinessIndex?.overall ?? 0}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-accent font-medium shrink-0">
                      {startingKey === peer._id ? 'Opening...' : 'Message'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const DOC_ICONS: Record<string, string> = {
  pdf: '📕',
  doc: '📘',
  docx: '📘',
  xls: '📗',
  xlsx: '📗',
  ppt: '📙',
  pptx: '📙',
  txt: '📝',
  csv: '📊',
  zip: '📦',
  rar: '📦',
  '7z': '📦',
};

export default function DMsPage() {
  const { threadId: activeThreadId } = useParams<{ threadId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const initialThreadsCache = queryClient.getQueryData<{ threads: DMThreadData[] }>(['dm-threads']);
  const initialMsgsCache = activeThreadId
    ? queryClient.getQueryData<{ messages: DMMessageData[] }>(['dm-messages', activeThreadId])
    : undefined;
  const [threads, setThreads] = useState<DMThreadData[]>(initialThreadsCache?.threads || []);
  const [threadSearch, setThreadSearch] = useState('');
  const [sidebarPeers, setSidebarPeers] = useState<PeerSearchResult[]>([]);
  const [searchingSidebarPeers, setSearchingSidebarPeers] = useState(false);
  const [messages, setMessages] = useState<DMMessageData[]>(initialMsgsCache?.messages || []);
  const [loadingThreads, setLoadingThreads] = useState(!initialThreadsCache);
  const [loadingMessages, setLoadingMessages] = useState(Boolean(activeThreadId) && !initialMsgsCache);
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<{ file: File; previewUrl: string; type: string } | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<{ messageId: string; senderName: string; content: string } | null>(null);
  const [activeCall, setActiveCall] = useState<{
    mode: 'audio' | 'video';
    isCaller: boolean;
    callId: string;
  } | null>(null);

  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [threadsPanelOpen, setThreadsPanelOpen] = useState(window.innerWidth >= 768 || !activeThreadId);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<ReturnType<typeof connectSocket> | null>(null);

  useEffect(() => {
    fetchThreads();
    
    function handleResize() {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile) setThreadsPanelOpen(true);
    }
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    if (!activeThreadId) return;

    fetchMessages(activeThreadId);

    // Connect socket for instant real-time delivery
    let onConnectHandler: (() => void) | null = null;
    try {
      const socket = connectSocket();
      socketRef.current = socket;

      onConnectHandler = () => {
        socket.emit('dm:join', { threadId: activeThreadId });
        if (user?._id) {
          socket.emit('dm:mark_read', { threadId: activeThreadId, userId: user._id });
        }
      };
      socket.on('connect', onConnectHandler);
      onConnectHandler();

      socket.on('dm:message', (newMsg: DMMessageData) => {
        if (newMsg.threadId === activeThreadId) {
          setMessages((prev) => {
            if (prev.some((m) => m._id === newMsg._id)) return prev;
            
            // Deduplicate if we sent it and have an optimistic message in queue
            if (newMsg.senderId._id === user?._id) {
              const optIndex = prev.findIndex((m: any) => m.isOptimistic);
              if (optIndex !== -1) {
                const copy = [...prev];
                copy[optIndex] = newMsg;
                return copy;
              }
            }
            
            return [...prev, newMsg];
          });
          fetchThreadsSilently();
          if (newMsg.senderId._id !== user?._id && user?._id) {
            socket.emit('dm:mark_read', { threadId: activeThreadId, userId: user._id });
          }
        }
      });
      
      socket.on('dm:read', (data: { threadId: string, userId: string }) => {
        if (data.threadId === activeThreadId) {
          setMessages((prev) => prev.map((m) => {
            const readBy = m.readBy || [];
            if (!readBy.includes(data.userId)) {
               return { ...m, readBy: [...readBy, data.userId] };
            }
            return m;
          }));
        }
      });
    } catch {
      // socket fallback to polling
    }

    return () => {
      if (socketRef.current) {
        if (onConnectHandler) socketRef.current.off('connect', onConnectHandler);
        socketRef.current.emit('dm:leave', { threadId: activeThreadId });
        socketRef.current.off('dm:message');
        socketRef.current.off('dm:read');
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const fetchThreads = async () => {
    const cached = queryClient.getQueryData<{ threads: DMThreadData[] }>(['dm-threads']);
    if (cached) {
      setThreads(cached.threads);
      setLoadingThreads(false);
    }
    try {
      const data = await listDMThreads();
      queryClient.setQueryData(['dm-threads'], data);
      setThreads(data.threads);
    } catch {
      // ignore
    } finally {
      setLoadingThreads(false);
    }
  };

  const fetchThreadsSilently = async () => {
    try {
      const data = await listDMThreads();
      queryClient.setQueryData(['dm-threads'], data);
      setThreads(data.threads);
    } catch {
      // ignore
    }
  };

  const fetchMessages = async (tId: string) => {
    const cacheKey = ['dm-messages', tId];
    const cached = queryClient.getQueryData<{ messages: DMMessageData[] }>(cacheKey);
    if (cached) {
      setMessages(cached.messages);
      setLoadingMessages(false);
    } else {
      setLoadingMessages(true);
    }
    try {
      const data = await getDMMessages(tId);
      queryClient.setQueryData(cacheKey, data);
      setMessages(data.messages);
      if (user?._id) {
        socketRef.current?.emit('dm:mark_read', { threadId: tId, userId: user._id });
      }
    } catch {
      if (!cached) setMessages([]);
    } finally {
      setLoadingMessages(false);
    }
  };

  const scrollToMessage = useCallback((msgId: string) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('dgp-msg-flash');
      setTimeout(() => {
        el.classList.remove('dgp-msg-flash');
      }, 1500);
    }
  }, []);

  const handleSend = useCallback(async () => {
    if (!messageInput.trim() || sending || !activeThreadId) return;

    const text = messageInput.trim();
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      _id: tempId,
      threadId: activeThreadId,
      senderId: {
        _id: user?._id || '',
        name: user?.name || 'You',
        avatarUrl: user?.avatarUrl,
      },
      content: text,
      type: 'text' as const,
      attachments: [],
      readBy: [user?._id || ''],
      replyTo: replyingTo ? {
        messageId: replyingTo.messageId,
        senderName: replyingTo.senderName,
        content: replyingTo.content,
      } : undefined,
      createdAt: new Date().toISOString(),
      isOptimistic: true,
    };

    // Update UI immediately (Instant response)
    setMessages((prev) => [...prev, optimisticMsg]);
    setMessageInput('');
    setReplyingTo(null);

    setSending(true);
    try {
      const newMsg = await sendDMMessage(activeThreadId, text, undefined, replyingTo || undefined);
      setMessages((prev) => prev.map((m) => m._id === tempId ? newMsg : m));
    } catch {
      // Restore input text if send failed
      setMessages((prev) => prev.filter((m) => m._id !== tempId));
      setMessageInput(text);
      if (optimisticMsg.replyTo) {
        setReplyingTo({
          messageId: optimisticMsg.replyTo.messageId,
          senderName: optimisticMsg.replyTo.senderName,
          content: optimisticMsg.replyTo.content,
        });
      }
    } finally {
      setSending(false);
    }
  }, [activeThreadId, messageInput, replyingTo, sending, user]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  useEffect(() => {
    const q = threadSearch.trim();
    if (!q) {
      setSidebarPeers([]);
      setSearchingSidebarPeers(false);
      return;
    }
    let cancelled = false;
    setSearchingSidebarPeers(true);
    const t = setTimeout(async () => {
      try {
        const res = await searchPeers(q);
        if (!cancelled) setSidebarPeers(res);
      } catch {
        if (!cancelled) setSidebarPeers([]);
      } finally {
        if (!cancelled) setSearchingSidebarPeers(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [threadSearch]);

  const activeThread = threads.find((t) => t.threadId === activeThreadId);

  useEffect(() => {
    if (searchParams.get('call') === '1' && activeThreadId) {
      const mode = searchParams.get('mode') === 'audio' ? 'audio' : 'video';
      const callId = searchParams.get('callId') || `call-${Date.now()}`;
      setActiveCall({
        mode,
        isCaller: searchParams.get('role') !== 'callee',
        callId,
      });
      setSearchParams({}, { replace: true });
    }
  }, [activeThreadId, searchParams, setSearchParams]);

  const handleStartCall = async (mode: 'audio' | 'video') => {
    if (!activeThreadId || !activeThread?.partner || !user?._id) return;
    const callId = `dmcall-${Date.now()}`;
    connectSocket().emit('dm:call-invite', {
      threadId: activeThreadId,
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
    setActiveCall({ mode, isCaller: true, callId });
    try {
      await sendDMMessage(
        activeThreadId,
        mode === 'video' ? '📹 Started a DM video chat' : '📞 Started a DM audio call',
      );
    } catch {
      // Ignore call log message failure
    }
  };

  const handleStartPeerRoom = async () => {
    if (!activeThreadId || creatingRoom) return;
    setCreatingRoom(true);
    try {
      const room = await createRoom();
      // Send the invite link as a DM so the partner can join
      const inviteLink = `${window.location.origin}/room/${room.inviteCode}`;
      await sendDMMessage(
        activeThreadId,
        `🎯 I've created a Peer Room! Join here: ${inviteLink} (Code: ${room.inviteCode})`,
      );
      // Refresh messages to show the invite
      await fetchMessages(activeThreadId);
      // Navigate directly to the created room
      navigate(`/peer-room/${room.inviteCode}`);
    } catch {
      toast('error', 'Failed to create Peer Room. Please try again.');
    } finally {
      setCreatingRoom(false);
    }
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setShowAttachMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const openFilePicker = (acceptType: string) => {
    setShowAttachMenu(false);
    if (fileInputRef.current) {
      fileInputRef.current.accept = acceptType;
      fileInputRef.current.click();
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeThreadId) return;
    e.target.value = '';

    const err = validateFile(file);
    if (err) {
      setUploadError(err);
      setTimeout(() => setUploadError(null), 4000);
      return;
    }

    const type = getAttachmentType(file);
    if (type === 'image' || type === 'video') {
      setPreviewFile({ file, previewUrl: URL.createObjectURL(file), type });
    } else {
      uploadAndSendFile(file);
    }
  };

  const cancelPreview = () => {
    if (previewFile) URL.revokeObjectURL(previewFile.previewUrl);
    setPreviewFile(null);
  };

  const confirmPreview = () => {
    if (previewFile) {
      uploadAndSendFile(previewFile.file);
      URL.revokeObjectURL(previewFile.previewUrl);
      setPreviewFile(null);
    }
  };

  const uploadAndSendFile = async (file: File) => {
    if (!activeThreadId || sending) return;
    setSending(true);
    setUploadProgress(0);
    try {
      const result = await uploadToCloudinary(file, setUploadProgress);
      const attachment: DMAttachmentData = {
        type: getAttachmentType(file),
        url: result.url,
        filename: file.name,
        filesize: result.bytes,
        mimeType: file.type,
        duration: result.duration,
      };
      const newMsg = await sendDMMessage(
        activeThreadId,
        messageInput.trim(),
        [attachment],
        replyingTo || undefined,
      );
      setMessages((prev) => (prev.some((m) => m._id === newMsg._id) ? prev : [...prev, newMsg]));
      setMessageInput('');
      setReplyingTo(null);
    } catch {
      setUploadError('Failed to upload file');
      setTimeout(() => setUploadError(null), 4000);
    } finally {
      setSending(false);
      setUploadProgress(null);
    }
  };

  const startRecording = async () => {
    if (!activeThreadId) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('warning', 'Microphone requires HTTPS or localhost in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      recordingChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordingChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordingChunksRef.current, { type: 'audio/webm' });
        if (blob.size < 1000 || !activeThreadId) return;

        setSending(true);
        setUploadProgress(0);
        try {
          const result = await uploadToCloudinary(blob, setUploadProgress, 'voice-message.webm');
          const attachment: DMAttachmentData = {
            type: 'voice',
            url: result.url,
            filename: 'Voice message',
            filesize: result.bytes,
            mimeType: 'audio/webm',
            duration: recordingDuration,
          };
          const newMsg = await sendDMVoiceMessage(activeThreadId, attachment);
          setMessages((prev) => (prev.some((m) => m._id === newMsg._id) ? prev : [...prev, newMsg]));
        } catch {
          setUploadError('Failed to send voice message');
          setTimeout(() => setUploadError(null), 4000);
        } finally {
          setSending(false);
          setUploadProgress(null);
          setRecordingDuration(0);
        }
      };

      recorder.start(100);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingDuration(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((d) => d + 1);
      }, 1000);
    } catch {
      setUploadError('Microphone access denied');
      setTimeout(() => setUploadError(null), 4000);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream?.getTracks().forEach((t) => t.stop());
    }
    recordingChunksRef.current = [];
    setIsRecording(false);
    setRecordingDuration(0);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  const formatRecDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const renderAttachment = (att: DMAttachmentData, isMe: boolean) => {
    switch (att.type) {
      case 'image':
        return (
          <div className="dgp-media-image" onClick={() => setLightboxUrl(att.url)}>
            <img src={att.url} alt={att.filename} loading="lazy" />
          </div>
        );

      case 'video':
        return (
          <div className="dgp-media-video">
            <video controls preload="metadata" playsInline>
              <source src={att.url} type={att.mimeType || 'video/mp4'} />
            </video>
          </div>
        );

      case 'audio':
        return (
          <div className="dgp-media-audio">
            <div className="dgp-audio-icon">🎵</div>
            <div className="dgp-audio-body">
              <p className="dgp-audio-name">{att.filename}</p>
              <audio controls preload="metadata" style={{ width: '100%', height: 32 }}>
                <source src={att.url} type={att.mimeType || 'audio/mpeg'} />
              </audio>
            </div>
          </div>
        );

      case 'voice':
        return (
          <div className={clsx('dgp-media-voice', isMe && 'dgp-media-voice--me')}>
            <div className="dgp-voice-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              </svg>
            </div>
            <div className="dgp-voice-body">
              <audio controls preload="metadata" style={{ width: '100%', height: 32 }}>
                <source src={att.url} type={att.mimeType || 'audio/webm'} />
              </audio>
              {att.duration ? <span className="dgp-voice-dur">{formatRecDuration(Math.round(att.duration))}</span> : null}
            </div>
          </div>
        );

      case 'document':
      case 'pdf':
      default: {
        const ext = att.filename.split('.').pop()?.toLowerCase() || '';
        const icon = DOC_ICONS[ext] || '📄';
        return (
          <a
            href={getFileDownloadUrl(att.url, att.filename)}
            download={att.filename}
            target="_blank"
            rel="noopener noreferrer"
            className={clsx('dgp-media-doc', isMe && 'dgp-media-doc--me')}
          >
            <span className="dgp-doc-icon">{icon}</span>
            <div className="dgp-doc-info text-left">
              <p className="dgp-doc-name">{att.filename}</p>
              <p className="dgp-doc-size">{formatFileSize(att.filesize)}</p>
            </div>
            <span className="dgp-doc-download">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </span>
          </a>
        );
      }
    }
  };

  return (
    <div className="h-[calc(100vh-64px)] flex relative overflow-hidden">
      {/* Mobile Backdrop */}
      {isMobile && threadsPanelOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-20 md:hidden" 
          onClick={() => setThreadsPanelOpen(false)}
        />
      )}

      {/* Thread List */}
      <div className={clsx(
        "bg-bg-surface border-r border-border-subtle flex flex-col shrink-0 transition-transform duration-200 z-30",
        isMobile ? "absolute inset-y-0 left-0 w-[280px]" : "w-[300px]",
        isMobile && !threadsPanelOpen && "-translate-x-full"
      )}>
        <div className="p-4 border-b border-border-subtle flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-heading text-text-primary font-sans font-semibold">Messages</h2>
            <div className="flex items-center gap-2">
              <NewDMButton
                myPrepId={user?.prepId}
                onThreadCreated={(id) => {
                  if (isMobile) setThreadsPanelOpen(false);
                  fetchThreadsSilently();
                  navigate(`/dms/${id}`);
                }}
              />
              {isMobile && (
                <button onClick={() => setThreadsPanelOpen(false)} className="p-1 text-text-muted hover:text-text-primary">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>
          </div>
          {user?.prepId && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(user.prepId || '');
                toast('success', `Copied your ID: ${user.prepId}`);
              }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-bg-elevated border border-border-subtle hover:border-accent/50 text-left cursor-pointer"
              title="Share this Discord-style ID so peers can find and DM you"
            >
              <span className="text-[11px] font-mono text-accent truncate">ID: {user.prepId}</span>
              <span className="text-[10px] font-sans text-text-muted">Copy</span>
            </button>
          )}
          <input
            type="text"
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder="Search DMs or ID (name#1234)..."
            className="w-full bg-bg-base border border-border-subtle rounded-lg px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
          />
        </div>
        <div className="flex-1 overflow-y-auto">
          {loadingThreads ? (
            <div className="min-h-[120px]" />
          ) : (() => {
            const q = threadSearch.trim().toLowerCase();
            const visibleThreads = q
              ? threads.filter(
                  (t) =>
                    (t.partner?.name || '').toLowerCase().includes(q) ||
                    (t.partner?.prepId || '').toLowerCase().includes(q),
                )
              : threads;

            return (
              <>
                {visibleThreads.length === 0 && !q ? (
                  <div className="p-6 text-center">
                    <p className="text-body text-text-muted font-sans">No conversations yet</p>
                    <p className="text-caption text-text-muted font-sans mt-1">
                      Search a PrepSync ID above or click + New
                    </p>
                  </div>
                ) : (
                  visibleThreads.map((thread) => (
                    <button
                      key={thread.threadId}
                      onClick={() => {
                        if (isMobile) setThreadsPanelOpen(false);
                        navigate(`/dms/${thread.threadId}`);
                      }}
                      className={clsx(
                        'w-full flex items-center gap-3 px-4 py-3 transition-colors text-left relative',
                        activeThreadId === thread.threadId
                          ? 'bg-bg-overlay'
                          : 'hover:bg-bg-overlay/50',
                      )}
                    >
                      {activeThreadId === thread.threadId && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-8 bg-accent rounded-r-sm" />
                      )}
                      <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center shrink-0">
                        <span className="text-sm text-accent font-medium">
                          {thread.partner?.name?.charAt(0)?.toUpperCase() || '?'}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-body text-text-primary font-sans truncate">
                          {thread.partner?.name || 'Unknown'}
                        </p>
                        {thread.partner?.prepId && (
                          <p className="text-[11px] font-mono text-accent break-all">
                            {thread.partner.prepId}
                          </p>
                        )}
                        <p className="text-caption text-text-muted font-sans truncate">
                          {thread.lastMessagePreview || 'No messages yet'}
                        </p>
                      </div>
                      <span className="text-[10px] text-text-muted font-sans shrink-0">
                        {new Date(thread.lastMessageAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </span>
                    </button>
                  ))
                )}

                {q && (
                  <div className="border-t border-border-subtle mt-2 pt-2">
                    <p className="px-4 py-1 text-[10px] font-mono uppercase tracking-wider text-text-muted">
                      Find Peers on PrepSync
                    </p>
                    {searchingSidebarPeers ? (
                      <p className="px-4 py-3 text-xs text-text-muted">Searching...</p>
                    ) : sidebarPeers.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-text-muted">
                        No peers found matching "{threadSearch.trim()}"
                      </p>
                    ) : (
                      sidebarPeers.map((peer) => (
                        <button
                          key={peer._id}
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await createDMThread({ recipientId: peer._id });
                              setThreadSearch('');
                              fetchThreadsSilently();
                              if (isMobile) setThreadsPanelOpen(false);
                              navigate(`/dms/${res.threadId}`);
                            } catch {
                              toast('error', 'Failed to open conversation.');
                            }
                          }}
                          className="w-full flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-bg-overlay/60 text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm text-text-primary font-medium truncate">
                              {peer.name}
                            </p>
                            {peer.prepId && (
                              <p className="text-[11px] font-mono text-accent truncate">
                                {peer.prepId}
                              </p>
                            )}
                          </div>
                          <span className="text-xs text-accent font-medium shrink-0">Message</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {!activeThreadId ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-accent/10 flex items-center justify-center mx-auto mb-4">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
              </div>
              <p className="text-body text-text-secondary font-sans">Select a conversation</p>
            </div>
          </div>
        ) : (
          <>
            {/* Chat header */}
            <div className="h-14 bg-bg-surface border-b border-border-subtle flex items-center justify-between px-4 shrink-0">
              <div className="flex items-center gap-3">
                {isMobile && (
                  <button onClick={() => setThreadsPanelOpen(true)} className="p-1 -ml-2 text-text-muted hover:text-text-primary rounded-md hover:bg-bg-overlay">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="15 18 9 12 15 6" />
                    </svg>
                  </button>
                )}
                <div className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center">
                  <span className="text-sm text-accent font-medium">
                    {activeThread?.partner?.name?.charAt(0)?.toUpperCase() || '?'}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-body text-text-primary font-sans font-medium truncate">
                    {activeThread?.partner?.name || 'Unknown'}
                  </p>
                  {activeThread?.partner?.prepId && (
                    <p className="text-[11px] font-mono text-accent truncate">
                      {activeThread.partner.prepId}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStartCall('audio')}
                  className="px-2.5 py-1.5 rounded-lg bg-bg-elevated border border-border-default hover:border-accent text-xs font-medium text-text-primary cursor-pointer"
                  title="Start Audio Call"
                >
                  📞 Audio
                </button>
                <button
                  type="button"
                  onClick={() => handleStartCall('video')}
                  className="px-2.5 py-1.5 rounded-lg bg-accent/15 border border-accent/40 hover:bg-accent/25 text-xs font-medium text-accent cursor-pointer"
                  title="Start Video Chat"
                >
                  📹 Video
                </button>
                <Button size="sm" variant="secondary" onClick={handleStartPeerRoom} isLoading={creatingRoom}>
                  Peer Room
                </Button>
              </div>
            </div>

            {/* Messages */}
            <div className="dgp-messages flex-1">
              {loadingMessages ? (
                <div className="dgp-messages-empty" />
              ) : messages.length === 0 ? (
                <div className="dgp-messages-empty">
                  <div className="dgp-messages-empty-inner">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--color-text-muted)', marginBottom: 12 }}>
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                    </svg>
                    <p className="dgp-empty-title">No messages yet. Say hello! 👋</p>
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMe = msg.senderId?._id === user?._id;
                  return (
                    <div 
                      key={msg._id} 
                      id={`msg-${msg._id}`} 
                      className={clsx('dgp-msg-row group/reply', isMe && 'dgp-msg-row--me')}
                    >
                      <div className={clsx('dgp-msg', isMe && 'dgp-msg--me')} style={{ flex: 1 }}>
                        {!isMe && (
                          <div className="dgp-msg-avatar" style={{ backgroundColor: `#00D4FF15` }}>
                            <span className="dgp-msg-avatar-letter" style={{ color: '#00D4FF' }}>
                              {msg.senderId?.name?.charAt(0)?.toUpperCase() || '?'}
                            </span>
                          </div>
                        )}
                        
                        <div className={clsx('dgp-msg-body', isMe && 'dgp-msg-body--me', (msg as any).isOptimistic && 'opacity-60')}>
                          <div className={clsx('dgp-msg-meta', isMe && 'dgp-msg-meta--me')}>
                            <span className={clsx('dgp-msg-name', isMe && 'dgp-msg-name--me')}>
                              {isMe ? 'You' : (msg.senderId?.name || 'Unknown')}
                            </span>
                            <span className="dgp-msg-time flex items-center gap-1">
                              {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              {isMe && (
                                <span className={clsx("flex tracking-tighter", (msg.readBy?.some(id => id !== user?._id)) ? 'text-[#00D4FF]' : 'text-text-muted')}>
                                  {(msg as any).isOptimistic ? '⏳' : (msg.readBy?.some(id => id !== user?._id)) ? '✓✓' : '✓'}
                                </span>
                              )}
                            </span>
                          </div>

                          {/* Quote Reply preview inside message bubble */}
                          {msg.replyTo && (
                            <div 
                              onClick={() => scrollToMessage(msg.replyTo!.messageId as string)}
                              className={clsx('dgp-msg-quote-preview cursor-pointer', isMe && 'dgp-msg-quote-preview--me')}
                            >
                              <div className="dgp-quote-content">
                                <span className="dgp-quote-sender">{msg.replyTo.senderName}</span>
                                <span className="dgp-quote-text">{msg.replyTo.content}</span>
                              </div>
                            </div>
                          )}

                          {msg.content ? (
                            <p className={clsx('dgp-msg-text', isMe && 'dgp-msg-text--me')}>{msg.content}</p>
                          ) : null}

                          {/* File & Voice attachments */}
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="mt-2 flex flex-col gap-2">
                              {msg.attachments.map((att, idx) => (
                                <div key={idx}>{renderAttachment(att, isMe)}</div>
                              ))}
                            </div>
                          )}
                          {/* WhatsApp Hover Reply Button inside the body */}
                          <button
                            onClick={() => {
                              const replyName = isMe ? 'You' : (msg.senderId?.name || 'Unknown');
                              const replyText = msg.content || '📎 File attachment';
                              setReplyingTo({ messageId: msg._id, senderName: replyName, content: replyText });
                            }}
                            className={clsx('dgp-msg-reply-btn', isMe ? 'dgp-msg-reply-btn-right' : 'dgp-msg-reply-btn-left')}
                            title="Reply"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="9 17 4 12 9 7" />
                              <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Upload progress overlay */}
            {uploadProgress !== null && (
              <div className="dgp-upload-progress">
                <div className="dgp-upload-bar" style={{ width: `${uploadProgress}%` }} />
                <span className="dgp-upload-text">Uploading… {uploadProgress}%</span>
              </div>
            )}

            {/* Upload error */}
            {uploadError && (
              <div className="dgp-upload-error">
                <span>⚠️ {uploadError}</span>
              </div>
            )}

            {/* File preview overlay */}
            {previewFile && (
              <div className="dgp-preview-overlay">
                <div className="dgp-preview-content">
                  <div className="dgp-preview-header">
                    <span className="dgp-preview-title">Preview</span>
                    <button onClick={cancelPreview} className="dgp-icon-btn">✕</button>
                  </div>
                  <div className="dgp-preview-body">
                    {previewFile.type === 'image' ? (
                      <img src={previewFile.previewUrl} alt="Preview" />
                    ) : (
                      <video src={previewFile.previewUrl} controls />
                    )}
                  </div>
                  <div className="dgp-preview-footer">
                    <span className="dgp-preview-name">{previewFile.file.name}</span>
                    <span className="dgp-preview-size">{formatFileSize(previewFile.file.size)}</span>
                    <div style={{ flex: 1 }} />
                    <Button size="sm" variant="ghost" onClick={cancelPreview}>Cancel</Button>
                    <Button size="sm" onClick={confirmPreview}>Send</Button>
                  </div>
                </div>
              </div>
            )}

            {replyingTo && (
              <div className="dgp-reply-bar">
                <div className="dgp-reply-bar-content">
                  <span className="dgp-reply-bar-sender">{replyingTo.senderName}</span>
                  <span className="dgp-reply-bar-text">{replyingTo.content}</span>
                </div>
                <button onClick={() => setReplyingTo(null)} className="dgp-reply-bar-close">✕</button>
              </div>
            )}

            {/* Rich Input Bar (matching Domain Groups) */}
            <div className="dgp-input-bar">
              <input ref={fileInputRef} type="file" hidden onChange={handleFileSelected} />

              {isRecording ? (
                <div className="dgp-recording-bar">
                  <button onClick={cancelRecording} className="dgp-icon-btn dgp-recording-cancel" title="Cancel">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                  <div className="dgp-recording-indicator">
                    <span className="dgp-recording-dot" />
                    <span className="dgp-recording-time">{formatRecDuration(recordingDuration)}</span>
                    <span className="dgp-recording-label">Recording...</span>
                  </div>
                  <button onClick={stopRecording} className="dgp-recording-send" title="Send voice message">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="22" y1="2" x2="11" y2="13" />
                      <polygon points="22 2 15 22 11 13 2 9 22 2" />
                    </svg>
                  </button>
                </div>
              ) : (
                <>
                  <div className="dgp-attach-wrapper" ref={attachMenuRef}>
                    <button onClick={() => setShowAttachMenu(!showAttachMenu)} className="dgp-icon-btn" title="Attach file">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                    </button>
                    {showAttachMenu && (
                      <div className="dgp-attach-menu">
                        <button onClick={() => openFilePicker(FILE_ACCEPT.image)} className="dgp-attach-option">
                          <span className="dgp-attach-icon" style={{ backgroundColor: 'rgba(16,185,129,0.15)', color: '#10B981' }}>📷</span>
                          <span>Image</span>
                        </button>
                        <button onClick={() => openFilePicker(FILE_ACCEPT.video)} className="dgp-attach-option">
                          <span className="dgp-attach-icon" style={{ backgroundColor: 'rgba(124,58,237,0.15)', color: '#7C3AED' }}>🎥</span>
                          <span>Video</span>
                        </button>
                        <button onClick={() => openFilePicker(FILE_ACCEPT.audio)} className="dgp-attach-option">
                          <span className="dgp-attach-icon" style={{ backgroundColor: 'rgba(245,158,11,0.15)', color: '#F59E0B' }}>🎵</span>
                          <span>Audio</span>
                        </button>
                        <button onClick={() => openFilePicker(FILE_ACCEPT.document)} className="dgp-attach-option">
                          <span className="dgp-attach-icon" style={{ backgroundColor: 'rgba(14,165,233,0.15)', color: '#0EA5E9' }}>📄</span>
                          <span>Document</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <input
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Type a message..."
                    className="dgp-chat-input"
                    disabled={sending}
                  />

                  {messageInput.trim() ? (
                    <Button size="sm" onClick={handleSend} disabled={sending}>Send</Button>
                  ) : (
                    <button onClick={startRecording} className="dgp-voice-btn" title="Record voice message" disabled={sending}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <line x1="12" y1="19" x2="12" y2="23" />
                        <line x1="8" y1="23" x2="16" y2="23" />
                      </svg>
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
      {/* ── Image Lightbox ── */}
      {lightboxUrl && (
        <div className="dgp-lightbox z-[100]" onClick={() => setLightboxUrl(null)}>
          <img src={lightboxUrl} alt="Full size" />
          <button className="dgp-lightbox-close">✕</button>
        </div>
      )}

      {/* ── Live WebRTC DM Audio / Video Call ── */}
      {activeCall && activeThreadId && user?._id && (
        <DMCallModal
          threadId={activeThreadId}
          partnerId={activeThread?.partner?._id}
          partnerName={activeThread?.partner?.name || 'Peer'}
          partnerPrepId={activeThread?.partner?.prepId}
          partnerAvatar={activeThread?.partner?.avatarUrl}
          mode={activeCall.mode}
          isCaller={activeCall.isCaller}
          callId={activeCall.callId}
          currentUserId={user._id}
          onClose={(reason) => {
            setActiveCall(null);
            if (reason) toast('warning', reason);
          }}
        />
      )}
    </div>
  );
}

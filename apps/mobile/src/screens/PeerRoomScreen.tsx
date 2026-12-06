import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import Svg, { Ellipse, Line, Rect, Text as SvgText } from 'react-native-svg';
import * as Y from 'yjs';
import Screen from '@/components/Screen';
import { VideoIcon } from '@/components/Icons';
import api, { getAccessToken, WEB_BASE_URL } from '@/services/api';
import { connectSocket } from '@/services/socket';
import { useAuthStore } from '@/stores/authStore';
import { COLORS } from '@/theme/tokens';

type RoomView = 'create' | 'lobby' | 'active' | 'ended';
type ActivePanel = 'code' | 'whiteboard' | 'chat';

interface Participant {
  displayName: string;
  role: string;
  isGuest: boolean;
}

interface RoomMsg {
  id: string;
  content: string;
  displayName: string;
}

type WhiteboardElement =
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      size: number;
    }
  | {
      kind: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      size: number;
    }
  | {
      kind: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      color: string;
      size: number;
    }
  | {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      color: string;
      size: number;
    };

const WB_COLORS = ['#00D4FF', '#10B981', '#F59E0B', '#EF4444', '#FFFFFF'] as const;

export default function PeerRoomScreen({
  navigation,
  route,
}: {
  navigation: any;
  route?: { params?: { inviteCode?: string } };
}) {
  const user = useAuthStore((s) => s.user);
  const urlCode = route?.params?.inviteCode;

  const [view, setView] = useState<RoomView>('create');
  const [activePanel, setActivePanel] = useState<ActivePanel>('code');
  const [roomId, setRoomId] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [joinInput, setJoinInput] = useState('');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<RoomMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [code, setCode] = useState('// Shared live Yjs editor\nconsole.log("Ready");\n');
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  const [rating, setRating] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Whiteboard state synced with Web Whiteboard (`whiteboard:update`)
  const [wbElements, setWbElements] = useState<WhiteboardElement[]>([]);
  const [wbColor, setWbColor] = useState<string>('#00D4FF');
  const wbLastPointRef = useRef<{ x: number; y: number } | null>(null);
  const wbLayoutRef = useRef({ width: 340, height: 240 });

  // Pure-JS Yjs doc synced with Web Monaco Editor
  const ydocRef = useRef<Y.Doc | null>(null);
  const roomIdRef = useRef('');
  roomIdRef.current = roomId;

  const lookupAndJoin = useCallback(async (rawCode: string, skipJoin = false) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const { data: room } = await api.get<{
        roomId: string;
        inviteCode: string;
        status: 'waiting' | 'active' | 'ended';
        participants: Participant[];
        code?: string;
      }>(`/rooms/${clean}`);

      setRoomId(room.roomId);
      setInviteCode(room.inviteCode);
      setParticipants(room.participants || []);
      if (room.code) setCode(room.code);

      if (skipJoin || room.status === 'active') {
        setView(room.status === 'active' ? 'active' : 'lobby');
        return;
      }

      const { data: joined } = await api.post<{
        status: 'waiting' | 'active';
        participants: Participant[];
      }>(`/rooms/${room.roomId}/join`, {});
      setParticipants(joined.participants || []);
      setView(joined.status === 'active' ? 'active' : 'lobby');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Room not found or full.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (urlCode) {
      lookupAndJoin(urlCode);
    }
  }, [urlCode, lookupAndJoin]);

  // Socket lifecycle + Yjs collaborative editor + Whiteboard stroke sync
  useEffect(() => {
    if ((view !== 'lobby' && view !== 'active') || !roomId) return;
    const socket = connectSocket();
    socket.emit('room:join', { roomId, displayName: user?.name || 'Mobile User' });
    socket.emit('editor:join', { roomId });
    socket.emit('whiteboard:join', { roomId });

    const doc = new Y.Doc();
    const ytext = doc.getText('monaco');
    ydocRef.current = doc;

    const onYUpdate = (update: Uint8Array, origin: any) => {
      if (origin !== 'remote') {
        socket.emit('editor:update', { roomId, update: Array.from(update) });
      }
    };
    doc.on('update', onYUpdate);

    const onEditorUpdate = (data: { update: number[] | Uint8Array }) => {
      try {
        Y.applyUpdate(doc, new Uint8Array(data.update), 'remote');
        const nextStr = ytext.toString();
        if (nextStr) setCode(nextStr);
      } catch {
        // Ignore malformed CRDT update
      }
    };

    const onWhiteboardUpdate = (data: { objects: any }) => {
      const act = data?.objects;
      if (!act) return;
      if (act.action === 'clear') {
        setWbElements([]);
      } else if (act.action === 'draw-segment' && act.start && act.end) {
        setWbElements((prev) => [
          ...prev,
          {
            kind: 'line',
            x1: act.start.x,
            y1: act.start.y,
            x2: act.end.x,
            y2: act.end.y,
            color: act.tool === 'eraser' ? COLORS.bgBase : act.color || '#00D4FF',
            size: Math.max(2, Number(act.size) || 3),
          },
        ]);
      } else if (act.action === 'shape' && act.start && act.end) {
        if (act.tool === 'line' || act.tool === 'arrow') {
          setWbElements((prev) => [
            ...prev,
            {
              kind: 'line',
              x1: act.start.x,
              y1: act.start.y,
              x2: act.end.x,
              y2: act.end.y,
              color: act.color || '#00D4FF',
              size: Math.max(2, Number(act.size) || 2),
            },
          ]);
        } else if (act.tool === 'rectangle') {
          setWbElements((prev) => [
            ...prev,
            {
              kind: 'rect',
              x: Math.min(act.start.x, act.end.x),
              y: Math.min(act.start.y, act.end.y),
              w: Math.abs(act.end.x - act.start.x),
              h: Math.abs(act.end.y - act.start.y),
              color: act.color || '#00D4FF',
              size: Math.max(2, Number(act.size) || 2),
            },
          ]);
        } else if (act.tool === 'circle') {
          setWbElements((prev) => [
            ...prev,
            {
              kind: 'ellipse',
              cx: (act.start.x + act.end.x) / 2,
              cy: (act.start.y + act.end.y) / 2,
              rx: Math.abs(act.end.x - act.start.x) / 2,
              ry: Math.abs(act.end.y - act.start.y) / 2,
              color: act.color || '#00D4FF',
              size: Math.max(2, Number(act.size) || 2),
            },
          ]);
        }
      } else if (act.action === 'text' && act.point && act.text) {
        setWbElements((prev) => [
          ...prev,
          {
            kind: 'text',
            x: act.point.x,
            y: act.point.y,
            text: String(act.text),
            color: act.color || '#FFFFFF',
            size: Math.max(12, (Number(act.size) || 3) * 4),
          },
        ]);
      }
    };

    const onPartnerJoined = (data: { status?: RoomView; participants?: Participant[] }) => {
      if (Array.isArray(data?.participants)) setParticipants(data.participants);
      if (data?.status === 'active') setView('active');
    };

    const onUserJoined = (data: { displayName: string }) => {
      setMessages((prev) => [
        ...prev,
        { id: `sys-${Date.now()}`, displayName: 'System', content: `${data.displayName} joined` },
      ]);
      if (view === 'lobby' && inviteCode) {
        lookupAndJoin(inviteCode, true);
      }
    };

    const onMessage = (msg: RoomMsg) => {
      setMessages((prev) => [...prev, msg]);
    };

    const onEnded = () => setView('ended');

    socket.on('editor:update', onEditorUpdate);
    socket.on('whiteboard:update', onWhiteboardUpdate);
    socket.on('room:partner-joined', onPartnerJoined);
    socket.on('room:user-joined', onUserJoined);
    socket.on('room:message', onMessage);
    socket.on('room:ended', onEnded);

    return () => {
      doc.off('update', onYUpdate);
      doc.destroy();
      ydocRef.current = null;
      socket.emit('room:leave', { roomId });
      socket.off('editor:update', onEditorUpdate);
      socket.off('whiteboard:update', onWhiteboardUpdate);
      socket.off('room:partner-joined', onPartnerJoined);
      socket.off('room:user-joined', onUserJoined);
      socket.off('room:message', onMessage);
      socket.off('room:ended', onEnded);
    };
  }, [view, roomId, inviteCode, user?.name, lookupAndJoin]);

  const toCanvasCoords = (lx: number, ly: number) => {
    const { width, height } = wbLayoutRef.current;
    return {
      x: Math.round((lx / Math.max(1, width)) * 800),
      y: Math.round((ly / Math.max(1, height)) * 520),
    };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          wbLastPointRef.current = toCanvasCoords(
            evt.nativeEvent.locationX,
            evt.nativeEvent.locationY,
          );
        },
        onPanResponderMove: (evt) => {
          const next = toCanvasCoords(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
          const prev = wbLastPointRef.current;
          if (!prev || !roomIdRef.current) return;
          setWbElements((list) => [
            ...list,
            {
              kind: 'line',
              x1: prev.x,
              y1: prev.y,
              x2: next.x,
              y2: next.y,
              color: wbColor,
              size: 3,
            },
          ]);
          connectSocket().emit('whiteboard:update', {
            roomId: roomIdRef.current,
            objects: {
              action: 'draw-segment',
              start: prev,
              end: next,
              color: wbColor,
              size: 3,
              tool: 'draw',
            },
          });
          wbLastPointRef.current = next;
        },
        onPanResponderRelease: () => {
          wbLastPointRef.current = null;
        },
      }),
    [wbColor],
  );

  const handleCodeChange = (nextText: string) => {
    const doc = ydocRef.current;
    setCode(nextText);
    if (!doc) return;
    const ytext = doc.getText('monaco');
    const prevText = ytext.toString();
    doc.transact(() => {
      let start = 0;
      while (
        start < prevText.length &&
        start < nextText.length &&
        prevText[start] === nextText[start]
      ) {
        start++;
      }
      let endPrev = prevText.length;
      let endNext = nextText.length;
      while (
        endPrev > start &&
        endNext > start &&
        prevText[endPrev - 1] === nextText[endNext - 1]
      ) {
        endPrev--;
        endNext--;
      }
      if (endPrev > start) ytext.delete(start, endPrev - start);
      if (endNext > start) ytext.insert(start, nextText.slice(start, endNext));
    }, 'local');
  };

  const handleClearWhiteboard = () => {
    setWbElements([]);
    if (roomId) {
      connectSocket().emit('whiteboard:update', {
        roomId,
        objects: { action: 'clear' },
      });
    }
  };

  const handleOpenVideoCall = async () => {
    if (!inviteCode) return;
    const token = getAccessToken() || '';
    const url = `${WEB_BASE_URL}/peer-room-call/${inviteCode}${token ? `#token=${encodeURIComponent(token)}` : ''}`;
    await WebBrowser.openBrowserAsync(url).catch(() => {});
  };

  const handleCreate = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post<{ roomId: string; inviteCode: string }>('/rooms', {});
      setRoomId(data.roomId);
      setInviteCode(data.inviteCode);
      setParticipants([{ displayName: user?.name || 'You', role: 'interviewer', isGuest: false }]);
      setView('lobby');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to create room.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendChat = () => {
    if (!roomId || !chatInput.trim()) return;
    const content = chatInput.trim();
    setChatInput('');
    const socket = connectSocket();
    socket.emit('room:message', { roomId, content, displayName: user?.name || 'You' });
  };

  const handleSwitchRole = async () => {
    if (!roomId) return;
    try {
      const { data } = await api.patch<{ participants: Participant[] }>(`/rooms/${roomId}/role`);
      setParticipants(data.participants || []);
    } catch {
      // Ignore errors
    }
  };

  const handleRunCode = async () => {
    if (!code.trim() || running) return;
    setRunning(true);
    try {
      const { data } = await api.post<{ status: string; stdout?: string; stderr?: string }>(
        '/code/submit',
        { code, language: 'javascript' },
      );
      setOutput(data.stdout || data.stderr || data.status);
    } catch {
      setOutput('Code execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleEnd = async () => {
    if (!roomId) return;
    try {
      await api.patch(`/rooms/${roomId}/end`);
    } finally {
      setView('ended');
    }
  };

  const myRole =
    participants.find((p) => p.displayName === user?.name)?.role || 'interviewer';

  return (
    <Screen edges={['bottom']} keyboardAvoiding>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={activePanel !== 'whiteboard' || view !== 'active'}
      >
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {view === 'create' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.title}>Create Peer Room</Text>
              <Text style={styles.subtitle}>
                Start a live room with Yjs code sync, whiteboard, chat & video call.
              </Text>
              <Pressable onPress={handleCreate} disabled={loading} style={styles.primaryBtn}>
                {loading ? (
                  <ActivityIndicator color={COLORS.bgBase} />
                ) : (
                  <Text style={styles.primaryBtnText}>Create Room</Text>
                )}
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.title}>Join With Code</Text>
              <TextInput
                value={joinInput}
                onChangeText={(t) => setJoinInput(t.toUpperCase())}
                placeholder="AB3K9X"
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="characters"
                maxLength={6}
                style={styles.codeField}
              />
              <Pressable
                onPress={() => lookupAndJoin(joinInput)}
                disabled={joinInput.length < 6 || loading}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Join Room</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {view === 'lobby' ? (
          <View style={styles.card}>
            <Text style={styles.title}>Waiting for Partner</Text>
            <Text style={styles.subtitle}>Share this invite code with your peer:</Text>
            <Text style={styles.inviteBig}>{inviteCode}</Text>
            <Pressable
              onPress={() =>
                Share.share({
                  message: `Join my PrepSync Peer Interview Room! Invite code: ${inviteCode}`,
                })
              }
              style={styles.smallBtn}
            >
              <Text style={[styles.smallBtnText, { textAlign: 'center' }]}>
                Share Invite Code
              </Text>
            </Pressable>
            {participants.map((p, idx) => (
              <Text key={idx} style={styles.participantRow}>
                • {p.displayName} ({p.role})
              </Text>
            ))}
          </View>
        ) : null}

        {view === 'active' ? (
          <View style={styles.card}>
            <View style={styles.topActions}>
              <Text style={styles.badge}>
                {inviteCode} · {myRole}
              </Text>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <Pressable onPress={handleOpenVideoCall} style={styles.smallBtn}>
                  <VideoIcon color={COLORS.accent} size={15} />
                </Pressable>
                <Pressable onPress={handleSwitchRole} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>Switch Role</Text>
                </Pressable>
                <Pressable onPress={handleEnd} style={styles.dangerSmallBtn}>
                  <Text style={styles.dangerSmallText}>End</Text>
                </Pressable>
              </View>
            </View>

            {/* Panel Switcher: Live Yjs Code / Synced Whiteboard / Room Chat */}
            <View style={styles.panelTabs}>
              {(
                [
                  ['code', '💻 Live Code'],
                  ['whiteboard', '🎨 Whiteboard'],
                  ['chat', `💬 Chat (${messages.length})`],
                ] as const
              ).map(([key, label]) => (
                <Pressable
                  key={key}
                  onPress={() => setActivePanel(key)}
                  style={[styles.panelTab, activePanel === key && styles.panelTabActive]}
                >
                  <Text style={[styles.panelTabText, activePanel === key && styles.panelTabTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {activePanel === 'code' ? (
              <>
                <Text style={styles.sectionLabel}>Yjs Real-Time Shared Code (JS)</Text>
                <TextInput
                  value={code}
                  onChangeText={handleCodeChange}
                  multiline
                  autoCapitalize="none"
                  style={styles.editorInput}
                />
                <Pressable onPress={handleRunCode} disabled={running} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>{running ? 'Running...' : '▶ Run Code'}</Text>
                </Pressable>
                {output ? (
                  <View style={styles.outputBox}>
                    <Text style={styles.outputText}>{output}</Text>
                  </View>
                ) : null}
              </>
            ) : null}

            {activePanel === 'whiteboard' ? (
              <View>
                <View style={styles.wbToolbar}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {WB_COLORS.map((c) => (
                      <Pressable
                        key={c}
                        onPress={() => setWbColor(c)}
                        style={[
                          styles.colorDot,
                          { backgroundColor: c },
                          wbColor === c && styles.colorDotActive,
                        ]}
                      />
                    ))}
                  </View>
                  <Pressable onPress={handleClearWhiteboard} style={styles.dangerSmallBtn}>
                    <Text style={styles.dangerSmallText}>Clear</Text>
                  </Pressable>
                </View>

                <View
                  style={styles.wbCanvas}
                  onLayout={(e) => {
                    wbLayoutRef.current = {
                      width: e.nativeEvent.layout.width,
                      height: e.nativeEvent.layout.height,
                    };
                  }}
                  {...panResponder.panHandlers}
                >
                  <Svg width="100%" height="100%" viewBox="0 0 800 520">
                    {wbElements.map((el, idx) => {
                      if (el.kind === 'line') {
                        return (
                          <Line
                            key={idx}
                            x1={el.x1}
                            y1={el.y1}
                            x2={el.x2}
                            y2={el.y2}
                            stroke={el.color}
                            strokeWidth={el.size}
                            strokeLinecap="round"
                          />
                        );
                      }
                      if (el.kind === 'rect') {
                        return (
                          <Rect
                            key={idx}
                            x={el.x}
                            y={el.y}
                            width={el.w}
                            height={el.h}
                            stroke={el.color}
                            strokeWidth={el.size}
                            fill="none"
                          />
                        );
                      }
                      if (el.kind === 'ellipse') {
                        return (
                          <Ellipse
                            key={idx}
                            cx={el.cx}
                            cy={el.cy}
                            rx={el.rx}
                            ry={el.ry}
                            stroke={el.color}
                            strokeWidth={el.size}
                            fill="none"
                          />
                        );
                      }
                      return (
                        <SvgText key={idx} x={el.x} y={el.y} fill={el.color} fontSize={el.size}>
                          {el.text}
                        </SvgText>
                      );
                    })}
                  </Svg>
                </View>
                <Text style={styles.wbHint}>Draw directly with your finger — syncs live with Web.</Text>
              </View>
            ) : null}

            {activePanel === 'chat' ? (
              <View>
                {messages.map((m) => (
                  <Text key={m.id} style={styles.chatLine}>
                    <Text style={{ color: COLORS.accent }}>{m.displayName}: </Text>
                    {m.content}
                  </Text>
                ))}
                <View style={styles.chatInputRow}>
                  <TextInput
                    value={chatInput}
                    onChangeText={setChatInput}
                    placeholder="Message partner..."
                    placeholderTextColor={COLORS.textMuted}
                    style={styles.chatInput}
                  />
                  <Pressable onPress={handleSendChat} style={styles.sendBtn}>
                    <Text style={styles.primaryBtnText}>Send</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {view === 'ended' ? (
          <View style={styles.card}>
            <Text style={styles.title}>Session Ended</Text>
            <Text style={styles.subtitle}>Rate your peer practice session:</Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable
                  key={star}
                  onPress={() => setRating(star)}
                  style={[styles.starBtn, star <= rating && styles.starBtnActive]}
                >
                  <Text style={{ fontSize: 18 }}>⭐</Text>
                </Pressable>
              ))}
            </View>
            {rating > 0 ? (
              <Text style={[styles.subtitle, { color: COLORS.accent, marginTop: 8 }]}>
                Thanks for rating ({rating}/5)!
              </Text>
            ) : null}
            <Pressable onPress={() => navigation.goBack()} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Done</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 18, paddingBottom: 36 },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 6 },
  subtitle: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 12 },
  codeField: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    padding: 12,
    textAlign: 'center',
    fontSize: 20,
    fontFamily: 'monospace',
    letterSpacing: 4,
  },
  inviteBig: {
    color: COLORS.accent,
    fontSize: 32,
    fontFamily: 'monospace',
    fontWeight: '800',
    letterSpacing: 6,
    textAlign: 'center',
    marginVertical: 14,
  },
  participantRow: { color: COLORS.textPrimary, fontSize: 14, marginTop: 4 },
  topActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  badge: { color: COLORS.accent, fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  smallBtn: {
    backgroundColor: COLORS.accentDim,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  dangerSmallBtn: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  dangerSmallText: { color: COLORS.danger, fontSize: 12, fontWeight: '600' },
  panelTabs: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  panelTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
  },
  panelTabActive: {
    backgroundColor: COLORS.accentDim,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
  },
  panelTabText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  panelTabTextActive: { color: COLORS.accent, fontWeight: '700' },
  sectionLabel: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 6 },
  editorInput: {
    backgroundColor: COLORS.bgBase,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.textPrimary,
    padding: 12,
    minHeight: 190,
    textAlignVertical: 'top',
    fontFamily: 'monospace',
    fontSize: 13,
  },
  outputBox: {
    backgroundColor: COLORS.bgBase,
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  outputText: { color: COLORS.textPrimary, fontFamily: 'monospace', fontSize: 12 },
  wbToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  colorDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: 'transparent' },
  colorDotActive: { borderColor: '#FFFFFF', transform: [{ scale: 1.15 }] },
  wbCanvas: {
    width: '100%',
    height: 250,
    backgroundColor: '#0A0B0F',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    overflow: 'hidden',
  },
  wbHint: { color: COLORS.textMuted, fontSize: 11, marginTop: 6, textAlign: 'center' },
  chatLine: { color: COLORS.textPrimary, fontSize: 13, marginBottom: 6 },
  chatInputRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  chatInput: {
    flex: 1,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 10,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  sendBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  starsRow: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginVertical: 10 },
  starBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starBtnActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentDim },
  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryBtnText: { color: COLORS.bgBase, fontWeight: '700', fontSize: 14 },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: COLORS.danger, fontSize: 13 },
});

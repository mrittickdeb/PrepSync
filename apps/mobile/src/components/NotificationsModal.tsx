import { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import api from '@/services/api';
import { COLORS } from '@/theme/tokens';

export interface NotificationItem {
  _id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export default function NotificationsModal({
  visible,
  onClose,
  onUnreadChange,
}: {
  visible: boolean;
  onClose: () => void;
  onUnreadChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<{ notifications?: NotificationItem[]; unreadCount?: number } | NotificationItem[]>(
        '/notifications',
      );
      const list = Array.isArray(data) ? data : data.notifications || [];
      setItems(list);
      onUnreadChange?.(list.filter((n) => !n.read).length);
    } catch {
      // Ignore errors
    }
  }, [onUnreadChange]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const markRead = async (id: string) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      setItems((prev) => {
        const next = prev.map((n) => (n._id === id ? { ...n, read: true } : n));
        onUnreadChange?.(next.filter((n) => !n.read).length);
        return next;
      });
    } catch {
      // Ignore errors
    }
  };

  const markAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      onUnreadChange?.(0);
    } catch {
      // Ignore errors
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.title}>Notifications</Text>
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <Pressable onPress={markAllRead} hitSlop={8}>
              <Text style={styles.link}>Mark all read</Text>
            </Pressable>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={styles.closeText}>Done</Text>
            </Pressable>
          </View>
        </View>

        <FlatList
          data={items}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listPad}
          ListEmptyComponent={<Text style={styles.empty}>No notifications yet.</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => markRead(item._id)}
              style={[styles.card, !item.read && styles.unreadCard]}
            >
              <View style={styles.rowTop}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                {!item.read ? <View style={styles.dot} /> : null}
              </View>
              <Text style={styles.itemBody}>{item.body}</Text>
              <Text style={styles.itemDate}>
                {new Date(item.createdAt).toLocaleString()}
              </Text>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bgBase },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  title: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '700' },
  link: { color: COLORS.accent, fontSize: 13, fontWeight: '600' },
  closeText: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700' },
  listPad: { padding: 16, gap: 10 },
  empty: { color: COLORS.textMuted, textAlign: 'center', marginTop: 48, fontSize: 14 },
  card: {
    backgroundColor: COLORS.bgSurface,
    borderColor: COLORS.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  unreadCard: { borderColor: COLORS.borderAccent, backgroundColor: COLORS.bgElevated },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemTitle: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700', flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent, marginLeft: 8 },
  itemBody: { color: COLORS.textSecondary, fontSize: 13, marginTop: 4, lineHeight: 18 },
  itemDate: { color: COLORS.textMuted, fontSize: 11, marginTop: 6 },
});

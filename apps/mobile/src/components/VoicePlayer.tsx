import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { PauseIcon, PlayIcon } from '@/components/Icons';
import { COLORS } from '@/theme/tokens';

function formatSec(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function VoicePlayer({
  url,
  durationSec,
}: {
  url: string;
  durationSec?: number;
}) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);

  const total = status.duration > 0 ? status.duration : durationSec || 0;
  const progress = total > 0 ? Math.min(1, status.currentTime / total) : 0;

  const togglePlay = () => {
    if (status.playing) {
      player.pause();
    } else {
      if (status.duration > 0 && status.currentTime >= status.duration - 0.1) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  return (
    <View style={styles.wrap}>
      <Pressable onPress={togglePlay} hitSlop={8} style={styles.playBtn}>
        {status.playing ? (
          <PauseIcon color={COLORS.bgBase} size={14} />
        ) : (
          <PlayIcon color={COLORS.bgBase} size={14} />
        )}
      </Pressable>
      <View style={styles.trackWrap}>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
        <Text style={styles.timeText}>
          {status.playing ? formatSec(status.currentTime) : formatSec(total)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 185,
    paddingVertical: 4,
  },
  playBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackWrap: { flex: 1, gap: 4 },
  track: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: COLORS.accent, borderRadius: 3 },
  timeText: { color: COLORS.textSecondary, fontSize: 11, fontVariant: ['tabular-nums'] },
});

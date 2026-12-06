import { useState } from 'react';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';

/** Reusable microphone recorder hook with permissions, haptic feedback, and elapsed duration. */
export function useVoiceRecorder() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [busy, setBusy] = useState(false);

  const startRecording = async (): Promise<boolean> => {
    if (busy || state.isRecording) return false;
    setBusy(true);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) return false;

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await recorder.prepareToRecordAsync();
      recorder.record();
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  };

  const stopRecording = async (): Promise<{ uri: string; durationSec: number } | null> => {
    if (!state.isRecording) return null;
    try {
      const durationSec = Math.max(1, Math.round((state.durationMillis || 0) / 1000));
      await recorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const uri = recorder.uri;
      return uri ? { uri, durationSec } : null;
    } catch {
      return null;
    }
  };

  const cancelRecording = async (): Promise<void> => {
    if (!state.isRecording) return;
    try {
      await recorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
    } catch {
      // Ignore cleanup errors
    }
  };

  return {
    isRecording: state.isRecording,
    elapsedSec: Math.round((state.durationMillis || 0) / 1000),
    startRecording,
    stopRecording,
    cancelRecording,
  };
}

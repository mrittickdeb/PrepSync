import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';

export interface PickedMedia {
  uri: string;
  filename: string;
  mimeType: string;
  kind: 'image' | 'video' | 'audio' | 'document' | 'pdf';
  durationSec?: number;
}

/** Requests gallery permissions and lets the user select an image. */
export async function pickImageFromLibrary(options?: {
  allowsEditing?: boolean;
  aspect?: [number, number];
}): Promise<PickedMedia | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: options?.allowsEditing ?? false,
    aspect: options?.aspect,
    quality: 0.85,
  });

  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  return {
    uri: asset.uri,
    filename: asset.fileName || `photo_${Date.now()}.jpg`,
    mimeType: asset.mimeType || 'image/jpeg',
    kind: 'image',
  };
}

/** Requests camera permissions and captures a fresh photo. */
export async function capturePhotoFromCamera(options?: {
  allowsEditing?: boolean;
  aspect?: [number, number];
}): Promise<PickedMedia | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;

  const res = await ImagePicker.launchCameraAsync({
    allowsEditing: options?.allowsEditing ?? false,
    aspect: options?.aspect,
    quality: 0.85,
  });

  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  return {
    uri: asset.uri,
    filename: asset.fileName || `camera_${Date.now()}.jpg`,
    mimeType: asset.mimeType || 'image/jpeg',
    kind: 'image',
  };
}

/** Requests gallery permissions and lets the user pick a video file. */
export async function pickVideoFromLibrary(): Promise<PickedMedia | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsEditing: true,
    quality: 0.8,
  });

  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  return {
    uri: asset.uri,
    filename: asset.fileName || `video_${Date.now()}.mp4`,
    mimeType: asset.mimeType || 'video/mp4',
    kind: 'video',
    durationSec: asset.duration ? Math.round(asset.duration / 1000) : undefined,
  };
}

/** Requests camera permissions and records a video clip. */
export async function recordVideoFromCamera(): Promise<PickedMedia | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;

  const res = await ImagePicker.launchCameraAsync({
    mediaTypes: ['videos'],
    allowsEditing: true,
    videoMaxDuration: 300,
    quality: 0.8,
  });

  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  return {
    uri: asset.uri,
    filename: asset.fileName || `recording_${Date.now()}.mp4`,
    mimeType: asset.mimeType || 'video/mp4',
    kind: 'video',
    durationSec: asset.duration ? Math.round(asset.duration / 1000) : undefined,
  };
}

/** Opens the native file picker for PDF attachments. */
export async function pickPdfDocument(): Promise<PickedMedia | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
  });

  if (res.canceled || !res.assets?.[0]) return null;
  const doc = res.assets[0];
  return {
    uri: doc.uri,
    filename: doc.name || `document_${Date.now()}.pdf`,
    mimeType: doc.mimeType || 'application/pdf',
    kind: 'pdf',
  };
}

/** Opens the native file picker for audio files (MP3, WAV, M4A, OGG, etc.). */
export async function pickAudioDocument(): Promise<PickedMedia | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: 'audio/*',
    copyToCacheDirectory: true,
  });

  if (res.canceled || !res.assets?.[0]) return null;
  const doc = res.assets[0];
  return {
    uri: doc.uri,
    filename: doc.name || `audio_${Date.now()}.mp3`,
    mimeType: doc.mimeType || 'audio/mpeg',
    kind: 'audio',
  };
}

/** Opens the native file picker for any document or archive (PDF, DOC, TXT, ZIP, etc.). */
export async function pickAnyDocument(): Promise<PickedMedia | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: '*/*',
    copyToCacheDirectory: true,
  });

  if (res.canceled || !res.assets?.[0]) return null;
  const doc = res.assets[0];
  const lower = (doc.name || '').toLowerCase();
  const mime = doc.mimeType || 'application/octet-stream';
  const kind: PickedMedia['kind'] = mime.startsWith('image/')
    ? 'image'
    : mime.startsWith('video/')
      ? 'video'
      : mime.startsWith('audio/')
        ? 'audio'
        : lower.endsWith('.pdf') || mime === 'application/pdf'
          ? 'pdf'
          : 'document';
  return {
    uri: doc.uri,
    filename: doc.name || `file_${Date.now()}`,
    mimeType: mime,
    kind,
  };
}

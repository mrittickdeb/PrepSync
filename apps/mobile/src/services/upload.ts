import api from '@/services/api';

interface UploadSignature {
  signature: string;
  timestamp: number;
  cloudName: string;
  apiKey: string;
  folder: string;
  resourceType: string;
}

export interface MobileUploadResult {
  url: string;
  bytes: number;
  format: string;
  duration?: number;
  originalFilename: string;
}

/** Normalizes Cloudinary & avatar URLs so HEIC/raw/http images decode reliably on Android, iOS, and Web. */
export function toSafeImageUrl(url?: string | null): string {
  if (!url) return '';
  let normalized = url.trim();
  if (normalized.startsWith('http://res.cloudinary.com/')) {
    normalized = normalized.replace('http://', 'https://');
  }
  if (
    normalized.includes('res.cloudinary.com') &&
    normalized.includes('/image/upload/') &&
    !normalized.includes('/image/upload/f_')
  ) {
    normalized = normalized.replace('/image/upload/', '/image/upload/f_auto,q_auto/');
  }
  return normalized;
}

/** Uploads a local mobile file URI directly to Cloudinary using a signed backend signature. */
export async function uploadMobileMedia(params: {
  uri: string;
  mimeType: string;
  filename: string;
  folder?: string;
  resourceType?: 'image' | 'video' | 'raw' | 'auto';
}): Promise<MobileUploadResult> {
  const {
    uri,
    mimeType,
    filename,
    folder = 'prepsync/mobile',
    resourceType = 'auto',
  } = params;

  const safeMimeType =
    mimeType && mimeType.includes('/')
      ? mimeType
      : resourceType === 'image'
        ? 'image/jpeg'
        : resourceType === 'video'
          ? 'video/mp4'
          : 'application/octet-stream';

  const { data: sig } = await api.post<UploadSignature>('/upload/signature', {
    folder,
    resourceType,
  });

  const form = new FormData();
  form.append('file', {
    uri,
    type: safeMimeType,
    name: filename,
  } as any);
  form.append('api_key', sig.apiKey);
  form.append('timestamp', String(sig.timestamp));
  form.append('signature', sig.signature);
  form.append('folder', sig.folder);

  const uploadUrl = `https://api.cloudinary.com/v1_1/${sig.cloudName}/${sig.resourceType}/upload`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Upload failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    secure_url: string;
    bytes: number;
    format: string;
    duration?: number;
    original_filename?: string;
  };

  return {
    url: resourceType === 'image' ? toSafeImageUrl(data.secure_url) : data.secure_url,
    bytes: data.bytes || 0,
    format: data.format || '',
    duration: data.duration,
    originalFilename: data.original_filename || filename,
  };
}

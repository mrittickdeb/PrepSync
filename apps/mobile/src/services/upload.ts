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

  const { data: sig } = await api.post<UploadSignature>('/upload/signature', {
    folder,
    resourceType,
  });

  const form = new FormData();
  form.append('file', {
    uri,
    type: mimeType,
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
    url: data.secure_url,
    bytes: data.bytes || 0,
    format: data.format || '',
    duration: data.duration,
    originalFilename: data.original_filename || filename,
  };
}

import api from './api';

export interface DMPartner {
  _id: string;
  name: string;
  prepId?: string;
  avatarUrl?: string;
}

export interface PeerSearchResult {
  _id: string;
  name: string;
  prepId?: string;
  avatarUrl?: string;
  bio?: string;
  goal?: string;
  targetDomains?: string[];
  streak?: number;
  readinessIndex?: { overall: number };
  isFollowing?: boolean;
}

export interface DMThreadData {
  threadId: string;
  partner: DMPartner | null;
  lastMessageAt: string;
  lastMessagePreview: string;
}

export interface DMAttachmentData {
  url: string;
  filename: string;
  filesize: number;
  type: 'image' | 'video' | 'audio' | 'document' | 'pdf' | 'voice';
  mimeType?: string;
  duration?: number;
}

export interface DMMessageData {
  _id: string;
  threadId: string;
  senderId: { _id: string; name: string; prepId?: string; avatarUrl?: string };
  content?: string;
  type: 'text' | 'file' | 'voice' | 'system';
  attachments?: DMAttachmentData[];
  readBy?: string[];
  replyTo?: {
    messageId: string;
    senderName: string;
    content: string;
  };
  createdAt: string;
}

export async function listDMThreads(): Promise<{ threads: DMThreadData[] }> {
  const { data } = await api.get('/dms');
  return data;
}

export async function searchPeers(query = ''): Promise<PeerSearchResult[]> {
  const { data } = await api.get<{ users: PeerSearchResult[] }>('/users/search', {
    params: query.trim() ? { q: query.trim(), limit: 25 } : { limit: 20 },
  });
  return data.users || [];
}

export async function createDMThread(
  target: string | { recipientId?: string; recipientPrepId?: string },
): Promise<{ threadId: string; existing: boolean; partner?: DMPartner }> {
  const payload =
    typeof target === 'string'
      ? target.includes('#')
        ? { recipientPrepId: target }
        : { recipientId: target }
      : target;
  const { data } = await api.post('/dms', payload);
  return data;
}

export async function getDMMessages(
  threadId: string,
  page = 1,
): Promise<{ messages: DMMessageData[]; pagination: { total: number } }> {
  const { data } = await api.get(`/dms/${threadId}/messages`, { params: { page } });
  return data;
}

export async function sendDMMessage(
  threadId: string,
  content: string,
  attachments?: DMAttachmentData[],
  replyTo?: { messageId: string; senderName: string; content: string },
  messageType?: 'text' | 'file' | 'voice',
): Promise<DMMessageData> {
  const { data } = await api.post(`/dms/${threadId}/messages`, {
    content,
    type: messageType || (attachments?.length ? 'file' : 'text'),
    attachments,
    replyTo,
  });
  return data;
}

export async function sendDMVoiceMessage(
  threadId: string,
  attachment: DMAttachmentData,
): Promise<DMMessageData> {
  return sendDMMessage(threadId, '', [attachment], undefined, 'voice');
}

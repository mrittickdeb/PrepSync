import api from './api';
import { Author } from './social.service';

export interface StreamInfo {
  _id: string;
  title: string;
  description: string;
  host: Author;
  roomName: string;
  status: 'live' | 'ended';
  viewers: number;
  peakViewers?: number;
  category: string;
  tags?: string[];
  pinnedMessage?: string;
  endedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export const STREAM_CATEGORIES = [
  'All',
  'DSA',
  'System Design',
  'Backend',
  'Frontend',
  'Mock Interviews',
  'Pair Coding',
  'General',
] as const;

export const streamService = {
  goLive: async (
    title: string,
    description: string,
    category: string,
    tags: string[] = [],
  ): Promise<StreamInfo> => {
    const { data } = await api.post('/streams', { title, description, category, tags });
    return data;
  },

  listActiveStreams: async (
    search?: string,
    category?: string,
    status: 'live' | 'ended' = 'live',
  ): Promise<StreamInfo[]> => {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (category && category !== 'All') params.append('category', category);
    params.append('status', status);
    const { data } = await api.get(`/streams?${params.toString()}`);
    return data;
  },

  getStream: async (streamId: string): Promise<StreamInfo> => {
    const { data } = await api.get(`/streams/${streamId}`);
    return data;
  },

  syncViewers: async (
    streamId: string,
    viewers: number,
  ): Promise<{ viewers: number; peakViewers: number }> => {
    const { data } = await api.post(`/streams/${streamId}/viewers`, { viewers });
    return data;
  },

  pinMessage: async (streamId: string, message: string): Promise<{ pinnedMessage: string }> => {
    const { data } = await api.post(`/streams/${streamId}/pin`, { message });
    return data;
  },

  endStream: async (streamId: string): Promise<{ message: string; stream: StreamInfo }> => {
    const { data } = await api.post(`/streams/${streamId}/end`);
    return data;
  },
};

import api from './api';
import { Attachment, Author, CodeSnippet, PostInfo } from './social.service';

export interface CommunityInfo {
  _id: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  rules: string[];
  accentColor: string;
  postsCount: number;
  lastActivityAt: string;
  creator: Author;
  members: string[] | Author[];
  createdAt: string;
  updatedAt: string;
}

export const COMMUNITY_CATEGORIES = [
  'All',
  'DSA',
  'System Design',
  'Backend',
  'Frontend',
  'Placement Prep',
  'Open Source',
  'AI / ML',
  'General',
] as const;

export const COMMUNITY_ACCENT_COLORS = [
  '#00D4FF',
  '#7C3AED',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#0EA5E9',
] as const;

export const communityService = {
  listCommunities: async (params?: {
    search?: string;
    category?: string;
    filter?: 'all' | 'joined';
    sort?: 'active' | 'members' | 'newest';
  }): Promise<CommunityInfo[]> => {
    const searchParams = new URLSearchParams();
    if (params?.search) searchParams.append('search', params.search);
    if (params?.category && params.category !== 'All') searchParams.append('category', params.category);
    if (params?.filter) searchParams.append('filter', params.filter);
    if (params?.sort) searchParams.append('sort', params.sort);
    const { data } = await api.get(`/communities?${searchParams.toString()}`);
    return data;
  },

  createCommunity: async (payload: {
    name: string;
    description: string;
    category?: string;
    tags?: string[];
    rules?: string[];
    accentColor?: string;
  }): Promise<CommunityInfo> => {
    const { data } = await api.post('/communities', payload);
    return data;
  },

  updateCommunity: async (
    communityId: string,
    payload: {
      description?: string;
      category?: string;
      tags?: string[];
      rules?: string[];
      accentColor?: string;
    },
  ): Promise<CommunityInfo> => {
    const { data } = await api.patch(`/communities/${communityId}`, payload);
    return data;
  },

  getCommunityDetails: async (communityId: string): Promise<CommunityInfo> => {
    const { data } = await api.get(`/communities/${communityId}`);
    return data;
  },

  toggleJoin: async (
    communityId: string,
  ): Promise<{ isJoined: boolean; members: Author[] | string[]; membersCount: number }> => {
    const { data } = await api.post(`/communities/${communityId}/join`);
    return data;
  },

  getCommunityPosts: async (
    communityId: string,
    params?: { sort?: 'latest' | 'top'; tab?: 'all' | 'media'; q?: string },
  ): Promise<PostInfo[]> => {
    const searchParams = new URLSearchParams();
    if (params?.sort) searchParams.append('sort', params.sort);
    if (params?.tab) searchParams.append('tab', params.tab);
    if (params?.q?.trim()) searchParams.append('q', params.q.trim());
    const { data } = await api.get(`/communities/${communityId}/posts?${searchParams.toString()}`);
    return data;
  },

  createCommunityPost: async (
    communityId: string,
    content: string,
    attachments: Attachment[] = [],
    poll?: { options: string[]; expiresAt?: string },
    extra?: {
      codeSnippet?: CodeSnippet;
      category?: string;
      quotedPostId?: string;
    },
  ): Promise<PostInfo> => {
    const { data } = await api.post(`/communities/${communityId}/posts`, {
      content,
      attachments,
      poll,
      codeSnippet: extra?.codeSnippet,
      category: extra?.category,
      quotedPostId: extra?.quotedPostId,
    });
    return data;
  },
};

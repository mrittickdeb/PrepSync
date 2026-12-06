import api from './api';

export interface Author {
  _id: string;
  name: string;
  prepId?: string;
  avatarUrl?: string;
  goal?: string;
  targetDomains?: string[];
  streak?: number;
  readinessIndex?: {
    overall: number;
    dsa?: number;
    systemDesign?: number;
    backend?: number;
    conceptual?: number;
    behavioural?: number;
  };
  followers?: string[];
  following?: string[];
}

export interface Attachment {
  type: 'image' | 'video';
  url: string;
}

export interface CodeSnippet {
  language: string;
  code: string;
  title?: string;
}

export interface PollOption {
  text: string;
  votes: string[];
}

export interface PostInfo {
  _id: string;
  author: Author;
  content: string;
  attachments: Attachment[];
  likes: string[];
  reposts: string[];
  bookmarks: string[];
  commentsCount: number;
  hashtags: string[];
  category?: string;
  postType: 'text' | 'media' | 'poll' | 'code';
  codeSnippet?: CodeSnippet;
  quotedPost?: PostInfo;
  isPinned: boolean;
  isEdited?: boolean;
  impressions: number;
  poll?: {
    options: PollOption[];
    expiresAt?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CommentInfo {
  _id: string;
  post: string;
  parentComment?: string;
  author: Author;
  content: string;
  likes: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SuggestionInfo {
  _id: string;
  name: string;
  prepId?: string;
  avatarUrl?: string;
  goal?: string;
  targetDomains?: string[];
  streak?: number;
  readinessIndex?: {
    overall: number;
  };
  followers: string[];
  following?: string[];
}

export interface PeerProfileInfo {
  _id: string;
  name: string;
  prepId?: string;
  avatarUrl?: string;
  bio?: string;
  githubUrl?: string;
  linkedinUrl?: string;
  goal?: string;
  targetDomains?: string[];
  streak: number;
  readinessIndex?: {
    overall: number;
    dsa?: number;
    systemDesign?: number;
    backend?: number;
    conceptual?: number;
    behavioural?: number;
  };
  followersCount: number;
  followingCount: number;
  postsCount: number;
  videosCount: number;
  isFollowing: boolean;
  joinedAt: string;
}

export interface TrendingHashtag {
  _id: string;
  count: number;
}

export type FeedTab = 'foryou' | 'following' | 'bookmarks' | 'top';

export interface FeedQueryParams {
  tab?: FeedTab;
  category?: string;
  q?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedFeedResponse {
  posts: PostInfo[];
  hasMore: boolean;
  page: number;
}

export const socialService = {
  getFeed: async (tab: FeedTab = 'foryou'): Promise<PostInfo[]> => {
    const { data } = await api.get(`/posts/feed?tab=${tab}`);
    return data;
  },

  getFeedPaginated: async (params: FeedQueryParams): Promise<PaginatedFeedResponse> => {
    const search = new URLSearchParams();
    search.set('paginated', 'true');
    if (params.tab) search.set('tab', params.tab);
    if (params.category && params.category !== 'All') search.set('category', params.category);
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    const { data } = await api.get(`/posts/feed?${search.toString()}`);
    return data;
  },

  getPostById: async (postId: string): Promise<PostInfo> => {
    const { data } = await api.get(`/posts/${postId}`);
    return data;
  },

  createPost: async (
    content: string,
    attachments: Attachment[] = [],
    poll?: { options: string[]; expiresAt?: string },
    extra?: {
      codeSnippet?: CodeSnippet;
      category?: string;
      quotedPostId?: string;
    },
  ): Promise<PostInfo> => {
    const { data } = await api.post('/posts', {
      content,
      attachments,
      poll,
      codeSnippet: extra?.codeSnippet,
      category: extra?.category,
      quotedPostId: extra?.quotedPostId,
    });
    return data;
  },

  updatePost: async (postId: string, content: string, category?: string): Promise<PostInfo> => {
    const { data } = await api.patch(`/posts/${postId}`, { content, category });
    return data;
  },

  togglePinPost: async (postId: string): Promise<{ isPinned: boolean }> => {
    const { data } = await api.post(`/posts/${postId}/pin`);
    return data;
  },

  likePost: async (postId: string): Promise<{ likes: string[]; likesCount: number; isLiked: boolean }> => {
    const { data } = await api.post(`/posts/${postId}/like`);
    return data;
  },

  bookmarkPost: async (postId: string): Promise<{ bookmarks: string[]; isBookmarked: boolean }> => {
    const { data } = await api.post(`/posts/${postId}/bookmark`);
    return data;
  },

  getBookmarkedPosts: async (): Promise<PostInfo[]> => {
    const { data } = await api.get('/posts/bookmarks');
    return data;
  },

  repostPost: async (postId: string): Promise<{ reposts: string[]; repostsCount: number; isReposted: boolean }> => {
    const { data } = await api.post(`/posts/${postId}/repost`);
    return data;
  },

  deletePost: async (postId: string): Promise<void> => {
    await api.delete(`/posts/${postId}`);
  },

  getUserPosts: async (userId: string): Promise<PostInfo[]> => {
    const { data } = await api.get(`/posts/user/${userId}`);
    return data;
  },

  votePoll: async (postId: string, optionIndex: number): Promise<{ poll: { options: PollOption[]; expiresAt?: string } }> => {
    const { data } = await api.post(`/posts/${postId}/poll/vote`, { optionIndex });
    return data;
  },

  getTrendingHashtags: async (): Promise<TrendingHashtag[]> => {
    const { data } = await api.get('/posts/trending');
    return data;
  },

  getPostsByHashtag: async (tag: string): Promise<PostInfo[]> => {
    const { data } = await api.get(`/posts/hashtag/${encodeURIComponent(tag)}`);
    return data;
  },

  getComments: async (postId: string): Promise<CommentInfo[]> => {
    const { data } = await api.get(`/posts/${postId}/comments`);
    return data;
  },

  addComment: async (postId: string, content: string, parentCommentId?: string): Promise<CommentInfo> => {
    const { data } = await api.post(`/posts/${postId}/comments`, { content, parentCommentId });
    return data;
  },

  likeComment: async (commentId: string): Promise<{ likes: string[]; likesCount: number; isLiked: boolean }> => {
    const { data } = await api.post(`/comments/${commentId}/like`);
    return data;
  },

  deleteComment: async (commentId: string): Promise<{ deletedCount: number }> => {
    const { data } = await api.delete(`/comments/${commentId}`);
    return data;
  },

  followUser: async (targetUserId: string): Promise<{ isFollowing: boolean; followingCount: number; followersCount: number }> => {
    const { data } = await api.post('/users/follow', { targetUserId });
    return data;
  },

  getFollowSuggestions: async (): Promise<SuggestionInfo[]> => {
    const { data } = await api.get('/users/follow-suggestions');
    return data;
  },

  getPeerProfile: async (userId: string): Promise<PeerProfileInfo> => {
    const { data } = await api.get(`/users/${userId}/profile`);
    return data;
  },
};

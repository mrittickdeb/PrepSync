import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { writeLimiter } from '../middleware/rateLimiter';
import {
  createPost,
  getFeed,
  getPostById,
  updatePost,
  togglePinPost,
  toggleLikePost,
  toggleBookmark,
  getBookmarkedPosts,
  toggleRepost,
  deletePost,
  getUserPosts,
  votePoll,
  getTrendingHashtags,
  getPostsByHashtag,
  getComments,
  addComment,
  toggleLikeComment,
  deleteComment,
  toggleFollow,
  getFollowSuggestions,
  getPeerProfile,
} from '../controllers/social.controller';

const router: Router = Router();

// Posts (static paths before :postId)
router.post('/posts', requireAuth, writeLimiter, createPost);
router.get('/posts/feed', requireAuth, getFeed);
router.get('/posts/bookmarks', requireAuth, getBookmarkedPosts);
router.get('/posts/trending', requireAuth, getTrendingHashtags);
router.get('/posts/hashtag/:tag', requireAuth, getPostsByHashtag);
router.get('/posts/user/:userId', requireAuth, getUserPosts);
router.get('/posts/:postId', requireAuth, getPostById);
router.patch('/posts/:postId', requireAuth, updatePost);
router.delete('/posts/:postId', requireAuth, deletePost);
router.post('/posts/:postId/pin', requireAuth, togglePinPost);
router.post('/posts/:postId/like', requireAuth, toggleLikePost);
router.post('/posts/:postId/bookmark', requireAuth, toggleBookmark);
router.post('/posts/:postId/repost', requireAuth, toggleRepost);
router.post('/posts/:postId/poll/vote', requireAuth, votePoll);
router.get('/posts/:postId/comments', requireAuth, getComments);
router.post('/posts/:postId/comments', requireAuth, writeLimiter, addComment);

// Comments
router.post('/comments/:commentId/like', requireAuth, toggleLikeComment);
router.delete('/comments/:commentId', requireAuth, deleteComment);

// Users
router.post('/users/follow', requireAuth, toggleFollow);
router.get('/users/follow-suggestions', requireAuth, getFollowSuggestions);
router.get('/users/:userId/profile', requireAuth, getPeerProfile);

export default router;

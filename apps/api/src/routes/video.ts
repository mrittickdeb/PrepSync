import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import {
  createVideo,
  listVideos,
  getVideo,
  updateVideo,
  deleteVideo,
  toggleLikeVideo,
  toggleDislikeVideo,
  toggleSaveVideo,
  getUserVideos,
  getRecommendedVideos,
  subscribeToChannel,
  getVideoComments,
  addVideoComment,
} from '../controllers/video.controller';

const router: Router = Router();

router.post('/videos', requireAuth, createVideo);
router.get('/videos', requireAuth, listVideos);
router.get('/videos/user/:userId', requireAuth, getUserVideos);
router.get('/videos/:videoId', requireAuth, getVideo);
router.patch('/videos/:videoId', requireAuth, updateVideo);
router.delete('/videos/:videoId', requireAuth, deleteVideo);
router.get('/videos/:videoId/recommended', requireAuth, getRecommendedVideos);
router.post('/videos/:videoId/like', requireAuth, toggleLikeVideo);
router.post('/videos/:videoId/dislike', requireAuth, toggleDislikeVideo);
router.post('/videos/:videoId/save', requireAuth, toggleSaveVideo);
router.get('/videos/:videoId/comments', requireAuth, getVideoComments);
router.post('/videos/:videoId/comments', requireAuth, addVideoComment);
router.post('/videos/channel/:channelUserId/subscribe', requireAuth, subscribeToChannel);

export default router;

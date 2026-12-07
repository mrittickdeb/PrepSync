import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../middleware/error';

// ===== POST /upload/signature — Generate signed upload params =====
export async function getUploadSignature(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
    const apiKey = process.env.CLOUDINARY_API_KEY || '';
    const apiSecret = process.env.CLOUDINARY_API_SECRET || '';

    if (!cloudName || !apiKey || !apiSecret) {
      throw ApiError.badRequest('File upload is not configured');
    }

    const {
      folder = 'prepsync',
      resourceType = 'image',
    } = req.body as {
      folder?: string;
      resourceType?: 'image' | 'video' | 'raw' | 'auto';
    };

    const timestamp = Math.round(Date.now() / 1000);

    // Create signature for Cloudinary signed upload
    const crypto = await import('crypto');
    const toSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(toSign).digest('hex');

    res.json({
      signature,
      timestamp,
      cloudName,
      apiKey,
      folder,
      resourceType,
    });
  } catch (error) {
    next(error);
  }
}

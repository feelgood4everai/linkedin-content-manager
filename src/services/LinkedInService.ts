/**
 * LinkedIn Service
 *
 * Handles all LinkedIn API interactions including:
 * - OAuth authentication flow
 * - Token refresh
 * - Post creation
 * - Media uploads
 *
 * Uses LinkedIn's REST API v2.
 */

import axios, { AxiosInstance, AxiosError } from 'axios';
import { env } from '../config/env';
import { AuthTokenModel } from '../models/AuthToken';
import { log } from '../utils/logger';
import { Post, Visibility } from '../models/Post';
import fs from 'fs';
import FormData from 'form-data';

// LinkedIn API endpoints
const LINKEDIN_API_BASE = 'https://api.linkedin.com/v2';
const LINKEDIN_OAUTH_BASE = 'https://www.linkedin.com/oauth/v2';

// OAuth scopes needed
export const LINKEDIN_SCOPES = ['r_basicprofile', 'w_member_social'];

// Custom error class for LinkedIn API errors
export class LinkedInAPIError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public linkedInCode?: string
  ) {
    super(message);
    this.name = 'LinkedInAPIError';
  }
}

class LinkedInService {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: LINKEDIN_API_BASE,
      timeout: 30000,
    });

    // Add request interceptor to include access token
    this.client.interceptors.request.use(async (config) => {
      const token = AuthTokenModel.getLatest();
      if (token) {
        config.headers.Authorization = `Bearer ${token.accessToken}`;
      }
      return config;
    });

    // Add response interceptor for error handling
    this.client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        if (error.response?.status === 401) {
          // Token expired, try to refresh
          log.warn('LinkedIn API returned 401, attempting token refresh');
          try {
            await this.refreshAccessToken();
            // Retry the original request
            const token = AuthTokenModel.getLatest();
            if (token && error.config) {
              error.config.headers.Authorization = `Bearer ${token.accessToken}`;
              return this.client.request(error.config);
            }
          } catch (refreshError) {
            log.error('Token refresh failed', { error: (refreshError as Error).message });
            throw new LinkedInAPIError(
              'Authentication expired. Please re-authenticate.',
              401
            );
          }
        }
        throw error;
      }
    );
  }

  /**
   * Get OAuth authorization URL
   */
  getAuthorizationUrl(state?: string): string {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: env.LINKEDIN_CLIENT_ID,
      redirect_uri: env.LINKEDIN_REDIRECT_URI,
      scope: LINKEDIN_SCOPES.join(' '),
      state: state || this.generateState(),
    });

    return `${LINKEDIN_OAUTH_BASE}/authorization?${params.toString()}`;
  }

  /**
   * Exchange authorization code for access token
   */
  async exchangeCodeForTokens(code: string): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    scope: string[];
  }> {
    try {
      const response = await axios.post(
        `${LINKEDIN_OAUTH_BASE}/accessToken`,
        new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: env.LINKEDIN_CLIENT_ID,
          client_secret: env.LINKEDIN_CLIENT_SECRET,
          redirect_uri: env.LINKEDIN_REDIRECT_URI,
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
        }
      );

      const { access_token, refresh_token, expires_in, scope } = response.data;

      log.info('Successfully exchanged code for tokens');

      return {
        accessToken: access_token,
        refreshToken: refresh_token,
        expiresIn: expires_in,
        scope: scope.split(','),
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      log.error('Failed to exchange code for tokens', {
        status: axiosError.response?.status,
        data: axiosError.response?.data,
      });
      throw new LinkedInAPIError(
        'Failed to authenticate with LinkedIn',
        axiosError.response?.status
      );
    }
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshAccessToken(): Promise<void> {
    const token = AuthTokenModel.getLatest();
    if (!token) {
      throw new LinkedInAPIError('No refresh token available');
    }

    try {
      const response = await axios.post(
        `${LINKEDIN_OAUTH_BASE}/accessToken`,
        new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: token.refreshToken,
          client_id: env.LINKEDIN_CLIENT_ID,
          client_secret: env.LINKEDIN_CLIENT_SECRET,
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
        }
      );

      const { access_token, refresh_token, expires_in } = response.data;

      // Calculate expiry date
      const expiresAt = new Date(Date.now() + expires_in * 1000);

      // Update tokens in database
      AuthTokenModel.updateTokens(token.id, {
        accessToken: access_token,
        refreshToken: refresh_token || token.refreshToken,
        expiresAt,
      });

      log.info('Successfully refreshed access token');
    } catch (error) {
      const axiosError = error as AxiosError;
      log.error('Failed to refresh access token', {
        status: axiosError.response?.status,
        data: axiosError.response?.data,
      });
      throw new LinkedInAPIError(
        'Failed to refresh access token. Please re-authenticate.',
        axiosError.response?.status
      );
    }
  }

  /**
   * Get current user's LinkedIn profile
   */
  async getCurrentUser(): Promise<{
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
  }> {
    try {
      const response = await this.client.get('/me', {
        params: {
          projection: '(id,firstName,lastName)',
        },
      });

      const profile = response.data;

      return {
        id: profile.id,
        firstName: profile.firstName?.localized?.en_US || '',
        lastName: profile.lastName?.localized?.en_US || '',
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      throw new LinkedInAPIError(
        'Failed to fetch LinkedIn profile',
        axiosError.response?.status
      );
    }
  }

  /**
   * Get user's email address
   */
  async getEmailAddress(): Promise<string | null> {
    try {
      const response = await this.client.get(
        'https://api.linkedin.com/v2/emailAddress',
        {
          params: {
            q: 'members',
            projection: '(elements*(handle~))',
          },
        }
      );

      const elements = response.data.elements;
      if (elements && elements.length > 0) {
        return elements[0]['handle~']?.emailAddress || null;
      }
      return null;
    } catch (error) {
      log.warn('Failed to fetch email address', { error: (error as Error).message });
      return null;
    }
  }

  /**
   * Upload media (image) to LinkedIn
   */
  async uploadImage(imagePath: string): Promise<string> {
    try {
      // Step 1: Register upload
      const registerResponse = await this.client.post('/assets?action=registerUpload', {
        registerUploadRequest: {
          recipes: ['urn:li:digitalmediaRecipe:feedshare-image'],
          owner: await this.getUserUrn(),
          serviceRelationships: [
            {
              relationshipType: 'OWNER',
              identifier: 'urn:li:userGeneratedContent',
            },
          ],
        },
      });

      const uploadUrl =
        registerResponse.data.value.uploadMechanism[
          'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'
        ].uploadUrl;
      const assetUrn = registerResponse.data.value.asset;

      // Step 2: Upload image
      const imageBuffer = fs.readFileSync(imagePath);
      await axios.put(uploadUrl, imageBuffer, {
        headers: {
          'Content-Type': 'image/jpeg',
        },
      });

      log.info('Image uploaded successfully', { assetUrn });

      return assetUrn;
    } catch (error) {
      const axiosError = error as AxiosError;
      log.error('Failed to upload image', {
        path: imagePath,
        status: axiosError.response?.status,
      });
      throw new LinkedInAPIError(
        'Failed to upload image to LinkedIn',
        axiosError.response?.status
      );
    }
  }

  /**
   * Create a post on LinkedIn
   */
  async createPost(post: Post): Promise<{ id: string; urn: string }> {
    try {
      const authorUrn = await this.getUserUrn();

      // Build post payload
      const payload: any = {
        author: authorUrn,
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': {
            shareCommentary: {
              text: post.content,
            },
            shareMediaCategory: post.mediaUrls.length > 0 ? 'IMAGE' : 'NONE',
          },
        },
        visibility: {
          'com.linkedin.ugc.MemberNetworkVisibility': post.visibility,
        },
      };

      // Add media if present
      if (post.mediaUrls.length > 0) {
        const mediaAssets = [];
        for (const mediaPath of post.mediaUrls) {
          const assetUrn = await this.uploadImage(mediaPath);
          mediaAssets.push({
            status: 'READY',
            media: assetUrn,
          });
        }
        payload.specificContent['com.linkedin.ugc.ShareContent'].media = mediaAssets;
      }

      // Create the post
      const response = await this.client.post('/ugcPosts', payload);

      const postUrn = response.headers['x-restli-id'] || response.data.id;

      log.info('Post created successfully', { postUrn });

      return {
        id: postUrn.split(':').pop() || postUrn,
        urn: postUrn,
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      log.error('Failed to create LinkedIn post', {
        postId: post.id,
        status: axiosError.response?.status,
        data: axiosError.response?.data,
      });
      throw new LinkedInAPIError(
        'Failed to create LinkedIn post',
        axiosError.response?.status
      );
    }
  }

  /**
   * Get user's URN (Uniform Resource Name)
   */
  private async getUserUrn(): Promise<string> {
    const user = await this.getCurrentUser();
    return `urn:li:person:${user.id}`;
  }

  /**
   * Generate random state for OAuth
   */
  private generateState(): string {
    return Math.random().toString(36).substring(2, 15);
  }
}

export const linkedInService = new LinkedInService();
export default linkedInService;

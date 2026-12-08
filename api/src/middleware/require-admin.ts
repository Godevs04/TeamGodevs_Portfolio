import type { RequestHandler } from 'express';
import {
  ADMIN_COOKIE,
  parseCookies,
  verifyAdminSessionToken,
} from '../services/admin-auth.service.js';

export const requireAdmin: RequestHandler = (req, _res, next) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    verifyAdminSessionToken(cookies[ADMIN_COOKIE]);
    next();
  } catch (error) {
    next(error);
  }
};

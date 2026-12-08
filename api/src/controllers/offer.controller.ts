import type { Request, Response } from 'express';
import { getPublicOfferStatuses } from '../services/offer.service.js';

export async function listLaunchOffers(_req: Request, res: Response) {
  const offers = await getPublicOfferStatuses();
  res.setHeader('Cache-Control', 'public, max-age=15');
  res.status(200).json({ ok: true, offers });
}

import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http-error.js';

export type StoredObjectRef = {
  provider: 'cloudinary' | 'local' | 'mongo';
  key: string;
  filename: string;
  contentType: string;
  size: number;
  /** Cloudinary secure delivery URL (when provider is cloudinary). */
  url?: string | null;
  /** Present when the PDF is kept in Mongo as a fallback. */
  buffer?: Buffer;
};

let cloudinaryReady = false;

function isCloudinaryConfigured(): boolean {
  return Boolean(env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret);
}

function ensureCloudinary(): void {
  if (cloudinaryReady) return;
  if (!isCloudinaryConfigured()) {
    throw new HttpError(503, 'Cloudinary is not configured.');
  }
  cloudinary.config({
    cloud_name: env.cloudinaryCloudName,
    api_key: env.cloudinaryApiKey,
    api_secret: env.cloudinaryApiSecret,
    secure: true,
  });
  cloudinaryReady = true;
}

function localRoot(): string {
  return path.resolve(env.abstractStorageDir);
}

function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
  return base.toLowerCase().endsWith('.pdf') ? base : `${base || 'abstract'}.pdf`;
}

function buildLocalKey(filename: string): string {
  const safe = sanitizeFilename(filename);
  const stamp = new Date().toISOString().slice(0, 10);
  return `academic-abstracts/${stamp}/${randomUUID()}-${safe}`;
}

function buildCloudinaryPublicId(filename: string): string {
  const safe = sanitizeFilename(filename).replace(/\.pdf$/i, '');
  const stamp = new Date().toISOString().slice(0, 10);
  // Include .pdf in public_id for raw assets so delivery keeps the extension.
  return `teamgodevs/academic-abstracts/${stamp}/${randomUUID()}-${safe}.pdf`;
}

export function isObjectStorageReady(): boolean {
  return isCloudinaryConfigured() || !env.isProduction;
}

function cloudinaryErrorMessage(error: unknown): string {
  if (!error) return 'Cloudinary upload failed';
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'object' && error && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return 'Cloudinary upload failed';
}

function mongoFallback(params: {
  filename: string;
  contentType: string;
  buffer: Buffer;
}): StoredObjectRef {
  return {
    provider: 'mongo',
    key: `mongo:${randomUUID()}`,
    filename: params.filename,
    contentType: params.contentType,
    size: params.buffer.length,
    buffer: params.buffer,
  };
}

async function uploadAbstractToCloudinary(params: {
  filename: string;
  buffer: Buffer;
}): Promise<{ public_id: string; secure_url: string; bytes?: number }> {
  ensureCloudinary();
  const publicId = buildCloudinaryPublicId(params.filename);

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'raw',
        public_id: publicId,
        overwrite: false,
        type: 'upload',
      },
      (error, uploadResult) => {
        if (error || !uploadResult) {
          reject(error ?? new Error('Cloudinary upload failed'));
          return;
        }
        resolve({
          public_id: uploadResult.public_id,
          secure_url: uploadResult.secure_url,
          bytes: uploadResult.bytes,
        });
      }
    );
    Readable.from(params.buffer).pipe(stream);
  });
}

export async function putAbstractObject(params: {
  filename: string;
  contentType: string;
  buffer: Buffer;
}): Promise<StoredObjectRef> {
  const filename = sanitizeFilename(params.filename);
  const contentType = params.contentType || 'application/pdf';

  if (isCloudinaryConfigured()) {
    try {
      const result = await uploadAbstractToCloudinary({
        filename,
        buffer: params.buffer,
      });
      return {
        provider: 'cloudinary',
        key: result.public_id,
        filename,
        contentType,
        size: result.bytes ?? params.buffer.length,
        url: result.secure_url,
      };
    } catch (error) {
      // A Cloudinary outage or bad Render credentials must not block the ₹1,000 advance.
      console.error('Cloudinary abstract upload failed; storing PDF in Mongo instead:', cloudinaryErrorMessage(error));
      return mongoFallback({ filename, contentType, buffer: params.buffer });
    }
  }

  if (env.isProduction) {
    console.warn('Cloudinary is not configured; storing academic abstract PDF in Mongo.');
    return mongoFallback({ filename, contentType, buffer: params.buffer });
  }

  const key = buildLocalKey(filename);
  const fullPath = path.join(localRoot(), key);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.buffer);
  return {
    provider: 'local',
    key,
    filename,
    contentType,
    size: params.buffer.length,
  };
}

export async function getAbstractObject(ref: {
  provider?: string | null;
  key?: string | null;
  url?: string | null;
}): Promise<Buffer> {
  if (!ref.key && !ref.url) {
    throw new HttpError(404, 'Abstract file is missing.');
  }

  if (ref.provider === 'mongo') {
    throw new HttpError(404, 'Abstract file is missing.');
  }

  if (ref.provider === 'cloudinary' || (ref.url && ref.url.includes('res.cloudinary.com'))) {
    ensureCloudinary();
    const deliveryUrl =
      ref.url ||
      cloudinary.url(ref.key as string, {
        resource_type: 'raw',
        type: 'upload',
        secure: true,
      });

    const response = await fetch(deliveryUrl, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) {
      throw new HttpError(404, 'Abstract file is missing from Cloudinary.');
    }
    return Buffer.from(await response.arrayBuffer());
  }

  if (!ref.key) throw new HttpError(404, 'Abstract file is missing.');

  const fullPath = path.join(localRoot(), ref.key);
  try {
    return await fs.readFile(fullPath);
  } catch {
    throw new HttpError(404, 'Abstract file is missing.');
  }
}

/** Best-effort cleanup when an academic record is permanently deleted. */
export async function deleteAbstractObject(ref: {
  provider?: string | null;
  key?: string | null;
}): Promise<void> {
  if (!ref.key || ref.provider === 'mongo') return;

  if (ref.provider === 'cloudinary') {
    try {
      ensureCloudinary();
      await cloudinary.uploader.destroy(ref.key, { resource_type: 'raw' });
    } catch (error) {
      console.error('Could not delete Cloudinary abstract:', cloudinaryErrorMessage(error));
    }
    return;
  }

  if (ref.provider === 'local' || !ref.provider) {
    try {
      await fs.unlink(path.join(localRoot(), ref.key));
    } catch {
      // Already gone.
    }
  }
}

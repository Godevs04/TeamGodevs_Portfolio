import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http-error.js';

export type StoredObjectRef = {
  provider: 'cloudinary' | 'local';
  key: string;
  filename: string;
  contentType: string;
  size: number;
  /** Cloudinary secure delivery URL (when provider is cloudinary). */
  url?: string | null;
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

export async function putAbstractObject(params: {
  filename: string;
  contentType: string;
  buffer: Buffer;
}): Promise<StoredObjectRef> {
  const filename = sanitizeFilename(params.filename);
  const contentType = params.contentType || 'application/pdf';

  if (isCloudinaryConfigured()) {
    ensureCloudinary();
    const publicId = buildCloudinaryPublicId(filename);

    const result = await new Promise<{
      public_id: string;
      secure_url: string;
      bytes?: number;
    }>((resolve, reject) => {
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

    return {
      provider: 'cloudinary',
      key: result.public_id,
      filename,
      contentType,
      size: result.bytes ?? params.buffer.length,
      url: result.secure_url,
    };
  }

  if (env.isProduction) {
    throw new HttpError(
      503,
      'Abstract uploads require Cloudinary. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
    );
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

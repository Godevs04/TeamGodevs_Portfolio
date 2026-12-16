import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { isRazorpayConfigured } from './config/razorpay.js';
import { createApp } from './app.js';

async function main() {
  try {
    await connectDatabase();
  } catch (error) {
    console.error('Could not connect to MongoDB:', error);
    process.exit(1);
  }

  if (!isRazorpayConfigured()) {
    console.warn('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set — payment endpoints will return 503.');
  } else if (env.isProduction && !env.razorpayWebhookSecret) {
    console.error(
      'RAZORPAY_WEBHOOK_SECRET is required in production so paid orders sync when the browser verify step is missed.'
    );
    process.exit(1);
  } else if (!env.razorpayWebhookSecret) {
    console.warn(
      'RAZORPAY_WEBHOOK_SECRET not set — paid state depends on browser verify-payment only.'
    );
  } else if (/^https?:\/\//i.test(env.razorpayWebhookSecret)) {
    console.error(
      'RAZORPAY_WEBHOOK_SECRET looks like a URL. Use the webhook signing secret from Razorpay Dashboard → Settings → Webhooks. Captured payments will be recovered by Razorpay reconciliation until this is fixed.'
    );
  }

  if (!env.tokenSigningSecret && !env.adminSessionSecret) {
    if (env.isProduction) {
      console.error('TOKEN_SIGNING_SECRET (or ADMIN_SESSION_SECRET) is required in production.');
      process.exit(1);
    }
    console.warn('TOKEN_SIGNING_SECRET / ADMIN_SESSION_SECRET not set — signed tokens will fail.');
  } else if (!env.tokenSigningSecret) {
    console.warn(
      'TOKEN_SIGNING_SECRET not set — falling back to ADMIN_SESSION_SECRET for invoice tokens.'
    );
  }

  if (env.isProduction && !env.turnstileSecret) {
    console.error('TURNSTILE_SECRET is required in production for college intake bot protection.');
    process.exit(1);
  } else if (!env.turnstileSecret) {
    console.warn('TURNSTILE_SECRET not set — college intake Turnstile checks are skipped in development.');
  }

  if (env.isProduction && !(env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret)) {
    console.warn(
      'CLOUDINARY_* not fully configured — abstract PDF uploads will fail in production.'
    );
  }

  // Bind 0.0.0.0 so Render's port scanner (and other hosts) can reach the process.
  // Express 5 invokes this callback with bind errors (e.g. EADDRINUSE) as well as on success.
  const server = createApp().listen(env.port, '0.0.0.0', (error?: Error) => {
    if (error) {
      console.error(`Could not start API on port ${env.port}:`, error.message);
      process.exit(1);
    }
    console.info(`TeamGoDevs API listening on http://0.0.0.0:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = (signal: string) => {
    console.info(`${signal} received — shutting down.`);
    server.close(() => {
      void disconnectDatabase().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void main();

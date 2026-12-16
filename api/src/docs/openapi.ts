import {
  MIN_ORDER_AMOUNT_PAISE,
  PAYMENT_PURPOSES,
  STUDENT_PROJECT_PRICE_TIERS,
  SUPPORTED_CURRENCIES,
} from '../constants/catalog.js';
import { env } from '../config/env.js';
import { ORDER_STATUSES } from '../models/Order.js';
import { PROJECT_TYPE_LABELS } from '../validators/contact.schema.js';

const json = (schema: object, example?: unknown) => ({
  'application/json': { schema, ...(example !== undefined ? { example } : {}) },
});

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const response = (name: string) => ({ $ref: `#/components/responses/${name}` });

const tierPricing = Object.entries(STUDENT_PROJECT_PRICE_TIERS)
  .map(([tier, price]) => `tier ${tier} = ₹${price.toLocaleString('en-IN')}`)
  .join(', ');

const paymentErrors = {
  '429': response('RateLimited'),
  '503': response('PaymentsUnavailable'),
};

/** OpenAPI 3.1 description of the TeamGoDevs API, rendered by Scalar at /docs. */
export function buildOpenApiDocument(serverUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'TeamGoDevs API',
      version: '1.0.0',
      description: [
        'Backend for [teamgodevs.in](https://www.teamgodevs.in): contact inquiries, visitor geo pricing and Razorpay payments.',
        '',
        '## Student project flow',
        '1. `POST /api/enrollments` — multi-step intake creates a student record + `checkout_key`.',
        '2. `POST /api/create-order` with `enrollmentId` + `checkoutKey` (reuses unpaid Razorpay orders within TTL).',
        '3. Razorpay Checkout → `POST /api/verify-payment` (returns `invoice_token`).',
        '4. Download PDF via `GET /api/orders/{orderId}/invoice.pdf?token=…` (also emailed as attachment).',
        '',
        '## College academic intake + advance',
        '1. Student completes the intake form. Nothing is submitted yet.',
        '2. Last step: `POST /api/academic-projects/checkout` stores a pending draft (optional PDF ≤5MB) and returns `checkout_key`.',
        '3. `POST /api/create-order` with `academicCheckoutDraftId` + `checkoutKey` (purpose forced to `college-advance`).',
        '4. Razorpay → `POST /api/verify-payment` (or webhook / reconcile) creates the academic project as `new` with the advance recorded.',
        '5. Older unpaid intakes still use `GET /api/academic-projects/{id}?key=` and `academicProjectId` checkout.',
        '6. Admin CRM: `/api/admin/academic-projects` (list/patch/CSV/abstract/invoice). List endpoints reconcile captured Razorpay advances.',
        '7. Admin can issue a `college-balance` pay link for a custom amount up to the remaining package balance. The student pays at `/pay/balance/{token}`. Each capture adds to received and sends one invoice email to the student and one copy to the team. A paid-in-full statement stays available as an admin PDF download.',
        '',
        '## Admin',
        '`POST /api/admin/login` sets an httpOnly session cookie. Protects `/api/admin/*` student CRM routes.',
        '',
        'All amounts are in the smallest currency unit (paise). Errors always look like `{ "ok": false, "message": "…" }`.',
      ].join('\n'),
      contact: { name: 'TeamGoDevs', url: 'https://www.teamgodevs.in', email: 'hello@teamgodevs.in' },
    },
    servers: [{ url: serverUrl, description: env.isProduction ? 'Production' : 'Current environment' }],
    tags: [
      { name: 'System', description: 'Health and service status.' },
      { name: 'Contact', description: 'Website contact / project inquiry form.' },
      { name: 'Geo', description: 'Visitor country detection for regional pricing.' },
      { name: 'Enrollments', description: 'Student intake before checkout.' },
      {
        name: 'Academic',
        description:
          'College project intake, ₹1,000 advance checkout (`college-advance`), and admin tracker (independent of catalog enrollments).',
      },
      { name: 'Payments', description: 'Razorpay Standard Checkout — order creation, verification and invoices.' },
      { name: 'Admin', description: 'Password-protected studio console APIs (cookie session).' },
      { name: 'Webhooks', description: 'Server-to-server callbacks from Razorpay.' },
    ],
    paths: {
      '/api/health': {
        get: {
          tags: ['System'],
          operationId: 'getHealth',
          summary: 'Health check',
          description:
            'Liveness and dependency status. Always `200` while the process is up; `status` is `degraded` when the configured database is unreachable. Also served at `/health`.',
          responses: {
            '200': {
              description: 'Service status',
              content: json(ref('HealthResponse'), {
                ok: true,
                status: 'ok',
                environment: 'production',
                uptimeSeconds: 3600,
                timestamp: '2026-11-08T17:00:00.000Z',
                services: { database: 'up', payments: 'configured', email: 'configured' },
              }),
            },
          },
        },
      },
      '/api/geo': {
        get: {
          tags: ['Geo'],
          operationId: 'getGeo',
          summary: 'Detect visitor country',
          description:
            'Resolves the visitor country from CDN headers (Vercel / Cloudflare) and maps it to a pricing region. Cached privately for 1 hour.',
          responses: {
            '200': {
              description: 'Detected country and pricing region',
              content: json(ref('GeoResponse'), { country: 'IN', region: 'IN' }),
            },
          },
        },
      },
      '/api/contact': {
        post: {
          tags: ['Contact'],
          operationId: 'submitContact',
          summary: 'Submit a contact inquiry',
          description: [
            'Saves the inquiry and emails the team plus a confirmation to the visitor.',
            '',
            `Limited to ${env.contactRateLimitHour} per hour and ${env.contactRateLimitDay} per day per IP / email, plus a burst limit of 10 requests per 15 minutes.`,
            '',
            'Submissions caught by the bot guard (filled honeypot or submitted too fast) receive a normal `200` so bots cannot tell they were filtered.',
          ].join('\n'),
          requestBody: {
            required: true,
            content: json(ref('ContactRequest'), {
              name: 'Priya Sharma',
              email: 'priya@example.com',
              projectType: 'web',
              budget: '50k-1.5l',
              message: 'We need a booking website for our clinic.',
              companyWebsite: '',
              formStartedAt: 1762620000000,
            }),
          },
          responses: {
            '200': { description: 'Inquiry received', content: json(ref('OkResponse'), { ok: true }) },
            '400': response('BadRequest'),
            '429': response('RateLimited'),
            '500': {
              description: 'Saving or email delivery is not available. `fallback: "book_call"` tells the UI to offer a call booking instead.',
              content: json(ref('ErrorResponse'), {
                ok: false,
                message: 'Failed to save your inquiry. Please try again.',
                fallback: 'book_call',
              }),
            },
            '502': {
              description: 'Email provider rejected the message.',
              content: json(ref('ErrorResponse'), {
                ok: false,
                message: 'Failed to send email. Please try again or contact us directly.',
                fallback: 'book_call',
              }),
            },
          },
        },
      },
      '/api/validate-referral': {
        post: {
          tags: ['Payments'],
          operationId: 'validateReferral',
          summary: 'Validate a referral / discount code',
          description:
            'Checks a GoDevs referral code and returns the instant discount (₹299–₹499). Pass `purpose` + `itemId` or `amount` to preview the discounted total. The discount is re-applied server-side on `POST /api/create-order`.',
          requestBody: {
            required: true,
            content: json(
              {
                type: 'object',
                required: ['code'],
                properties: {
                  code: { type: 'string', maxLength: 40, examples: ['GODEVS299'] },
                  purpose: { type: 'string', enum: [...PAYMENT_PURPOSES] },
                  amount: { type: 'integer', description: 'Paise — for custom payments' },
                  itemId: { type: 'string', description: 'Student project id' },
                },
              },
              { code: 'GODEVS299', purpose: 'student-project', itemId: 'crop-recommendation-system' }
            ),
          },
          responses: {
            '200': {
              description: 'Code is valid',
              content: json(
                {
                  type: 'object',
                  required: ['ok', 'code', 'label', 'discount', 'discount_inr'],
                  properties: {
                    ok: { type: 'boolean', const: true },
                    code: { type: 'string' },
                    label: { type: 'string' },
                    discount: { type: 'integer', description: 'Paise actually applied' },
                    discount_inr: { type: 'integer' },
                    subtotal: { type: ['integer', 'null'] },
                    amount: { type: ['integer', 'null'], description: 'Payable paise after discount' },
                  },
                },
                {
                  ok: true,
                  code: 'GODEVS299',
                  label: 'GoDevs welcome offer',
                  discount: 29900,
                  discount_inr: 299,
                  subtotal: 349900,
                  amount: 320000,
                }
              ),
            },
            '400': response('BadRequest'),
            '429': response('RateLimited'),
          },
        },
      },
      '/api/create-order': {
        post: {
          tags: ['Payments'],
          operationId: 'createOrder',
          summary: 'Create a Razorpay order',
          description: [
            'Creates a Razorpay order and stores it with status `created`.',
            '',
            `- **student-project** — priced on the server from the project id (${tierPricing}). Pass \`enrollmentId\` + \`checkoutKey\` after intake. Client amount is ignored.`,
            `- **college-advance** — priced on the server from the academic project's \`advanceAgreedInr\` (default ₹1,000). Pass \`academicProjectId\` + \`checkoutKey\`. Client amount is ignored.`,
            `- **custom** — \`amount\` in paise, minimum ${MIN_ORDER_AMOUNT_PAISE} (₹1), maximum ₹${env.paymentMaxAmountInr.toLocaleString('en-IN')}.`,
          ].join('\n'),
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: ref('CreateOrderRequest'),
                examples: {
                  studentProject: {
                    summary: 'Student project (server-priced)',
                    value: {
                      purpose: 'student-project',
                      item: { id: 'crop-recommendation-system', name: 'Crop Recommendation System' },
                      customer: { name: 'Gowtham', email: 'gowtham@example.com', phone: '+91 98765 43210', college: 'KASC, B.Sc CS, 3rd year' },
                      notes: 'Review on 20 Nov',
                    },
                  },
                  collegeAdvance: {
                    summary: 'College intake advance (server-priced)',
                    value: {
                      purpose: 'college-advance',
                      academicProjectId: '665f1a2b3c4d5e6f7a8b9c0d',
                      checkoutKey: 'acd_xxxxxxxxxxxxxxxxxxxxxxxxxx',
                    },
                  },
                  custom: {
                    summary: 'Custom amount (invoice)',
                    value: {
                      purpose: 'custom',
                      amount: 500000,
                      currency: 'INR',
                      item: { name: 'Invoice INV-1042' },
                      customer: { name: 'Priya Sharma', email: 'priya@example.com', phone: '9876543210' },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '201': {
              description: 'Order created — open Razorpay Checkout with `order_id` and `key_id`.',
              content: json(ref('CreateOrderResponse'), {
                ok: true,
                order_id: 'order_TxjVXAobvzv0Wd',
                amount: 349900,
                currency: 'INR',
                receipt: 'rcpt_mh9k2x1a_3f9a1c2b',
                key_id: 'rzp_test_xxxxxxxxxxxxxx',
              }),
            },
            '400': response('BadRequest'),
            '401': {
              description: 'Razorpay rejected the server credentials.',
              content: json(ref('ErrorResponse'), {
                ok: false,
                message: 'Payment gateway authentication failed. Please contact us.',
              }),
            },
            '500': {
              description: 'Razorpay API error.',
              content: json(ref('ErrorResponse'), {
                ok: false,
                message: 'Unable to start the payment right now. Please try again in a moment.',
              }),
            },
            ...paymentErrors,
          },
        },
      },
      '/api/verify-payment': {
        post: {
          tags: ['Payments'],
          operationId: 'verifyPayment',
          summary: 'Verify a checkout payment signature',
          description:
            'Checks `HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, KEY_SECRET)` against `razorpay_signature` (constant-time). On success the order is marked `paid` and receipt emails are sent once. A mismatch never marks the order paid.',
          requestBody: {
            required: true,
            content: json(ref('VerifyPaymentRequest'), {
              razorpay_order_id: 'order_TxjVXAobvzv0Wd',
              razorpay_payment_id: 'pay_TxjW1kq2dHc9sZ',
              razorpay_signature: '9e2f…c41a',
            }),
          },
          responses: {
            '200': {
              description: 'Signature valid — payment recorded.',
              content: json(ref('VerifyPaymentResponse'), {
                ok: true,
                verified: true,
                order_id: 'order_TxjVXAobvzv0Wd',
                payment_id: 'pay_TxjW1kq2dHc9sZ',
              }),
            },
            '400': {
              description: 'Missing fields or signature mismatch.',
              content: json(ref('ErrorResponse'), {
                ok: false,
                message: 'Payment verification failed. If money was deducted, please contact us with your payment ID.',
              }),
            },
            ...paymentErrors,
          },
        },
      },
      '/api/payment-failed': {
        post: {
          tags: ['Payments'],
          operationId: 'reportPaymentFailure',
          summary: 'Report a failed payment attempt',
          description:
            'Records the `payment.failed` error from Razorpay Checkout on the order. Ignored once an order is `paid`, so a later successful retry still wins.',
          requestBody: {
            required: true,
            content: json(ref('PaymentFailureRequest'), {
              razorpay_order_id: 'order_TxjVXAobvzv0Wd',
              razorpay_payment_id: 'pay_TxjW1kq2dHc9sZ',
              code: 'BAD_REQUEST_ERROR',
              description: 'Payment was declined by the bank.',
              reason: 'payment_failed',
              source: 'bank',
              step: 'payment_authorization',
            }),
          },
          responses: {
            '200': { description: 'Failure recorded', content: json(ref('OkResponse'), { ok: true }) },
            '400': response('BadRequest'),
            '429': response('RateLimited'),
          },
        },
      },
      '/api/orders/{orderId}': {
        get: {
          tags: ['Payments'],
          operationId: 'getOrder',
          summary: 'Get order status (no invoice download token — use verify-payment for that)',
          parameters: [
            {
              name: 'orderId',
              in: 'path',
              required: true,
              description: 'Razorpay order id',
              schema: { type: 'string', example: 'order_TxjVXAobvzv0Wd' },
            },
          ],
          responses: {
            '200': {
              description: 'Order found',
              content: json(ref('OrderStatusResponse'), {
                ok: true,
                order: {
                  order_id: 'order_TxjVXAobvzv0Wd',
                  status: 'paid',
                  amount: 349900,
                  currency: 'INR',
                  receipt: 'rcpt_mh9k2x1a_3f9a1c2b',
                  item: { name: 'Crop Recommendation System', code: 'ML-005' },
                  payment_id: 'pay_TxjW1kq2dHc9sZ',
                  paid_at: '2026-11-08T17:05:00.000Z',
                },
              }),
            },
            '404': {
              description: 'Unknown order id',
              content: json(ref('ErrorResponse'), { ok: false, message: 'Order not found.' }),
            },
            '429': response('RateLimited'),
            '503': {
              description: 'Database not connected.',
              content: json(ref('ErrorResponse'), { ok: false, message: 'Order lookup is temporarily unavailable.' }),
            },
          },
        },
      },
      '/api/enrollments': {
        post: {
          tags: ['Enrollments'],
          operationId: 'createEnrollment',
          summary: 'Create student intake',
          description: 'Saves the multi-step student form and returns `enrollment_id` + `checkout_key` for payment.',
          responses: {
            '201': { description: 'Enrollment created', content: json(ref('OkResponse')) },
            '400': { description: 'Validation error', content: json(ref('ErrorResponse')) },
            ...paymentErrors,
          },
        },
      },
      '/api/enrollments/resume': {
        post: {
          tags: ['Enrollments'],
          operationId: 'resumeEnrollment',
          summary: 'Resume unpaid enrollment',
          description: 'Lookup by email + phone for an open intake so the student can continue to payment.',
          responses: {
            '200': { description: 'Open enrollment found', content: json(ref('OkResponse')) },
            '404': { description: 'No open enrollment', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/enrollments/{enrollmentId}': {
        get: {
          tags: ['Enrollments'],
          operationId: 'getEnrollment',
          summary: 'Load enrollment for checkout',
          parameters: [
            { name: 'enrollmentId', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'key', in: 'query', required: true, schema: { type: 'string' }, description: 'checkout_key' },
          ],
          responses: {
            '200': { description: 'Enrollment', content: json(ref('OkResponse')) },
            '404': { description: 'Not found', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/orders/{orderId}/invoice.pdf': {
        get: {
          tags: ['Payments'],
          operationId: 'downloadInvoicePdf',
          summary: 'Download invoice PDF',
          parameters: [
            { name: 'orderId', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'token', in: 'query', required: true, schema: { type: 'string' }, description: 'HMAC invoice token from verify-payment' },
          ],
          responses: {
            '200': { description: 'PDF bytes', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
            '401': { description: 'Invalid token', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/admin/login': {
        post: {
          tags: ['Admin'],
          operationId: 'adminLogin',
          summary: 'Admin sign-in',
          description: 'Sets httpOnly `tg_admin_session` cookie when `ADMIN_PASSWORD` matches.',
          responses: {
            '200': { description: 'Signed in', content: json(ref('OkResponse')) },
            '401': { description: 'Bad password', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/admin/dashboard': {
        get: {
          tags: ['Admin'],
          operationId: 'adminDashboard',
          summary: 'Admin KPI snapshot',
          responses: {
            '200': { description: 'Stats', content: json(ref('OkResponse')) },
            '401': { description: 'Sign in required', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/admin/enrollments': {
        get: {
          tags: ['Admin'],
          operationId: 'adminListEnrollments',
          summary: 'List student enrollments',
          parameters: [
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            '200': { description: 'Paged enrollments', content: json(ref('OkResponse')) },
            '401': { description: 'Sign in required', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/academic-projects': {
        post: {
          tags: ['Academic'],
          operationId: 'createAcademicProject',
          summary: 'College intake submission',
          description: [
            'Multipart form (`abstract` optional PDF ≤5MB) plus student/project fields.',
            'Creates status `awaiting_advance` with default package ₹2,500 / advance ₹1,000.',
            'Response includes `project.id` and `project.checkout_key` for `/payment?academic=&key=`.',
            'Rate-limited; honeypot fields mirrored from contact.',
          ].join(' '),
          responses: {
            '201': {
              description: 'Created — redirect student to advance checkout',
              content: json(ref('OkResponse'), {
                ok: true,
                project: {
                  id: '665f1a2b3c4d5e6f7a8b9c0d',
                  checkout_key: 'acd_xxxxxxxxxxxxxxxxxxxxxxxxxx',
                  status: 'awaiting_advance',
                  payment: { amount_agreed_inr: 2500, advance_agreed_inr: 1000, advance_paise: 100000, advance_paid: false },
                },
              }),
            },
            '400': { description: 'Validation / upload error', content: json(ref('ErrorResponse')) },
            '429': response('RateLimited'),
          },
        },
      },
      '/api/academic-projects/{id}': {
        get: {
          tags: ['Academic'],
          operationId: 'getAcademicProjectCheckout',
          summary: 'Load college intake for advance checkout',
          description: 'Requires matching `key` (checkout key). Used by the payment page before Razorpay.',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            {
              name: 'key',
              in: 'query',
              required: true,
              schema: { type: 'string' },
              description: 'Checkout key from intake create response.',
            },
          ],
          responses: {
            '200': { description: 'Project checkout payload', content: json(ref('OkResponse')) },
            '400': { description: 'Missing key', content: json(ref('ErrorResponse')) },
            '404': { description: 'Not found / bad key', content: json(ref('ErrorResponse')) },
            '429': response('RateLimited'),
          },
        },
      },
      '/api/admin/academic-projects': {
        get: {
          tags: ['Admin', 'Academic'],
          operationId: 'adminListAcademicProjects',
          summary: 'List academic projects',
          parameters: [
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'payment', in: 'query', schema: { type: 'string', enum: ['all', 'unpaid', 'partial', 'paid'] } },
            { name: 'upcomingDays', in: 'query', schema: { type: 'integer', default: 14 } },
          ],
          responses: {
            '200': { description: 'Items + upcoming strip', content: json(ref('OkResponse')) },
            '401': { description: 'Sign in required', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/admin/academic-projects/export.csv': {
        get: {
          tags: ['Admin', 'Academic'],
          operationId: 'adminExportAcademicProjects',
          summary: 'Export academic projects CSV',
          responses: {
            '200': { description: 'CSV attachment' },
            '401': { description: 'Sign in required', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/admin/academic-projects/{id}': {
        get: {
          tags: ['Admin', 'Academic'],
          operationId: 'adminGetAcademicProject',
          summary: 'Get academic project',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Project', content: json(ref('OkResponse')) },
            '401': { description: 'Sign in required', content: json(ref('ErrorResponse')) },
            '404': { description: 'Not found', content: json(ref('ErrorResponse')) },
          },
        },
        patch: {
          tags: ['Admin', 'Academic'],
          operationId: 'adminUpdateAcademicProject',
          summary: 'Update academic project',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Updated project', content: json(ref('OkResponse')) },
            '401': { description: 'Sign in required', content: json(ref('ErrorResponse')) },
            '404': { description: 'Not found', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/admin/academic-projects/{id}/abstract': {
        get: {
          tags: ['Admin', 'Academic'],
          operationId: 'adminDownloadAcademicAbstract',
          summary: 'Download abstract PDF',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'PDF bytes' },
            '401': { description: 'Sign in required', content: json(ref('ErrorResponse')) },
            '404': { description: 'No abstract', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/admin/academic-projects/{id}/resend-invoice': {
        post: {
          tags: ['Admin'],
          summary: 'Resend academic advance invoice email',
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Invoice email queued',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { ok: { type: 'boolean' } },
                  },
                },
              },
            },
          },
        },
      },
      '/api/admin/academic-projects/{id}/payment-requests': {
        get: {
          tags: ['Admin', 'Academic'],
          summary: 'List balance payment link and Razorpay payment history',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Open link and paid orders' } },
        },
        post: {
          tags: ['Admin', 'Academic'],
          summary: 'Create a balance payment link',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: json({
              type: 'object',
              required: ['amountInr'],
              properties: {
                amountInr: { type: 'number', description: 'Rupees, from 1 up to the remaining balance.' },
                sendEmail: { type: 'boolean' },
              },
            }),
          },
          responses: { '201': { description: 'Payment link created. Any previous open link is cancelled.' } },
        },
      },
      '/api/academic-payment-requests/{token}': {
        get: {
          tags: ['Academic', 'Payments'],
          summary: 'Load a balance payment link',
          parameters: [{ name: 'token', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Locked amount and payment status' } },
        },
      },
      '/api/academic-payment-requests/{token}/order': {
        post: {
          tags: ['Academic', 'Payments'],
          summary: 'Create a Razorpay order for a balance payment link',
          parameters: [{ name: 'token', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '201': { description: 'Razorpay order for the stored amount' } },
        },
      },
      '/api/admin/academic-projects/{id}/invoice.pdf': {
        get: {
          tags: ['Admin', 'Academic'],
          operationId: 'adminDownloadAcademicInvoice',
          summary: 'Download advance invoice PDF',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'PDF bytes' },
            '401': { description: 'Sign in required', content: json(ref('ErrorResponse')) },
            '404': { description: 'No paid advance invoice', content: json(ref('ErrorResponse')) },
          },
        },
      },
      '/api/webhooks/razorpay': {
        post: {
          tags: ['Webhooks'],
          operationId: 'razorpayWebhook',
          summary: 'Razorpay webhook',
          description: [
            'Register this URL in Razorpay Dashboard → Settings → Webhooks with the `payment.captured`, `order.paid` and `payment.failed` events.',
            '',
            'The `X-Razorpay-Signature` header must equal `HMAC-SHA256(raw body, RAZORPAY_WEBHOOK_SECRET)`. Marks orders paid even if the buyer closed the tab before `/api/verify-payment` ran.',
          ].join('\n'),
          parameters: [
            {
              name: 'X-Razorpay-Signature',
              in: 'header',
              required: true,
              description: 'Hex HMAC-SHA256 of the raw request body using the webhook secret.',
              schema: { type: 'string' },
            },
          ],
          requestBody: {
            required: true,
            content: json(ref('RazorpayWebhookEvent'), {
              event: 'payment.captured',
              payload: { payment: { entity: { id: 'pay_TxjW1kq2dHc9sZ', order_id: 'order_TxjVXAobvzv0Wd' } } },
            }),
          },
          responses: {
            '200': { description: 'Event processed (unknown events are acknowledged and ignored)', content: json(ref('OkResponse'), { ok: true }) },
            '400': {
              description: 'Missing / invalid signature or malformed payload.',
              content: json(ref('ErrorResponse'), { ok: false, message: 'Invalid webhook signature.' }),
            },
            '503': {
              description: '`RAZORPAY_WEBHOOK_SECRET` is not configured.',
              content: json(ref('ErrorResponse'), { ok: false, message: 'Webhook secret is not configured.' }),
            },
          },
        },
      },
    },
    components: {
      schemas: {
        OkResponse: {
          type: 'object',
          required: ['ok'],
          properties: { ok: { type: 'boolean', const: true } },
        },
        ErrorResponse: {
          type: 'object',
          required: ['ok', 'message'],
          properties: {
            ok: { type: 'boolean', const: false },
            message: { type: 'string', description: 'Human-readable message, safe to show to the user.' },
            fallback: {
              type: 'string',
              enum: ['book_call'],
              description: 'Suggests an alternative action to the UI.',
            },
          },
        },
        HealthResponse: {
          type: 'object',
          required: ['ok', 'status', 'environment', 'uptimeSeconds', 'timestamp', 'services'],
          properties: {
            ok: { type: 'boolean', const: true },
            status: { type: 'string', enum: ['ok', 'degraded'] },
            environment: { type: 'string', examples: ['development', 'production'] },
            uptimeSeconds: { type: 'integer', minimum: 0 },
            timestamp: { type: 'string', format: 'date-time' },
            services: {
              type: 'object',
              required: ['database', 'payments', 'email'],
              properties: {
                database: { type: 'string', enum: ['up', 'down', 'not_configured'] },
                payments: { type: 'string', enum: ['configured', 'not_configured'] },
                email: { type: 'string', enum: ['configured', 'not_configured'] },
              },
            },
          },
        },
        GeoResponse: {
          type: 'object',
          required: ['country', 'region'],
          properties: {
            country: { type: ['string', 'null'], description: 'ISO 3166-1 alpha-2 country code', examples: ['IN'] },
            region: { type: 'string', enum: ['IN', 'US', 'GB', 'EU', 'ID', 'AU', 'SG', 'AE'] },
          },
        },
        ContactRequest: {
          type: 'object',
          required: ['name', 'email', 'projectType', 'message'],
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 120 },
            email: { type: 'string', format: 'email', maxLength: 254 },
            inquiryKind: {
              type: 'string',
              enum: ['client', 'student'],
              description: '`client` requires budget. `student` requires topic, stage, and preferredStack (budget optional).',
            },
            projectType: {
              type: 'string',
              minLength: 1,
              description: `Known values: ${Object.keys(PROJECT_TYPE_LABELS).map((key) => `\`${key}\``).join(', ')}.`,
            },
            budget: {
              type: 'string',
              description: 'Required for client leads: `under-50k`, `50k-1.5l`, `1.5l-5l`, `5l-plus` or `undecided`.',
            },
            topic: { type: 'string', maxLength: 300, description: 'Required for student / college inquiries.' },
            stage: {
              type: 'string',
              maxLength: 120,
              description: 'Student progress: `exploring`, `topic-ready`, `in-progress`, `docs-viva`, `submission`.',
            },
            preferredStack: {
              type: 'string',
              maxLength: 300,
              description: 'Preferred tech stack for student / college inquiries.',
            },
            message: { type: 'string', minLength: 1, maxLength: 5000 },
            companyWebsite: {
              type: 'string',
              maxLength: 200,
              description: 'Honeypot — must be left empty. Hidden from real users.',
            },
            formStartedAt: {
              type: 'integer',
              description: 'Epoch milliseconds when the form was opened; very fast submissions are treated as bots.',
            },
          },
        },
        Customer: {
          type: 'object',
          required: ['name', 'email', 'phone'],
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 120 },
            email: { type: 'string', format: 'email', maxLength: 254 },
            phone: { type: 'string', pattern: '^\\+?[0-9\\s-]{7,20}$', examples: ['+91 98765 43210'] },
            college: { type: 'string', maxLength: 200 },
          },
        },
        OrderItem: {
          type: 'object',
          required: ['name'],
          properties: {
            id: { type: 'string', maxLength: 120, description: 'Student project id (required for `student-project`).' },
            name: { type: 'string', minLength: 1, maxLength: 200 },
            code: { type: 'string', maxLength: 40, description: 'Ignored for student projects.' },
            tier: { type: 'integer', minimum: 1, maximum: 4, description: 'Ignored — the server uses its own catalog.' },
          },
        },
        CreateOrderRequest: {
          type: 'object',
          properties: {
            purpose: { type: 'string', enum: [...PAYMENT_PURPOSES], default: 'custom' },
            amount: {
              type: 'integer',
              minimum: MIN_ORDER_AMOUNT_PAISE,
              maximum: env.paymentMaxAmountInr * 100,
              description:
                'Paise. Required for `custom`; ignored for `student-project` and `college-advance` (server-priced).',
            },
            currency: { type: 'string', enum: [...SUPPORTED_CURRENCIES], default: 'INR' },
            receipt: { type: 'string', maxLength: 40, description: 'Optional; generated when omitted.' },
            item: ref('OrderItem'),
            customer: ref('Customer'),
            notes: { type: 'string', maxLength: 500 },
            referralCode: {
              type: 'string',
              maxLength: 40,
              description: 'Optional GoDevs referral code. Not applied to `college-advance`.',
            },
            enrollmentId: {
              type: 'string',
              description: 'Catalog enrollment id — use with `checkoutKey` for student-project checkout.',
            },
            academicProjectId: {
              type: 'string',
              description: 'College intake id — use with `checkoutKey` for college-advance checkout.',
            },
            checkoutKey: {
              type: 'string',
              minLength: 8,
              maxLength: 80,
              description: 'Checkout key from enrollment or academic intake create response.',
            },
          },
        },
        CreateOrderResponse: {
          type: 'object',
          required: ['ok', 'order_id', 'amount', 'currency', 'receipt', 'key_id', 'subtotal', 'discount', 'referral_code'],
          properties: {
            ok: { type: 'boolean', const: true },
            order_id: { type: 'string' },
            amount: { type: 'integer', description: 'Payable paise after discount' },
            currency: { type: 'string' },
            receipt: { type: 'string' },
            key_id: { type: 'string', description: 'Public Razorpay key id for Checkout.' },
            subtotal: { type: 'integer', description: 'Paise before discount' },
            discount: { type: 'integer', description: 'Paise discounted' },
            referral_code: { type: ['string', 'null'] },
            enrollment_id: { type: ['string', 'null'] },
            academic_project_id: { type: ['string', 'null'] },
            reused: { type: 'boolean', description: 'True when an unpaid order within TTL was reused.' },
            customer: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                email: { type: 'string' },
                phone: { type: 'string' },
              },
            },
          },
        },
        VerifyPaymentRequest: {
          type: 'object',
          required: ['razorpay_order_id', 'razorpay_payment_id', 'razorpay_signature'],
          properties: {
            razorpay_order_id: { type: 'string', minLength: 1 },
            razorpay_payment_id: { type: 'string', minLength: 1 },
            razorpay_signature: { type: 'string', minLength: 1 },
          },
        },
        VerifyPaymentResponse: {
          type: 'object',
          required: ['ok', 'verified', 'order_id', 'payment_id'],
          properties: {
            ok: { type: 'boolean', const: true },
            verified: { type: 'boolean', const: true },
            order_id: { type: 'string' },
            payment_id: { type: 'string' },
          },
        },
        PaymentFailureRequest: {
          type: 'object',
          required: ['razorpay_order_id'],
          properties: {
            razorpay_order_id: { type: 'string', minLength: 1 },
            razorpay_payment_id: { type: 'string' },
            code: { type: 'string', maxLength: 100 },
            description: { type: 'string', maxLength: 500 },
            reason: { type: 'string', maxLength: 200 },
            source: { type: 'string', maxLength: 100 },
            step: { type: 'string', maxLength: 100 },
          },
        },
        OrderStatusResponse: {
          type: 'object',
          required: ['ok', 'order'],
          properties: {
            ok: { type: 'boolean', const: true },
            order: {
              type: 'object',
              properties: {
                order_id: { type: 'string' },
                status: { type: 'string', enum: [...ORDER_STATUSES] },
                amount: { type: 'integer', description: 'Paise' },
                currency: { type: 'string' },
                receipt: { type: 'string' },
                item: {
                  type: 'object',
                  properties: { name: { type: ['string', 'null'] }, code: { type: ['string', 'null'] } },
                },
                payment_id: { type: ['string', 'null'] },
                paid_at: { type: ['string', 'null'], format: 'date-time' },
              },
            },
          },
        },
        RazorpayWebhookEvent: {
          type: 'object',
          properties: {
            event: { type: 'string', examples: ['payment.captured', 'order.paid', 'payment.failed'] },
            payload: {
              type: 'object',
              properties: {
                payment: {
                  type: 'object',
                  properties: {
                    entity: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        order_id: { type: 'string' },
                        error_code: { type: 'string' },
                        error_description: { type: 'string' },
                        error_reason: { type: 'string' },
                        error_source: { type: 'string' },
                        error_step: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      responses: {
        BadRequest: {
          description: 'Validation failed — `message` names the first invalid field.',
          content: json(ref('ErrorResponse'), { ok: false, message: 'Valid email is required' }),
        },
        RateLimited: {
          description: 'Too many requests from this IP. See the `RateLimit` / `RateLimit-Policy` headers.',
          content: json(ref('ErrorResponse'), {
            ok: false,
            message: 'Too many payment attempts. Please wait a few minutes and try again.',
          }),
        },
        PaymentsUnavailable: {
          description: 'Razorpay keys are not configured on the server.',
          content: json(ref('ErrorResponse'), {
            ok: false,
            message: 'Online payments are not configured yet. Please contact us directly.',
          }),
        },
      },
    },
  };
}

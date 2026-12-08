<p align="center">
  <img src="./docs/banner.png" alt="TeamGoDevs Digital Studio — We build digital products that drive real growth" width="100%" />
</p>

<h1 align="center">TeamGoDevs</h1>

<p align="center">
  <strong>Web, Mobile &amp; SaaS Product Development Studio</strong>
</p>

<p align="center">
  We design, build, launch, and support digital products for startups and growing businesses —
  from MVPs to production platforms.
</p>

<p align="center">
  <a href="https://www.teamgodevs.in/">Website</a> ·
  <a href="mailto:hello@teamgodevs.in">hello@teamgodevs.in</a> ·
  <a href="https://wa.me/919677723429">+91 96777 23429</a>
</p>

---

## About us

**TeamGoDevs** is a digital product studio based in **HSR Layout, Bengaluru**.

We partner with founders and teams to ship high-performing:

- Web applications (React / Next.js)
- Mobile apps for iOS & Android (React Native)
- SaaS platforms, CRMs, and business software
- Ecommerce experiences
- UI/UX design & brand identity
- SEO, growth, and cloud / DevOps support

Our focus is simple: **build products that ship**, stay maintainable, and support real business outcomes — not just demos.

---

## What this repo is

This repository powers the official TeamGoDevs portfolio site:

**[https://www.teamgodevs.in/](https://www.teamgodevs.in/)**

It showcases our studio, services, process, selected client work, and contact flow.

### Selected work highlights

| Project | Focus |
|--------|--------|
| **Taatom** | Travel social platform (web + mobile) |
| **KS Mens Wear ERP** | Business management / inventory & billing |
| **Lakshya CRM** | Lead & operations CRM |
| **Lakshya** | Finance-focused web platform |
| **Xelarvis** | AI research & consulting web presence |
| **BudgetBoy** | Telecom plan optimization |
| **The WhiteBerry** | Boutique ecommerce |
| **SpotLight** | Social app MVP |
| **LP Future** | Education admissions platform |

Explore the full Work section on the live site.

---

## Repository structure

```
.
├── api/                     Express + MongoDB backend (TypeScript)
│   └── src/
│       ├── config/          env, MongoDB connection, Razorpay client
│       ├── constants/       server-side price catalog
│       ├── controllers/     HTTP handlers
│       ├── middleware/      error handling, rate limiting
│       ├── models/          Mongoose models (ContactInquiry, Order)
│       ├── routes/          /api router
│       ├── services/        business logic (contact, payments, email)
│       ├── templates/       transactional email HTML
│       ├── utils/           request metadata, pricing, helpers
│       └── validators/      Zod request schemas
└── web/                     Vite + React frontend (deployed on Vercel)
```

## Tech stack

- **web** — Vite, React, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion
- **api** — Express 5, Mongoose (MongoDB Atlas), Razorpay, Resend, Zod

### API endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` (also `/health`) | Service status (database, payments, email) |
| GET | `/docs` | Scalar API reference with a "Try it" client |
| GET | `/openapi.json` | OpenAPI 3.1 spec (import into Postman / Insomnia) |
| GET | `/api/geo` | Visitor country → pricing region |
| POST | `/api/contact` | Contact form (saved to MongoDB + emails) |
| POST | `/api/validate-referral` | Validate a GoDevs referral / discount code |
| POST | `/api/create-order` | Create a Razorpay order |
| POST | `/api/verify-payment` | Verify checkout signature, mark order paid |
| POST | `/api/payment-failed` | Record a failed payment attempt |
| GET | `/api/orders/:orderId` | Public order status |
| POST | `/api/webhooks/razorpay` | Razorpay webhook (`payment.captured`, `order.paid`, `payment.failed`) |

`/docs` and `/openapi.json` are on by default outside production; set `API_DOCS_ENABLED=true` to expose them in production.
The spec lives in `api/src/docs/openapi.ts` — update it when you add or change an endpoint.

---

## Local development

```bash
# Install both apps
npm run install:all

# Configure secrets
cp api/.env.example api/.env   # MongoDB, Razorpay, Resend
cp web/.env.example web/.env   # public build-time vars

# Terminal 1 — API on http://localhost:5050
npm run dev:api

# Terminal 2 — web on http://localhost:8080 (proxies /api to the API)
npm run dev:web
```

Other web scripts (`npm --prefix web run …`): `build`, `preview`, `lint`, `seo:audit`.

### Payments

- `/payment?project=<student-project-id>` — fixed-price student project (priced on the server by project id).
  After adding or re-pricing projects in `web/src/components/student-projects/data.ts`, run
  `npm --prefix api run catalog:sync` to regenerate `api/src/constants/student-projects.json`.
- `/payment?amount=5000&for=Invoice%20INV-1042` — shareable custom-amount payment link.
- `/payment?project=<id>&ref=GODEVS299` — pre-fills a referral code.

#### Referral codes (instant discount, server-validated)

| Code | Discount |
|------|----------|
| `GODEVS299` | ₹299 |
| `TEAMGO399` | ₹399 |
| `GOBUILD449` | ₹449 |
| `GOCODE349` | ₹349 |
| `GOSTUDY499` | ₹499 |

Codes live only in `api/src/constants/referrals.ts`. Ask when you need more.

### Deployment

- **web** → Vercel with Root Directory `web`. Copy values from `web/.env.prod` into Vercel env vars
  (`VITE_API_URL`, `VITE_RAZORPAY_KEY_ID`, analytics flags).
- **api** → Render (see root `render.yaml`, Root Directory `api`).
  1. Create a Web Service (or Blueprint from `render.yaml`).
  2. Paste secrets from `api/.env.prod` into Render → Environment
     (`MONGODB_URI`, Razorpay live keys, `RESEND_API_KEY`, `CORS_ORIGINS`).
  3. Health check path: `/health`.
  4. After the service URL is live, set Vercel `VITE_API_URL` to that origin and redeploy web.
  5. Register `https://<api-host>/api/webhooks/razorpay` in Razorpay Dashboard → Webhooks
     with the same secret as `RAZORPAY_WEBHOOK_SECRET`.

---

## Contact

| Channel | Details |
|--------|---------|
| Website | [www.teamgodevs.in](https://www.teamgodevs.in/) |
| Email | [hello@teamgodevs.in](mailto:hello@teamgodevs.in) |
| WhatsApp | [+91 96777 23429](https://wa.me/919677723429) |
| Office | HSR Layout, Bengaluru, Karnataka, India |
| Hours | Mon – Fri, 10:00 AM – 7:00 PM IST |

Have an idea? Let’s build something useful together.

---

<p align="center">
  <sub>© TeamGoDevs · Digital product studio since 2019</sub>
</p>

import { PAYMENT_PURPOSE_LABELS, type PaymentPurpose } from '../constants/catalog.js';
import { formatMinorAmount } from '../utils/pricing.js';
import { SITE_EMAIL, SITE_URL, escapeHtml, firstName } from './layout.js';

export type PaymentBalanceLine = {
  label: string;
  amountPaise: number;
  receipt?: string | null;
  paidAt?: string | null;
};

export type PaymentBalanceSummary = {
  kind: 'installment' | 'consolidated';
  packagePaise: number;
  previouslyPaidPaise: number;
  remainingPaise: number;
  totalPaidPaise: number;
  lines?: PaymentBalanceLine[];
};

export type PaymentEmailData = {
  orderId: string;
  paymentId: string;
  receipt: string;
  amount: number;
  currency: string;
  subtotal?: number | null;
  discountPaise?: number | null;
  referralCode?: string | null;
  purpose: PaymentPurpose;
  itemName: string;
  itemCode?: string | null;
  customer: { name: string; email: string; phone: string; college?: string | null };
  notes?: string | null;
  paidAt: Date;
  balance?: PaymentBalanceSummary | null;
};

const LOGO_URL = `${SITE_URL}/Logo_1.png`;
const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function formatPaidAt(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function money(paise: number, currency: string): string {
  return escapeHtml(formatMinorAmount(paise, currency));
}

function invoiceShell(options: {
  preheader: string;
  title: string;
  eyebrow: string;
  body: string;
  footerNote: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>${escapeHtml(options.title)}</title>
</head>
<body style="margin:0;padding:0;background:#0b1220;-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(options.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0b1220;padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;background:#fafaf8;border-radius:4px;overflow:hidden;box-shadow:0 24px 80px rgba(0,0,0,0.35);">
          <tr>
            <td style="height:4px;background:#16a34a;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:36px 40px 28px;border-bottom:1px solid #e8e6e1;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="top" style="width:56%;">
                    <img src="${LOGO_URL}" alt="TeamGoDevs" width="48" height="48" style="display:block;width:48px;height:48px;border-radius:10px;" />
                    <p style="margin:14px 0 0;font-family:${FONT};font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#111827;">TeamGoDevs</p>
                    <p style="margin:4px 0 0;font-family:${FONT};font-size:12px;line-height:1.55;color:#6b7280;">
                      Digital product studio<br/>HSR Layout, Bengaluru · India
                    </p>
                  </td>
                  <td valign="top" align="right" style="width:44%;">
                    <p style="margin:0;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#16a34a;">
                      ${escapeHtml(options.eyebrow)}
                    </p>
                    <p style="margin:8px 0 0;font-family:${FONT};font-size:26px;font-weight:700;letter-spacing:-0.03em;color:#111827;">
                      ${escapeHtml(options.title)}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 40px 8px;font-family:${FONT};">
              ${options.body}
            </td>
          </tr>
          <tr>
            <td style="padding:28px 40px 36px;border-top:1px solid #e8e6e1;">
              <p style="margin:0;font-family:${FONT};font-size:12px;line-height:1.7;color:#6b7280;text-align:center;">
                Questions? Reply to this email or write to
                <a href="mailto:${SITE_EMAIL}" style="color:#16a34a;text-decoration:none;font-weight:600;">${SITE_EMAIL}</a>
                · <a href="${SITE_URL}" style="color:#16a34a;text-decoration:none;font-weight:600;">teamgodevs.in</a>
              </p>
              <p style="margin:16px 0 0;font-family:${FONT};font-size:11px;line-height:1.6;color:#9ca3af;text-align:center;">
                ${options.footerNote}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function metaBlock(data: PaymentEmailData): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
      <tr>
        <td valign="top" width="50%" style="padding-right:12px;">
          <p style="margin:0 0 8px;font-family:${FONT};font-size:10px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#9ca3af;">Billed to</p>
          <p style="margin:0;font-family:${FONT};font-size:15px;font-weight:700;color:#111827;">${escapeHtml(data.customer.name)}</p>
          <p style="margin:6px 0 0;font-family:${FONT};font-size:13px;line-height:1.6;color:#4b5563;">
            ${escapeHtml(data.customer.email)}<br/>
            ${escapeHtml(data.customer.phone)}
            ${data.customer.college ? `<br/>${escapeHtml(data.customer.college)}` : ''}
          </p>
        </td>
        <td valign="top" width="50%" style="padding-left:12px;">
          <p style="margin:0 0 8px;font-family:${FONT};font-size:10px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#9ca3af;">Invoice details</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:3px 0;font-family:${FONT};font-size:12px;color:#6b7280;">Invoice no.</td>
              <td align="right" style="padding:3px 0;font-family:${FONT};font-size:12px;font-weight:600;color:#111827;">${escapeHtml(data.receipt)}</td>
            </tr>
            <tr>
              <td style="padding:3px 0;font-family:${FONT};font-size:12px;color:#6b7280;">Paid on</td>
              <td align="right" style="padding:3px 0;font-family:${FONT};font-size:12px;font-weight:600;color:#111827;">${escapeHtml(formatPaidAt(data.paidAt))} IST</td>
            </tr>
            <tr>
              <td style="padding:3px 0;font-family:${FONT};font-size:12px;color:#6b7280;">Payment ID</td>
              <td align="right" style="padding:3px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;font-weight:600;color:#111827;">${escapeHtml(data.paymentId)}</td>
            </tr>
            <tr>
              <td style="padding:3px 0;font-family:${FONT};font-size:12px;color:#6b7280;">Order ID</td>
              <td align="right" style="padding:3px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;font-weight:600;color:#111827;">${escapeHtml(data.orderId)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  `;
}

function lineItems(data: PaymentEmailData): string {
  const subtotal = data.subtotal && data.subtotal > 0 ? data.subtotal : data.amount;
  const discount = data.discountPaise && data.discountPaise > 0 ? data.discountPaise : 0;
  const itemLabel = data.itemCode ? `${data.itemName} · ${data.itemCode}` : data.itemName;

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
      <tr>
        <td style="padding:0 0 10px;border-bottom:1px solid #e8e6e1;font-family:${FONT};font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#9ca3af;">Description</td>
        <td align="right" style="padding:0 0 10px;border-bottom:1px solid #e8e6e1;font-family:${FONT};font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#9ca3af;">Amount</td>
      </tr>
      <tr>
        <td style="padding:16px 0;border-bottom:1px solid #f3f1ec;font-family:${FONT};font-size:14px;line-height:1.5;color:#111827;">
          <strong>${escapeHtml(itemLabel)}</strong><br/>
          <span style="color:#6b7280;font-size:12px;">${escapeHtml(PAYMENT_PURPOSE_LABELS[data.purpose])} · Paid online via Razorpay</span>
        </td>
        <td align="right" valign="top" style="padding:16px 0;border-bottom:1px solid #f3f1ec;font-family:${FONT};font-size:14px;font-weight:600;color:#111827;">
          ${money(subtotal, data.currency)}
        </td>
      </tr>
      ${
        discount > 0
          ? `<tr>
        <td style="padding:14px 0;border-bottom:1px solid #f3f1ec;font-family:${FONT};font-size:14px;color:#166534;">
          Discount${data.referralCode ? ` · ${escapeHtml(data.referralCode)}` : ''}
        </td>
        <td align="right" style="padding:14px 0;border-bottom:1px solid #f3f1ec;font-family:${FONT};font-size:14px;font-weight:600;color:#166534;">
          −${money(discount, data.currency)}
        </td>
      </tr>`
          : ''
      }
      <tr>
        <td style="padding:20px 0 0;font-family:${FONT};font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#111827;">Total paid</td>
        <td align="right" style="padding:20px 0 0;font-family:${FONT};font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#111827;">
          ${money(data.amount, data.currency)}
        </td>
      </tr>
      <tr>
        <td colspan="2" style="padding:6px 0 0;font-family:${FONT};font-size:11px;color:#16a34a;text-align:right;font-weight:600;">
          Status · ${escapeHtml(receiptStatus(data))}
        </td>
      </tr>
    </table>
  `;
}

function receiptStatus(data: PaymentEmailData): string {
  if (data.balance?.kind === 'consolidated' || (data.balance && data.balance.remainingPaise <= 0)) {
    return 'Paid in full';
  }
  if (data.purpose === 'college-advance') return 'Advance paid';
  if (data.purpose === 'college-balance') return 'Balance payment received';
  return 'Paid in full';
}

function balanceBlock(data: PaymentEmailData): string {
  const balance = data.balance;
  if (!balance) return '';
  const rows =
    balance.kind === 'consolidated'
      ? ([
          ['Package total', balance.packagePaise],
          ['Total paid', balance.totalPaidPaise],
          ['Remaining', balance.remainingPaise],
        ] as const)
      : ([
          ['Package total', balance.packagePaise],
          ['Previously paid', balance.previouslyPaidPaise],
          ['This payment', data.amount],
          ['Total paid', balance.totalPaidPaise],
          ['Remaining', balance.remainingPaise],
        ] as const);

  const history =
    balance.kind === 'consolidated' && balance.lines?.length
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0;border-collapse:collapse;">
          <tr>
            <td style="padding:0 0 8px;border-bottom:1px solid #e8e6e1;font-family:${FONT};font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#9ca3af;">Payments</td>
            <td align="right" style="padding:0 0 8px;border-bottom:1px solid #e8e6e1;font-family:${FONT};font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#9ca3af;">Amount</td>
          </tr>
          ${balance.lines
            .map(
              (line) => `<tr>
            <td style="padding:10px 0;border-bottom:1px solid #f3f1ec;font-family:${FONT};font-size:13px;color:#111827;">
              ${escapeHtml(line.label)}${line.receipt ? `<br/><span style="color:#6b7280;font-size:12px;">${escapeHtml(line.receipt)}</span>` : ''}
            </td>
            <td align="right" style="padding:10px 0;border-bottom:1px solid #f3f1ec;font-family:${FONT};font-size:13px;font-weight:600;color:#111827;">${money(line.amountPaise, data.currency)}</td>
          </tr>`
            )
            .join('')}
        </table>`
      : '';

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;background:#f7fbf9;border-radius:2px;">
      <tr>
        <td style="padding:16px 18px;">
          <p style="margin:0 0 10px;font-family:${FONT};font-size:10px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#9ca3af;">Package balance</p>
          ${rows
            .map(
              ([label, paise]) => `<p style="margin:0 0 6px;font-family:${FONT};font-size:13px;color:#374151;">
                <span style="color:#6b7280;">${label}</span>
                <span style="float:right;font-weight:600;color:#111827;">${money(paise, data.currency)}</span>
              </p>`
            )
            .join('')}
          ${history}
        </td>
      </tr>
    </table>
  `;
}

export function buildPaymentReceiptEmailHtml(data: PaymentEmailData): string {
  const name = firstName(data.customer.name);
  const amount = formatMinorAmount(data.amount, data.currency);

  const notes = data.notes
    ? `<p style="margin:24px 0 0;padding:14px 16px;background:#f3f1ec;border-radius:2px;font-family:${FONT};font-size:13px;line-height:1.65;color:#4b5563;"><strong style="color:#111827;">Your note:</strong> ${escapeHtml(data.notes)}</p>`
    : '';

  const body = `
    <p style="margin:0 0 24px;font-family:${FONT};font-size:15px;line-height:1.7;color:#374151;">
      Hi ${escapeHtml(name)}, thank you for your payment. This is your official invoice from TeamGoDevs for
      <strong style="color:#111827;">${escapeHtml(data.itemName)}</strong>.
    </p>
    ${metaBlock(data)}
    ${lineItems(data)}
    ${balanceBlock(data)}
    ${notes}
    <p style="margin:28px 0 0;font-family:${FONT};font-size:13px;line-height:1.7;color:#6b7280;">
      ${
        data.balance && data.balance.remainingPaise > 0
          ? `Remaining balance ${escapeHtml(formatMinorAmount(data.balance.remainingPaise, data.currency))}. `
          : ''
      }Our team will contact you within 24 hours on email or WhatsApp to confirm next steps.
      Please keep this invoice for your records.
    </p>
  `;

  return invoiceShell({
    preheader: `Invoice ${data.receipt} · ${amount} paid — thank you, ${name}`,
    title: data.balance?.kind === 'consolidated' ? 'Consolidated invoice' : 'Invoice',
    eyebrow: data.balance?.kind === 'consolidated' ? 'Paid in full' : 'Payment received',
    body,
    footerNote: `Sent because a payment was completed on <a href="${SITE_URL}" style="color:#9ca3af;">teamgodevs.in</a>.`,
  });
}

export function buildPaymentTeamEmailHtml(data: PaymentEmailData): string {
  const amount = formatMinorAmount(data.amount, data.currency);

  const notes = data.notes
    ? `<p style="margin:24px 0 0;padding:14px 16px;background:#f3f1ec;border-radius:2px;font-family:${FONT};font-size:13px;line-height:1.65;color:#4b5563;"><strong style="color:#111827;">Customer notes:</strong> ${escapeHtml(data.notes)}</p>`
    : '';

  const body = `
    <p style="margin:0 0 24px;font-family:${FONT};font-size:15px;line-height:1.7;color:#374151;">
      New online payment of <strong style="color:#111827;">${escapeHtml(amount)}</strong> from
      <strong style="color:#111827;">${escapeHtml(data.customer.name)}</strong>. Follow up within 24 hours.
    </p>
    ${metaBlock(data)}
    ${lineItems(data)}
    ${balanceBlock(data)}
    ${notes}
  `;

  return invoiceShell({
    preheader: `${amount} paid · ${data.customer.name} · ${data.itemName}`,
    title: 'Invoice copy',
    eyebrow: 'New payment',
    body,
    footerNote: 'Internal copy of the customer invoice.',
  });
}

export function buildBalancePaymentRequestEmailHtml(input: {
  name: string;
  projectTitle: string;
  amountInr: number;
  packageInr: number;
  receivedInr: number;
  remainingAfterInr: number;
  payUrl: string;
}): string {
  const amount = formatMinorAmount(input.amountInr * 100, 'INR');
  const body = `
    <p style="margin:0 0 18px;font-family:${FONT};font-size:15px;line-height:1.7;color:#374151;">
      Hi ${escapeHtml(firstName(input.name))}, a payment of <strong style="color:#111827;">${escapeHtml(amount)}</strong>
      is requested for <strong style="color:#111827;">${escapeHtml(input.projectTitle)}</strong>.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;background:#f7fbf9;">
      <tr>
        <td style="padding:16px 18px;font-family:${FONT};font-size:13px;line-height:1.8;color:#374151;">
          Package total · <strong>${escapeHtml(formatMinorAmount(input.packageInr * 100, 'INR'))}</strong><br/>
          Already paid · <strong>${escapeHtml(formatMinorAmount(input.receivedInr * 100, 'INR'))}</strong><br/>
          This payment · <strong>${escapeHtml(amount)}</strong><br/>
          Remaining after this payment · <strong>${escapeHtml(formatMinorAmount(input.remainingAfterInr * 100, 'INR'))}</strong>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 22px;">
      <a href="${escapeHtml(input.payUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#047857;color:#ffffff;font-family:${FONT};font-size:14px;font-weight:700;text-decoration:none;">Pay ${escapeHtml(amount)}</a>
    </p>
    <p style="margin:0;font-family:${FONT};font-size:13px;line-height:1.7;color:#6b7280;">
      This link is personal to your project. The amount is fixed and checkout opens with your registered email.
      If the button does not work, copy this address:<br/>
      <a href="${escapeHtml(input.payUrl)}" style="color:#16a34a;word-break:break-all;">${escapeHtml(input.payUrl)}</a>
    </p>
  `;

  return invoiceShell({
    preheader: `Payment request · ${amount} for ${input.projectTitle}`,
    title: 'Payment request',
    eyebrow: 'Balance due',
    body,
    footerNote: `Sent by TeamGoDevs for your college project on <a href="${SITE_URL}" style="color:#9ca3af;">teamgodevs.in</a>.`,
  });
}


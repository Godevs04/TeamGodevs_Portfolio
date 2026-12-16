import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { PaymentEmailData } from '../templates/payment-emails.js';
import { SITE_EMAIL, SITE_URL } from '../templates/layout.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveLogoPath(): string | null {
  const candidates = [
    path.join(__dirname, '../assets/logo.png'),
    path.join(__dirname, '../../src/assets/logo.png'),
    path.join(process.cwd(), 'src/assets/logo.png'),
    path.join(process.cwd(), 'dist/assets/logo.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/** Helvetica has no ₹ glyph — use ASCII-safe INR formatting for PDFKit. */
function moneyInr(paise: number): string {
  const rupees = paise / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `Rs. ${formatted}`;
}

function money(paise: number, currency: string): string {
  if (currency.toUpperCase() === 'INR') return moneyInr(paise);
  const amount = paise / 100;
  return `${currency} ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function truncateId(value: string, max = 28): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

export async function buildInvoicePdf(data: PaymentEmailData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, info: {
      Title: `Invoice ${data.receipt}`,
      Author: 'TeamGoDevs',
      Subject: 'Payment invoice',
      Creator: 'TeamGoDevs Billing',
    } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageW = 595.28;
    const pageH = 841.89;
    const marginX = 52;
    const contentW = pageW - marginX * 2;
    const colGap = 28;
    const colW = (contentW - colGap) / 2;
    const leftX = marginX;
    const rightX = marginX + colW + colGap;

    const green = '#16a34a';
    const greenDark = '#15803d';
    const ink = '#111827';
    const mute = '#6b7280';
    const softMute = '#9ca3af';
    const line = '#e8e6e1';
    const soft = '#f3f1ec';
    const cream = '#fafaf8';

    // Accent bar (matches payment email)
    doc.rect(0, 0, pageW, 4).fill(green);

    // ── Header: logo + brand | invoice title ──
    const logoPath = resolveLogoPath();
    const logoSize = 44;
    const headerY = 36;
    let brandTextX = leftX;

    if (logoPath) {
      try {
        doc.roundedRect(leftX, headerY, logoSize, logoSize, 10).fill(cream);
        doc.image(logoPath, leftX + 2, headerY + 2, {
          width: logoSize - 4,
          height: logoSize - 4,
          fit: [logoSize - 4, logoSize - 4],
          align: 'center',
          valign: 'center',
        });
        brandTextX = leftX + logoSize + 12;
      } catch {
        // Fall through to text-only brand if image fails
      }
    }

    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(16)
      .text('TeamGoDevs', brandTextX, headerY + 4, { width: colW - (brandTextX - leftX), lineBreak: false });
    doc
      .fillColor(mute)
      .font('Helvetica')
      .fontSize(8)
      .text('Digital product studio', brandTextX, headerY + 22, {
        width: colW - (brandTextX - leftX),
        lineBreak: false,
      });
    doc
      .fillColor(softMute)
      .fontSize(8)
      .text('HSR Layout, Bengaluru · India', brandTextX, headerY + 34, {
        width: colW - (brandTextX - leftX),
        lineBreak: false,
      });

    doc
      .fillColor(green)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('PAYMENT RECEIVED', rightX, headerY + 2, {
        width: colW,
        align: 'right',
        characterSpacing: 1.4,
        lineBreak: false,
      });
    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(26)
      .text('Invoice', rightX, headerY + 16, {
        width: colW,
        align: 'right',
        lineBreak: false,
      });

    doc
      .moveTo(marginX, 98)
      .lineTo(pageW - marginX, 98)
      .strokeColor(line)
      .lineWidth(1)
      .stroke();

    const paidAt = data.paidAt instanceof Date ? data.paidAt : new Date(data.paidAt);
    const paidLabel = new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(paidAt);

    // ── Two-column meta (email-style) ──
    const metaTop = 118;
    doc
      .fillColor(softMute)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('BILLED TO', leftX, metaTop, { characterSpacing: 1.2, lineBreak: false });
    doc
      .fillColor(softMute)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('INVOICE DETAILS', rightX, metaTop, {
        width: colW,
        characterSpacing: 1.2,
        lineBreak: false,
      });

    const bodyTop = metaTop + 16;

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(13).text(data.customer.name, leftX, bodyTop, {
      width: colW,
    });
    let leftY = doc.y + 6;
    doc.fillColor(mute).font('Helvetica').fontSize(9);
    doc.text(data.customer.email, leftX, leftY, { width: colW });
    leftY = doc.y + 3;
    doc.text(data.customer.phone, leftX, leftY, { width: colW });
    leftY = doc.y + 3;
    if (data.customer.college) {
      doc.text(data.customer.college, leftX, leftY, { width: colW });
      leftY = doc.y;
    }

    // Right: label / value rows (like email invoice details)
    const detailRows: Array<{ label: string; value: string }> = [
      { label: 'Invoice no.', value: data.receipt },
      { label: 'Paid on', value: `${paidLabel} IST` },
      { label: 'Payment ID', value: truncateId(data.paymentId) },
      { label: 'Order ID', value: truncateId(data.orderId) },
    ];

    let rightY = bodyTop;
    const labelW = 72;
    for (const row of detailRows) {
      doc
        .fillColor(mute)
        .font('Helvetica')
        .fontSize(9)
        .text(row.label, rightX, rightY, { width: labelW, lineBreak: false });
      doc
        .fillColor(ink)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(row.value, rightX + labelW, rightY, {
          width: colW - labelW,
          align: 'right',
          lineBreak: false,
        });
      rightY += 15;
    }

    const afterMeta = Math.max(leftY, rightY) + 30;

    // ── Line items ──
    doc
      .moveTo(marginX, afterMeta)
      .lineTo(pageW - marginX, afterMeta)
      .strokeColor(line)
      .stroke();

    const amountColW = 110;
    const amountColX = marginX + contentW - amountColW;
    const descColW = contentW - amountColW - 8;

    doc.fillColor(softMute).font('Helvetica-Bold').fontSize(8);
    doc.text('DESCRIPTION', marginX, afterMeta + 12, {
      width: descColW,
      characterSpacing: 1.1,
      lineBreak: false,
    });
    doc.text('AMOUNT', amountColX, afterMeta + 12, {
      width: amountColW,
      align: 'right',
      characterSpacing: 1.1,
      lineBreak: false,
    });

    doc
      .moveTo(marginX, afterMeta + 30)
      .lineTo(pageW - marginX, afterMeta + 30)
      .strokeColor(line)
      .stroke();

    let y = afterMeta + 44;
    const subtotal = data.subtotal ?? data.amount;
    const discountPaise = data.discountPaise ?? 0;
    const purposeNote =
      data.balance?.kind === 'consolidated'
        ? 'College project · Consolidated payment statement'
        : data.purpose === 'college-advance'
          ? 'College project advance · Paid online via Razorpay'
          : data.purpose === 'college-balance'
            ? 'College project balance · Paid online via Razorpay'
            : data.purpose === 'student-project'
              ? 'Student project enrollment · Paid online via Razorpay'
              : 'Custom payment · Paid online via Razorpay';

    const itemTitleY = y;
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(11).text(data.itemName, marginX, itemTitleY, {
      width: descColW,
    });
    const titleBottom = doc.y;

    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(money(subtotal, data.currency), amountColX, itemTitleY, {
        width: amountColW,
        align: 'right',
        lineBreak: false,
      });

    y = titleBottom + 5;
    doc.fillColor(mute).font('Helvetica').fontSize(9).text(purposeNote, marginX, y, {
      width: descColW,
      lineBreak: false,
    });
    if (data.itemCode) {
      y += 13;
      doc.fillColor(softMute).text(data.itemCode, marginX, y, { width: descColW, lineBreak: false });
    }

    y += 22;
    doc
      .moveTo(marginX, y)
      .lineTo(pageW - marginX, y)
      .strokeColor(line)
      .stroke();
    y += 16;

    if (discountPaise > 0) {
      doc.fillColor(greenDark).font('Helvetica').fontSize(10);
      doc.text(
        `Referral discount${data.referralCode ? ` (${data.referralCode})` : ''}`,
        marginX,
        y,
        { width: descColW, lineBreak: false }
      );
      doc.text(`− ${money(discountPaise, data.currency)}`, amountColX, y, {
        width: amountColW,
        align: 'right',
        lineBreak: false,
      });
      y += 22;
      doc
        .moveTo(marginX, y)
        .lineTo(pageW - marginX, y)
        .strokeColor(line)
        .stroke();
      y += 16;
    }

    // Total row — email-style, no heavy card
    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('TOTAL PAID', marginX, y + 4, {
        characterSpacing: 0.8,
        lineBreak: false,
      });
    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(22)
      .text(money(data.amount, data.currency), amountColX - 40, y, {
        width: amountColW + 40,
        align: 'right',
        lineBreak: false,
      });

    y += 34;
    const statusLabel =
      data.balance?.kind === 'consolidated' || (data.balance && data.balance.remainingPaise <= 0)
        ? 'PAID IN FULL'
        : data.purpose === 'college-advance'
          ? 'ADVANCE PAID'
          : data.purpose === 'college-balance'
            ? 'BALANCE PAYMENT RECEIVED'
            : 'PAID IN FULL';
    doc
      .fillColor(green)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(`Status · ${statusLabel}`, marginX, y, {
        width: contentW,
        align: 'right',
        lineBreak: false,
      });

    y += 28;
    if (data.balance) {
      const balanceRows: Array<[string, number]> =
        data.balance.kind === 'consolidated'
          ? [
              ['Package total', data.balance.packagePaise],
              ['Total paid', data.balance.totalPaidPaise],
              ['Remaining', data.balance.remainingPaise],
            ]
          : [
              ['Package total', data.balance.packagePaise],
              ['Previously paid', data.balance.previouslyPaidPaise],
              ['This payment', data.amount],
              ['Total paid', data.balance.totalPaidPaise],
              ['Remaining', data.balance.remainingPaise],
            ];
      doc.fillColor(softMute).font('Helvetica-Bold').fontSize(8).text('PACKAGE BALANCE', marginX, y, {
        characterSpacing: 1.1,
        lineBreak: false,
      });
      y += 16;
      for (const [label, paise] of balanceRows) {
        doc.fillColor(mute).font('Helvetica').fontSize(9).text(label, marginX, y, { lineBreak: false });
        doc
          .fillColor(ink)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(money(paise, data.currency), amountColX, y, {
            width: amountColW,
            align: 'right',
            lineBreak: false,
          });
        y += 14;
      }
      if (data.balance.kind === 'consolidated' && data.balance.lines?.length) {
        y += 8;
        doc.fillColor(softMute).font('Helvetica-Bold').fontSize(8).text('PAYMENTS RECEIVED', marginX, y, {
          characterSpacing: 1.1,
          lineBreak: false,
        });
        y += 16;
        for (const line of data.balance.lines) {
          doc.fillColor(ink).font('Helvetica').fontSize(9).text(line.label, marginX, y, {
            width: descColW,
            lineBreak: false,
          });
          doc
            .fillColor(ink)
            .font('Helvetica-Bold')
            .fontSize(9)
            .text(money(line.amountPaise, data.currency), amountColX, y, {
              width: amountColW,
              align: 'right',
              lineBreak: false,
            });
          y += 13;
          if (line.receipt) {
            doc.fillColor(softMute).font('Helvetica').fontSize(8).text(line.receipt, marginX, y, {
              width: descColW,
              lineBreak: false,
            });
            y += 12;
          }
        }
      }
      y += 10;
    }
    doc
      .fillColor(mute)
      .font('Helvetica')
      .fontSize(9)
      .text(
        data.balance && data.balance.remainingPaise > 0
          ? `Remaining balance ${money(data.balance.remainingPaise, data.currency)}. Our team will contact you within 24 hours on email or WhatsApp to confirm next steps. Please keep this invoice for your records.`
          : 'Our team will contact you within 24 hours on email or WhatsApp to confirm next steps. Please keep this invoice for your records.',
        marginX,
        y,
        { width: contentW, align: 'left' }
      );

    // ── Footer ──
    const footerY = pageH - 78;
    doc
      .moveTo(marginX, footerY)
      .lineTo(pageW - marginX, footerY)
      .strokeColor(line)
      .stroke();

    if (logoPath) {
      try {
        doc.image(logoPath, marginX, footerY + 14, { width: 22, height: 22 });
      } catch {
        // ignore
      }
    }

    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('TeamGoDevs', marginX + 30, footerY + 14, { lineBreak: false });
    doc
      .fillColor(mute)
      .font('Helvetica')
      .fontSize(8)
      .text('Web, mobile & growth studio · Bengaluru, India', marginX + 30, footerY + 26, {
        lineBreak: false,
      });
    doc
      .fillColor(greenDark)
      .font('Helvetica')
      .fontSize(8)
      .text(`${SITE_EMAIL}  ·  ${SITE_URL.replace(/^https?:\/\//, '')}`, marginX + 30, footerY + 40, {
        lineBreak: false,
      });

    doc.end();
  });
}

export function invoiceFilename(receipt: string): string {
  const safe = receipt.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `TeamGoDevs-Invoice-${safe}.pdf`;
}

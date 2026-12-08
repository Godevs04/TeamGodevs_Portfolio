import PDFDocument from 'pdfkit';
import type { PaymentEmailData } from '../templates/payment-emails.js';
import { formatMinorAmount } from '../utils/pricing.js';

function money(paise: number, currency: string): string {
  return formatMinorAmount(paise, currency);
}

export async function buildInvoicePdf(data: PaymentEmailData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const green = '#059669';
    const ink = '#111827';
    const mute = '#6b7280';
    const line = '#e5e7eb';

    doc.fillColor(green).font('Helvetica-Bold').fontSize(20).text('TeamGoDevs', 48, 48);
    doc.fillColor(mute).font('Helvetica').fontSize(10).text('DIGITAL STUDIO', 48, 72);
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(18).text('INVOICE', 350, 48, { align: 'right', width: 200 });
    doc.fillColor(mute).font('Helvetica').fontSize(10).text(`# ${data.receipt}`, 350, 72, { align: 'right', width: 200 });

    doc.moveTo(48, 100).lineTo(547, 100).strokeColor(line).stroke();

    const paidAt = data.paidAt instanceof Date ? data.paidAt : new Date(data.paidAt);
    doc.fillColor(mute).fontSize(9).text('BILLED TO', 48, 120);
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(12).text(data.customer.name, 48, 136);
    doc.font('Helvetica').fontSize(10).fillColor(mute);
    doc.text(data.customer.email, 48, 154);
    doc.text(data.customer.phone, 48, 168);
    if (data.customer.college) doc.text(data.customer.college, 48, 182);

    doc.fillColor(mute).fontSize(9).text('PAYMENT', 350, 120);
    doc.fillColor(ink).font('Helvetica').fontSize(10);
    doc.text(`Paid ${paidAt.toLocaleString('en-IN')}`, 350, 136, { width: 200, align: 'right' });
    doc.fillColor(mute).text(`Payment ID  ${data.paymentId}`, 350, 154, { width: 200, align: 'right' });
    doc.text(`Order ID  ${data.orderId}`, 350, 168, { width: 200, align: 'right' });

    let y = 230;
    doc.moveTo(48, y).lineTo(547, y).strokeColor(line).stroke();
    y += 16;
    doc.fillColor(mute).font('Helvetica-Bold').fontSize(9);
    doc.text('ITEM', 48, y);
    doc.text('AMOUNT', 450, y, { width: 97, align: 'right' });
    y += 18;
    doc.moveTo(48, y).lineTo(547, y).strokeColor(line).stroke();
    y += 14;

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(11).text(data.itemName, 48, y, { width: 340 });
    if (data.itemCode) {
      doc.fillColor(mute).font('Helvetica').fontSize(9).text(data.itemCode, 48, y + 16);
    }
    const subtotal = data.subtotal ?? data.amount;
    const discountPaise = data.discountPaise ?? 0;
    doc.fillColor(ink).font('Helvetica').fontSize(11).text(money(subtotal, data.currency), 450, y, {
      width: 97,
      align: 'right',
    });

    y += 48;
    if (discountPaise > 0) {
      doc.fillColor(green).fontSize(10).text(`Referral ${data.referralCode ?? ''}`.trim(), 300, y);
      doc.text(`−${money(discountPaise, data.currency)}`, 450, y, { width: 97, align: 'right' });
      y += 20;
    }

    doc.moveTo(300, y).lineTo(547, y).strokeColor(line).stroke();
    y += 14;
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(13).text('Total paid', 300, y);
    doc.text(money(data.amount, data.currency), 450, y, { width: 97, align: 'right' });
    y += 28;

    doc.roundedRect(48, y, 120, 28, 6).fill(green);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11).text('PAID IN FULL', 60, y + 8);

    y += 56;
    doc.fillColor(mute).font('Helvetica').fontSize(9);
    doc.text(
      'Thank you for choosing TeamGoDevs. Keep this invoice for your records. Questions? Write to hello@teamgodevs.in',
      48,
      y,
      { width: 500 }
    );

    doc.end();
  });
}

export function invoiceFilename(receipt: string): string {
  const safe = receipt.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `TeamGoDevs-Invoice-${safe}.pdf`;
}

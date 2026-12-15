import { detailRow, escapeHtml, firstName, renderEmailLayout, SITE_URL } from './layout.js';
import { ACADEMIC_STATUS_LABELS } from '../validators/academic-project.schema.js';

/** Local shape for email templates — avoids importing the service (circular). */
type AcademicEmailProject = {
  status: string;
  student: {
    name: string;
    phone: string;
    email: string;
    register_number: string;
    college: string;
  };
  project: {
    title: string;
    guide_name: string;
    tech_stack: string | null;
    topic_finalized: boolean;
    tech_finalized: boolean;
    guide_authorized: boolean;
  };
  milestones: {
    first_review_at: string | null;
    second_review_at: string | null;
    viva_at: string | null;
  };
  notes: string | null;
  has_abstract: boolean;
};

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function academicStatusLabel(status: string): string {
  return (
    ACADEMIC_STATUS_LABELS[status as keyof typeof ACADEMIC_STATUS_LABELS] ?? status
  );
}

export function buildAcademicTeamEmailHtml(project: AcademicEmailProject): string {
  const body = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;background:#ffffff;">
      <tr>
        <td style="padding:18px 20px;background:linear-gradient(180deg,#f8fafc 0%,#ffffff 100%);border-bottom:1px solid #e2e8f0;">
          <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#059669;">
            College intake
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:8px 20px 20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            ${detailRow('Student', project.student.name)}
            ${detailRow('Register no.', project.student.register_number)}
            ${detailRow('Phone', project.student.phone)}
            ${detailRow('Email', project.student.email, true)}
            ${detailRow('College', project.student.college)}
            ${detailRow('Project', project.project.title)}
            ${detailRow('Guide', project.project.guide_name)}
            ${detailRow('Tech stack', project.project.tech_stack || '—')}
            ${detailRow('Topic finalized', project.project.topic_finalized ? 'Yes' : 'No')}
            ${detailRow('Tech finalized', project.project.tech_finalized ? 'Yes' : 'No')}
            ${detailRow('Guide authorized', project.project.guide_authorized ? 'Yes' : 'No')}
            ${detailRow('1st review', formatDate(project.milestones.first_review_at))}
            ${detailRow('2nd review', formatDate(project.milestones.second_review_at))}
            ${detailRow('Viva', formatDate(project.milestones.viva_at))}
            ${detailRow('Abstract PDF', project.has_abstract ? 'Attached in admin' : 'Not uploaded')}
            ${detailRow('Status', academicStatusLabel(String(project.status)))}
          </table>
        </td>
      </tr>
    </table>
    ${
      project.notes
        ? `<div style="margin-top:20px;padding:20px;border-radius:18px;background:#f8fafc;border:1px solid #e2e8f0;">
      <p style="margin:0 0 10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#64748b;">Notes</p>
      <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.75;color:#334155;white-space:pre-wrap;">${escapeHtml(project.notes)}</p>
    </div>`
        : ''
    }
  `;

  return renderEmailLayout({
    preheader: `College intake — ${project.student.name} · ${project.project.title}`,
    eyebrow: 'Academic project',
    headline: 'New college intake received',
    intro: `A student submitted the college intake form on <strong style="color:#0f172a;">teamgodevs.in</strong>. Open Admin → Academic projects to track reviews and payments.`,
    body,
    accent: 'emerald',
  });
}

export function buildAcademicConfirmationEmailHtml(project: AcademicEmailProject): string {
  const name = firstName(project.student.name);
  const body = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #d1fae5;border-radius:18px;overflow:hidden;background:linear-gradient(180deg,#f0fdf4 0%,#ffffff 100%);">
      <tr>
        <td style="padding:18px 20px;border-bottom:1px solid #d1fae5;">
          <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#059669;">
            Submission summary
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 20px 20px;">
          <p style="margin:0 0 10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#334155;">
            <strong style="color:#0f172a;">Project:</strong> ${escapeHtml(project.project.title)}
          </p>
          <p style="margin:0 0 10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#334155;">
            <strong style="color:#0f172a;">Guide:</strong> ${escapeHtml(project.project.guide_name)}
          </p>
          <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#334155;">
            <strong style="color:#0f172a;">Register no.:</strong> ${escapeHtml(project.student.register_number)}
          </p>
        </td>
      </tr>
    </table>
    <p style="margin:20px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#475569;">
      Pay the <strong style="color:#0f172a;">₹1,000 advance</strong> to lock your slot — that is when we put your project on the delivery track for the review / viva dates you shared. Package total is ₹2,500 (₹1,500 due before handover).
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
      <tr>
        <td>
          <a href="${SITE_URL}/student-projects"
             style="display:inline-block;padding:14px 24px;border-radius:14px;background:linear-gradient(135deg,#10b981,#059669);color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;text-decoration:none;">
            Browse student projects
          </a>
        </td>
      </tr>
    </table>
  `;

  return renderEmailLayout({
    preheader: `Thanks ${name} — we received your college project details.`,
    eyebrow: 'Intake confirmed',
    headline: `Thanks, ${name}!`,
    intro: `Your college project intake is with <strong style="color:#0f172a;">TeamGoDevs</strong>. A teammate will review titles, guide approval, and review dates shortly.`,
    body,
    accent: 'emerald',
    footerNote: `You received this because you submitted the college intake form on
          <a href="${SITE_URL}" style="color:#64748b;text-decoration:underline;">teamgodevs.in</a>.`,
  });
}

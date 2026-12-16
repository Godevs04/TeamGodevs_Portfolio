import { Types } from 'mongoose';
import { isDatabaseReady } from '../config/db.js';
import { AcademicCheckoutDraft } from '../models/AcademicCheckoutDraft.js';
import { AcademicPaymentRequest } from '../models/AcademicPaymentRequest.js';
import { AcademicProject } from '../models/AcademicProject.js';
import { Enrollment } from '../models/Enrollment.js';
import { Order } from '../models/Order.js';
import { ReferralOffer } from '../models/ReferralOffer.js';
import { HttpError } from '../utils/http-error.js';
import { refreshReferralCache } from './offer.service.js';
import { deleteAbstractObject } from './object-storage.service.js';

function requireDb() {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Database is not ready.');
  }
}

function toObjectIds(ids: string[]): Types.ObjectId[] {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  const objectIds = unique.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  if (objectIds.length === 0) {
    throw new HttpError(400, 'No valid records were selected.');
  }
  return objectIds;
}

export async function deleteEnrollmentsAdmin(ids: string[]): Promise<{ deleted: number }> {
  requireDb();
  const objectIds = toObjectIds(ids);
  const enrollments = await Enrollment.find({ _id: { $in: objectIds } })
    .select('_id orderId razorpayOrderId')
    .lean();

  if (enrollments.length === 0) {
    throw new HttpError(404, 'No matching student records found.');
  }

  const enrollmentIds = enrollments.map((item) => item._id);
  const orderIds = enrollments.map((item) => item.orderId).filter(Boolean);
  const razorpayOrderIds = enrollments
    .map((item) => item.razorpayOrderId)
    .filter((value): value is string => Boolean(value));

  await Order.deleteMany({
    $or: [
      { enrollmentId: { $in: enrollmentIds } },
      ...(orderIds.length ? [{ _id: { $in: orderIds } }] : []),
      ...(razorpayOrderIds.length ? [{ razorpayOrderId: { $in: razorpayOrderIds } }] : []),
    ],
  });

  const result = await Enrollment.deleteMany({ _id: { $in: enrollmentIds } });
  return { deleted: result.deletedCount ?? 0 };
}

export async function deleteAcademicProjectsAdmin(ids: string[]): Promise<{ deleted: number }> {
  requireDb();
  const objectIds = toObjectIds(ids);
  const projects = await AcademicProject.find({ _id: { $in: objectIds } })
    .select('_id orderId razorpayOrderId checkoutKey abstractFile')
    .lean();

  if (projects.length === 0) {
    throw new HttpError(404, 'No matching academic records found.');
  }

  const projectIds = projects.map((item) => item._id);
  const orderIds = projects.map((item) => item.orderId).filter(Boolean);
  const razorpayOrderIds = projects
    .map((item) => item.razorpayOrderId)
    .filter((value): value is string => Boolean(value));
  const checkoutKeys = projects
    .map((item) => item.checkoutKey)
    .filter((value): value is string => Boolean(value));

  const drafts = await AcademicCheckoutDraft.find({
    $or: [
      { academicProjectId: { $in: projectIds } },
      ...(checkoutKeys.length ? [{ checkoutKey: { $in: checkoutKeys } }] : []),
    ],
  })
    .select('_id orderId razorpayOrderId abstractFile')
    .lean();

  const draftIds = drafts.map((item) => item._id);
  const draftOrderIds = drafts.map((item) => item.orderId).filter(Boolean);
  const draftRazorpayOrderIds = drafts
    .map((item) => item.razorpayOrderId)
    .filter((value): value is string => Boolean(value));

  await Promise.all([
    ...projects.map((project) =>
      deleteAbstractObject({
        provider: project.abstractFile?.storageProvider,
        key: project.abstractFile?.storageKey,
      })
    ),
    ...drafts.map((draft) =>
      deleteAbstractObject({
        provider: draft.abstractFile?.storageProvider,
        key: draft.abstractFile?.storageKey,
      })
    ),
  ]);

  const allOrderIds = [...orderIds, ...draftOrderIds];
  const allRazorpayOrderIds = [...razorpayOrderIds, ...draftRazorpayOrderIds];

  await Order.deleteMany({
    $or: [
      { academicProjectId: { $in: projectIds } },
      ...(draftIds.length ? [{ academicCheckoutDraftId: { $in: draftIds } }] : []),
      ...(allOrderIds.length ? [{ _id: { $in: allOrderIds } }] : []),
      ...(allRazorpayOrderIds.length ? [{ razorpayOrderId: { $in: allRazorpayOrderIds } }] : []),
    ],
  });

  await AcademicPaymentRequest.deleteMany({ academicProjectId: { $in: projectIds } });

  await AcademicCheckoutDraft.deleteMany({
    $or: [
      { academicProjectId: { $in: projectIds } },
      ...(checkoutKeys.length ? [{ checkoutKey: { $in: checkoutKeys } }] : []),
    ],
  });

  const result = await AcademicProject.deleteMany({ _id: { $in: projectIds } });
  return { deleted: result.deletedCount ?? 0 };
}

export async function deleteReferralsAdmin(codes: string[]): Promise<{ deleted: number }> {
  requireDb();
  const unique = [...new Set(codes.map((code) => code.trim().toUpperCase()).filter(Boolean))];
  if (unique.length === 0) {
    throw new HttpError(400, 'No valid referral codes were selected.');
  }
  const result = await ReferralOffer.deleteMany({ code: { $in: unique } });
  if ((result.deletedCount ?? 0) === 0) {
    throw new HttpError(404, 'No matching referral codes found.');
  }
  await refreshReferralCache(true);
  return { deleted: result.deletedCount ?? 0 };
}

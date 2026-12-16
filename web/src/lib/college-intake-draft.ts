const STORAGE_KEY = 'tg_college_intake_draft_v1';
const DB_NAME = 'tg-college-intake';
const STORE_NAME = 'abstract';
const PDF_KEY = 'pending-abstract';

export type CollegeIntakeFormDraft = {
  studentName: string;
  phone: string;
  email: string;
  registerNumber: string;
  college: string;
  course: string;
  yearOrSemester: string;
  projectTitle: string;
  guideName: string;
  techStack: string;
  topicFinalized: boolean;
  techFinalized: boolean;
  guideAuthorized: boolean;
  firstReviewAt: string;
  secondReviewAt: string;
  vivaAt: string;
  notes: string;
};

export type CollegeIntakeSession = {
  step: number;
  startedAt: number;
  form: CollegeIntakeFormDraft;
  checkoutId?: string;
  checkoutKey?: string;
  abstractName?: string;
};

export function loadCollegeIntakeSession(): CollegeIntakeSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CollegeIntakeSession;
    if (!parsed?.form || typeof parsed.step !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCollegeIntakeSession(session: CollegeIntakeSession): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Private mode / quota — form still works for this page view.
  }
}

export function clearCollegeIntakeSession(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  void clearCollegeIntakeAbstract();
}

function openAbstractDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open intake storage.'));
  });
}

export async function saveCollegeIntakeAbstract(file: File | null): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openAbstractDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    if (file) store.put(file, PDF_KEY);
    else store.delete(PDF_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save abstract PDF.'));
  });
  db.close();
}

export async function loadCollegeIntakeAbstract(): Promise<File | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openAbstractDb();
  const file = await new Promise<File | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(PDF_KEY);
    request.onsuccess = () => {
      const value = request.result;
      resolve(value instanceof File ? value : null);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not read abstract PDF.'));
  });
  db.close();
  return file;
}

export async function clearCollegeIntakeAbstract(): Promise<void> {
  try {
    await saveCollegeIntakeAbstract(null);
  } catch {
    // ignore
  }
}

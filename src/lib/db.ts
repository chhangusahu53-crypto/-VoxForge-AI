import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  increment,
  Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';

export const ADMIN_EMAIL = 'chhangusahu53@gmail.com';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  plan: 'free' | 'creator' | 'studio';
  billingCycle: 'monthly' | 'yearly';
  creditsUsed: number;
  creditsLimit: number;
  liveSessionsUsed: number;
  liveSessionsLimit: number;
  preferredLanguage: string;
  defaultFormat: 'wav' | 'mp3';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface GenerationRecord {
  id: string;
  ownerId: string;
  title: string;
  textPreview: string;
  voiceId: string;
  voiceName: string;
  language: string;
  style: string;
  emotion: string;
  speed: number;
  pitch: number;
  durationSec: number;
  charCount: number;
  modelUsed: string;
  isSaved: boolean;
  createdAtMs: number;
}

export interface DownloadRecord {
  id: string;
  ownerId: string;
  generationId: string;
  title: string;
  format: 'wav' | 'mp3';
  charCount: number;
  createdAtMs: number;
}

export interface VoiceProfileRecord {
  id: string;
  ownerId: string;
  name: string;
  kind: 'designed' | 'cloned';
  gender: 'female' | 'male' | 'neutral';
  language: string;
  baseVoice: string;
  description: string;
  consentGiven: boolean;
  consentOwnerName: string;
  status: 'active' | 'draft';
  createdAtMs: number;
}

export interface InterviewSessionRecord {
  id: string;
  ownerId: string;
  role: string;
  question: string;
  durationSec: number;
  wordCount: number;
  wpm: number;
  pacingVerdict: string;
  pacingNote: string;
  clarityNote: string;
  fillerNote: string;
  strengths: string[];
  nextTip: string;
  improvedOpening: string;
  transcriptPreview: string;
  createdAtMs: number;
}

export interface PlanRequestRecord {
  id: string;
  ownerId: string;
  email: string;
  plan: 'creator' | 'studio';
  billingCycle: 'monthly' | 'yearly';
  amountInr: number;
  paymentMethod: 'upi' | 'card' | 'netbanking';
  status: 'pending' | 'active' | 'cancelled';
  createdAtMs: number;
}

export interface ActivityLogRecord {
  id: string;
  ownerId: string;
  category: 'generation' | 'download' | 'coach' | 'voice' | 'plan';
  summary: string;
  createdAtMs: number;
}

export interface SystemSettingsRecord {
  freeCharLimit: number;
  creatorCharLimit: number;
  studioCharLimit: number;
  freeLiveLimit: number;
  creatorLiveLimit: number;
  studioLiveLimit: number;
  defaultModel: string;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettingsRecord = {
  freeCharLimit: 10000,
  creatorCharLimit: 150000,
  studioCharLimit: 750000,
  freeLiveLimit: 5,
  creatorLiveLimit: 40,
  studioLiveLimit: 200,
  defaultModel: 'gemini-3.8-flash-lite-tts',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

export function isEmailAdmin(user: User | null | undefined): boolean {
  return Boolean(user?.email && user.emailVerified && user.email === ADMIN_EMAIL);
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      return data;
    }
    const admin = isEmailAdmin(user);
    const fresh: UserProfile = {
      uid: user.uid,
      email: (user.email || 'user@voxforge.app').slice(0, 200),
      displayName: (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 120),
      role: admin ? 'admin' : 'user',
      plan: admin ? 'studio' : 'free',
      billingCycle: 'monthly',
      creditsUsed: 0,
      creditsLimit: 99999999,
      liveSessionsUsed: 0,
      liveSessionsLimit: 999999,
      preferredLanguage: 'en-IN',
      defaultFormat: 'mp3',
    };
    await setDoc(ref, {
      ...fresh,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return fresh;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: { displayName: string; preferredLanguage: string; defaultFormat: 'wav' | 'mp3' },
) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 120) || 'Creator',
      preferredLanguage: updates.preferredLanguage.slice(0, 20),
      defaultFormat: updates.defaultFormat,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function incrementUserCredits(uid: string, chars: number) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      creditsUsed: increment(Math.max(1, Math.round(chars))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function incrementUserLiveSessions(uid: string) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      liveSessionsUsed: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveGenerationRecord(
  ownerId: string,
  payload: Omit<GenerationRecord, 'id' | 'ownerId' | 'createdAtMs'>,
  explicitId?: string,
): Promise<GenerationRecord> {
  const id = explicitId || makeId('gen');
  const path = `generations/${id}`;
  const clean = {
    ownerId,
    title: payload.title.trim().slice(0, 140) || 'Untitled Clip',
    textPreview: payload.textPreview.trim().slice(0, 1200) || '-',
    voiceId: payload.voiceId.slice(0, 80),
    voiceName: payload.voiceName.slice(0, 80),
    language: payload.language.slice(0, 20),
    style: payload.style.slice(0, 60),
    emotion: payload.emotion.slice(0, 60),
    speed: Math.max(0.5, Math.min(2, Number(payload.speed) || 1)),
    pitch: Math.max(-10, Math.min(10, Number(payload.pitch) || 0)),
    durationSec: Math.max(0, Math.min(7200, Number(payload.durationSec) || 0)),
    charCount: Math.max(1, Math.min(1000000, Math.round(payload.charCount) || 1)),
    modelUsed: payload.modelUsed.slice(0, 80),
    isSaved: Boolean(payload.isSaved),
  };
  try {
    await setDoc(doc(db, 'generations', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listUserGenerations(ownerId: string): Promise<GenerationRecord[]> {
  const path = 'generations';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          title: String(data.title || 'Untitled'),
          textPreview: String(data.textPreview || ''),
          voiceId: String(data.voiceId || ''),
          voiceName: String(data.voiceName || ''),
          language: String(data.language || 'en-IN'),
          style: String(data.style || 'Conversational'),
          emotion: String(data.emotion || 'Natural'),
          speed: Number(data.speed || 1),
          pitch: Number(data.pitch || 0),
          durationSec: Number(data.durationSec || 0),
          charCount: Number(data.charCount || 0),
          modelUsed: String(data.modelUsed || ''),
          isSaved: Boolean(data.isSaved),
          createdAtMs: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 50);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function toggleGenerationSaved(id: string, isSaved: boolean) {
  const path = `generations/${id}`;
  try {
    await updateDoc(doc(db, 'generations', id), {
      isSaved,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGenerationRecord(id: string) {
  const path = `generations/${id}`;
  try {
    await deleteDoc(doc(db, 'generations', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordDownload(
  ownerId: string,
  payload: { generationId: string; title: string; format: 'wav' | 'mp3'; charCount: number },
): Promise<DownloadRecord> {
  const id = makeId('dl');
  const path = `downloads/${id}`;
  const clean = {
    ownerId,
    generationId: payload.generationId.slice(0, 128) || 'ad-hoc',
    title: payload.title.slice(0, 140) || 'VoxForge Clip',
    format: payload.format,
    charCount: Math.max(0, Math.min(1000000, Math.round(payload.charCount) || 0)),
  };
  try {
    await setDoc(doc(db, 'downloads', id), {
      ...clean,
      createdAt: serverTimestamp(),
    });
    return { id, ...clean, createdAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listUserDownloads(ownerId: string): Promise<DownloadRecord[]> {
  const path = 'downloads';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          generationId: String(data.generationId || ''),
          title: String(data.title || ''),
          format: (data.format === 'wav' ? 'wav' : 'mp3') as 'wav' | 'mp3',
          charCount: Number(data.charCount || 0),
          createdAtMs: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 50);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveVoiceProfile(
  ownerId: string,
  payload: Omit<VoiceProfileRecord, 'id' | 'ownerId' | 'createdAtMs'>,
): Promise<VoiceProfileRecord> {
  const id = makeId('vp');
  const path = `voiceProfiles/${id}`;
  const clean = {
    ownerId,
    name: payload.name.trim().slice(0, 80) || 'Custom Voice',
    kind: payload.kind,
    gender: payload.gender,
    language: payload.language.slice(0, 20),
    baseVoice: payload.baseVoice.slice(0, 60),
    description: payload.description.trim().slice(0, 500) || 'Custom designed studio voice.',
    consentGiven: payload.kind === 'cloned' ? true : Boolean(payload.consentGiven),
    consentOwnerName: payload.consentOwnerName.trim().slice(0, 120),
    status: payload.status,
  };
  try {
    await setDoc(doc(db, 'voiceProfiles', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...clean, createdAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listUserVoiceProfiles(ownerId: string): Promise<VoiceProfileRecord[]> {
  const path = 'voiceProfiles';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          name: String(data.name || ''),
          kind: (data.kind === 'cloned' ? 'cloned' : 'designed') as 'cloned' | 'designed',
          gender: (data.gender === 'male' || data.gender === 'neutral' ? data.gender : 'female') as 'female' | 'male' | 'neutral',
          language: String(data.language || 'en-IN'),
          baseVoice: String(data.baseVoice || 'Kore'),
          description: String(data.description || ''),
          consentGiven: Boolean(data.consentGiven),
          consentOwnerName: String(data.consentOwnerName || ''),
          status: (data.status === 'draft' ? 'draft' : 'active') as 'draft' | 'active',
          createdAtMs: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 30);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteVoiceProfile(id: string) {
  const path = `voiceProfiles/${id}`;
  try {
    await deleteDoc(doc(db, 'voiceProfiles', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveInterviewSession(
  ownerId: string,
  payload: Omit<InterviewSessionRecord, 'id' | 'ownerId' | 'createdAtMs'>,
): Promise<InterviewSessionRecord> {
  const id = makeId('int');
  const path = `interviewSessions/${id}`;
  const clean = {
    ownerId,
    role: payload.role.trim().slice(0, 80) || 'Software Engineer',
    question: payload.question.trim().slice(0, 400) || '-',
    durationSec: Math.max(0, Math.min(7200, Number(payload.durationSec) || 0)),
    wordCount: Math.max(0, Math.min(20000, Math.round(payload.wordCount) || 0)),
    wpm: Math.max(0, Math.min(500, Math.round(payload.wpm) || 0)),
    pacingVerdict: payload.pacingVerdict.trim().slice(0, 60) || 'Measured',
    pacingNote: payload.pacingNote.trim().slice(0, 400) || '-',
    clarityNote: payload.clarityNote.trim().slice(0, 400) || '-',
    fillerNote: payload.fillerNote.trim().slice(0, 400) || '-',
    strengths: payload.strengths.slice(0, 5).map((s) => String(s).slice(0, 200)),
    nextTip: payload.nextTip.trim().slice(0, 300) || '-',
    improvedOpening: payload.improvedOpening.trim().slice(0, 400) || '-',
    transcriptPreview: payload.transcriptPreview.trim().slice(0, 2000),
  };
  try {
    await setDoc(doc(db, 'interviewSessions', id), {
      ...clean,
      createdAt: serverTimestamp(),
    });
    return { id, ...clean, createdAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listUserInterviewSessions(ownerId: string): Promise<InterviewSessionRecord[]> {
  const path = 'interviewSessions';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(80),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          role: String(data.role || ''),
          question: String(data.question || ''),
          durationSec: Number(data.durationSec || 0),
          wordCount: Number(data.wordCount || 0),
          wpm: Number(data.wpm || 0),
          pacingVerdict: String(data.pacingVerdict || ''),
          pacingNote: String(data.pacingNote || ''),
          clarityNote: String(data.clarityNote || ''),
          fillerNote: String(data.fillerNote || ''),
          strengths: Array.isArray(data.strengths) ? data.strengths.map(String) : [],
          nextTip: String(data.nextTip || ''),
          improvedOpening: String(data.improvedOpening || ''),
          transcriptPreview: String(data.transcriptPreview || ''),
          createdAtMs: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 40);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteInterviewSession(id: string) {
  const path = `interviewSessions/${id}`;
  try {
    await deleteDoc(doc(db, 'interviewSessions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createPlanRequest(
  ownerId: string,
  payload: {
    email: string;
    plan: 'creator' | 'studio';
    billingCycle: 'monthly' | 'yearly';
    amountInr: number;
    paymentMethod: 'upi' | 'card' | 'netbanking';
  },
): Promise<PlanRequestRecord> {
  const id = makeId('plan');
  const path = `planRequests/${id}`;
  const clean = {
    ownerId,
    email: payload.email.slice(0, 200),
    plan: payload.plan,
    billingCycle: payload.billingCycle,
    amountInr: Math.max(0, Math.round(payload.amountInr)),
    paymentMethod: payload.paymentMethod,
    status: 'pending' as const,
  };
  try {
    await setDoc(doc(db, 'planRequests', id), {
      ...clean,
      createdAt: serverTimestamp(),
    });
    return { id, ...clean, createdAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function logActivity(
  ownerId: string,
  category: ActivityLogRecord['category'],
  summary: string,
) {
  const id = makeId('log');
  try {
    await setDoc(doc(db, 'activityLogs', id), {
      ownerId,
      category,
      summary: summary.slice(0, 240),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking audit log
    console.warn('Activity log skipped:', err);
  }
}

// --- Admin Queries ---
export async function adminListUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdateUserPlan(
  targetUid: string,
  updates: { plan: 'free' | 'creator' | 'studio'; creditsLimit: number; liveSessionsLimit: number },
) {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      plan: updates.plan,
      creditsLimit: Math.max(1000, Math.round(updates.creditsLimit)),
      liveSessionsLimit: Math.max(1, Math.round(updates.liveSessionsLimit)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminListAllPlanRequests(): Promise<PlanRequestRecord[]> {
  const path = 'planRequests';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        email: String(data.email || ''),
        plan: data.plan === 'studio' ? 'studio' : 'creator',
        billingCycle: data.billingCycle === 'yearly' ? 'yearly' : 'monthly',
        amountInr: Number(data.amountInr || 0),
        paymentMethod: (['upi', 'card', 'netbanking'].includes(String(data.paymentMethod))
          ? data.paymentMethod
          : 'upi') as 'upi' | 'card' | 'netbanking',
        status: (['pending', 'active', 'cancelled'].includes(String(data.status))
          ? data.status
          : 'pending') as 'pending' | 'active' | 'cancelled',
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdatePlanRequestStatus(
  id: string,
  status: 'pending' | 'active' | 'cancelled',
) {
  const path = `planRequests/${id}`;
  try {
    await updateDoc(doc(db, 'planRequests', id), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminListActivityLogs(): Promise<ActivityLogRecord[]> {
  const path = 'activityLogs';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        category: (data.category || 'generation') as ActivityLogRecord['category'],
        summary: String(data.summary || ''),
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminListAllGenerationsCount(): Promise<GenerationRecord[]> {
  const path = 'generations';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        title: String(data.title || ''),
        textPreview: String(data.textPreview || ''),
        voiceId: String(data.voiceId || ''),
        voiceName: String(data.voiceName || ''),
        language: String(data.language || 'en-IN'),
        style: String(data.style || ''),
        emotion: String(data.emotion || ''),
        speed: Number(data.speed || 1),
        pitch: Number(data.pitch || 0),
        durationSec: Number(data.durationSec || 0),
        charCount: Number(data.charCount || 0),
        modelUsed: String(data.modelUsed || ''),
        isSaved: Boolean(data.isSaved),
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getSystemSettings(): Promise<SystemSettingsRecord> {
  try {
    const snap = await getDoc(doc(db, 'systemSettings', 'limits'));
    if (!snap.exists()) return DEFAULT_SYSTEM_SETTINGS;
    const d = snap.data();
    return {
      freeCharLimit: Number(d.freeCharLimit || DEFAULT_SYSTEM_SETTINGS.freeCharLimit),
      creatorCharLimit: Number(d.creatorCharLimit || DEFAULT_SYSTEM_SETTINGS.creatorCharLimit),
      studioCharLimit: Number(d.studioCharLimit || DEFAULT_SYSTEM_SETTINGS.studioCharLimit),
      freeLiveLimit: Number(d.freeLiveLimit || DEFAULT_SYSTEM_SETTINGS.freeLiveLimit),
      creatorLiveLimit: Number(d.creatorLiveLimit || DEFAULT_SYSTEM_SETTINGS.creatorLiveLimit),
      studioLiveLimit: Number(d.studioLiveLimit || DEFAULT_SYSTEM_SETTINGS.studioLiveLimit),
      defaultModel: String(d.defaultModel || DEFAULT_SYSTEM_SETTINGS.defaultModel),
    };
  } catch {
    return DEFAULT_SYSTEM_SETTINGS;
  }
}

export async function adminSaveSystemSettings(settings: SystemSettingsRecord) {
  const path = 'systemSettings/limits';
  try {
    await setDoc(doc(db, 'systemSettings', 'limits'), {
      ...settings,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

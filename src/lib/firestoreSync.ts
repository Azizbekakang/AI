import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { AuthUser, Language, UserProfile } from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'doc';
}

function safeUniqueCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
  return cleaned.length >= 3 ? cleaned : 'EDU-0001';
}

export async function ensureUserRecordInFirestore(
  user: AuthUser,
  profile: UserProfile
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) return;

  const uid = fbUser.uid;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        email: fbUser.email,
        displayName: (user.fullName || fbUser.displayName || 'O‘quvchi').slice(0, 100),
        uniqueCode: safeUniqueCode(user.uniqueCode),
        grade: (profile.grade || '9-sinf').slice(0, 40),
        school: (profile.school || '').slice(0, 120),
        bio: (profile.bio || '').slice(0, 500),
        language: (['uz', 'en', 'ru'].includes(profile.language) ? profile.language : 'uz') as Language,
        role: 'STUDENT',
        isPremium: false,
        xp: 0,
        level: 1,
        streakDays: 0,
        longestStreak: 0,
        dailyGoalMinutes: Math.max(10, Math.min(480, Number(profile.dailyGoalMinutes) || 45)),
        showInLeaderboard: Boolean(profile.showInLeaderboard ?? true),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: (user.fullName || fbUser.displayName || 'O‘quvchi').slice(0, 100),
        grade: (profile.grade || '9-sinf').slice(0, 40),
        school: (profile.school || '').slice(0, 120),
        bio: (profile.bio || '').slice(0, 500),
        language: (['uz', 'en', 'ru'].includes(profile.language) ? profile.language : 'uz') as Language,
        dailyGoalMinutes: Math.max(10, Math.min(480, Number(profile.dailyGoalMinutes) || 45)),
        showInLeaderboard: Boolean(profile.showInLeaderboard ?? true),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveEnrollmentSnapshot(
  courseId: string,
  payload: { progressPercent: number; completedLessonIds: string[]; bookmarked: boolean }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const uid = fbUser.uid;
  const cid = safeId(courseId);
  const path = `users/${uid}/enrollments/${cid}`;
  try {
    await setDoc(doc(db, 'users', uid, 'enrollments', cid), {
      userId: uid,
      courseId: cid,
      progressPercent: Math.max(0, Math.min(100, Math.round(payload.progressPercent))),
      completedLessonIds: payload.completedLessonIds.slice(0, 200).map((x) => safeId(x)),
      bookmarked: Boolean(payload.bookmarked),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveBookProgressSnapshot(
  bookId: string,
  payload: { currentPage: number; bookmarked: boolean }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const uid = fbUser.uid;
  const bid = safeId(bookId);
  const path = `users/${uid}/bookProgress/${bid}`;
  try {
    await setDoc(doc(db, 'users', uid, 'bookProgress', bid), {
      userId: uid,
      bookId: bid,
      currentPage: Math.max(1, Math.min(5000, Math.round(payload.currentPage))),
      bookmarked: Boolean(payload.bookmarked),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveVideoProgressSnapshot(
  videoId: string,
  payload: { watchedSeconds: number; completed: boolean }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const uid = fbUser.uid;
  const vid = safeId(videoId);
  const path = `users/${uid}/videoProgress/${vid}`;
  try {
    await setDoc(doc(db, 'users', uid, 'videoProgress', vid), {
      userId: uid,
      videoId: vid,
      watchedSeconds: Math.max(0, Math.min(86400, Math.round(payload.watchedSeconds))),
      completed: Boolean(payload.completed),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveQuizAttemptSnapshot(
  attemptId: string,
  payload: {
    quizId: string;
    quizTitle: string;
    subject: string;
    scorePercent: number;
    earnedPoints: number;
    totalPoints: number;
    durationSeconds: number;
  }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const uid = fbUser.uid;
  const aid = safeId(attemptId);
  const path = `users/${uid}/quizAttempts/${aid}`;
  try {
    await setDoc(doc(db, 'users', uid, 'quizAttempts', aid), {
      userId: uid,
      quizId: safeId(payload.quizId),
      quizTitle: payload.quizTitle.slice(0, 140),
      subject: payload.subject.slice(0, 80),
      scorePercent: Math.max(0, Math.min(100, Math.round(payload.scorePercent))),
      earnedPoints: Math.max(0, Math.min(10000, Math.round(payload.earnedPoints))),
      totalPoints: Math.max(0, Math.min(10000, Math.round(payload.totalPoints))),
      durationSeconds: Math.max(1, Math.min(14400, Math.round(payload.durationSeconds))),
      submittedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveAiConversationSnapshot(payload: {
  id: string;
  title: string;
  subject: string;
  mode: string;
  language: Language;
  grade: string;
  explanationDepth: 'concise' | 'balanced' | 'deep';
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const uid = fbUser.uid;
  const cid = safeId(payload.id);
  const path = `users/${uid}/aiConversations/${cid}`;
  const ref = doc(db, 'users', uid, 'aiConversations', cid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        title: (payload.title || 'Yangi suhbat').slice(0, 140),
        subject: (payload.subject || 'Matematika').slice(0, 80),
        mode: payload.mode,
        language: payload.language,
        grade: (payload.grade || '9-sinf').slice(0, 40),
        explanationDepth: payload.explanationDepth,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: (payload.title || 'Yangi suhbat').slice(0, 140),
        subject: (payload.subject || 'Matematika').slice(0, 80),
        mode: payload.mode,
        language: payload.language,
        grade: (payload.grade || '9-sinf').slice(0, 40),
        explanationDepth: payload.explanationDepth,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAiMessageSnapshot(
  conversationId: string,
  messageId: string,
  role: 'user' | 'assistant',
  content: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !content.trim()) return;

  const uid = fbUser.uid;
  const cid = safeId(conversationId);
  const mid = safeId(messageId);
  const path = `users/${uid}/aiConversations/${cid}/messages/${mid}`;
  try {
    await setDoc(doc(db, 'users', uid, 'aiConversations', cid, 'messages', mid), {
      userId: uid,
      conversationId: cid,
      role,
      content: content.slice(0, 16000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadUserEnrollmentsFromFirestore(): Promise<
  Array<{ courseId: string; progressPercent: number; completedLessonIds: string[]; bookmarked: boolean }>
> {
  const fbUser = auth.currentUser;
  if (!fbUser) return [];

  const uid = fbUser.uid;
  const path = `users/${uid}/enrollments`;
  try {
    const q = query(collection(db, 'users', uid, 'enrollments'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as {
      courseId: string;
      progressPercent: number;
      completedLessonIds: string[];
      bookmarked: boolean;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { awardXP, getDb, getOrCreateProfile, pushNotification, saveDb } from '../db/store.ts';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.ts';
import type { Course, DatabaseSchema, Lesson, Quiz, QuizAttempt, User } from '../types.ts';
import { getEffectiveAiLimit } from '../services/gemini.ts';
import {
  generateBookPdfBuffer,
  generateCertificatePdfBuffer,
  generateLessonPdfBuffer,
  sanitizePdfFilename,
  slicePdfToPreviewPages,
} from '../services/pdf.ts';
import { createId, createUniqueUserCode, todayDateKey } from '../utils/crypto.ts';

export const contentRouter = Router();

function isAdminRole(user?: User): boolean {
  return Boolean(user && (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'));
}

function hasActivePremiumAccess(user?: User): boolean {
  if (!user) return false;
  if (isAdminRole(user)) return true;
  const profile = getOrCreateProfile(user.id);
  if (!profile.isPremium) return false;
  if (profile.premiumUntil && new Date(profile.premiumUntil).getTime() <= Date.now()) {
    return false;
  }
  return true;
}

function isCoursePaid(course: Course): boolean {
  return course.isPremium || course.priceUzs > 0;
}

function hasCourseAccess(db: DatabaseSchema, user: User | undefined, course: Course): boolean {
  if (!isCoursePaid(course)) return true;
  if (!user) return false;
  if (isAdminRole(user) || course.instructorId === user.id) return true;
  if (course.isPremium && hasActivePremiumAccess(user)) return true;
  return db.orders.some(
    (o) =>
      o.userId === user.id &&
      o.itemType === 'course' &&
      o.itemId === course.id &&
      o.status === 'verified'
  );
}

function sanitizeLessonForViewer(lesson: Lesson, courseHasAccess: boolean) {
  const isLocked = !lesson.isFreePreview && !courseHasAccess;
  if (isLocked) {
    return {
      ...lesson,
      content: '',
      videoUrl: undefined,
      pdfUrl: undefined,
      isLocked: true,
    };
  }
  return { ...lesson, isLocked: false };
}

function normalizeVideoEmbedUrl(raw?: string): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return undefined;
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)
        ? `https://www.youtube.com/embed/${id}`
        : undefined;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (parsed.pathname.startsWith('/embed/')) return parsed.toString();
      if (parsed.pathname.startsWith('/shorts/')) {
        const id = parsed.pathname.split('/')[2];
        return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)
          ? `https://www.youtube.com/embed/${id}`
          : undefined;
      }
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return `https://www.youtube.com/embed/${v}`;
      }
      return undefined;
    }
    if (host.includes('vimeo.com')) {
      const id = parsed.pathname.split('/').filter(Boolean).pop();
      return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : undefined;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

// --- Global Public Catalog / Overview ---
contentRouter.get('/overview', optionalAuth, (_req, res) => {
  const db = getDb();
  res.json({
    counts: {
      courses: db.courses.filter((c) => c.isPublished).length,
      lessons: db.lessons.length,
      quizzes: db.quizzes.length,
      books: db.books.length,
      videos: db.videos.length,
      competitions: db.competitions.length,
      mentors: db.mentorProfiles.length,
      learners: db.users.length,
    },
    featuredCourses: db.courses.filter((c) => c.isPublished).slice(0, 4),
    announcements: db.announcements.slice(0, 3),
    categories: db.categories,
    subscriptionPlans: db.platformSettings.subscriptionPlans,
  });
});

// --- Global Search ---
contentRouter.get('/search', optionalAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const db = getDb();
  if (!q) {
    res.json({ courses: [], books: [], lessons: [], videos: [], mentors: [], competitions: [] });
    return;
  }
  const viewerPremium = hasActivePremiumAccess(req.user);
  const courseById = new Map(db.courses.map((c) => [c.id, c]));
  const courses = db.courses
    .filter((c) => c.isPublished && `${c.titleUz} ${c.titleEn} ${c.titleRu} ${c.descriptionUz} ${c.instructorName}`.toLowerCase().includes(q))
    .slice(0, 8);
  const books = db.books
    .filter((b) => `${b.titleUz} ${b.titleEn} ${b.author} ${b.categorySlug}`.toLowerCase().includes(q))
    .slice(0, 8)
    .map((b) => {
      const isLocked = b.isPremium && !viewerPremium;
      return isLocked
        ? { ...b, sampleContent: [], pdfDataUrl: undefined, allowDownload: false, isLocked: true }
        : { ...b, isLocked: false };
    });
  const lessons = db.lessons
    .filter((l) => {
      const parent = courseById.get(l.courseId);
      if (!parent || !parent.isPublished) return false;
      const canView = l.isFreePreview || hasCourseAccess(db, req.user, parent);
      const haystack = canView ? `${l.titleUz} ${l.titleEn} ${l.content}` : `${l.titleUz} ${l.titleEn}`;
      return haystack.toLowerCase().includes(q);
    })
    .slice(0, 8)
    .map((l) => {
      const parent = courseById.get(l.courseId)!;
      return sanitizeLessonForViewer(l, hasCourseAccess(db, req.user, parent));
    });
  const videos = db.videos
    .filter((v) => `${v.titleUz} ${v.titleEn} ${v.subject} ${v.teacherName}`.toLowerCase().includes(q))
    .slice(0, 8)
    .map((v) => {
      const isLocked = v.isPremium && !viewerPremium;
      return isLocked ? { ...v, embedUrl: '', isLocked: true } : { ...v, isLocked: false };
    });
  const mentors = db.mentorProfiles
    .filter((m) => `${m.fullName} ${m.title} ${m.subjects.join(' ')} ${m.mentorCode}`.toLowerCase().includes(q))
    .slice(0, 8);
  const competitions = db.competitions
    .filter((c) => `${c.titleUz} ${c.titleEn} ${c.categorySlug}`.toLowerCase().includes(q))
    .slice(0, 6);

  res.json({ courses, books, lessons, videos, mentors, competitions });
});

// --- Student Dashboard & Analytics ---
contentRouter.get('/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.user!;
  const profile = getOrCreateProfile(user.id);
  const enrollments = db.enrollments.filter((e) => e.userId === user.id);
  const enrolledCourses = enrollments
    .map((e) => {
      const course = db.courses.find((c) => c.id === e.courseId);
      if (!course) return null;
      return { ...course, enrollment: e };
    })
    .filter(Boolean);

  const attempts = db.quizAttempts
    .filter((a) => a.userId === user.id)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

  const subjectScores = new Map<string, { total: number; count: number }>();
  for (const a of attempts) {
    const entry = subjectScores.get(a.subject) || { total: 0, count: 0 };
    entry.total += a.scorePercent;
    entry.count += 1;
    subjectScores.set(a.subject, entry);
  }
  const subjectPerformance = Array.from(subjectScores.entries()).map(([subject, s]) => ({
    subject,
    avgScore: Math.round(s.total / s.count),
    attempts: s.count,
  }));

  const completedLessons = enrollments.reduce((sum, e) => sum + e.completedLessonIds.length, 0);
  const studyPlan = db.dailyStudyPlans.find(
    (p) => p.userId === user.id && p.dateKey === todayDateKey()
  ) || db.dailyStudyPlans.find((p) => p.userId === user.id) || null;

  const recentActivity = db.xpTransactions
    .filter((x) => x.userId === user.id)
    .slice(0, 10);

  const enrolledIds = new Set(enrollments.map((e) => e.courseId));
  const recommendedCourses = db.courses
    .filter((c) => c.isPublished && !enrolledIds.has(c.id))
    .slice(0, 3);

  const weakSubjects = subjectPerformance
    .filter((s) => s.avgScore < 75)
    .sort((a, b) => a.avgScore - b.avgScore)
    .map((s) => s.subject);

  const strongSubjects = subjectPerformance
    .filter((s) => s.avgScore >= 75)
    .sort((a, b) => b.avgScore - a.avgScore)
    .map((s) => s.subject);

  const certificates = db.certificates.filter((c) => c.userId === user.id);

  // Weekly XP history from real XP transactions (last 7 days)
  const dailyXp: Array<{ day: string; xp: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const xp = db.xpTransactions
      .filter((t) => t.userId === user.id && t.createdAt.slice(0, 10) === key)
      .reduce((s, t) => s + t.amount, 0);
    dailyXp.push({ day: key.slice(5), xp });
  }

  const aiLimit = getEffectiveAiLimit(user.id);

  res.json({
    profile,
    stats: {
      completedLessons,
      enrolledCount: enrollments.length,
      quizzesTaken: attempts.length,
      avgQuizScore: attempts.length
        ? Math.round(attempts.reduce((s, a) => s + a.scorePercent, 0) / attempts.length)
        : 0,
      certificatesCount: certificates.length,
      aiUsedToday: profile.aiRequestsToday,
      aiDailyLimit: aiLimit,
    },
    enrolledCourses,
    recommendedCourses,
    recentQuizzes: attempts.slice(0, 6),
    subjectPerformance,
    strongSubjects,
    weakSubjects,
    dailyXp,
    studyPlan,
    recentActivity,
    announcements: db.announcements.slice(0, 4),
    upcomingCompetitions: db.competitions.filter((c) => c.status !== 'finished').slice(0, 3),
  });
});

contentRouter.post('/study-plan/:planId/toggle/:taskId', requireAuth, async (req, res) => {
  const plan = getDb().dailyStudyPlans.find(
    (p) => p.id === req.params.planId && p.userId === req.user!.id
  );
  if (!plan) {
    res.status(404).json({ error: 'Study plan not found' });
    return;
  }
  const task = plan.tasks.find((t) => t.id === req.params.taskId);
  if (!task) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  task.completed = !task.completed;
  if (task.completed) {
    const profile = getOrCreateProfile(req.user!.id);
    profile.completedMinutesToday += task.durationMinutes;
    awardXP(req.user!.id, 15, `O'quv reja vazifasi: ${task.title}`, 'plan_task', task.id);
  }
  await saveDb();
  res.json({ plan });
});

// --- Courses System ---
contentRouter.get('/courses', optionalAuth, (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const level = typeof req.query.level === 'string' ? req.query.level : '';
  const pricing = typeof req.query.pricing === 'string' ? req.query.pricing : '';

  let list = db.courses.filter((c) => c.isPublished);
  if (category && category !== 'all') list = list.filter((c) => c.categorySlug === category);
  if (level && level !== 'all') list = list.filter((c) => c.level === level);
  if (pricing === 'free') list = list.filter((c) => c.priceUzs === 0 && !c.isPremium);
  if (pricing === 'paid') list = list.filter((c) => c.priceUzs > 0 || c.isPremium);
  if (q) {
    list = list.filter((c) =>
      `${c.titleUz} ${c.titleEn} ${c.titleRu} ${c.descriptionUz} ${c.instructorName}`.toLowerCase().includes(q)
    );
  }

  const enrollments = req.user ? db.enrollments.filter((e) => e.userId === req.user!.id) : [];
  const enriched = list.map((c) => ({
    ...c,
    lessonCount: db.lessons.filter((l) => l.courseId === c.id).length,
    enrollment: enrollments.find((e) => e.courseId === c.id) || null,
  }));

  res.json({
    courses: enriched,
    categories: db.categories.filter((c) => c.kind === 'course'),
  });
});

contentRouter.get('/courses/:id', optionalAuth, (req, res) => {
  const db = getDb();
  const course = db.courses.find((c) => c.id === req.params.id || c.slug === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'Course not found' });
    return;
  }
  if (!course.isPublished && !isAdminRole(req.user) && course.instructorId !== req.user?.id) {
    res.status(404).json({ error: 'Course not found' });
    return;
  }
  const hasAccess = hasCourseAccess(db, req.user, course);
  const modules = db.courseModules
    .filter((m) => m.courseId === course.id)
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const lessons = db.lessons
    .filter((l) => l.courseId === course.id)
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((l) => sanitizeLessonForViewer(l, hasAccess));
  const reviews = db.reviews
    .filter((r) => r.courseId === course.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const enrollment = req.user
    ? db.enrollments.find((e) => e.courseId === course.id && e.userId === req.user!.id) || null
    : null;
  res.json({ course, modules, lessons, reviews, enrollment, hasAccess });
});

const createCourseSchema = z.object({
  titleUz: z.string().min(3).max(140),
  titleEn: z.string().max(140).optional(),
  titleRu: z.string().max(140).optional(),
  descriptionUz: z.string().min(10).max(2000),
  categorySlug: z.string().min(2).max(60),
  level: z.enum(['beginner', 'intermediate', 'advanced']).default('beginner'),
  gradeRange: z.string().max(40).default('8–11 sinf'),
  priceUzs: z.number().int().min(0).max(10_000_000).default(0),
  isPremium: z.boolean().default(false),
  language: z.enum(['uz', 'en', 'ru']).default('uz'),
  thumbnailUrl: z.string().max(300).optional(),
});

contentRouter.post(
  '/courses',
  requireAuth,
  requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const parsed = createCourseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid course fields' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const id = createId('course');
    const course: Course = {
      id,
      slug: `${parsed.data.titleUz.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}-${id.slice(-4)}`,
      categorySlug: parsed.data.categorySlug,
      titleUz: parsed.data.titleUz,
      titleEn: parsed.data.titleEn || parsed.data.titleUz,
      titleRu: parsed.data.titleRu || parsed.data.titleUz,
      descriptionUz: parsed.data.descriptionUz,
      descriptionEn: parsed.data.descriptionUz,
      descriptionRu: parsed.data.descriptionUz,
      thumbnailUrl: parsed.data.thumbnailUrl || '/src/assets/images/course_math_geometry_1798003066913.jpg',
      instructorId: req.user!.id,
      instructorName: req.user!.fullName,
      instructorRole: req.user!.role,
      level: parsed.data.level,
      gradeRange: parsed.data.gradeRange,
      priceUzs: parsed.data.priceUzs,
      isPremium: parsed.data.isPremium,
      isPublished: true,
      ratingAvg: 0,
      ratingCount: 0,
      enrolledCount: 0,
      language: parsed.data.language,
      createdAt: now,
      updatedAt: now,
    };
    db.courses.unshift(course);
    db.courseModules.push({
      id: createId('mod'),
      courseId: id,
      titleUz: '1-modul: Kirish va asosiy tushunchalar',
      titleEn: 'Module 1: Introduction',
      titleRu: 'Модуль 1: Введение',
      orderIndex: 1,
    });
    await saveDb();
    res.status(201).json({ course });
  }
);

contentRouter.post(
  '/courses/:id/lessons',
  requireAuth,
  requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.id);
    if (!course) {
      res.status(404).json({ error: 'Course not found' });
      return;
    }
    const isOwner = course.instructorId === req.user!.id;
    const isAdmin = req.user!.role === 'ADMIN' || req.user!.role === 'SUPER_ADMIN';
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: 'Only the course creator or admin can add lessons' });
      return;
    }
    let module = db.courseModules.find((m) => m.courseId === course.id);
    if (!module) {
      module = {
        id: createId('mod'),
        courseId: course.id,
        titleUz: '1-modul',
        titleEn: 'Module 1',
        titleRu: 'Модуль 1',
        orderIndex: 1,
      };
      db.courseModules.push(module);
    }
    const existingCount = db.lessons.filter((l) => l.courseId === course.id).length;
    const lesson: Lesson = {
      id: createId('les'),
      courseId: course.id,
      moduleId: typeof req.body?.moduleId === 'string' ? req.body.moduleId : module.id,
      titleUz: String(req.body?.titleUz || 'Yangi dars').slice(0, 140),
      titleEn: String(req.body?.titleEn || req.body?.titleUz || 'New Lesson').slice(0, 140),
      titleRu: String(req.body?.titleRu || req.body?.titleUz || 'Новый урок').slice(0, 140),
      type: ['video', 'text', 'pdf'].includes(req.body?.type) ? req.body.type : 'text',
      content: String(req.body?.content || '').slice(0, 15000),
      videoUrl: normalizeVideoEmbedUrl(typeof req.body?.videoUrl === 'string' ? req.body.videoUrl : undefined),
      durationMinutes: Math.max(5, Math.min(240, Number(req.body?.durationMinutes) || 20)),
      orderIndex: existingCount + 1,
      isFreePreview: Boolean(req.body?.isFreePreview ?? true),
      xpReward: 40,
    };
    db.lessons.push(lesson);
    await saveDb();
    res.status(201).json({ lesson });
  }
);

contentRouter.post(
  '/courses/:id/modules',
  requireAuth,
  requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.id);
    if (!course) {
      res.status(404).json({ error: 'Course not found' });
      return;
    }
    const isOwner = course.instructorId === req.user!.id;
    const isAdmin = req.user!.role === 'ADMIN' || req.user!.role === 'SUPER_ADMIN';
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: 'Only the course creator or admin can add modules' });
      return;
    }
    const titleUz = String(req.body?.titleUz || '').trim().slice(0, 140);
    if (!titleUz) {
      res.status(400).json({ error: 'Modul nomini kiriting' });
      return;
    }
    const orderIndex = db.courseModules.filter((m) => m.courseId === course.id).length + 1;
    const mod = {
      id: createId('mod'),
      courseId: course.id,
      titleUz,
      titleEn: String(req.body?.titleEn || titleUz).slice(0, 140),
      titleRu: String(req.body?.titleRu || titleUz).slice(0, 140),
      orderIndex,
    };
    db.courseModules.push(mod);
    await saveDb();
    res.status(201).json({ module: mod });
  }
);

contentRouter.post('/courses/:id/enroll', requireAuth, async (req, res) => {
  const db = getDb();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'Course not found' });
    return;
  }
  const existing = db.enrollments.find(
    (e) => e.courseId === course.id && e.userId === req.user!.id
  );
  if (existing) {
    res.json({ enrollment: existing });
    return;
  }
  if (!hasCourseAccess(db, req.user!, course)) {
    res.status(402).json({ error: "Bu pullik kurs. Avval Marketplace bo‘limidan to‘lov yuboring va admin tasdiqlashini kuting." });
    return;
  }
  const enrollment = {
    id: createId('enr'),
    userId: req.user!.id,
    courseId: course.id,
    progressPercent: 0,
    completedLessonIds: [] as string[],
    bookmarked: false,
    enrolledAt: new Date().toISOString(),
    completedAt: null as string | null,
  };
  db.enrollments.push(enrollment);
  course.enrolledCount += 1;
  pushNotification(req.user!.id, `Kursga yozildingiz: ${course.titleUz}`, "Birinchi darsni boshlab +40 XP to'plang.", 'course', 'courses');
  await saveDb();
  res.status(201).json({ enrollment });
});

contentRouter.post('/courses/:id/bookmark', requireAuth, async (req, res) => {
  const db = getDb();
  let enrollment = db.enrollments.find(
    (e) => e.courseId === req.params.id && e.userId === req.user!.id
  );
  if (!enrollment) {
    enrollment = {
      id: createId('enr'),
      userId: req.user!.id,
      courseId: req.params.id,
      progressPercent: 0,
      completedLessonIds: [],
      bookmarked: true,
      enrolledAt: new Date().toISOString(),
      completedAt: null,
    };
    db.enrollments.push(enrollment);
  } else {
    enrollment.bookmarked = !enrollment.bookmarked;
  }
  await saveDb();
  res.json({ enrollment });
});

contentRouter.post('/courses/:courseId/lessons/:lessonId/complete', requireAuth, async (req, res) => {
  const db = getDb();
  const course = db.courses.find((c) => c.id === req.params.courseId);
  const lesson = db.lessons.find((l) => l.id === req.params.lessonId && l.courseId === req.params.courseId);
  if (!course || !lesson) {
    res.status(404).json({ error: 'Lesson not found' });
    return;
  }
  const canAccess = hasCourseAccess(db, req.user!, course);
  if (isCoursePaid(course) && !lesson.isFreePreview && !canAccess) {
    res.status(402).json({ error: "Bu darsni tugatish uchun avval kurs uchun to‘lov qiling." });
    return;
  }
  let enrollment = db.enrollments.find(
    (e) => e.courseId === course.id && e.userId === req.user!.id
  );
  if (!enrollment) {
    if (isCoursePaid(course) && !canAccess) {
      res.status(402).json({ error: "Kursga yozilish uchun to‘lov tasdiqlanishi kerak." });
      return;
    }
    enrollment = {
      id: createId('enr'),
      userId: req.user!.id,
      courseId: course.id,
      progressPercent: 0,
      completedLessonIds: [],
      bookmarked: false,
      enrolledAt: new Date().toISOString(),
      completedAt: null,
    };
    db.enrollments.push(enrollment);
  }
  if (!enrollment.completedLessonIds.includes(lesson.id)) {
    enrollment.completedLessonIds.push(lesson.id);
    const totalLessons = Math.max(1, db.lessons.filter((l) => l.courseId === course.id).length);
    enrollment.progressPercent = Math.min(100, Math.round((enrollment.completedLessonIds.length / totalLessons) * 100));
    awardXP(req.user!.id, lesson.xpReward, `Dars yakunlandi: ${lesson.titleUz}`, 'lesson', lesson.id);

    const profile = getOrCreateProfile(req.user!.id);
    profile.completedMinutesToday += lesson.durationMinutes;

    if (enrollment.progressPercent === 100 && !enrollment.completedAt) {
      if (isCoursePaid(course) && !canAccess) {
        res.status(402).json({ error: "Sertifikat olish uchun avval kurs uchun to‘lov tasdiqlanishi kerak." });
        return;
      }
      enrollment.completedAt = new Date().toISOString();
      const cert = {
        id: createId('cert'),
        code: createUniqueUserCode('CERT'),
        userId: req.user!.id,
        userName: req.user!.fullName,
        title: course.titleUz,
        kind: 'course' as const,
        refId: course.id,
        issuedAt: enrollment.completedAt,
      };
      db.certificates.unshift(cert);
      awardXP(req.user!.id, 150, `Kurs sertifikati: ${course.titleUz}`, 'course_complete', course.id);
      pushNotification(req.user!.id, 'Tabriklaymiz! Sertifikat olindi', `${course.titleUz} kursini to'liq yakunladingiz.`, 'achievement', 'profile');
    }
  }
  await saveDb();
  res.json({ enrollment });
});

contentRouter.get('/courses/:courseId/lessons/:lessonId/pdf', optionalAuth, async (req, res) => {
  try {
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.courseId || c.slug === req.params.courseId);
    if (!course) {
      res.status(404).json({ error: 'Kurs topilmadi.' });
      return;
    }
    if (!course.isPublished && !isAdminRole(req.user) && course.instructorId !== req.user?.id) {
      res.status(404).json({ error: 'Kurs topilmadi.' });
      return;
    }
    const lesson = db.lessons.find((l) => l.id === req.params.lessonId && l.courseId === course.id);
    if (!lesson) {
      res.status(404).json({ error: 'Dars topilmadi.' });
      return;
    }
    const canAccess = lesson.isFreePreview || hasCourseAccess(db, req.user, course);
    if (!canAccess) {
      res.status(402).json({ error: 'Bu pullik dars PDF fayli. Ochish uchun kursga obuna bo‘ling.' });
      return;
    }
    const mod = db.courseModules.find((m) => m.id === lesson.moduleId);
    const buffer = await generateLessonPdfBuffer({
      course,
      moduleTitle: mod?.titleUz || '1-modul',
      lesson,
    });
    const filename = sanitizePdfFilename(`${course.slug}_${lesson.orderIndex}_${lesson.titleUz}`, 'dars');
    const isDownload = req.query.download === '1';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('Lesson PDF error:', err);
    res.status(500).json({ error: 'Dars PDF faylini yaratishda xatolik yuz berdi.' });
  }
});

contentRouter.get('/certificates/:id/pdf', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const cert = db.certificates.find((c) => c.id === req.params.id || c.code === req.params.id);
    if (!cert) {
      res.status(404).json({ error: 'Sertifikat topilmadi.' });
      return;
    }
    if (cert.userId !== req.user!.id && !isAdminRole(req.user)) {
      res.status(403).json({ error: 'Bu sertifikatga kirish huquqingiz yo‘q.' });
      return;
    }
    const buffer = await generateCertificatePdfBuffer({ cert });
    const filename = sanitizePdfFilename(`EduCore_Sertifikat_${cert.code}`, 'sertifikat');
    const isDownload = req.query.download === '1';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('Certificate PDF error:', err);
    res.status(500).json({ error: 'Sertifikat PDF yaratishda xatolik yuz berdi.' });
  }
});

contentRouter.post('/courses/:id/reviews', requireAuth, async (req, res) => {
  const db = getDb();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'Course not found' });
    return;
  }
  const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating) || 5)));
  const comment = String(req.body?.comment || '').trim().slice(0, 600);
  if (!comment) {
    res.status(400).json({ error: 'Izoh yozing' });
    return;
  }
  const existing = db.reviews.find((r) => r.courseId === course.id && r.userId === req.user!.id);
  if (existing) {
    existing.rating = rating;
    existing.comment = comment;
  } else {
    db.reviews.unshift({
      id: createId('rev'),
      courseId: course.id,
      userId: req.user!.id,
      userName: req.user!.fullName,
      rating,
      comment,
      createdAt: new Date().toISOString(),
    });
  }
  const all = db.reviews.filter((r) => r.courseId === course.id);
  course.ratingCount = all.length;
  course.ratingAvg = Number((all.reduce((s, r) => s + r.rating, 0) / all.length).toFixed(1));
  await saveDb();
  res.json({ reviews: all, ratingAvg: course.ratingAvg });
});

// --- Quizzes Engine ---
contentRouter.get('/quizzes', optionalAuth, (req, res) => {
  const db = getDb();
  const subject = typeof req.query.subject === 'string' ? req.query.subject : '';
  let list = db.quizzes;
  if (subject && subject !== 'all') list = list.filter((q) => q.subject.toLowerCase().includes(subject.toLowerCase()));

  const sanitized = list.map((q) => ({
    ...q,
    questionCount: q.questions.length,
    totalPoints: q.questions.reduce((s, item) => s + item.points, 0),
    // Never expose correctAnswer before submission on list
    questions: q.questions.map(({ correctAnswer: _c, explanation: _e, ...rest }) => ({
      ...rest,
      options: rest.options.map(({ isCorrect: _ic, ...opt }) => opt),
    })),
  }));
  const myAttempts = req.user
    ? db.quizAttempts
        .filter((a) => a.userId === req.user!.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    : [];
  res.json({ quizzes: sanitized, myAttempts });
});

contentRouter.post('/quizzes', requireAuth, requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (!title || !Array.isArray(req.body?.questions) || req.body.questions.length === 0) {
    res.status(400).json({ error: 'Quiz title and questions required' });
    return;
  }
  const quiz: Quiz = {
    id: createId('quiz'),
    title: title.slice(0, 120),
    subject: String(req.body.subject || 'Matematika').slice(0, 60),
    topic: String(req.body.topic || title).slice(0, 120),
    grade: String(req.body.grade || '9-sinf').slice(0, 32),
    difficulty: ['easy', 'medium', 'hard', 'olympiad'].includes(req.body.difficulty) ? req.body.difficulty : 'medium',
    timeLimitMinutes: Math.max(3, Math.min(120, Number(req.body.timeLimitMinutes) || 10)),
    language: ['uz', 'en', 'ru'].includes(req.body.language) ? req.body.language : 'uz',
    isAIGenerated: false,
    isPremium: false,
    creatorId: req.user!.id,
    questions: req.body.questions.map((q: Record<string, unknown>) => ({
      id: createId('q'),
      type: ['multiple_choice', 'true_false', 'short_answer'].includes(String(q.type))
        ? (q.type as 'multiple_choice' | 'true_false' | 'short_answer')
        : 'multiple_choice',
      prompt: String(q.prompt || ''),
      options: Array.isArray(q.options) ? q.options : [],
      correctAnswer: String(q.correctAnswer || ''),
      explanation: String(q.explanation || ''),
      points: Math.max(5, Math.min(30, Number(q.points) || 10)),
    })),
    createdAt: new Date().toISOString(),
  };
  getDb().quizzes.unshift(quiz);
  await saveDb();
  res.status(201).json({ quiz });
});

contentRouter.post('/quizzes/:id/submit', requireAuth, async (req, res) => {
  const db = getDb();
  const quiz = db.quizzes.find((q) => q.id === req.params.id);
  if (!quiz) {
    res.status(404).json({ error: 'Quiz not found' });
    return;
  }
  if (quiz.isPremium && !hasActivePremiumAccess(req.user)) {
    res.status(402).json({ error: 'Bu Premium test. Davom etish uchun obunani faollashtiring.' });
    return;
  }
  const answersMap = (req.body?.answers || {}) as Record<string, string>;
  const durationSeconds = Math.max(1, Math.min(7200, Number(req.body?.durationSeconds) || 30));

  let earnedPoints = 0;
  let totalPoints = 0;
  const gradedAnswers = quiz.questions.map((q) => {
    totalPoints += q.points;
    const raw = String(answersMap[q.id] ?? '').trim();
    const isCorrect = raw.toLowerCase() === q.correctAnswer.trim().toLowerCase();
    const pts = isCorrect ? q.points : 0;
    earnedPoints += pts;
    return {
      questionId: q.id,
      answer: raw,
      isCorrect,
      pointsEarned: pts,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      prompt: q.prompt,
    };
  });

  const scorePercent = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  const xpAwarded = Math.max(15, Math.round(scorePercent * 0.8));

  const attempt: QuizAttempt = {
    id: createId('att'),
    quizId: quiz.id,
    quizTitle: quiz.title,
    subject: quiz.subject,
    userId: req.user!.id,
    answers: gradedAnswers.map(({ questionId, answer, isCorrect, pointsEarned }) => ({
      questionId,
      answer,
      isCorrect,
      pointsEarned,
    })),
    scorePercent,
    earnedPoints,
    totalPoints,
    durationSeconds,
    xpAwarded,
    submittedAt: new Date().toISOString(),
  };
  db.quizAttempts.unshift(attempt);
  const xpResult = awardXP(
    req.user!.id,
    xpAwarded,
    `Test natijasi (${scorePercent}%): ${quiz.title}`,
    'quiz_attempt',
    attempt.id
  );
  await saveDb();
  res.json({ attempt, breakdown: gradedAnswers, xp: xpResult });
});

const FREE_PDF_PREVIEW_PAGES = 10;

// --- PDF Books Library ---
contentRouter.get('/books', optionalAuth, (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  let list = db.books;
  if (category && category !== 'all') list = list.filter((b) => b.categorySlug === category);
  if (q) list = list.filter((b) => `${b.titleUz} ${b.titleEn} ${b.author} ${b.description}`.toLowerCase().includes(q));
  const viewerPremium = hasActivePremiumAccess(req.user);
  const viewerAdmin = isAdminRole(req.user);
  const progress = req.user ? db.bookProgress.filter((p) => p.userId === req.user!.id) : [];
  res.json({
    books: list.map((b) => {
      const isLocked = b.isPremium && !viewerPremium;
      const isPreviewLocked = !viewerPremium && b.pages > FREE_PDF_PREVIEW_PAGES;
      const { pdfDataUrl, pdfFilePath, ...rest } = b;
      return {
        ...rest,
        sampleContent: viewerPremium ? b.sampleContent : b.sampleContent.slice(0, 1),
        hasUploadedPdf: Boolean((pdfDataUrl && pdfDataUrl.startsWith('data:application/pdf;base64,')) || pdfFilePath),
        allowDownload: viewerPremium ? (b.allowDownload || viewerAdmin) : false,
        chapterCount: b.sampleContent.length,
        previewPages: FREE_PDF_PREVIEW_PAGES,
        isPreviewLocked,
        isLocked,
        progress: progress.find((p) => p.bookId === b.id) || null,
      };
    }),
    categories: db.categories.filter((c) => c.kind === 'book'),
  });
});

contentRouter.get('/books/:id/pdf', optionalAuth, async (req, res) => {
  try {
    const db = getDb();
    const book = db.books.find((b) => b.id === req.params.id);
    if (!book) {
      res.status(404).json({ error: 'Kitob topilmadi.' });
      return;
    }
    const hasPremium = hasActivePremiumAccess(req.user);
    const isDownload = req.query.download === '1';

    if (isDownload && !hasPremium) {
      res.status(402).json({ error: 'To‘liq PDF kitobni yuklab olish uchun EduCore Plus / Pro tarifiga o‘ting. Bepul tarifda faqat dastlabki 10 bet o‘qiladi.' });
      return;
    }
    if (isDownload && !book.allowDownload && !isAdminRole(req.user)) {
      res.status(403).json({ error: 'Ushbu kitobni yuklab olish cheklangan.' });
      return;
    }

    const filename = sanitizePdfFilename(`${book.titleUz}_${book.author}`, 'kitob');
    const shouldSlicePreview = !hasPremium;

    if (book.pdfFilePath && typeof book.pdfFilePath === 'string') {
      const allowedDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
      const rel = book.pdfFilePath.replace(/^\/+/, '');
      const resolved = path.resolve(process.cwd(), 'public', rel);
      if (
        resolved.startsWith(allowedDir + path.sep) &&
        resolved.toLowerCase().endsWith('.pdf') &&
        fs.existsSync(resolved)
      ) {
        const stat = fs.statSync(resolved);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`);
        if (shouldSlicePreview) {
          const raw = fs.readFileSync(resolved);
          const sliced = await slicePdfToPreviewPages(
            raw,
            FREE_PDF_PREVIEW_PAGES,
            `${book.id}:${stat.mtimeMs}:${FREE_PDF_PREVIEW_PAGES}`
          );
          res.setHeader('X-EduCore-Preview', sliced.truncated ? '1' : '0');
          res.setHeader('X-EduCore-Preview-Pages', String(sliced.previewPages));
          res.setHeader('X-EduCore-Total-Pages', String(sliced.totalPages));
          res.setHeader('Content-Length', String(sliced.buffer.length));
          res.send(sliced.buffer);
          return;
        }
        res.setHeader('X-EduCore-Preview', '0');
        res.setHeader('X-EduCore-Total-Pages', String(book.pages));
        res.setHeader('Content-Length', String(stat.size));
        fs.createReadStream(resolved).pipe(res);
        return;
      }
    }

    let buffer: Buffer | null = null;
    if (book.pdfDataUrl && book.pdfDataUrl.startsWith('data:application/pdf;base64,')) {
      const b64 = book.pdfDataUrl.slice('data:application/pdf;base64,'.length);
      const decoded = Buffer.from(b64, 'base64');
      if (decoded.length > 5 && decoded.subarray(0, 5).toString('ascii') === '%PDF-') {
        buffer = decoded;
      }
    }
    if (!buffer) {
      buffer = await generateBookPdfBuffer({ book });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`);

    if (shouldSlicePreview) {
      const sliced = await slicePdfToPreviewPages(
        buffer,
        FREE_PDF_PREVIEW_PAGES,
        `${book.id}:dyn:${buffer.length}:${FREE_PDF_PREVIEW_PAGES}`
      );
      res.setHeader('X-EduCore-Preview', sliced.truncated ? '1' : '0');
      res.setHeader('X-EduCore-Preview-Pages', String(sliced.previewPages));
      res.setHeader('X-EduCore-Total-Pages', String(sliced.totalPages));
      res.setHeader('Content-Length', String(sliced.buffer.length));
      res.send(sliced.buffer);
      return;
    }

    res.setHeader('X-EduCore-Preview', '0');
    res.setHeader('X-EduCore-Total-Pages', String(book.pages));
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('Book PDF error:', err);
    res.status(500).json({ error: 'Kitob PDF faylini yaratishda xatolik yuz berdi.' });
  }
});

contentRouter.post('/books/:id/progress', requireAuth, async (req, res) => {
  const db = getDb();
  const book = db.books.find((b) => b.id === req.params.id);
  if (!book) {
    res.status(404).json({ error: 'Book not found' });
    return;
  }
  const hasPremium = hasActivePremiumAccess(req.user);
  let prog = db.bookProgress.find((p) => p.bookId === book.id && p.userId === req.user!.id);
  if (!prog) {
    prog = {
      id: createId('bp'),
      userId: req.user!.id,
      bookId: book.id,
      currentPage: 1,
      bookmarked: false,
      lastOpenedAt: new Date().toISOString(),
    };
    db.bookProgress.push(prog);
  }
  if (typeof req.body?.currentPage === 'number') {
    const maxAllowed = hasPremium ? book.pages : Math.min(FREE_PDF_PREVIEW_PAGES, book.pages);
    prog.currentPage = Math.max(1, Math.min(maxAllowed, Math.round(req.body.currentPage)));
  }
  if (typeof req.body?.bookmarked === 'boolean') prog.bookmarked = req.body.bookmarked;
  prog.lastOpenedAt = new Date().toISOString();
  await saveDb();
  res.json({ progress: prog });
});

contentRouter.post('/books', requireAuth, requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const titleUz = String(req.body?.titleUz || '').trim();
  const author = String(req.body?.author || '').trim();
  if (!titleUz || !author) {
    res.status(400).json({ error: 'Kitob nomi va muallif kiritilishi shart.' });
    return;
  }
  const rawContent = String(req.body?.sampleContent || '').trim();
  const rawPdfDataUrl = typeof req.body?.pdfDataUrl === 'string' ? req.body.pdfDataUrl.trim() : '';
  let validPdfDataUrl: string | undefined;
  if (rawPdfDataUrl) {
    const prefix = 'data:application/pdf;base64,';
    if (!rawPdfDataUrl.startsWith(prefix)) {
      res.status(400).json({ error: 'Faqat haqiqiy PDF (.pdf) fayl yuklash mumkin.' });
      return;
    }
    const decoded = Buffer.from(rawPdfDataUrl.slice(prefix.length), 'base64');
    if (decoded.length > 5_242_880) {
      res.status(400).json({ error: 'PDF fayl hajmi 5 MB dan oshmasligi kerak.' });
      return;
    }
    if (decoded.length < 5 || decoded.subarray(0, 5).toString('ascii') !== '%PDF-') {
      res.status(400).json({ error: 'Yuklangan fayl haqiqiy PDF formatida emas.' });
      return;
    }
    validPdfDataUrl = rawPdfDataUrl;
  }

  const chapters = rawContent
    ? rawContent.split(/\n-{3,}\n/).map((s) => s.trim()).filter(Boolean)
    : validPdfDataUrl
    ? [`# ${titleUz}\n\nUshbu kitob haqiqiy PDF formatida yuklangan. O‘qish yoki yuklab olish uchun "PDF ko‘rish" tugmasini bosing.`]
    : ['Kitob matni yuklandi.'];
  const coverOptions = [
    'from-indigo-700 via-indigo-900 to-slate-900',
    'from-cyan-700 via-slate-800 to-slate-950',
    'from-emerald-700 via-slate-800 to-slate-950',
    'from-violet-700 via-indigo-900 to-slate-950',
    'from-amber-700 via-orange-900 to-slate-950',
  ];
  const book = {
    id: createId('book'),
    titleUz: titleUz.slice(0, 140),
    titleEn: String(req.body?.titleEn || titleUz).slice(0, 140),
    titleRu: String(req.body?.titleRu || titleUz).slice(0, 140),
    author: author.slice(0, 100),
    categorySlug: String(req.body?.categorySlug || 'mathematics'),
    description: String(req.body?.description || `${author} tomonidan yozilgan o‘quv qo‘llanma.`).slice(0, 800),
    pages: Math.max(1, Math.min(2000, Number(req.body?.pages) || Math.max(10, chapters.length * 12))),
    grade: String(req.body?.grade || '9–11 sinf').slice(0, 40),
    language: (['uz', 'en', 'ru'].includes(req.body?.language) ? req.body.language : 'uz') as 'uz' | 'en' | 'ru',
    coverTone: coverOptions[Math.floor(Math.random() * coverOptions.length)],
    ...(validPdfDataUrl ? { pdfDataUrl: validPdfDataUrl } : {}),
    sampleContent: chapters,
    allowDownload: Boolean(req.body?.allowDownload ?? true),
    isPremium: Boolean(req.body?.isPremium ?? false),
    uploadedBy: req.user!.id,
    createdAt: new Date().toISOString(),
  };
  getDb().books.unshift(book);
  await saveDb();
  const { pdfDataUrl: _omit, ...safeBook } = book;
  res.status(201).json({ book: { ...safeBook, hasUploadedPdf: Boolean(validPdfDataUrl) } });
});

contentRouter.delete('/books/:id', requireAuth, requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const db = getDb();
  const idx = db.books.findIndex((b) => b.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Book not found' });
    return;
  }
  const book = db.books[idx];
  const isAdmin = req.user!.role === 'ADMIN' || req.user!.role === 'SUPER_ADMIN';
  if (!isAdmin && book.uploadedBy !== req.user!.id) {
    res.status(403).json({ error: 'Bu kitobni o‘chirish huquqingiz yo‘q.' });
    return;
  }
  db.books.splice(idx, 1);
  await saveDb();
  res.json({ ok: true });
});

// --- Video Lessons ---
contentRouter.get('/videos', optionalAuth, (req, res) => {
  const db = getDb();
  const viewerPremium = hasActivePremiumAccess(req.user);
  const progress = req.user ? db.videoProgress.filter((p) => p.userId === req.user!.id) : [];
  res.json({
    videos: db.videos.map((v) => {
      const isLocked = v.isPremium && !viewerPremium;
      return {
        ...v,
        embedUrl: isLocked ? '' : v.embedUrl,
        isLocked,
        progress: progress.find((p) => p.videoId === v.id) || null,
      };
    }),
  });
});

contentRouter.post('/videos/:id/progress', requireAuth, async (req, res) => {
  const db = getDb();
  const video = db.videos.find((v) => v.id === req.params.id);
  if (!video) {
    res.status(404).json({ error: 'Video not found' });
    return;
  }
  if (video.isPremium && !hasActivePremiumAccess(req.user)) {
    res.status(402).json({ error: 'Bu Premium video dars. Ko‘rish uchun EduCore Plus / Pro obunasini faollashtiring.' });
    return;
  }
  let prog = db.videoProgress.find((p) => p.videoId === video.id && p.userId === req.user!.id);
  if (!prog) {
    prog = {
      id: createId('vp'),
      userId: req.user!.id,
      videoId: video.id,
      watchedSeconds: 0,
      completed: false,
      updatedAt: new Date().toISOString(),
    };
    db.videoProgress.push(prog);
  }
  if (typeof req.body?.watchedSeconds === 'number') prog.watchedSeconds = Math.max(0, Math.round(req.body.watchedSeconds));
  if (req.body?.completed === true && !prog.completed) {
    prog.completed = true;
    video.views += 1;
    awardXP(req.user!.id, 25, `Video dars ko'rildi: ${video.titleUz}`, 'video', video.id);
  }
  prog.updatedAt = new Date().toISOString();
  await saveDb();
  res.json({ progress: prog });
});

contentRouter.post('/videos', requireAuth, requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const titleUz = String(req.body?.titleUz || '').trim();
  const normalizedUrl = normalizeVideoEmbedUrl(String(req.body?.embedUrl || ''));
  if (!titleUz || !normalizedUrl) {
    res.status(400).json({ error: 'Video nomi va to‘g‘ri YouTube/Vimeo HTTPS havolasini kiriting.' });
    return;
  }
  const thumbMap: Record<string, string> = {
    Matematika: '/src/assets/images/course_math_geometry_1798003066913.jpg',
    Fizika: '/src/assets/images/course_physics_quantum_1798003068225.jpg',
    Dasturlash: '/src/assets/images/course_ai_programming_1798003067674.jpg',
    "Sun'iy intellekt": '/src/assets/images/course_ai_programming_1798003067674.jpg',
    Kimyo: '/src/assets/images/course_chemistry_science_1798003069771.jpg',
    'Ingliz tili': '/src/assets/images/course_english_ielts_1798003067723.jpg',
  };
  const subject = String(req.body?.subject || 'Matematika').slice(0, 60);
  const video = {
    id: createId('vid'),
    titleUz: titleUz.slice(0, 140),
    titleEn: String(req.body?.titleEn || titleUz).slice(0, 140),
    titleRu: String(req.body?.titleRu || titleUz).slice(0, 140),
    subject,
    playlistName: String(req.body?.playlistName || 'Yangi darslar').slice(0, 80),
    teacherName: req.user!.fullName,
    durationMinutes: Math.max(1, Math.min(240, Number(req.body?.durationMinutes) || 15)),
    thumbnailUrl: thumbMap[subject] || '/src/assets/images/course_physics_quantum_1798003068225.jpg',
    embedUrl: normalizedUrl,
    description: String(req.body?.description || '').slice(0, 800),
    isPremium: Boolean(req.body?.isPremium ?? false),
    uploadedBy: req.user!.id,
    views: 0,
    createdAt: new Date().toISOString(),
  };
  getDb().videos.unshift(video);
  await saveDb();
  res.status(201).json({ video });
});

contentRouter.delete('/videos/:id', requireAuth, requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const db = getDb();
  const idx = db.videos.findIndex((v) => v.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Video not found' });
    return;
  }
  const targetVideo = db.videos[idx];
  const isAdmin = isAdminRole(req.user);
  const isOwner = targetVideo.uploadedBy
    ? targetVideo.uploadedBy === req.user!.id
    : targetVideo.teacherName === req.user!.fullName;
  if (!isAdmin && !isOwner) {
    res.status(403).json({ error: 'Bu videoni o‘chirish huquqingiz yo‘q.' });
    return;
  }
  db.videos.splice(idx, 1);
  await saveDb();
  res.json({ ok: true });
});

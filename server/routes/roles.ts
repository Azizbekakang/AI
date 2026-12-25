import { Router } from 'express';
import { z } from 'zod';
import { getDb, getOrCreateProfile, pushNotification, saveDb } from '../db/store.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import { createId } from '../utils/crypto.ts';
import type { Announcement, MentorProfile } from '../types.ts';

export const rolesRouter = Router();

// --- Teacher / Course Creator Workspace ---
rolesRouter.get(
  '/teacher/overview',
  requireAuth,
  requireRoles('TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'),
  (req, res) => {
    const db = getDb();
    const user = req.user!;
    const isAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';

    const courses = isAdmin
      ? db.courses
      : db.courses.filter((c) => c.instructorId === user.id);
    const courseIds = new Set(courses.map((c) => c.id));
    const lessons = db.lessons.filter((l) => courseIds.has(l.courseId));
    const enrollments = db.enrollments.filter((e) => courseIds.has(e.courseId));
    const completedEnrollments = enrollments.filter((e) => Boolean(e.completedAt) || e.progressPercent >= 100);
    const reviews = db.reviews.filter((r) => courseIds.has(r.courseId));
    const books = isAdmin ? db.books : db.books.filter((b) => b.uploadedBy === user.id);
    const videos = isAdmin ? db.videos : db.videos.filter((v) => v.uploadedBy === user.id);
    const quizzes = isAdmin ? db.quizzes : db.quizzes.filter((q) => q.creatorId === user.id);
    const quizIds = new Set(quizzes.map((q) => q.id));
    const quizAttempts = db.quizAttempts.filter((a) => quizIds.has(a.quizId));

    const avgRating =
      reviews.length > 0
        ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10
        : 0;

    res.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        role: user.role,
        roleApprovalStatus: user.roleApprovalStatus || 'approved',
      },
      summary: {
        coursesCount: courses.length,
        publishedCoursesCount: courses.filter((c) => c.isPublished).length,
        lessonsCount: lessons.length,
        booksCount: books.length,
        videosCount: videos.length,
        quizzesCount: quizzes.length,
        quizAttemptsCount: quizAttempts.length,
        enrollmentsCount: enrollments.length,
        completedEnrollmentsCount: completedEnrollments.length,
        avgRating,
      },
      courses: courses.map((c) => ({
        id: c.id,
        titleUz: c.titleUz,
        categorySlug: c.categorySlug,
        level: c.level,
        priceUzs: c.priceUzs,
        isPremium: c.isPremium,
        isPublished: c.isPublished,
        enrolledCount: c.enrolledCount,
        ratingAvg: c.ratingAvg,
        lessonCount: lessons.filter((l) => l.courseId === c.id).length,
        completedCount: enrollments.filter(
          (e) => e.courseId === c.id && (Boolean(e.completedAt) || e.progressPercent >= 100)
        ).length,
        createdAt: c.createdAt,
      })),
      books: books.map((b) => ({
        id: b.id,
        titleUz: b.titleUz,
        author: b.author,
        categorySlug: b.categorySlug,
        pages: b.pages,
        isPremium: b.isPremium,
        allowDownload: b.allowDownload,
        createdAt: b.createdAt,
      })),
      videos: videos.map((v) => ({
        id: v.id,
        titleUz: v.titleUz,
        subject: v.subject,
        durationMinutes: v.durationMinutes,
        views: v.views,
        isPremium: v.isPremium,
        createdAt: v.createdAt,
      })),
      quizzes: quizzes.map((q) => ({
        id: q.id,
        title: q.title,
        subject: q.subject,
        difficulty: q.difficulty,
        questionCount: q.questions.length,
        attemptsCount: quizAttempts.filter((a) => a.quizId === q.id).length,
        isPremium: q.isPremium,
        createdAt: q.createdAt,
      })),
      recentReviews: reviews
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 10),
    });
  }
);

// --- Mentor Workspace ---
function ensureMentorProfile(userId: string): MentorProfile | null {
  const db = getDb();
  const existing = db.mentorProfiles.find((m) => m.userId === userId);
  if (existing) return existing;
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  const created: MentorProfile = {
    id: createId('mp'),
    userId: user.id,
    mentorCode: user.uniqueCode,
    fullName: user.fullName,
    title: 'EduCore-AI Mentor',
    subjects: ['Matematika', 'Sun’iy intellekt', 'Dasturlash'],
    bio: 'Talabalarga shaxsiy yo‘l xaritasi va olimpiada tayyorgarligida yordam beraman.',
    languages: ['uz', 'en'],
    availability: 'available',
    experienceYears: 2,
    rating: 5.0,
    sessionsCompleted: 0,
  };
  db.mentorProfiles.push(created);
  return created;
}

rolesRouter.get(
  '/mentor/overview',
  requireAuth,
  requireRoles('MENTOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const db = getDb();
    const user = req.user!;
    const isAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';

    let profile: MentorProfile | null = null;
    if (user.role === 'MENTOR') {
      const beforeCount = db.mentorProfiles.length;
      profile = ensureMentorProfile(user.id);
      if (db.mentorProfiles.length !== beforeCount) {
        await saveDb();
      }
    } else {
      profile = db.mentorProfiles.find((m) => m.userId === user.id) || db.mentorProfiles[0] || null;
    }

    const requests = (isAdmin
      ? db.mentorRequests
      : db.mentorRequests.filter((r) => r.mentorUserId === user.id)
    )
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const chats = db.chats
      .filter((c) => isAdmin || c.participantIds.includes(user.id))
      .map((c) => {
        const otherId = c.participantIds.find((id) => id !== user.id) || c.participantIds[0];
        const otherUser = db.users.find((u) => u.id === otherId);
        const msgs = db.chatMessages.filter((m) => m.chatId === c.id);
        const lastMsg = msgs[msgs.length - 1] || null;
        return {
          id: c.id,
          subject: c.subject,
          studentName: otherUser?.fullName || 'O‘quvchi',
          studentCode: otherUser?.uniqueCode || '',
          messageCount: msgs.length,
          lastMessageText: lastMsg?.text || '',
          lastMessageAt: lastMsg?.createdAt || c.updatedAt,
          unreadCount: msgs.filter((m) => m.senderId !== user.id && !m.readBy.includes(user.id)).length,
        };
      })
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

    res.json({
      profile,
      summary: {
        pendingRequests: requests.filter((r) => r.status === 'pending').length,
        acceptedRequests: requests.filter((r) => r.status === 'accepted').length,
        declinedRequests: requests.filter((r) => r.status === 'declined').length,
        activeChats: chats.length,
        sessionsCompleted: profile?.sessionsCompleted || 0,
        rating: profile?.rating || 5.0,
      },
      requests,
      chats,
    });
  }
);

const availabilitySchema = z.object({
  availability: z.enum(['available', 'busy', 'offline']),
  bio: z.string().max(400).optional(),
  title: z.string().max(100).optional(),
});

rolesRouter.patch(
  '/mentor/availability',
  requireAuth,
  requireRoles('MENTOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const parsed = availabilitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Holat qiymati noto‘g‘ri.' });
      return;
    }
    const profile = ensureMentorProfile(req.user!.id);
    if (!profile) {
      res.status(404).json({ error: 'Mentor profili topilmadi.' });
      return;
    }
    profile.availability = parsed.data.availability;
    if (typeof parsed.data.bio === 'string' && parsed.data.bio.trim()) {
      profile.bio = parsed.data.bio.trim();
    }
    if (typeof parsed.data.title === 'string' && parsed.data.title.trim()) {
      profile.title = parsed.data.title.trim();
    }
    await saveDb();
    res.json({ profile });
  }
);

const respondSchema = z.object({
  action: z.enum(['accept', 'decline']),
  replyMessage: z.string().max(500).optional(),
});

rolesRouter.post(
  '/mentor/requests/:id/respond',
  requireAuth,
  requireRoles('MENTOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const parsed = respondSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Amalni to‘g‘ri tanlang (accept yoki decline).' });
      return;
    }
    const db = getDb();
    const user = req.user!;
    const isAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
    const requestItem = db.mentorRequests.find((r) => r.id === req.params.id);
    if (!requestItem) {
      res.status(404).json({ error: 'So‘rov topilmadi.' });
      return;
    }
    if (!isAdmin && requestItem.mentorUserId !== user.id) {
      res.status(403).json({ error: 'Bu so‘rovga javob berish huquqingiz yo‘q.' });
      return;
    }

    requestItem.status = parsed.data.action === 'accept' ? 'accepted' : 'declined';
    let createdChatId: string | null = null;

    if (parsed.data.action === 'accept') {
      const mentorUserId = requestItem.mentorUserId;
      let chat = db.chats.find(
        (c) =>
          c.participantIds.includes(requestItem.studentId) &&
          c.participantIds.includes(mentorUserId)
      );
      if (!chat) {
        chat = {
          id: createId('chat'),
          participantIds: [requestItem.studentId, mentorUserId],
          subject: requestItem.subject,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        db.chats.push(chat);
      }
      createdChatId = chat.id;
      const welcomeText =
        parsed.data.replyMessage?.trim() ||
        `Assalomu alaykum! "${requestItem.subject}" bo‘yicha mentorlik so‘rovingiz qabul qilindi. Qaysi mavzudan boshlaymiz?`;
      db.chatMessages.push({
        id: createId('msg'),
        chatId: chat.id,
        senderId: user.id,
        senderName: user.fullName,
        text: welcomeText,
        readBy: [user.id],
        createdAt: new Date().toISOString(),
      });
      chat.updatedAt = new Date().toISOString();
      const mentorProf = db.mentorProfiles.find((m) => m.userId === mentorUserId);
      if (mentorProf) {
        mentorProf.sessionsCompleted += 1;
      }
      pushNotification(
        requestItem.studentId,
        'Mentorlik so‘rovingiz qabul qilindi',
        `${requestItem.mentorName} bilan "${requestItem.subject}" bo‘yicha chat ochildi.`,
        'mentor',
        'mentors'
      );
    } else {
      pushNotification(
        requestItem.studentId,
        'Mentorlik so‘rovi rad etildi',
        `${requestItem.mentorName} hozircha "${requestItem.subject}" so‘rovini qabul qila olmadi.`,
        'mentor',
        'mentors'
      );
    }

    await saveDb();
    res.json({ request: requestItem, chatId: createdChatId });
  }
);

// --- Moderator Workspace ---
rolesRouter.get(
  '/moderator/overview',
  requireAuth,
  requireRoles('MODERATOR', 'ADMIN', 'SUPER_ADMIN'),
  (_req, res) => {
    const db = getDb();
    const reports = db.reportedContent
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const announcements = db.announcements
      .slice()
      .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || b.createdAt.localeCompare(a.createdAt));
    const recentReviews = db.reviews
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 20)
      .map((r) => {
        const course = db.courses.find((c) => c.id === r.courseId);
        return {
          ...r,
          courseTitle: course?.titleUz || 'Kurs',
        };
      });
    const users = db.users
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 60)
      .map((u) => {
        const prof = getOrCreateProfile(u.id);
        return {
          id: u.id,
          uniqueCode: u.uniqueCode,
          fullName: u.fullName,
          email: u.email,
          role: u.role,
          isSuspended: u.isSuspended,
          xp: prof.xp,
          level: prof.level,
          isPremium: prof.isPremium,
          createdAt: u.createdAt,
        };
      });

    res.json({
      summary: {
        openReports: reports.filter((r) => r.status === 'open').length,
        resolvedReports: reports.filter((r) => r.status === 'resolved').length,
        dismissedReports: reports.filter((r) => r.status === 'dismissed').length,
        announcementsCount: announcements.length,
        reviewsCount: db.reviews.length,
        pendingRoleRequests: db.users.filter((u) => u.roleApprovalStatus === 'pending').length,
        totalUsers: db.users.length,
      },
      reports,
      announcements,
      recentReviews,
      users,
    });
  }
);

const resolveReportSchema = z.object({
  status: z.enum(['resolved', 'dismissed']),
});

rolesRouter.post(
  '/moderator/reports/:id/resolve',
  requireAuth,
  requireRoles('MODERATOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const parsed = resolveReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Noto‘g‘ri holat qiymati.' });
      return;
    }
    const db = getDb();
    const report = db.reportedContent.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Shikoyat topilmadi.' });
      return;
    }
    report.status = parsed.data.status;
    await saveDb();
    res.json({ report });
  }
);

const moderatorAnnouncementSchema = z.object({
  title: z.string().min(3).max(160),
  body: z.string().min(10).max(3000),
  audience: z.enum(['all', 'students', 'teachers', 'mentors']).default('all'),
  category: z.enum(['announcement', 'platform', 'olympiad', 'tip', 'release']).default('announcement'),
  isPinned: z.boolean().optional().default(false),
  ctaLabel: z.string().max(60).optional(),
  ctaView: z.string().max(40).optional(),
});

const ALLOWED_CTA_VIEWS = new Set([
  'dashboard',
  'ai-tutor',
  'code-ai',
  'courses',
  'quizzes',
  'library',
  'videos',
  'mentors',
  'competitions',
  'leaderboard',
  'marketplace',
  'profile',
  'teacher-panel',
  'mentor-panel',
  'moderator-panel',
]);

rolesRouter.post(
  '/moderator/announcements',
  requireAuth,
  requireRoles('MODERATOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const parsed = moderatorAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Sarlavha (kamida 3 belgi) va matn (kamida 10 belgi) kiriting.' });
      return;
    }
    const db = getDb();
    const safeCtaView =
      parsed.data.ctaView && ALLOWED_CTA_VIEWS.has(parsed.data.ctaView) ? parsed.data.ctaView : undefined;
    const item: Announcement = {
      id: createId('ann'),
      title: parsed.data.title.trim(),
      body: parsed.data.body.trim(),
      audience: parsed.data.audience,
      category: parsed.data.category,
      isPinned: Boolean(parsed.data.isPinned),
      ctaLabel: safeCtaView ? parsed.data.ctaLabel?.trim() || 'Ko‘rish' : undefined,
      ctaView: safeCtaView,
      likes: [],
      views: 0,
      createdBy: req.user!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.announcements.unshift(item);
    await saveDb();
    res.status(201).json({ announcement: item });
  }
);

rolesRouter.delete(
  '/moderator/announcements/:id',
  requireAuth,
  requireRoles('MODERATOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const db = getDb();
    const idx = db.announcements.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Yangilik topilmadi.' });
      return;
    }
    db.announcements.splice(idx, 1);
    await saveDb();
    res.json({ ok: true });
  }
);

rolesRouter.delete(
  '/moderator/reviews/:id',
  requireAuth,
  requireRoles('MODERATOR', 'ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const db = getDb();
    const idx = db.reviews.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Sharh topilmadi.' });
      return;
    }
    const [removed] = db.reviews.splice(idx, 1);
    const course = db.courses.find((c) => c.id === removed.courseId);
    if (course) {
      const remaining = db.reviews.filter((r) => r.courseId === course.id);
      course.ratingCount = remaining.length;
      course.ratingAvg =
        remaining.length > 0
          ? Math.round((remaining.reduce((s, r) => s + r.rating, 0) / remaining.length) * 10) / 10
          : 0;
    }
    await saveDb();
    res.json({ ok: true });
  }
);

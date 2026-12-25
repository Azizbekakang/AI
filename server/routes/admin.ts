import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import JSZip from 'jszip';
import { z } from 'zod';
import { getDb, getOrCreateProfile, pushNotification, recordAuditLog, saveDb } from '../db/store.ts';
import { requireAuth, requireRoles, sanitizeUser } from '../middleware/auth.ts';
import { generateAdminPlatformAnalysis, type AdminAnalysisFocus } from '../services/gemini.ts';
import { createId } from '../utils/crypto.ts';

export const adminRouter = Router();

const adminGuard = [requireAuth, requireRoles('MODERATOR', 'ADMIN', 'SUPER_ADMIN')];
const fullAdminGuard = [requireAuth, requireRoles('ADMIN', 'SUPER_ADMIN')];

function isProfileActivelyPremium(userId: string): boolean {
  const db = getDb();
  const profile = db.profiles.find((p) => p.userId === userId);
  if (!profile || !profile.isPremium) return false;
  if (!profile.premiumUntil) return true;
  return new Date(profile.premiumUntil).getTime() > Date.now();
}

function buildDailySeries(days = 14) {
  const db = getDb();
  const buckets = new Map<
    string,
    { dateKey: string; day: string; aiRequests: number; tokens: number; costUsd: number; users: number; orders: number; revenueUzs: number }
  >();

  for (let i = days - 1; i >= 0; i -= 1) {
    const dt = new Date(Date.now() - i * 86400000);
    const key = dt.toISOString().slice(0, 10);
    buckets.set(key, {
      dateKey: key,
      day: key.slice(5),
      aiRequests: 0,
      tokens: 0,
      costUsd: 0,
      users: 0,
      orders: 0,
      revenueUzs: 0,
    });
  }

  for (const log of db.aiUsageLogs) {
    const key = log.createdAt.slice(0, 10);
    const b = buckets.get(key);
    if (!b) continue;
    b.aiRequests += 1;
    b.tokens += log.inputTokensEst + log.outputTokensEst;
    b.costUsd = Number((b.costUsd + log.estimatedCostUsd).toFixed(5));
  }

  for (const u of db.users) {
    const key = u.createdAt.slice(0, 10);
    const b = buckets.get(key);
    if (b) b.users += 1;
  }

  for (const o of db.orders) {
    const key = o.createdAt.slice(0, 10);
    const b = buckets.get(key);
    if (!b) continue;
    b.orders += 1;
    if (o.status === 'verified') {
      b.revenueUzs += o.amountUzs;
    }
  }

  return Array.from(buckets.values());
}

function buildAdminAnalyticsSnapshot() {
  const db = getDb();
  const nowMs = Date.now();

  const activeUsersList = db.users.filter((u) => !u.isSuspended);
  const suspendedUsers = db.users.length - activeUsersList.length;
  const pendingRoleRequests = db.users.filter(
    (u) => u.roleApprovalStatus === 'pending' && Boolean(u.requestedRole)
  ).length;
  const activePremiumUsers = activeUsersList.filter((u) => isProfileActivelyPremium(u.id)).length;

  const roleCounts: Record<string, number> = {};
  for (const u of db.users) {
    roleCounts[u.role] = (roleCounts[u.role] || 0) + 1;
  }
  const roleDistribution = Object.entries(roleCounts)
    .map(([role, count]) => ({ role, count }))
    .sort((a, b) => b.count - a.count);

  const planCounts: Record<string, number> = { free: 0, plus: 0, pro: 0 };
  for (const u of activeUsersList) {
    const p = db.profiles.find((pr) => pr.userId === u.id);
    if (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN') {
      planCounts.pro += 1;
    } else if (p && p.isPremium && (!p.premiumUntil || new Date(p.premiumUntil).getTime() > nowMs)) {
      const code = p.premiumPlanCode === 'pro' ? 'pro' : 'plus';
      planCounts[code] += 1;
    } else {
      planCounts.free += 1;
    }
  }

  const orderStatusCounts = {
    pending_verification: 0,
    verified: 0,
    cancelled: 0,
    refunded: 0,
  };
  let verifiedRevenueUzs = 0;
  let pendingRevenueUzs = 0;
  let refundedRevenueUzs = 0;
  const providerCounts: Record<string, number> = {};
  for (const o of db.orders) {
    if (o.status in orderStatusCounts) {
      orderStatusCounts[o.status as keyof typeof orderStatusCounts] += 1;
    }
    if (o.status === 'verified') verifiedRevenueUzs += o.amountUzs;
    if (o.status === 'pending_verification') pendingRevenueUzs += o.amountUzs;
    if (o.status === 'refunded') refundedRevenueUzs += o.amountUzs;
    providerCounts[o.provider] = (providerCounts[o.provider] || 0) + 1;
  }

  const publishedCourses = db.courses.filter((c) => c.isPublished).length;
  const paidCourses = db.courses.filter((c) => c.isPremium || c.priceUzs > 0).length;
  const totalEnrollments = db.enrollments.length;
  const completedEnrollments = db.enrollments.filter((e) => Boolean(e.completedAt)).length;
  const topCourses = [...db.courses]
    .sort((a, b) => b.enrolledCount - a.enrolledCount)
    .slice(0, 6)
    .map((c) => ({
      id: c.id,
      title: c.titleUz,
      category: c.categorySlug,
      isPremium: c.isPremium,
      priceUzs: c.priceUzs,
      enrolledCount: c.enrolledCount,
      ratingAvg: c.ratingAvg,
      lessonCount: db.lessons.filter((l) => l.courseId === c.id).length,
      isPublished: c.isPublished,
    }));

  const quizAttemptsCount = db.quizAttempts.length;
  const avgQuizScore = quizAttemptsCount
    ? Math.round(db.quizAttempts.reduce((s, a) => s + a.scorePercent, 0) / quizAttemptsCount)
    : 0;

  const totalBookViews = db.bookProgress.length;
  const totalVideoViews = db.videos.reduce((s, v) => s + (v.views || 0), 0);
  const activeCompetitions = db.competitions.filter((c) => c.status === 'live').length;
  const upcomingCompetitions = db.competitions.filter((c) => c.status === 'upcoming').length;

  const aiTotal = db.aiUsageLogs.length;
  const aiSuccess = db.aiUsageLogs.filter((l) => l.status === 'success').length;
  const aiErrors = db.aiUsageLogs.filter((l) => l.status === 'error').length;
  const aiRateLimited = db.aiUsageLogs.filter((l) => l.status === 'rate_limited').length;
  const aiTokensTotal = db.aiUsageLogs.reduce((s, l) => s + l.inputTokensEst + l.outputTokensEst, 0);
  const aiCostUsd = Number(db.aiUsageLogs.reduce((s, l) => s + l.estimatedCostUsd, 0).toFixed(4));
  const aiAvgLatencyMs = aiTotal
    ? Math.round(db.aiUsageLogs.reduce((s, l) => s + l.latencyMs, 0) / aiTotal)
    : 0;

  const endpointBreakdownMap = new Map<string, { endpoint: string; requests: number; errors: number; avgLatencyMs: number; totalLatency: number }>();
  const errorPatternsMap = new Map<string, number>();
  for (const l of db.aiUsageLogs) {
    const cur = endpointBreakdownMap.get(l.endpoint) || {
      endpoint: l.endpoint,
      requests: 0,
      errors: 0,
      avgLatencyMs: 0,
      totalLatency: 0,
    };
    cur.requests += 1;
    if (l.status !== 'success') cur.errors += 1;
    cur.totalLatency += l.latencyMs;
    endpointBreakdownMap.set(l.endpoint, cur);

    if (l.status !== 'success' && l.errorMessage) {
      const normalized = l.errorMessage.slice(0, 120);
      errorPatternsMap.set(normalized, (errorPatternsMap.get(normalized) || 0) + 1);
    }
  }
  const aiByEndpoint = Array.from(endpointBreakdownMap.values()).map((e) => ({
    endpoint: e.endpoint,
    requests: e.requests,
    errors: e.errors,
    avgLatencyMs: e.requests ? Math.round(e.totalLatency / e.requests) : 0,
  }));
  const topAiErrors = Array.from(errorPatternsMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([message, count]) => ({ message, count }));

  const dailySeries = buildDailySeries(14);

  const avgUserXp = db.profiles.length
    ? Math.round(db.profiles.reduce((s, p) => s + (p.xp || 0), 0) / db.profiles.length)
    : 0;

  const activeUsersLast7Days = db.profiles.filter((p) => {
    if (!p.lastActiveDate) return false;
    const t = new Date(p.lastActiveDate).getTime();
    return Number.isFinite(t) && nowMs - t <= 7 * 86400000;
  }).length;

  return {
    generatedAt: new Date().toISOString(),
    users: {
      total: db.users.length,
      active: activeUsersList.length,
      suspended: suspendedUsers,
      activeLast7Days: activeUsersLast7Days,
      pendingRoleRequests,
      activePremiumUsers,
      avgXp: avgUserXp,
      roleDistribution,
      planDistribution: planCounts,
    },
    content: {
      totalCourses: db.courses.length,
      publishedCourses,
      paidCourses,
      totalModules: db.courseModules.length,
      totalLessons: db.lessons.length,
      totalQuizzes: db.quizzes.length,
      quizAttemptsCount,
      avgQuizScorePercent: avgQuizScore,
      totalBooks: db.books.length,
      premiumBooks: db.books.filter((b) => b.isPremium).length,
      bookProgressRecords: totalBookViews,
      totalVideos: db.videos.length,
      premiumVideos: db.videos.filter((v) => v.isPremium).length,
      totalVideoViews,
      totalCompetitions: db.competitions.length,
      activeCompetitions,
      upcomingCompetitions,
      competitionRegistrations: db.competitionRegistrations.length,
      totalEnrollments,
      completedEnrollments,
      certificatesIssued: db.certificates.length,
      reviewsCount: db.reviews.length,
      topCourses,
    },
    revenue: {
      verifiedRevenueUzs,
      pendingRevenueUzs,
      refundedRevenueUzs,
      orderStatusCounts,
      providerCounts,
      commissionPercent: db.platformSettings.marketplaceCommissionPercent,
      manualCardEnabled: db.platformSettings.manualPaymentCard.enabled,
      plans: db.platformSettings.subscriptionPlans.map((p) => ({
        code: p.code,
        priceMonthlyUzs: p.priceMonthlyUzs,
        dailyAiLimit: p.dailyAiLimit,
      })),
    },
    ai: {
      enabled: db.platformSettings.aiEnabled,
      primaryModel: db.platformSettings.primaryAiModel,
      freeDailyLimit: db.platformSettings.freeDailyAiLimit,
      premiumDailyLimit: db.platformSettings.premiumDailyAiLimit,
      totalRequests: aiTotal,
      successRequests: aiSuccess,
      errorRequests: aiErrors,
      rateLimitedRequests: aiRateLimited,
      successRatePercent: aiTotal ? Math.round((aiSuccess / aiTotal) * 100) : 100,
      totalTokensEst: aiTokensTotal,
      estimatedCostUsd: aiCostUsd,
      avgLatencyMs: aiAvgLatencyMs,
      byEndpoint: aiByEndpoint,
      topErrors: topAiErrors,
    },
    moderation: {
      openReportsCount: db.reportedContent.filter((r) => r.status === 'open').length,
      resolvedReportsCount: db.reportedContent.filter((r) => r.status === 'resolved').length,
      dismissedReportsCount: db.reportedContent.filter((r) => r.status === 'dismissed').length,
      announcementsCount: db.announcements.length,
      mentorsCount: db.mentorProfiles.length,
      mentorRequestsPending: db.mentorRequests.filter((m) => m.status === 'pending').length,
    },
    dailySeries,
  };
}

adminRouter.get('/dashboard', ...adminGuard, (_req, res) => {
  const db = getDb();
  const snapshot = buildAdminAnalyticsSnapshot();

  res.json({
    metrics: {
      totalUsers: snapshot.users.total,
      activeUsers: snapshot.users.active,
      suspendedUsers: snapshot.users.suspended,
      pendingRoleRequestsCount: snapshot.users.pendingRoleRequests,
      totalCourses: snapshot.content.totalCourses,
      publishedCourses: snapshot.content.publishedCourses,
      totalLessons: snapshot.content.totalLessons,
      totalQuizzes: snapshot.content.totalQuizzes,
      totalQuizAttempts: snapshot.content.quizAttemptsCount,
      totalBooks: snapshot.content.totalBooks,
      totalVideos: snapshot.content.totalVideos,
      totalCompetitions: snapshot.content.totalCompetitions,
      totalEnrollments: snapshot.content.totalEnrollments,
      certificatesIssued: snapshot.content.certificatesIssued,
      premiumSubscribers: snapshot.users.activePremiumUsers,
      verifiedRevenueUzs: snapshot.revenue.verifiedRevenueUzs,
      pendingOrdersCount: snapshot.revenue.orderStatusCounts.pending_verification,
      openReportsCount: snapshot.moderation.openReportsCount,
      aiRequestsTotal: snapshot.ai.totalRequests,
      aiErrors: snapshot.ai.errorRequests,
      aiRateLimited: snapshot.ai.rateLimitedRequests,
      aiCostUsd: snapshot.ai.estimatedCostUsd,
      aiAvgLatencyMs: snapshot.ai.avgLatencyMs,
      aiSuccessRatePercent: snapshot.ai.successRatePercent,
    },
    roleDistribution: snapshot.users.roleDistribution,
    orderStatusSummary: snapshot.revenue.orderStatusCounts,
    topCourses: snapshot.content.topCourses,
    recentLogs: db.auditLogs.slice(0, 25),
    recentOrders: db.orders.slice(0, 100),
    reports: db.reportedContent.slice(0, 50),
    announcements: db.announcements.slice(0, 30),
    manualPaymentCard: db.platformSettings.manualPaymentCard,
    subscriptionPlans: db.platformSettings.subscriptionPlans,
  });
});

adminRouter.get('/analytics', ...adminGuard, (_req, res) => {
  res.json({ analytics: buildAdminAnalyticsSnapshot() });
});

const aiAnalyzeSchema = z.object({
  focus: z.enum(['all', 'users', 'content', 'revenue', 'ai', 'security']).default('all'),
  question: z.string().max(800).optional(),
  language: z.enum(['uz', 'en', 'ru']).default('uz'),
});

adminRouter.post('/ai-analyze', ...fullAdminGuard, async (req, res) => {
  const parsed = aiAnalyzeSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Tahlil so‘rovi parametrlari noto‘g‘ri.' });
    return;
  }

  try {
    const snapshot = buildAdminAnalyticsSnapshot();
    const result = await generateAdminPlatformAnalysis({
      userId: req.user!.id,
      focus: parsed.data.focus as AdminAnalysisFocus,
      question: parsed.data.question,
      snapshot,
      language: parsed.data.language,
    });
    recordAuditLog(
      req.user!,
      'AI_PLATFORM_ANALYSIS',
      'analytics',
      parsed.data.focus,
      parsed.data.question ? `Savol: ${parsed.data.question.slice(0, 80)}` : `Yo'nalish: ${parsed.data.focus}`
    );
    await saveDb();
    res.json({
      ...result,
      focus: parsed.data.focus,
      question: parsed.data.question || '',
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'AI tahlilini olishda xatolik yuz berdi.',
    });
  }
});

adminRouter.get('/users', ...adminGuard, (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim().toUpperCase() : 'ALL';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';

  const list = db.users
    .filter((u) => {
      if (q && !`${u.fullName} ${u.email} ${u.username} ${u.uniqueCode} ${u.role}`.toLowerCase().includes(q)) {
        return false;
      }
      if (roleFilter !== 'ALL' && u.role !== roleFilter) {
        return false;
      }
      if (statusFilter === 'pending' && !(u.roleApprovalStatus === 'pending' && u.requestedRole)) {
        return false;
      }
      if (statusFilter === 'suspended' && !u.isSuspended) {
        return false;
      }
      if (statusFilter === 'active' && u.isSuspended) {
        return false;
      }
      if (statusFilter === 'premium' && !isProfileActivelyPremium(u.id)) {
        return false;
      }
      return true;
    })
    .map((u) => ({
      ...sanitizeUser(u),
      profile: getOrCreateProfile(u.id),
    }));
  res.json({ users: list });
});

const updateUserSchema = z.object({
  role: z.enum(['STUDENT', 'MENTOR', 'TEACHER', 'COURSE_CREATOR', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN']).optional(),
  isSuspended: z.boolean().optional(),
  isPremium: z.boolean().optional(),
});

adminRouter.put('/users/:id', ...fullAdminGuard, async (req, res) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Foydalanuvchi ma’lumotlari noto‘g‘ri.' });
    return;
  }
  const db = getDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
    return;
  }
  if (target.role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Super Admin hisobini o‘zgartirish yoki bloklash mumkin emas.' });
    return;
  }
  if (
    parsed.data.role &&
    (parsed.data.role === 'SUPER_ADMIN' || parsed.data.role === 'ADMIN') &&
    req.user!.role !== 'SUPER_ADMIN'
  ) {
    res.status(403).json({ error: 'Faqat Super Admin ushbu administrator rolini bera oladi.' });
    return;
  }
  if (target.id === req.user!.id && parsed.data.isSuspended === true) {
    res.status(400).json({ error: 'O‘z hisobingizni bloklay olmaysiz.' });
    return;
  }
  if (target.id === req.user!.id && parsed.data.role && parsed.data.role !== target.role) {
    res.status(400).json({ error: 'O‘z rolingizni o‘zgartira olmaysiz.' });
    return;
  }
  if (
    target.role === 'SUPER_ADMIN' &&
    ((parsed.data.role && parsed.data.role !== 'SUPER_ADMIN') || parsed.data.isSuspended === true)
  ) {
    const activeSuperAdmins = db.users.filter((u) => u.role === 'SUPER_ADMIN' && !u.isSuspended);
    if (activeSuperAdmins.length <= 1) {
      res.status(400).json({ error: 'Tizimda kamida bitta faol Super Admin qolishi shart.' });
      return;
    }
  }
  if (parsed.data.role) {
    target.role = parsed.data.role;
    if (target.requestedRole && target.role === target.requestedRole) {
      target.requestedRole = null;
      target.roleApprovalStatus = 'approved';
    }
    if (parsed.data.role === 'MENTOR' && !db.mentorProfiles.some((m) => m.userId === target.id)) {
      const profile = getOrCreateProfile(target.id);
      db.mentorProfiles.push({
        id: createId('mentor'),
        userId: target.id,
        mentorCode: target.uniqueCode,
        fullName: target.fullName,
        title: 'EduCore Mentor',
        subjects: ['Matematika', 'Dasturlash'],
        bio: 'EduCore-AI platformasidagi tasdiqlangan mentor.',
        languages: [profile.language],
        availability: 'available',
        experienceYears: 2,
        rating: 5.0,
        sessionsCompleted: 0,
      });
    }
    if (parsed.data.role === 'ADMIN' || parsed.data.role === 'SUPER_ADMIN') {
      const profile = getOrCreateProfile(target.id);
      profile.isPremium = true;
      profile.premiumPlanCode = 'pro';
      profile.premiumUntil = null;
      profile.premiumDailyAiLimit = Math.max(1000, db.platformSettings.premiumDailyAiLimit || 300);
    }
  }
  if (parsed.data.isSuspended !== undefined) {
    target.isSuspended = parsed.data.isSuspended;
    if (parsed.data.isSuspended) {
      const revokedAt = new Date().toISOString();
      for (const rt of db.refreshTokens) {
        if (rt.userId === target.id && !rt.revokedAt) {
          rt.revokedAt = revokedAt;
        }
      }
    }
  }
  if (parsed.data.isPremium !== undefined) {
    const profile = getOrCreateProfile(target.id);
    if (target.role === 'ADMIN' || target.role === 'SUPER_ADMIN') {
      profile.isPremium = true;
      profile.premiumPlanCode = 'pro';
      profile.premiumUntil = null;
    } else {
      profile.isPremium = parsed.data.isPremium;
      profile.premiumPlanCode = parsed.data.isPremium ? 'pro' : 'free';
      profile.premiumUntil = parsed.data.isPremium ? new Date(Date.now() + 30 * 86400000).toISOString() : null;
    }
  }
  target.updatedAt = new Date().toISOString();

  recordAuditLog(req.user!, 'UPDATE_USER', 'user', target.id, JSON.stringify(parsed.data));
  await saveDb();
  res.json({ user: sanitizeUser(target), profile: getOrCreateProfile(target.id) });
});

adminRouter.delete('/users/:id', requireAuth, requireRoles('SUPER_ADMIN'), async (req, res) => {
  const db = getDb();
  const idx = db.users.findIndex((u) => u.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
    return;
  }
  const target = db.users[idx];
  if (target.id === req.user!.id) {
    res.status(400).json({ error: 'O‘z hisobingizni o‘chira olmaysiz.' });
    return;
  }
  if (target.role === 'SUPER_ADMIN') {
    const activeSuperAdmins = db.users.filter((u) => u.role === 'SUPER_ADMIN' && !u.isSuspended);
    if (activeSuperAdmins.length <= 1) {
      res.status(400).json({ error: 'Oxirgi faol Super Adminni o‘chirish mumkin emas.' });
      return;
    }
  }

  db.users.splice(idx, 1);
  db.profiles = db.profiles.filter((p) => p.userId !== target.id);
  db.refreshTokens = db.refreshTokens.filter((rt) => rt.userId !== target.id);
  db.mentorProfiles = db.mentorProfiles.filter((m) => m.userId !== target.id);
  db.notifications = db.notifications.filter((n) => n.userId !== target.id);
  db.enrollments = db.enrollments.filter((e) => e.userId !== target.id);
  db.bookProgress = db.bookProgress.filter((b) => b.userId !== target.id);
  db.videoProgress = db.videoProgress.filter((v) => v.userId !== target.id);

  recordAuditLog(req.user!, 'DELETE_USER', 'user', target.id, `Deleted ${target.email} (${target.role})`);
  await saveDb();
  res.json({ deleted: true, id: target.id });
});

adminRouter.post('/users/:id/approve-role', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
    return;
  }
  if (target.role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Super Admin hisobini o‘zgartirish mumkin emas.' });
    return;
  }
  if (!target.requestedRole || target.roleApprovalStatus !== 'pending') {
    res.status(400).json({ error: 'Ushbu foydalanuvchida kutilayotgan rol so‘rovi yo‘q.' });
    return;
  }
  const approve = req.body?.approve === true;
  const requested = target.requestedRole;
  const profile = getOrCreateProfile(target.id);

  if (approve) {
    target.role = requested;
    target.requestedRole = null;
    target.roleApprovalStatus = 'approved';
    if (requested === 'MENTOR' && !db.mentorProfiles.some((m) => m.userId === target.id)) {
      db.mentorProfiles.push({
        id: createId('mentor'),
        userId: target.id,
        mentorCode: target.uniqueCode,
        fullName: target.fullName,
        title: 'EduCore Mentor',
        subjects: ['Matematika', 'Dasturlash'],
        bio: 'EduCore-AI platformasidagi tasdiqlangan mentor.',
        languages: [profile.language],
        availability: 'available',
        experienceYears: 2,
        rating: 5.0,
        sessionsCompleted: 0,
      });
    }
    pushNotification(
      target.id,
      `So‘rovingiz tasdiqlandi: ${requested}`,
      `Administrator sizga ${requested} huquqini berdi. Endi tegishli bo‘limlardan kontent joylashingiz mumkin.`,
      'system',
      requested === 'MENTOR' ? 'mentors' : 'courses'
    );
    recordAuditLog(req.user!, 'APPROVE_ROLE_REQUEST', 'user', target.id, `Approved ${requested}`);
  } else {
    target.requestedRole = null;
    target.roleApprovalStatus = 'rejected';
    pushNotification(
      target.id,
      `Rol so‘rovi rad etildi: ${requested}`,
      `${requested} bo‘lish so‘rovingiz administrator tomonidan rad etildi. Hozircha talaba sifatida foydalanishingiz mumkin.`,
      'system',
      'profile'
    );
    recordAuditLog(req.user!, 'REJECT_ROLE_REQUEST', 'user', target.id, `Rejected ${requested}`);
  }
  target.updatedAt = new Date().toISOString();
  await saveDb();
  res.json({ user: sanitizeUser(target), profile });
});

adminRouter.get('/content', ...adminGuard, (_req, res) => {
  const db = getDb();
  res.json({
    courses: db.courses.map((c) => ({
      id: c.id,
      titleUz: c.titleUz,
      categorySlug: c.categorySlug,
      instructorName: c.instructorName,
      level: c.level,
      priceUzs: c.priceUzs,
      isPremium: c.isPremium,
      isPublished: c.isPublished,
      enrolledCount: c.enrolledCount,
      ratingAvg: c.ratingAvg,
      moduleCount: db.courseModules.filter((m) => m.courseId === c.id).length,
      lessonCount: db.lessons.filter((l) => l.courseId === c.id).length,
      updatedAt: c.updatedAt,
    })),
    books: db.books.map((b) => ({
      id: b.id,
      titleUz: b.titleUz,
      author: b.author,
      categorySlug: b.categorySlug,
      pages: b.pages,
      grade: b.grade,
      isPremium: b.isPremium,
      allowDownload: b.allowDownload,
      createdAt: b.createdAt,
    })),
    videos: db.videos.map((v) => ({
      id: v.id,
      titleUz: v.titleUz,
      subject: v.subject,
      teacherName: v.teacherName,
      durationMinutes: v.durationMinutes,
      views: v.views,
      isPremium: v.isPremium,
      createdAt: v.createdAt,
    })),
    quizzes: db.quizzes.map((q) => ({
      id: q.id,
      title: q.title,
      subject: q.subject,
      grade: q.grade,
      difficulty: q.difficulty,
      questionCount: q.questions.length,
      attemptsCount: db.quizAttempts.filter((a) => a.quizId === q.id).length,
      isAIGenerated: q.isAIGenerated,
      isPremium: q.isPremium,
      createdAt: q.createdAt,
    })),
    competitions: db.competitions.map((c) => ({
      id: c.id,
      titleUz: c.titleUz,
      categorySlug: c.categorySlug,
      difficulty: c.difficulty,
      status: c.status,
      registeredCount: c.registeredCount,
      maxParticipants: c.maxParticipants,
      startsAt: c.startsAt,
      endsAt: c.endsAt,
    })),
  });
});

const updateCourseSchema = z.object({
  isPublished: z.boolean().optional(),
  isPremium: z.boolean().optional(),
  priceUzs: z.number().int().min(0).max(50_000_000).optional(),
  titleUz: z.string().trim().min(3).max(160).optional(),
});

adminRouter.put('/courses/:id', ...fullAdminGuard, async (req, res) => {
  const parsed = updateCourseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Kurs ma’lumotlari noto‘g‘ri.' });
    return;
  }
  const course = getDb().courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'Kurs topilmadi.' });
    return;
  }
  if (parsed.data.isPublished !== undefined) course.isPublished = parsed.data.isPublished;
  if (parsed.data.isPremium !== undefined) course.isPremium = parsed.data.isPremium;
  if (parsed.data.priceUzs !== undefined) course.priceUzs = parsed.data.priceUzs;
  if (parsed.data.titleUz !== undefined) course.titleUz = parsed.data.titleUz;
  course.updatedAt = new Date().toISOString();
  recordAuditLog(req.user!, 'UPDATE_COURSE', 'course', course.id, JSON.stringify(parsed.data));
  await saveDb();
  res.json({ course });
});

adminRouter.delete('/courses/:id', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const idx = db.courses.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Kurs topilmadi.' });
    return;
  }
  const [removed] = db.courses.splice(idx, 1);
  db.courseModules = db.courseModules.filter((m) => m.courseId !== removed.id);
  db.lessons = db.lessons.filter((l) => l.courseId !== removed.id);
  db.enrollments = db.enrollments.filter((e) => e.courseId !== removed.id);
  db.reviews = db.reviews.filter((r) => r.courseId !== removed.id);
  recordAuditLog(req.user!, 'DELETE_COURSE', 'course', removed.id, removed.titleUz);
  await saveDb();
  res.json({ deleted: true, id: removed.id });
});

adminRouter.delete('/books/:id', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const idx = db.books.findIndex((b) => b.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Kitob topilmadi.' });
    return;
  }
  const [removed] = db.books.splice(idx, 1);
  db.bookProgress = db.bookProgress.filter((bp) => bp.bookId !== removed.id);
  recordAuditLog(req.user!, 'DELETE_BOOK', 'book', removed.id, removed.titleUz);
  await saveDb();
  res.json({ deleted: true, id: removed.id });
});

adminRouter.delete('/videos/:id', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const idx = db.videos.findIndex((v) => v.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Video topilmadi.' });
    return;
  }
  const [removed] = db.videos.splice(idx, 1);
  db.videoProgress = db.videoProgress.filter((vp) => vp.videoId !== removed.id);
  recordAuditLog(req.user!, 'DELETE_VIDEO', 'video', removed.id, removed.titleUz);
  await saveDb();
  res.json({ deleted: true, id: removed.id });
});

adminRouter.delete('/quizzes/:id', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const idx = db.quizzes.findIndex((q) => q.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Test topilmadi.' });
    return;
  }
  const [removed] = db.quizzes.splice(idx, 1);
  recordAuditLog(req.user!, 'DELETE_QUIZ', 'quiz', removed.id, removed.title);
  await saveDb();
  res.json({ deleted: true, id: removed.id });
});

const problemExampleSchema = z.object({
  input: z.string().trim().max(1000),
  output: z.string().trim().max(1000),
});

const competitionProblemSchema = z.object({
  id: z.string().trim().max(80).optional(),
  label: z.string().trim().max(4).optional(),
  title: z.string().trim().min(2, 'Masala sarlavhasi kamida 2 belgi').max(140),
  statement: z.string().trim().min(5, 'Masala matni kamida 5 belgi').max(6000),
  inputFormat: z.string().trim().max(1000).optional(),
  outputFormat: z.string().trim().max(1000).optional(),
  examples: z.array(problemExampleSchema).max(6).optional(),
  points: z.number().int().min(1).max(1000).default(20),
  timeLimit: z.string().trim().max(40).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard', 'olympiad']).optional(),
});

const createCompSchema = z.object({
  titleUz: z.string().trim().min(3, 'Sarlavha kamida 3 belgi').max(160),
  titleEn: z.string().trim().max(160).optional(),
  titleRu: z.string().trim().max(160).optional(),
  categorySlug: z.string().trim().min(2).max(60).default('math'),
  description: z.string().trim().min(5).max(2000),
  rules: z.string().trim().max(3000).default('Har bir masala bo‘yicha yechim asoslangan holda yuboriladi.'),
  prizeText: z.string().trim().max(300).default('Oltin, Kumush, Bronza diplom va XP'),
  difficulty: z.enum(['regional', 'national', 'international']).default('national'),
  startsAt: z.string().min(10),
  endsAt: z.string().min(10),
  maxParticipants: z.number().int().min(1).max(50000).default(500),
  status: z.enum(['upcoming', 'live', 'finished']).optional(),
  visibility: z.enum(['public', 'private']).default('public'),
  allowedUserIds: z.array(z.string().trim().min(1)).max(500).default([]),
  minLeaderboardRank: z.number().int().min(1).max(1000).nullable().optional(),
  problems: z.array(competitionProblemSchema).max(20).default([]),
});

const updateCompSchema = createCompSchema.partial();

function getAdminCompRuntimeStatus(comp: { status: string; startsAt: string; endsAt: string }): 'upcoming' | 'live' | 'finished' {
  if (comp.status === 'finished') return 'finished';
  const now = Date.now();
  const startMs = new Date(comp.startsAt).getTime();
  const endMs = new Date(comp.endsAt).getTime();
  if (Number.isFinite(endMs) && now >= endMs) return 'finished';
  if (comp.status === 'live') return 'live';
  if (Number.isFinite(startMs) && now >= startMs && (!Number.isFinite(endMs) || now < endMs)) return 'live';
  return 'upcoming';
}

function normalizeCompetitionProblems(raw: z.infer<typeof competitionProblemSchema>[]) {
  return raw.map((p, idx) => ({
    id: p.id && p.id.length >= 2 ? p.id : createId('prob'),
    label: String.fromCharCode(65 + idx),
    title: p.title,
    statement: p.statement,
    inputFormat: p.inputFormat || undefined,
    outputFormat: p.outputFormat || undefined,
    examples: p.examples || [],
    points: p.points ?? 20,
    timeLimit: p.timeLimit || undefined,
    difficulty: p.difficulty || 'medium',
  }));
}

function recalculateCompetitionRanks(db: ReturnType<typeof getDb>, competitionId: string) {
  const graded = db.competitionRegistrations
    .filter((r) => r.competitionId === competitionId && r.score !== null)
    .sort((a, b) => {
      const diff = (b.score ?? 0) - (a.score ?? 0);
      if (diff !== 0) return diff;
      return (a.submittedAt || a.registeredAt).localeCompare(b.submittedAt || b.registeredAt);
    });
  graded.forEach((r, idx) => {
    r.rank = idx + 1;
  });
}

function defaultRankLabel(rank: number | null): string {
  if (rank === 1) return '1-o‘rin · Oltin diplom';
  if (rank === 2) return '2-o‘rin · Kumush diplom';
  if (rank === 3) return '3-o‘rin · Bronza diplom';
  if (rank && rank <= 10) return `${rank}-o‘rin · Faxriy yorliq`;
  return 'Ishtirokchi sertifikati';
}

adminRouter.get('/competitions', ...fullAdminGuard, (_req, res) => {
  const db = getDb();
  const rankedUsers = db.users
    .filter((u) => !u.isSuspended)
    .map((u) => {
      const p = getOrCreateProfile(u.id);
      return {
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        uniqueCode: u.uniqueCode,
        role: u.role,
        xp: p.xp,
      };
    })
    .sort((a, b) => b.xp - a.xp)
    .map((u, idx) => ({ ...u, rank: idx + 1 }));

  const competitions = db.competitions
    .map((comp) => {
      const regs = db.competitionRegistrations
        .filter((r) => r.competitionId === comp.id)
        .map((r) => {
          const u = db.users.find((usr) => usr.id === r.userId);
          const p = db.profiles.find((pr) => pr.userId === r.userId);
          const cert = r.certificateId
            ? db.certificates.find((c) => c.id === r.certificateId)
            : db.certificates.find((c) => c.kind === 'competition' && c.refId === comp.id && c.userId === r.userId);
          return {
            ...r,
            userEmail: u?.email || '',
            userCode: u?.uniqueCode || '',
            userXp: p?.xp ?? 0,
            certificateCode: cert?.code || null,
            certificateRankLabel: cert?.rankLabel || null,
          };
        })
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

      return {
        ...comp,
        visibility: comp.visibility === 'private' ? 'private' : 'public',
        allowedUserIds: Array.isArray(comp.allowedUserIds) ? comp.allowedUserIds : [],
        minLeaderboardRank: comp.minLeaderboardRank ?? null,
        problems: (comp.problems || []).map((p, idx) => ({
          ...p,
          label: p.label || String.fromCharCode(65 + idx),
        })),
        runtimeStatus: getAdminCompRuntimeStatus(comp),
        registrations: regs,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  res.json({ competitions, candidateUsers: rankedUsers });
});

adminRouter.post('/competitions', ...fullAdminGuard, async (req, res) => {
  const parsed = createCompSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Olimpiada ma’lumotlari noto‘g‘ri.' });
    return;
  }
  const data = parsed.data;
  const startDt = new Date(data.startsAt);
  const endDt = new Date(data.endsAt);
  if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) {
    res.status(400).json({ error: 'Boshlanish yoki tugash vaqti noto‘g‘ri.' });
    return;
  }
  if (endDt.getTime() <= startDt.getTime()) {
    res.status(400).json({ error: 'Tugash vaqti boshlanish vaqtidan keyin bo‘lishi kerak.' });
    return;
  }

  const normalizedProblems = normalizeCompetitionProblems(data.problems);
  const now = Date.now();
  const autoStatus: 'upcoming' | 'live' | 'finished' =
    data.status || (now >= endDt.getTime() ? 'finished' : now >= startDt.getTime() ? 'live' : 'upcoming');

  const comp = {
    id: createId('comp'),
    titleUz: data.titleUz,
    titleEn: data.titleEn || data.titleUz,
    titleRu: data.titleRu || data.titleUz,
    categorySlug: data.categorySlug,
    description: data.description,
    rules: data.rules,
    prizeText: data.prizeText,
    difficulty: data.difficulty,
    startsAt: startDt.toISOString(),
    endsAt: endDt.toISOString(),
    maxParticipants: data.maxParticipants,
    registeredCount: 0,
    status: autoStatus,
    visibility: data.visibility,
    allowedUserIds: data.visibility === 'private' ? Array.from(new Set(data.allowedUserIds)) : [],
    minLeaderboardRank: data.visibility === 'private' ? data.minLeaderboardRank ?? null : null,
    problems: normalizedProblems,
    sampleProblem: normalizedProblems[0]?.statement || data.description,
    createdAt: new Date().toISOString(),
  };

  getDb().competitions.unshift(comp);
  recordAuditLog(
    req.user!,
    'CREATE_COMPETITION',
    'competition',
    comp.id,
    `${comp.titleUz} (${comp.visibility}, ${comp.problems.length} masala)`
  );
  await saveDb();
  res.status(201).json({ competition: comp });
});

adminRouter.put('/competitions/:id', ...fullAdminGuard, async (req, res) => {
  const parsed = updateCompSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Olimpiada ma’lumotlari noto‘g‘ri.' });
    return;
  }
  const comp = getDb().competitions.find((c) => c.id === req.params.id);
  if (!comp) {
    res.status(404).json({ error: 'Musobaqa topilmadi.' });
    return;
  }
  const d = parsed.data;
  if (d.titleUz !== undefined) comp.titleUz = d.titleUz;
  if (d.titleEn !== undefined) comp.titleEn = d.titleEn;
  if (d.titleRu !== undefined) comp.titleRu = d.titleRu;
  if (d.categorySlug !== undefined) comp.categorySlug = d.categorySlug;
  if (d.description !== undefined) comp.description = d.description;
  if (d.rules !== undefined) comp.rules = d.rules;
  if (d.prizeText !== undefined) comp.prizeText = d.prizeText;
  if (d.difficulty !== undefined) comp.difficulty = d.difficulty;
  if (d.maxParticipants !== undefined) comp.maxParticipants = d.maxParticipants;
  if (d.status !== undefined) comp.status = d.status;
  if (d.startsAt !== undefined) {
    const dt = new Date(d.startsAt);
    if (!Number.isNaN(dt.getTime())) comp.startsAt = dt.toISOString();
  }
  if (d.endsAt !== undefined) {
    const dt = new Date(d.endsAt);
    if (!Number.isNaN(dt.getTime())) comp.endsAt = dt.toISOString();
  }
  if (new Date(comp.endsAt).getTime() <= new Date(comp.startsAt).getTime()) {
    res.status(400).json({ error: 'Tugash vaqti boshlanish vaqtidan keyin bo‘lishi kerak.' });
    return;
  }
  if (d.visibility !== undefined) comp.visibility = d.visibility;
  if (d.allowedUserIds !== undefined) {
    comp.allowedUserIds = Array.from(new Set(d.allowedUserIds));
  }
  if (d.minLeaderboardRank !== undefined) {
    comp.minLeaderboardRank = d.minLeaderboardRank;
  }
  if (comp.visibility === 'public') {
    comp.allowedUserIds = [];
    comp.minLeaderboardRank = null;
  }
  if (d.problems !== undefined) {
    comp.problems = normalizeCompetitionProblems(d.problems);
    if (comp.problems[0]) {
      comp.sampleProblem = comp.problems[0].statement;
    }
  }

  recordAuditLog(
    req.user!,
    'UPDATE_COMPETITION',
    'competition',
    comp.id,
    `${comp.titleUz} (${comp.status}, ${comp.visibility}, ${comp.problems?.length || 0} masala)`
  );
  await saveDb();
  res.json({ competition: comp });
});

const gradeCompSchema = z.object({
  registrationId: z.string().min(2),
  problemScores: z.record(z.string(), z.number().min(0).max(1000)).optional(),
  totalScore: z.number().min(0).max(10000).optional(),
  awardCertificate: z.boolean().optional(),
  rankLabel: z.string().trim().max(120).optional(),
});

adminRouter.post('/competitions/:id/grade', ...fullAdminGuard, async (req, res) => {
  const parsed = gradeCompSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Baholash ma’lumotlari noto‘g‘ri.' });
    return;
  }
  const db = getDb();
  const comp = db.competitions.find((c) => c.id === req.params.id);
  if (!comp) {
    res.status(404).json({ error: 'Musobaqa topilmadi.' });
    return;
  }
  const reg = db.competitionRegistrations.find(
    (r) => r.id === parsed.data.registrationId && r.competitionId === comp.id
  );
  if (!reg) {
    res.status(404).json({ error: 'Ishtirokchi topilmadi.' });
    return;
  }

  if (parsed.data.problemScores) {
    if (!reg.problemSubmissions) reg.problemSubmissions = {};
    let sum = 0;
    for (const [probId, pts] of Object.entries(parsed.data.problemScores)) {
      sum += pts;
      if (!reg.problemSubmissions[probId]) {
        reg.problemSubmissions[probId] = {
          answer: '',
          submittedAt: new Date().toISOString(),
          score: pts,
        };
      } else {
        reg.problemSubmissions[probId].score = pts;
      }
    }
    reg.score = parsed.data.totalScore ?? sum;
  } else if (parsed.data.totalScore !== undefined) {
    reg.score = parsed.data.totalScore;
  }

  recalculateCompetitionRanks(db, comp.id);

  let cert = null;
  if (parsed.data.awardCertificate) {
    const maxPts = (comp.problems || []).reduce((s, p) => s + (p.points || 0), 0);
    const label = parsed.data.rankLabel?.trim() || defaultRankLabel(reg.rank);
    const scoreText =
      reg.score !== null ? (maxPts > 0 ? `${reg.score} / ${maxPts} ball` : `${reg.score} ball`) : undefined;

    cert = reg.certificateId
      ? db.certificates.find((c) => c.id === reg.certificateId)
      : db.certificates.find((c) => c.kind === 'competition' && c.refId === comp.id && c.userId === reg.userId);

    if (cert) {
      cert.title = comp.titleUz;
      cert.rankLabel = label;
      cert.scoreText = scoreText;
      cert.issuerName = req.user!.fullName;
      cert.issuedAt = new Date().toISOString();
    } else {
      cert = {
        id: createId('cert'),
        code: `EC-OLY-${Math.floor(100000 + Math.random() * 899999)}`,
        userId: reg.userId,
        userName: reg.userName,
        title: comp.titleUz,
        kind: 'competition' as const,
        refId: comp.id,
        rankLabel: label,
        scoreText,
        issuerName: req.user!.fullName,
        issuedAt: new Date().toISOString(),
      };
      db.certificates.push(cert);
    }
    reg.certificateId = cert.id;
    pushNotification(
      reg.userId,
      'Olimpiada sertifikati berildi!',
      `${comp.titleUz}: ${label}${scoreText ? ` (${scoreText})` : ''}. Rasmiy PDF sertifikatni yuklab olishingiz mumkin.`,
      'competition',
      'competitions'
    );
  }

  recordAuditLog(
    req.user!,
    'GRADE_COMPETITION',
    'competition',
    comp.id,
    `${reg.userName}: ${reg.score ?? 0} ball${cert ? ` · ${cert.rankLabel}` : ''}`
  );
  await saveDb();
  res.json({ registration: reg, certificate: cert });
});

adminRouter.post('/competitions/:id/issue-certificates', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const comp = db.competitions.find((c) => c.id === req.params.id);
  if (!comp) {
    res.status(404).json({ error: 'Musobaqa topilmadi.' });
    return;
  }
  recalculateCompetitionRanks(db, comp.id);
  const maxPts = (comp.problems || []).reduce((s, p) => s + (p.points || 0), 0);
  const regs = db.competitionRegistrations.filter(
    (r) => r.competitionId === comp.id && (r.score !== null || r.submittedAt !== null)
  );
  if (regs.length === 0) {
    res.status(400).json({ error: 'Sertifikat berish uchun kamida bitta baholangan yoki yechim yuborgan ishtirokchi kerak.' });
    return;
  }

  let issued = 0;
  for (const reg of regs) {
    const label = defaultRankLabel(reg.rank);
    const scoreText =
      reg.score !== null ? (maxPts > 0 ? `${reg.score} / ${maxPts} ball` : `${reg.score} ball`) : undefined;
    let cert = reg.certificateId
      ? db.certificates.find((c) => c.id === reg.certificateId)
      : db.certificates.find((c) => c.kind === 'competition' && c.refId === comp.id && c.userId === reg.userId);
    if (cert) {
      cert.title = comp.titleUz;
      cert.rankLabel = label;
      cert.scoreText = scoreText;
      cert.issuerName = req.user!.fullName;
      cert.issuedAt = new Date().toISOString();
    } else {
      cert = {
        id: createId('cert'),
        code: `EC-OLY-${Math.floor(100000 + Math.random() * 899999)}`,
        userId: reg.userId,
        userName: reg.userName,
        title: comp.titleUz,
        kind: 'competition' as const,
        refId: comp.id,
        rankLabel: label,
        scoreText,
        issuerName: req.user!.fullName,
        issuedAt: new Date().toISOString(),
      };
      db.certificates.push(cert);
    }
    reg.certificateId = cert.id;
    issued += 1;
    pushNotification(
      reg.userId,
      'Olimpiada sertifikati tayyor!',
      `${comp.titleUz}: ${label}${scoreText ? ` (${scoreText})` : ''}. Rasmiy PDF sertifikatni Olimpiadalar sahifasida ko‘ring.`,
      'competition',
      'competitions'
    );
  }

  recordAuditLog(req.user!, 'ISSUE_COMPETITION_CERTS', 'competition', comp.id, `${issued} ta sertifikat berildi`);
  await saveDb();
  res.json({ issued });
});

adminRouter.delete('/competitions/:id', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const idx = db.competitions.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Musobaqa topilmadi.' });
    return;
  }
  const [removed] = db.competitions.splice(idx, 1);
  db.competitionRegistrations = db.competitionRegistrations.filter((r) => r.competitionId !== removed.id);
  recordAuditLog(req.user!, 'DELETE_COMPETITION', 'competition', removed.id, removed.titleUz);
  await saveDb();
  res.json({ deleted: true, id: removed.id });
});

adminRouter.get('/ai-usage', ...fullAdminGuard, (req, res) => {
  const db = getDb();
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';

  const filteredLogs = db.aiUsageLogs
    .filter((l) => statusFilter === 'all' || l.status === statusFilter)
    .slice(0, 120);

  const dailySeries = buildDailySeries(14).map((d) => ({
    day: d.day,
    requests: d.aiRequests,
    tokens: d.tokens,
    costUsd: d.costUsd,
  }));

  res.json({
    settings: db.platformSettings,
    logs: filteredLogs,
    dailySeries,
    totals: {
      requests: db.aiUsageLogs.length,
      tokens: db.aiUsageLogs.reduce((s, l) => s + l.inputTokensEst + l.outputTokensEst, 0),
      costUsd: Number(db.aiUsageLogs.reduce((s, l) => s + l.estimatedCostUsd, 0).toFixed(4)),
      errors: db.aiUsageLogs.filter((l) => l.status === 'error').length,
      rateLimited: db.aiUsageLogs.filter((l) => l.status === 'rate_limited').length,
      avgLatencyMs: db.aiUsageLogs.length
        ? Math.round(db.aiUsageLogs.reduce((s, l) => s + l.latencyMs, 0) / db.aiUsageLogs.length)
        : 0,
    },
  });
});

const settingsSchema = z.object({
  aiEnabled: z.boolean().optional(),
  primaryAiModel: z.enum(['gemini-helium', 'gemini-3.5-flash-lite']).optional(),
  freeDailyAiLimit: z.number().int().min(1).max(1000).optional(),
  premiumDailyAiLimit: z.number().int().min(10).max(5000).optional(),
  marketplaceCommissionPercent: z.number().int().min(0).max(50).optional(),
  aiSystemPromptOverride: z.string().max(1500).optional(),
  manualPaymentCard: z
    .object({
      enabled: z.boolean(),
      cardNumber: z.preprocess(
        (v) => (typeof v === 'string' ? v.replace(/\s+/g, '') : v),
        z.string().min(12, 'Karta raqami kamida 12 ta belgidan iborat bo‘lsin').max(20, 'Karta raqami juda uzun')
      ),
      cardExpiry: z.string().trim().max(10),
      cardHolder: z.string().trim().min(2, 'Karta egasi ismini kiriting').max(100),
      bankName: z.string().trim().max(40),
      instructionsUz: z.string().trim().max(600),
      instructionsEn: z.string().trim().max(600).optional(),
      instructionsRu: z.string().trim().max(600).optional(),
    })
    .optional(),
  subscriptionPlans: z
    .array(
      z.object({
        id: z.string(),
        priceMonthlyUzs: z.number().int().min(0).max(10_000_000),
        dailyAiLimit: z.number().int().min(1).max(10000),
      })
    )
    .optional(),
});

adminRouter.put('/settings', ...fullAdminGuard, async (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const msg = firstIssue
      ? `${firstIssue.path.join('.') || 'maydon'}: ${firstIssue.message}`
      : 'Sozlamalar noto‘g‘ri kiritilgan.';
    res.status(400).json({ error: msg });
    return;
  }
  const db = getDb();
  const s = db.platformSettings;
  if (parsed.data.aiEnabled !== undefined) s.aiEnabled = parsed.data.aiEnabled;
  if (parsed.data.primaryAiModel) s.primaryAiModel = parsed.data.primaryAiModel;
  if (parsed.data.freeDailyAiLimit !== undefined) s.freeDailyAiLimit = parsed.data.freeDailyAiLimit;
  if (parsed.data.premiumDailyAiLimit !== undefined) s.premiumDailyAiLimit = parsed.data.premiumDailyAiLimit;
  if (parsed.data.marketplaceCommissionPercent !== undefined) {
    s.marketplaceCommissionPercent = parsed.data.marketplaceCommissionPercent;
  }
  if (parsed.data.aiSystemPromptOverride !== undefined) {
    s.aiSystemPromptOverride = parsed.data.aiSystemPromptOverride;
  }
  if (parsed.data.manualPaymentCard) {
    s.manualPaymentCard = {
      ...s.manualPaymentCard,
      ...parsed.data.manualPaymentCard,
      cardNumber: parsed.data.manualPaymentCard.cardNumber.replace(/\s+/g, ''),
      instructionsEn: parsed.data.manualPaymentCard.instructionsEn || s.manualPaymentCard.instructionsEn,
      instructionsRu: parsed.data.manualPaymentCard.instructionsRu || s.manualPaymentCard.instructionsRu,
    };
  }
  if (parsed.data.subscriptionPlans) {
    for (const upd of parsed.data.subscriptionPlans) {
      const plan = s.subscriptionPlans.find((p) => p.id === upd.id);
      if (plan) {
        plan.priceMonthlyUzs = upd.priceMonthlyUzs;
        plan.dailyAiLimit = upd.dailyAiLimit;
      }
    }
  }
  s.updatedAt = new Date().toISOString();
  recordAuditLog(req.user!, 'UPDATE_SETTINGS', 'settings', 'default', 'Updated AI, pricing & platform configuration');
  await saveDb();
  res.json({ settings: s });
});

adminRouter.post('/orders/:id/verify', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Buyurtma topilmadi.' });
    return;
  }
  const nextStatus =
    req.body?.status === 'refunded'
      ? 'refunded'
      : req.body?.status === 'cancelled'
      ? 'cancelled'
      : 'verified';

  if (order.status === 'cancelled' && nextStatus !== 'cancelled') {
    res.status(400).json({ error: 'Rad etilgan buyurtmani qayta tasdiqlab bo‘lmaydi.' });
    return;
  }
  if (order.status === 'refunded') {
    res.status(400).json({ error: 'Ushbu buyurtma allaqachon qaytarilgan.' });
    return;
  }
  if (nextStatus === 'refunded' && order.status !== 'verified') {
    res.status(400).json({ error: 'Faqat tasdiqlangan buyurtmani qaytarish mumkin.' });
    return;
  }

  order.status = nextStatus;
  order.updatedAt = new Date().toISOString();

  if (nextStatus === 'verified') {
    if (order.itemType === 'subscription') {
      const profile = getOrCreateProfile(order.userId);
      const plan = db.platformSettings.subscriptionPlans.find(
        (p) => p.id === order.itemId || p.code === order.itemId
      );
      profile.isPremium = true;
      profile.premiumPlanCode = plan?.code === 'pro' ? 'pro' : 'plus';
      profile.premiumDailyAiLimit = plan?.dailyAiLimit || db.platformSettings.premiumDailyAiLimit || 150;
      profile.premiumUntil = new Date(Date.now() + 30 * 86400000).toISOString();
    } else if (order.itemType === 'course') {
      const already = db.enrollments.some((e) => e.userId === order.userId && e.courseId === order.itemId);
      if (!already) {
        db.enrollments.push({
          id: createId('enr'),
          userId: order.userId,
          courseId: order.itemId,
          progressPercent: 0,
          completedLessonIds: [],
          bookmarked: false,
          enrolledAt: new Date().toISOString(),
          completedAt: null,
        });
        const course = db.courses.find((c) => c.id === order.itemId);
        if (course) {
          course.enrolledCount = (course.enrolledCount || 0) + 1;
        }
      }
    }
    pushNotification(order.userId, `To‘lov tasdiqlandi: ${order.orderNumber}`, `${order.itemTitle} faollashtirildi.`, 'subscription');
  } else if (nextStatus === 'cancelled') {
    pushNotification(
      order.userId,
      `To‘lov rad etildi: ${order.orderNumber}`,
      `${order.itemTitle} bo‘yicha o‘tkazma tasdiqlanmadi. Ma’lumotlarni tekshirib qayta yuboring.`,
      'subscription',
      'marketplace'
    );
  } else if (nextStatus === 'refunded') {
    if (order.itemType === 'subscription') {
      const owner = db.users.find((u) => u.id === order.userId);
      const isAdminOwner = owner && (owner.role === 'ADMIN' || owner.role === 'SUPER_ADMIN');
      const hasOtherActiveSub = db.orders.some(
        (o) =>
          o.id !== order.id &&
          o.userId === order.userId &&
          o.itemType === 'subscription' &&
          o.status === 'verified' &&
          Date.now() - new Date(o.updatedAt).getTime() <= 30 * 86400000
      );
      if (!isAdminOwner && !hasOtherActiveSub) {
        const profile = getOrCreateProfile(order.userId);
        profile.isPremium = false;
        profile.premiumPlanCode = 'free';
        profile.premiumUntil = null;
      }
    }
    pushNotification(
      order.userId,
      `To‘lov qaytarildi: ${order.orderNumber}`,
      `${order.itemTitle} buyurtmasi bo‘yicha to‘lov qaytarilgan deb belgilandi.`,
      'subscription',
      'marketplace'
    );
  }

  recordAuditLog(req.user!, `ORDER_${nextStatus.toUpperCase()}`, 'order', order.id, `${order.orderNumber} ${order.amountUzs} UZS`);
  await saveDb();
  res.json({ order });
});

adminRouter.post('/announcements', ...adminGuard, async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  if (!title || !body) {
    res.status(400).json({ error: 'Sarlavha va xabar matni kiritilishi shart.' });
    return;
  }
  const allowedCategories = ['announcement', 'platform', 'olympiad', 'tip', 'release'] as const;
  const rawCategory = String(req.body?.category || 'announcement');
  const category = (allowedCategories as readonly string[]).includes(rawCategory)
    ? (rawCategory as (typeof allowedCategories)[number])
    : 'announcement';
  const allowedViews = [
    'courses',
    'library',
    'videos',
    'quizzes',
    'ai-tutor',
    'code-ai',
    'competitions',
    'marketplace',
    'mentors',
    'leaderboard',
    'teacher-panel',
    'mentor-panel',
    'moderator-panel',
  ];
  const rawCtaView = typeof req.body?.ctaView === 'string' && allowedViews.includes(req.body.ctaView)
    ? req.body.ctaView
    : undefined;
  const ann = {
    id: createId('ann'),
    title,
    body,
    audience: (['all', 'students', 'teachers', 'mentors'].includes(req.body?.audience) ? req.body.audience : 'all') as 'all' | 'students' | 'teachers' | 'mentors',
    category,
    isPinned: Boolean(req.body?.isPinned),
    ...(rawCtaView ? { ctaView: rawCtaView, ctaLabel: String(req.body?.ctaLabel || 'Batafsil').slice(0, 60) } : {}),
    likes: [],
    views: 0,
    createdBy: req.user!.fullName,
    createdAt: new Date().toISOString(),
  };
  getDb().announcements.unshift(ann);
  recordAuditLog(req.user!, 'CREATE_ANNOUNCEMENT', 'announcement', ann.id, title);
  await saveDb();
  res.status(201).json({ announcement: ann });
});

adminRouter.delete('/announcements/:id', ...adminGuard, async (req, res) => {
  const db = getDb();
  const idx = db.announcements.findIndex((a) => a.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'E’lon topilmadi.' });
    return;
  }
  const [removed] = db.announcements.splice(idx, 1);
  recordAuditLog(req.user!, 'DELETE_ANNOUNCEMENT', 'announcement', removed.id, removed.title);
  await saveDb();
  res.json({ deleted: true, id: removed.id });
});

adminRouter.post('/reports/:id/resolve', ...adminGuard, async (req, res) => {
  const report = getDb().reportedContent.find((r) => r.id === req.params.id);
  if (!report) {
    res.status(404).json({ error: 'Shikoyat topilmadi.' });
    return;
  }
  report.status = req.body?.status === 'dismissed' ? 'dismissed' : 'resolved';
  recordAuditLog(req.user!, 'MODERATE_REPORT', 'report', report.id, `Status -> ${report.status}`);
  await saveDb();
  res.json({ report });
});

adminRouter.get('/audit-logs', ...fullAdminGuard, (_req, res) => {
  res.json({ logs: getDb().auditLogs.slice(0, 200) });
});

adminRouter.get('/export-zip', ...fullAdminGuard, async (req, res) => {
  const rootDir = process.cwd();
  const skipDirs = new Set(['node_modules', 'dist', '.git', 'data', '.cache', '.aistudio', 'tmp']);
  const skipFiles = new Set(['.env', '.DS_Store', '.jwt_secret', 'Thumbs.db']);
  const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB per file cap

  try {
    const zip = new JSZip();
    const skippedLarge: string[] = [];
    let fileCount = 0;

    const walk = (dir: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const name = entry.name;
        const fullPath = path.join(dir, name);
        if (entry.isDirectory()) {
          if (skipDirs.has(name) || name.startsWith('.git')) continue;
          walk(fullPath);
          continue;
        }
        if (!entry.isFile()) continue;
        if (
          skipFiles.has(name) ||
          (name.startsWith('.env.') && name !== '.env.example') ||
          name.endsWith('.zip') ||
          name.endsWith('.log')
        ) {
          continue;
        }
        try {
          const stat = fs.statSync(fullPath);
          const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
          if (stat.size > MAX_FILE_BYTES) {
            skippedLarge.push(`${relPath} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
            continue;
          }
          const data = fs.readFileSync(fullPath);
          zip.file(`educore-ai/${relPath}`, data);
          fileCount += 1;
        } catch {
          // Skip unreadable files gracefully
        }
      }
    };

    walk(rootDir);

    const readmeLines = [
      'EduCore-AI — Toza manba kodi arxivi (Source Code Export)',
      `Eksport vaqti: ${new Date().toISOString()}`,
      `Jami fayllar: ${fileCount}`,
      '',
      'Xavfsizlik sababli quyidagilar arxivga kiritilmadi:',
      '- node_modules/, dist/, .git/, data/, .cache/, .aistudio/',
      '- .env, .env.* (.env.example bundan mustasno), .jwt_secret, *.zip',
      ...(skippedLarge.length > 0
        ? ['', 'Hajmi 5 MB dan katta bo‘lgani uchun o‘tkazib yuborilgan fayllar:', ...skippedLarge.map((f) => `- ${f}`)]
        : []),
      '',
      'Ishga tushirish:',
      '1. npm install',
      '2. .env.example dan .env yaratib, GEMINI_API_KEY kiriting',
      '3. npm run dev',
      '',
    ];
    zip.file('educore-ai/README_EXPORT.txt', readmeLines.join('\n'));

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    recordAuditLog(
      req.user!,
      'EXPORT_SOURCE_ZIP',
      'system',
      'source',
      `Exported clean EduCore-AI source ZIP via JSZip (${fileCount} files, ${buffer.length} bytes)`
    );
    void saveDb();

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', 'attachment; filename="educore-ai-source.zip"');
    res.setHeader('Content-Length', String(buffer.length));
    res.end(buffer);
  } catch (err) {
    console.error('JSZip export failed:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'ZIP arxiv yaratishda xatolik yuz berdi.' });
    }
  }
});


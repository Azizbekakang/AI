import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, getOrCreateProfile, pushNotification, recordAuditLog, saveDb } from '../db/store.ts';
import { requireAuth, requireRoles, sanitizeUser } from '../middleware/auth.ts';
import { createId } from '../utils/crypto.ts';

export const adminRouter = Router();

const adminGuard = [requireAuth, requireRoles('MODERATOR', 'ADMIN', 'SUPER_ADMIN')];
const fullAdminGuard = [requireAuth, requireRoles('ADMIN', 'SUPER_ADMIN')];

adminRouter.get('/dashboard', ...adminGuard, (_req, res) => {
  const db = getDb();
  const totalRevenue = db.orders
    .filter((o) => o.status === 'verified')
    .reduce((s, o) => s + o.amountUzs, 0);
  const aiRequestsTotal = db.aiUsageLogs.length;
  const aiErrors = db.aiUsageLogs.filter((l) => l.status === 'error').length;
  const aiCostTotal = Number(
    db.aiUsageLogs.reduce((s, l) => s + l.estimatedCostUsd, 0).toFixed(4)
  );
  const avgLatency = aiRequestsTotal
    ? Math.round(db.aiUsageLogs.reduce((s, l) => s + l.latencyMs, 0) / aiRequestsTotal)
    : 0;
  const premiumCount = db.profiles.filter((p) => p.isPremium).length;

  res.json({
    metrics: {
      totalUsers: db.users.length,
      activeUsers: db.users.filter((u) => !u.isSuspended).length,
      totalCourses: db.courses.length,
      totalLessons: db.lessons.length,
      totalQuizzes: db.quizzes.length,
      totalBooks: db.books.length,
      totalCompetitions: db.competitions.length,
      premiumSubscribers: premiumCount,
      verifiedRevenueUzs: totalRevenue,
      pendingOrdersCount: db.orders.filter((o) => o.status === 'pending_verification').length,
      openReportsCount: db.reportedContent.filter((r) => r.status === 'open').length,
      aiRequestsTotal,
      aiErrors,
      aiCostUsd: aiCostTotal,
      aiAvgLatencyMs: avgLatency,
    },
    recentLogs: db.auditLogs.slice(0, 20),
    recentOrders: db.orders.slice(0, 50),
    reports: db.reportedContent.slice(0, 20),
    announcements: db.announcements.slice(0, 10),
    manualPaymentCard: db.platformSettings.manualPaymentCard,
  });
});

adminRouter.get('/users', ...adminGuard, (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const list = db.users
    .filter((u) =>
      !q || `${u.fullName} ${u.email} ${u.username} ${u.uniqueCode} ${u.role}`.toLowerCase().includes(q)
    )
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
    res.status(400).json({ error: 'Invalid user update' });
    return;
  }
  const db = getDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  if (parsed.data.role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Only Super Admin can assign Super Admin role' });
    return;
  }
  if (parsed.data.role) {
    target.role = parsed.data.role;
    if (parsed.data.role === 'ADMIN' || parsed.data.role === 'SUPER_ADMIN') {
      const profile = getOrCreateProfile(target.id);
      profile.isPremium = true;
      profile.premiumPlanCode = 'pro';
      profile.premiumUntil = null;
      profile.premiumDailyAiLimit = Math.max(1000, db.platformSettings.premiumDailyAiLimit || 300);
    }
  }
  if (parsed.data.isSuspended !== undefined) target.isSuspended = parsed.data.isSuspended;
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

  recordAuditLog(
    req.user!,
    'UPDATE_USER',
    'user',
    target.id,
    JSON.stringify(parsed.data)
  );
  await saveDb();
  res.json({ user: sanitizeUser(target), profile: getOrCreateProfile(target.id) });
});

adminRouter.get('/ai-usage', ...fullAdminGuard, (_req, res) => {
  const db = getDb();
  const logs = db.aiUsageLogs.slice(0, 100);
  const byDay = new Map<string, { day: string; requests: number; tokens: number; costUsd: number }>();
  for (const log of db.aiUsageLogs) {
    const day = log.createdAt.slice(0, 10);
    const cur = byDay.get(day) || { day: day.slice(5), requests: 0, tokens: 0, costUsd: 0 };
    cur.requests += 1;
    cur.tokens += log.inputTokensEst + log.outputTokensEst;
    cur.costUsd = Number((cur.costUsd + log.estimatedCostUsd).toFixed(5));
    byDay.set(day, cur);
  }
  res.json({
    settings: db.platformSettings,
    logs,
    dailySeries: Array.from(byDay.values()).slice(-14),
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
      cardNumber: z.string().trim().min(12).max(24),
      cardExpiry: z.string().trim().max(10),
      cardHolder: z.string().trim().min(2).max(100),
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
    res.status(400).json({ error: 'Invalid settings payload' });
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
  recordAuditLog(req.user!, 'UPDATE_SETTINGS', 'settings', 'default', 'Updated AI & platform configuration');
  await saveDb();
  res.json({ settings: s });
});

adminRouter.post('/orders/:id/verify', ...fullAdminGuard, async (req, res) => {
  const db = getDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const nextStatus =
    req.body?.status === 'refunded'
      ? 'refunded'
      : req.body?.status === 'cancelled'
      ? 'cancelled'
      : 'verified';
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
      }
    }
    pushNotification(order.userId, `To'lov tasdiqlandi: ${order.orderNumber}`, `${order.itemTitle} faollashtirildi.`, 'subscription');
  } else if (nextStatus === 'cancelled') {
    pushNotification(order.userId, `To'lov rad etildi: ${order.orderNumber}`, `${order.itemTitle} bo'yicha o'tkazma tasdiqlanmadi. Ma'lumotlarni tekshirib qayta yuboring.`, 'subscription', 'marketplace');
  }
  recordAuditLog(req.user!, `ORDER_${nextStatus.toUpperCase()}`, 'order', order.id, `${order.orderNumber} ${order.amountUzs} UZS`);
  await saveDb();
  res.json({ order });
});

adminRouter.post('/announcements', ...adminGuard, async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const body = String(req.body?.body || '').trim().slice(0, 800);
  if (!title || !body) {
    res.status(400).json({ error: 'Title and message required' });
    return;
  }
  const ann = {
    id: createId('ann'),
    title,
    body,
    audience: (['all', 'students', 'teachers', 'mentors'].includes(req.body?.audience) ? req.body.audience : 'all') as 'all' | 'students' | 'teachers' | 'mentors',
    createdBy: req.user!.fullName,
    createdAt: new Date().toISOString(),
  };
  getDb().announcements.unshift(ann);
  recordAuditLog(req.user!, 'CREATE_ANNOUNCEMENT', 'announcement', ann.id, title);
  await saveDb();
  res.status(201).json({ announcement: ann });
});

adminRouter.post('/reports/:id/resolve', ...adminGuard, async (req, res) => {
  const report = getDb().reportedContent.find((r) => r.id === req.params.id);
  if (!report) {
    res.status(404).json({ error: 'Report not found' });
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

adminRouter.get('/export-zip', ...fullAdminGuard, (req, res) => {
  const rootDir = process.cwd();
  const outZip = path.join(os.tmpdir(), `educore-ai-source-${Date.now()}.zip`);
  const pyScript = `
import os, sys, zipfile
root, out_path = sys.argv[1], sys.argv[2]
skip_dirs = {'node_modules', 'dist', '.git', 'data', '.cache'}
skip_files = {'.env', '.DS_Store'}
with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as zf:
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in skip_dirs]
        for fname in filenames:
            if fname in skip_files or fname.startswith('.env.') and fname != '.env.example' or fname.endswith('.zip'):
                continue
            full = os.path.join(dirpath, fname)
            arc = os.path.relpath(full, root)
            zf.write(full, os.path.join('educore-ai', arc))
`;

  execFile('python3', ['-c', pyScript, rootDir, outZip], { timeout: 25_000 }, (err) => {
    if (err || !fs.existsSync(outZip)) {
      res.status(500).json({ error: 'ZIP arxiv yaratishda xatolik yuz berdi' });
      return;
    }
    recordAuditLog(req.user!, 'EXPORT_SOURCE_ZIP', 'system', 'source', 'Exported clean EduCore-AI source ZIP');
    void saveDb();
    res.download(outZip, 'educore-ai-source.zip', () => {
      fs.unlink(outZip, () => {});
    });
  });
});

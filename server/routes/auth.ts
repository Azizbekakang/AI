import { Router } from 'express';
import { z } from 'zod';
import { getDb, getOrCreateProfile, pushNotification, recordAuditLog, saveDb } from '../db/store.ts';
import {
  clearRefreshCookie,
  parseCookies,
  REFRESH_COOKIE_NAME,
  requireAuth,
  sanitizeUser,
  setRefreshCookie,
  verifyCsrfForCookie,
  createRateLimiter,
} from '../middleware/auth.ts';
import type { User, UserRole } from '../types.ts';
import {
  createId,
  createUniqueUserCode,
  generateOpaqueToken,
  hashPassword,
  REFRESH_TOKEN_TTL_MS,
  sha256,
  signAccessToken,
  verifyPassword,
} from '../utils/crypto.ts';

export const authRouter = Router();

const authLimiter = createRateLimiter(60_000, 30, 'auth');

const registerSchema = z.object({
  email: z.string().email().max(120),
  fullName: z.string().min(2).max(80),
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(8).max(128),
  role: z.enum(['STUDENT', 'MENTOR', 'TEACHER', 'COURSE_CREATOR']).default('STUDENT'),
  grade: z.string().max(32).optional(),
  school: z.string().max(100).optional(),
  language: z.enum(['uz', 'en', 'ru']).optional(),
});

const loginSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(1).max(128),
});

const bootstrapSchema = z.object({
  email: z.string().email().max(120),
  fullName: z.string().min(2).max(80),
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(8).max(128),
  passcode: z.string().optional(),
});

const profileUpdateSchema = z.object({
  fullName: z.string().min(2).max(80).optional(),
  grade: z.string().max(32).optional(),
  school: z.string().max(100).optional(),
  bio: z.string().max(500).optional(),
  interests: z.array(z.string().max(40)).max(12).optional(),
  language: z.enum(['uz', 'en', 'ru']).optional(),
  dailyGoalMinutes: z.number().int().min(10).max(480).optional(),
  showInLeaderboard: z.boolean().optional(),
});

function issueSessionTokens(user: User, userAgent?: string) {
  const db = getDb();
  const accessToken = signAccessToken(user);
  const rawRefresh = generateOpaqueToken();
  const tokenHash = sha256(rawRefresh);
  db.refreshTokens.push({
    id: createId('rt'),
    userId: user.id,
    tokenHash,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString(),
    revokedAt: null,
    replacedByHash: null,
    createdAt: new Date().toISOString(),
    userAgent: userAgent?.slice(0, 120),
  });
  return { accessToken, rawRefresh };
}

authRouter.get('/bootstrap-status', (_req, res) => {
  const db = getDb();
  const hasSuperAdmin = db.users.some((u) => u.role === 'SUPER_ADMIN' || u.role === 'ADMIN');
  const passcodeConfigured = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim());
  res.json({
    needsAdminSetup: !hasSuperAdmin,
    requiresPasscode: passcodeConfigured,
  });
});

authRouter.post('/bootstrap-admin', authLimiter, async (req, res) => {
  const parsed = bootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input fields', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const db = getDb();
  const hasSuperAdmin = db.users.some((u) => u.role === 'SUPER_ADMIN' || u.role === 'ADMIN');
  if (hasSuperAdmin) {
    res.status(409).json({ error: 'Administrator account is already configured.' });
    return;
  }
  const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
  if (envPasscode && parsed.data.passcode !== envPasscode) {
    res.status(403).json({ error: 'Invalid administrator setup passcode.' });
    return;
  }

  const email = parsed.data.email.toLowerCase().trim();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'Email already registered.' });
    return;
  }

  const now = new Date().toISOString();
  const user: User = {
    id: createId('usr'),
    uniqueCode: createUniqueUserCode('ADM'),
    email,
    username: parsed.data.username.trim(),
    fullName: parsed.data.fullName.trim(),
    passwordHash: hashPassword(parsed.data.password),
    role: 'SUPER_ADMIN',
    isSuspended: false,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  };
  db.users.push(user);
  const profile = getOrCreateProfile(user.id);
  profile.isPremium = true;
  profile.premiumPlanCode = 'pro';
  profile.premiumUntil = null;
  profile.premiumDailyAiLimit = 1000;
  profile.grade = 'Administrator';

  recordAuditLog(user, 'BOOTSTRAP_SUPER_ADMIN', 'user', user.id, 'Initial Super Administrator claimed platform.');
  pushNotification(user.id, 'EduCore-AI ga xush kelibsiz', 'Super Administrator hisobingiz muvaffaqiyatli faollashtirildi.', 'system', 'admin');

  const { accessToken, rawRefresh } = issueSessionTokens(user, req.headers['user-agent']);
  await saveDb();
  setRefreshCookie(res, rawRefresh);
  res.status(201).json({ accessToken, user: sanitizeUser(user), profile });
});

authRouter.post('/register', authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check all registration fields.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase().trim();
  const username = parsed.data.username.trim().toLowerCase();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'Bu email allaqachon ro‘yxatdan o‘tgan.' });
    return;
  }
  if (db.users.some((u) => u.username.toLowerCase() === username)) {
    res.status(409).json({ error: 'Bu username band.' });
    return;
  }

  const now = new Date().toISOString();
  const role: UserRole = parsed.data.role;
  const user: User = {
    id: createId('usr'),
    uniqueCode: createUniqueUserCode(role === 'MENTOR' ? 'MNT' : role === 'TEACHER' ? 'TCH' : 'EDU'),
    email,
    username: parsed.data.username.trim(),
    fullName: parsed.data.fullName.trim(),
    passwordHash: hashPassword(parsed.data.password),
    role,
    isSuspended: false,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  };
  db.users.push(user);

  const profile = getOrCreateProfile(user.id);
  profile.grade = parsed.data.grade || (role === 'STUDENT' ? '9-sinf' : 'Pedagog');
  profile.school = parsed.data.school || '';
  profile.language = parsed.data.language || 'uz';

  if (role === 'MENTOR') {
    db.mentorProfiles.push({
      id: createId('mentor'),
      userId: user.id,
      mentorCode: user.uniqueCode,
      fullName: user.fullName,
      title: 'EduCore Mentor',
      subjects: ['Matematika', 'Dasturlash'],
      bio: 'EduCore-AI platformasidagi yangi mentor.',
      languages: [profile.language],
      availability: 'available',
      experienceYears: 2,
      rating: 5.0,
      sessionsCompleted: 0,
    });
  }

  pushNotification(
    user.id,
    'EduCore-AI ga xush kelibsiz!',
    'Birinchi darsingizni boshlang yoki EduCore AI Ustozga savol bering.',
    'system',
    'ai-tutor'
  );

  const { accessToken, rawRefresh } = issueSessionTokens(user, req.headers['user-agent']);
  await saveDb();
  setRefreshCookie(res, rawRefresh);
  res.status(201).json({ accessToken, user: sanitizeUser(user), profile });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email va parolni kiriting.' });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase().trim();
  const user = db.users.find((u) => u.email === email);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Email yoki parol noto‘g‘ri.' });
    return;
  }
  if (user.isSuspended) {
    res.status(403).json({ error: 'Hisobingiz vaqtincha bloklangan.' });
    return;
  }
  const profile = getOrCreateProfile(user.id);
  const { accessToken, rawRefresh } = issueSessionTokens(user, req.headers['user-agent']);
  await saveDb();
  setRefreshCookie(res, rawRefresh);
  res.json({ accessToken, user: sanitizeUser(user), profile });
});

authRouter.post('/refresh', verifyCsrfForCookie, async (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[REFRESH_COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({ error: 'No session' });
    return;
  }
  const db = getDb();
  const hash = sha256(rawToken);
  const record = db.refreshTokens.find((rt) => rt.tokenHash === hash);
  if (!record || record.revokedAt || new Date(record.expiresAt).getTime() < Date.now()) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Refresh token expired or revoked' });
    return;
  }

  const user = db.users.find((u) => u.id === record.userId);
  if (!user || user.isSuspended) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Account unavailable' });
    return;
  }

  // Rotate refresh token
  const { accessToken, rawRefresh } = issueSessionTokens(user, req.headers['user-agent']);
  record.revokedAt = new Date().toISOString();
  record.replacedByHash = sha256(rawRefresh);
  await saveDb();

  setRefreshCookie(res, rawRefresh);
  const profile = getOrCreateProfile(user.id);
  res.json({ accessToken, user: sanitizeUser(user), profile });
});

authRouter.post('/logout', verifyCsrfForCookie, async (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[REFRESH_COOKIE_NAME];
  if (rawToken) {
    const hash = sha256(rawToken);
    const record = getDb().refreshTokens.find((rt) => rt.tokenHash === hash);
    if (record) record.revokedAt = new Date().toISOString();
    await saveDb();
  }
  clearRefreshCookie(res);
  res.json({ ok: true });
});

authRouter.post('/forgot-password', authLimiter, (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email) {
    res.status(400).json({ error: 'Email required' });
    return;
  }
  // Never reveal whether account exists (prevents user enumeration)
  res.json({
    ok: true,
    message:
      'Agar ushbu email tizimda mavjud bo‘lsa, parolni tiklash bo‘yicha yo‘riqnoma administrator orqali yuboriladi (SMTP ulangan muhitda avtomatik jo‘natiladi).',
  });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const user = req.user!;
  const profile = getOrCreateProfile(user.id);
  res.json({ user: sanitizeUser(user), profile });
});

authRouter.put('/profile', requireAuth, async (req, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile values' });
    return;
  }
  const user = req.user!;
  const profile = getOrCreateProfile(user.id);
  if (parsed.data.fullName) {
    user.fullName = parsed.data.fullName.trim();
    user.updatedAt = new Date().toISOString();
  }
  if (parsed.data.grade !== undefined) profile.grade = parsed.data.grade;
  if (parsed.data.school !== undefined) profile.school = parsed.data.school;
  if (parsed.data.bio !== undefined) profile.bio = parsed.data.bio;
  if (parsed.data.interests !== undefined) profile.interests = parsed.data.interests;
  if (parsed.data.language !== undefined) profile.language = parsed.data.language;
  if (parsed.data.dailyGoalMinutes !== undefined) profile.dailyGoalMinutes = parsed.data.dailyGoalMinutes;
  if (parsed.data.showInLeaderboard !== undefined) profile.showInLeaderboard = parsed.data.showInLeaderboard;
  await saveDb();
  res.json({ user: sanitizeUser(user), profile });
});

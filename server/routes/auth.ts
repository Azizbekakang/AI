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
import { verifyFirebaseIdToken } from '../services/firebaseAuth.ts';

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

const loginSchema = z
  .object({
    email: z.string().min(1).max(120).optional(),
    login: z.string().min(1).max(120).optional(),
    password: z.string().min(1).max(128),
  })
  .refine((d) => Boolean((d.email || d.login || '').trim()), {
    message: 'Email yoki login kiriting.',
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
  res.status(410).json({
    needsAdminSetup: false,
    requiresPasscode: false,
    disabled: true,
    error: 'Admin setup olib tashlangan. Oddiy login oynasidan kiring.',
  });
});

authRouter.post('/bootstrap-admin', authLimiter, (_req, res) => {
  res.status(410).json({
    error: 'Admin setup olib tashlangan. Administrator sifatida oddiy login oynasidan email/login va parol bilan kiring.',
  });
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
  const desiredRole = parsed.data.role;
  const needsApproval = desiredRole !== 'STUDENT';
  const role: UserRole = needsApproval ? 'STUDENT' : 'STUDENT';
  const user: User = {
    id: createId('usr'),
    uniqueCode: createUniqueUserCode('EDU'),
    email,
    username: parsed.data.username.trim(),
    fullName: parsed.data.fullName.trim(),
    passwordHash: hashPassword(parsed.data.password),
    role,
    requestedRole: needsApproval ? desiredRole : null,
    roleApprovalStatus: needsApproval ? 'pending' : null,
    isSuspended: false,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  };
  db.users.push(user);

  const profile = getOrCreateProfile(user.id);
  profile.grade = parsed.data.grade || (needsApproval ? 'Pedagog (tasdiqlash kutilmoqda)' : '9-sinf');
  profile.school = parsed.data.school || '';
  profile.language = parsed.data.language || 'uz';

  if (needsApproval) {
    pushNotification(
      user.id,
      'Rol tasdiqlash kutilmoqda',
      `Siz ${desiredRole} sifatida so‘rov yubordingiz. Administrator tasdiqlaganidan so‘ng kurs, kitob yoki video joylash huquqi ochiladi. Hozircha talaba sifatida platformadan foydalanishingiz mumkin.`,
      'system',
      'profile'
    );
    for (const adm of db.users) {
      if (adm.role === 'ADMIN' || adm.role === 'SUPER_ADMIN') {
        pushNotification(
          adm.id,
          `Yangi ${desiredRole} so‘rovi`,
          `${user.fullName} (${user.email}) ${desiredRole} rolini so‘ramoqda. Admin panel > Foydalanuvchilar bo‘limidan tasdiqlang.`,
          'system',
          'admin'
        );
      }
    }
  } else {
    pushNotification(
      user.id,
      'EduCore-AI ga xush kelibsiz!',
      'Birinchi darsingizni boshlang yoki EduCore AI Ustozga savol bering.',
      'system',
      'ai-tutor'
    );
  }

  const { accessToken, rawRefresh } = issueSessionTokens(user, req.headers['user-agent']);
  await saveDb();
  setRefreshCookie(req, res, rawRefresh);
  res.status(201).json({ accessToken, user: sanitizeUser(user), profile });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email yoki login va parolni kiriting.' });
    return;
  }
  const db = getDb();
  const identifier = (parsed.data.login || parsed.data.email || '').toLowerCase().trim();
  if (!identifier) {
    res.status(400).json({ error: 'Email yoki login va parolni kiriting.' });
    return;
  }
  const user = db.users.find(
    (u) =>
      u.email.toLowerCase() === identifier ||
      u.username.toLowerCase() === identifier
  );
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Email/login yoki parol noto‘g‘ri.' });
    return;
  }
  if (user.isSuspended) {
    res.status(403).json({ error: 'Hisobingiz vaqtincha bloklangan.' });
    return;
  }
  const profile = getOrCreateProfile(user.id);
  const { accessToken, rawRefresh } = issueSessionTokens(user, req.headers['user-agent']);
  await saveDb();
  setRefreshCookie(req, res, rawRefresh);
  res.json({ accessToken, user: sanitizeUser(user), profile });
});

authRouter.post('/google', authLimiter, async (req, res) => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const bodyToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  const idToken = bearerToken || bodyToken;
  if (!idToken) {
    res.status(401).json({ error: 'Google ID token talab qilinadi.' });
    return;
  }

  let decoded;
  try {
    decoded = await verifyFirebaseIdToken(idToken);
  } catch {
    res.status(401).json({ error: 'Google sessiyasi tasdiqlanmadi. Qayta urinib ko‘ring.' });
    return;
  }

  if (!decoded.email || decoded.email_verified !== true) {
    res.status(403).json({ error: 'Google email tasdiqlangan bo‘lishi kerak.' });
    return;
  }

  const db = getDb();
  const email = decoded.email.toLowerCase().trim();
  let user = db.users.find((u) => u.email === email);
  if (user?.isSuspended) {
    res.status(403).json({ error: 'Hisobingiz vaqtincha bloklangan.' });
    return;
  }

  if (!user) {
    const now = new Date().toISOString();
    const baseName = (decoded.name || email.split('@')[0] || 'Foydalanuvchi').slice(0, 80);
    const cleanUsernameBase = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 22) || 'user';
    let username = cleanUsernameBase;
    let suffix = 1;
    while (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      username = `${cleanUsernameBase}${suffix++}`;
    }

    user = {
      id: createId('usr'),
      uniqueCode: createUniqueUserCode('EDU'),
      email,
      username,
      fullName: baseName,
      passwordHash: hashPassword(generateOpaqueToken()),
      role: 'STUDENT',
      requestedRole: null,
      roleApprovalStatus: null,
      isSuspended: false,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(user);
    const profile = getOrCreateProfile(user.id);
    if (decoded.picture) profile.avatarUrl = decoded.picture;
    pushNotification(
      user.id,
      'EduCore-AI ga xush kelibsiz!',
      'Google hisobingiz ulandi va ma’lumotlaringiz bulutli bazaga saqlanadi.',
      'system',
      'ai-tutor'
    );
  }

  const profile = getOrCreateProfile(user.id);
  const { accessToken, rawRefresh } = issueSessionTokens(user, req.headers['user-agent']);
  await saveDb();
  setRefreshCookie(req, res, rawRefresh);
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
  if (!record || new Date(record.expiresAt).getTime() < Date.now()) {
    clearRefreshCookie(req, res);
    res.status(401).json({ error: 'Refresh token expired or revoked' });
    return;
  }

  const user = db.users.find((u) => u.id === record.userId);
  if (!user || user.isSuspended) {
    clearRefreshCookie(req, res);
    res.status(401).json({ error: 'Account unavailable' });
    return;
  }

  // 2-minute grace period for simultaneous refresh requests with the just-rotated cookie
  if (record.revokedAt) {
    const revokedMs = Date.now() - new Date(record.revokedAt).getTime();
    if (record.replacedByHash && revokedMs >= 0 && revokedMs < 120_000) {
      const accessToken = signAccessToken(user);
      const profile = getOrCreateProfile(user.id);
      res.json({ accessToken, user: sanitizeUser(user), profile });
      return;
    }
    clearRefreshCookie(req, res);
    res.status(401).json({ error: 'Refresh token expired or revoked' });
    return;
  }

  // Rotate refresh token and prune very old records
  const nowMs = Date.now();
  db.refreshTokens = db.refreshTokens.filter((rt) => {
    const exp = new Date(rt.expiresAt).getTime();
    if (exp < nowMs) return false;
    if (rt.revokedAt && nowMs - new Date(rt.revokedAt).getTime() > 300_000) return false;
    return true;
  });

  const { accessToken, rawRefresh } = issueSessionTokens(user, req.headers['user-agent']);
  record.revokedAt = new Date().toISOString();
  record.replacedByHash = sha256(rawRefresh);
  await saveDb();

  setRefreshCookie(req, res, rawRefresh);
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
  clearRefreshCookie(req, res);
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

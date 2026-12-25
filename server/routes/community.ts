import { Router } from 'express';
import { z } from 'zod';
import { awardXP, getDb, getOrCreateProfile, pushNotification, saveDb } from '../db/store.ts';
import { optionalAuth, requireAuth } from '../middleware/auth.ts';
import { broadcastToRoom, getOnlineUserIds } from '../ws/chat.ts';
import { createId, todayDateKey, weekDateKey } from '../utils/crypto.ts';

export const communityRouter = Router();

// --- Mentors & Real-Time Chat ---
communityRouter.get('/mentors', optionalAuth, (_req, res) => {
  const db = getDb();
  const online = new Set(getOnlineUserIds());
  const mentors = db.mentorProfiles.map((m) => ({
    ...m,
    isOnline: online.has(m.userId),
  }));
  res.json({ mentors });
});

communityRouter.post('/mentors/requests', requireAuth, async (req, res) => {
  const db = getDb();
  const mentorUserId = String(req.body?.mentorUserId || '');
  const subject = String(req.body?.subject || 'Matematika').slice(0, 60);
  const message = String(req.body?.message || '').trim().slice(0, 800);
  if (!mentorUserId || !message) {
    res.status(400).json({ error: 'Mentor and message required' });
    return;
  }
  const mentor = db.mentorProfiles.find((m) => m.userId === mentorUserId || m.id === mentorUserId);
  if (!mentor) {
    res.status(404).json({ error: 'Mentor not found' });
    return;
  }

  const request = {
    id: createId('mr'),
    studentId: req.user!.id,
    studentName: req.user!.fullName,
    mentorUserId: mentor.userId,
    mentorName: mentor.fullName,
    subject,
    message,
    status: 'accepted' as const,
    createdAt: new Date().toISOString(),
  };
  db.mentorRequests.unshift(request);

  // Ensure direct chat room exists for real-time WebSocket messaging
  let chat = db.chats.find(
    (c) => c.participantIds.includes(req.user!.id) && c.participantIds.includes(mentor.userId)
  );
  if (!chat) {
    chat = {
      id: createId('chat'),
      participantIds: [req.user!.id, mentor.userId],
      subject,
      createdAt: request.createdAt,
      updatedAt: request.createdAt,
    };
    db.chats.unshift(chat);
  }
  const firstMsg = {
    id: createId('cm'),
    chatId: chat.id,
    senderId: req.user!.id,
    senderName: req.user!.fullName,
    text: message,
    readBy: [req.user!.id],
    createdAt: request.createdAt,
  };
  db.chatMessages.push(firstMsg);
  pushNotification(mentor.userId, `Yangi mentorlik so'rovi: ${req.user!.fullName}`, message.slice(0, 100), 'mentor', 'mentors');
  await saveDb();
  res.status(201).json({ request, chat, message: firstMsg });
});

communityRouter.get('/chats', requireAuth, (req, res) => {
  const db = getDb();
  const online = new Set(getOnlineUserIds());
  const chats = db.chats
    .filter((c) => c.participantIds.includes(req.user!.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((c) => {
      const messages = db.chatMessages.filter((m) => m.chatId === c.id);
      const otherId = c.participantIds.find((id) => id !== req.user!.id) || '';
      const otherUser = db.users.find((u) => u.id === otherId);
      const otherMentor = db.mentorProfiles.find((m) => m.userId === otherId);
      return {
        ...c,
        otherParticipant: {
          id: otherId,
          name: otherUser?.fullName || otherMentor?.fullName || 'Foydalanuvchi',
          role: otherUser?.role || 'MENTOR',
          code: otherUser?.uniqueCode || otherMentor?.mentorCode || '',
          isOnline: online.has(otherId),
        },
        lastMessage: messages[messages.length - 1] || null,
        unreadCount: messages.filter((m) => !m.readBy.includes(req.user!.id)).length,
      };
    });
  res.json({ chats, requests: db.mentorRequests.filter((r) => r.studentId === req.user!.id || r.mentorUserId === req.user!.id) });
});

communityRouter.get('/chats/:id/messages', requireAuth, (req, res) => {
  const db = getDb();
  const chat = db.chats.find(
    (c) => c.id === req.params.id && c.participantIds.includes(req.user!.id)
  );
  if (!chat) {
    res.status(404).json({ error: 'Chat not found' });
    return;
  }
  const messages = db.chatMessages.filter((m) => m.chatId === chat.id);
  res.json({ chat, messages });
});

communityRouter.post('/chats/:id/messages', requireAuth, async (req, res) => {
  const db = getDb();
  const chat = db.chats.find(
    (c) => c.id === req.params.id && c.participantIds.includes(req.user!.id)
  );
  if (!chat) {
    res.status(404).json({ error: 'Chat not found' });
    return;
  }
  const text = String(req.body?.text || '').trim().slice(0, 2000);
  if (!text) {
    res.status(400).json({ error: 'Message text required' });
    return;
  }
  const msg = {
    id: createId('cm'),
    chatId: chat.id,
    senderId: req.user!.id,
    senderName: req.user!.fullName,
    text,
    attachmentName: typeof req.body?.attachmentName === 'string' ? req.body.attachmentName.slice(0, 120) : undefined,
    attachmentMime: typeof req.body?.attachmentMime === 'string' ? req.body.attachmentMime.slice(0, 80) : undefined,
    readBy: [req.user!.id],
    createdAt: new Date().toISOString(),
  };
  db.chatMessages.push(msg);
  chat.updatedAt = msg.createdAt;
  await saveDb();
  broadcastToRoom(chat.id, { type: 'chat:message', message: msg });
  res.status(201).json({ message: msg });
});

// --- Competitions & Olympiads ---
type RuntimeCompStatus = 'upcoming' | 'live' | 'finished';

function getCompRuntimeStatus(comp: { status: string; startsAt: string; endsAt: string }, nowMs = Date.now()): RuntimeCompStatus {
  if (comp.status === 'finished') return 'finished';
  const startMs = new Date(comp.startsAt).getTime();
  const endMs = new Date(comp.endsAt).getTime();
  if (Number.isFinite(endMs) && nowMs >= endMs) return 'finished';
  if (comp.status === 'live') return 'live';
  if (Number.isFinite(startMs) && nowMs >= startMs && (!Number.isFinite(endMs) || nowMs < endMs)) {
    return 'live';
  }
  return 'upcoming';
}

function getUserLeaderboardRank(db: ReturnType<typeof getDb>, userId: string): number | null {
  const ranked = db.users
    .filter((u) => !u.isSuspended)
    .map((u) => {
      const p = db.profiles.find((pr) => pr.userId === u.id);
      return { userId: u.id, xp: p?.xp ?? 0 };
    })
    .sort((a, b) => b.xp - a.xp);
  const idx = ranked.findIndex((r) => r.userId === userId);
  return idx === -1 ? null : idx + 1;
}

function checkCompEligibility(
  db: ReturnType<typeof getDb>,
  comp: {
    visibility?: 'public' | 'private';
    allowedUserIds?: string[];
    minLeaderboardRank?: number | null;
  },
  user: Express.Request['user'] | undefined
) {
  const visibility = comp.visibility === 'private' ? 'private' : 'public';
  const allowedIds = Array.isArray(comp.allowedUserIds) ? comp.allowedUserIds : [];
  const minRank = typeof comp.minLeaderboardRank === 'number' && comp.minLeaderboardRank > 0 ? comp.minLeaderboardRank : null;

  let accessRuleText = 'Barcha foydalanuvchilar uchun ochiq';
  if (visibility === 'private') {
    if (minRank && allowedIds.length > 0) {
      accessRuleText = `Reytingda Top ${minRank} yoki maxsus taklif`;
    } else if (minRank) {
      accessRuleText = `Reytingda Top ${minRank} talab qilinadi`;
    } else if (allowedIds.length > 0) {
      accessRuleText = 'Faqat admin tanlagan ishtirokchilar';
    } else {
      accessRuleText = 'Maxfiy (admin tasdig‘i talab qilinadi)';
    }
  }

  const userRank = user ? getUserLeaderboardRank(db, user.id) : null;

  if (visibility === 'public') {
    return { eligible: true, reason: 'Ochiq olimpiada', userRank, accessRuleText };
  }
  if (!user) {
    return { eligible: false, reason: 'Kirish uchun tizimga kiring.', userRank: null, accessRuleText };
  }
  if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
    return { eligible: true, reason: 'Administrator ruxsati', userRank, accessRuleText };
  }
  if (allowedIds.includes(user.id)) {
    return { eligible: true, reason: 'Maxsus taklifnoma bilan ruxsat berilgan', userRank, accessRuleText };
  }
  if (minRank !== null && userRank !== null && userRank <= minRank) {
    return { eligible: true, reason: `Reytingingiz #${userRank} (Top ${minRank} talabiga mos)`, userRank, accessRuleText };
  }
  return {
    eligible: false,
    reason: minRank
      ? `Ushbu maxfiy olimpiada Top ${minRank} (hozirgi o‘rningiz: ${userRank ? `#${userRank}` : '—'}) yoki admin tanlagan ishtirokchilar uchun.`
      : 'Ushbu maxfiy olimpiadaga faqat admin taklif qilgan ishtirokchilar kira oladi.',
    userRank,
    accessRuleText,
  };
}

function formatCompetitionForViewer(
  db: ReturnType<typeof getDb>,
  comp: ReturnType<typeof getDb>['competitions'][number],
  user: Express.Request['user'] | undefined
) {
  const nowMs = Date.now();
  const runtimeStatus = getCompRuntimeStatus(comp, nowMs);
  const visibility = comp.visibility === 'private' ? 'private' : 'public';
  const eligibility = checkCompEligibility(db, comp, user);
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';

  const rawProblems = Array.isArray(comp.problems) ? comp.problems : [];
  const normalizedProblems = rawProblems.map((p, idx) => ({
    ...p,
    label: p.label || String.fromCharCode(65 + idx),
  }));

  const canViewProblems = isAdmin || (eligibility.eligible && runtimeStatus !== 'upcoming');

  const myReg = user
    ? db.competitionRegistrations.find((r) => r.competitionId === comp.id && r.userId === user.id) || null
    : null;

  const myCertificate =
    user && myReg?.certificateId
      ? db.certificates.find((c) => c.id === myReg.certificateId && c.userId === user.id) || null
      : user
      ? db.certificates.find((c) => c.kind === 'competition' && c.refId === comp.id && c.userId === user.id) || null
      : null;

  const leaderboard = db.competitionRegistrations
    .filter((r) => r.competitionId === comp.id && r.score !== null)
    .sort((a, b) => {
      const diff = (b.score ?? 0) - (a.score ?? 0);
      if (diff !== 0) return diff;
      return (a.submittedAt || a.registeredAt).localeCompare(b.submittedAt || b.registeredAt);
    })
    .slice(0, 20)
    .map((r, idx) => {
      const cert = r.certificateId
        ? db.certificates.find((c) => c.id === r.certificateId)
        : db.certificates.find((c) => c.kind === 'competition' && c.refId === comp.id && c.userId === r.userId);
      return {
        id: r.id,
        userId: r.userId,
        userName: r.userName,
        score: r.score,
        rank: r.rank ?? idx + 1,
        submittedAt: r.submittedAt,
        hasCertificate: Boolean(cert),
        rankLabel: cert?.rankLabel || null,
      };
    });

  return {
    id: comp.id,
    titleUz: comp.titleUz,
    titleEn: comp.titleEn,
    titleRu: comp.titleRu,
    categorySlug: comp.categorySlug,
    description: comp.description,
    rules: comp.rules,
    prizeText: comp.prizeText,
    difficulty: comp.difficulty,
    startsAt: comp.startsAt,
    endsAt: comp.endsAt,
    maxParticipants: comp.maxParticipants,
    registeredCount: comp.registeredCount,
    status: comp.status,
    runtimeStatus,
    serverNow: new Date(nowMs).toISOString(),
    visibility,
    minLeaderboardRank: comp.minLeaderboardRank ?? null,
    allowedCount: Array.isArray(comp.allowedUserIds) ? comp.allowedUserIds.length : 0,
    eligibility,
    problemsCount: normalizedProblems.length,
    problemLabels: normalizedProblems.map((p) => p.label),
    problemsLocked: !canViewProblems,
    problems: canViewProblems ? normalizedProblems : [],
    sampleProblem: canViewProblems ? comp.sampleProblem : '',
    myRegistration: myReg,
    myCertificate,
    leaderboard,
    createdAt: comp.createdAt,
  };
}

communityRouter.get('/competitions', optionalAuth, (req, res) => {
  const db = getDb();
  const list = db.competitions
    .map((comp) => formatCompetitionForViewer(db, comp, req.user))
    .sort((a, b) => {
      const order = { live: 0, upcoming: 1, finished: 2 };
      const diff = order[a.runtimeStatus] - order[b.runtimeStatus];
      if (diff !== 0) return diff;
      return b.createdAt.localeCompare(a.createdAt);
    });
  res.json({ competitions: list, serverNow: new Date().toISOString() });
});

communityRouter.get('/competitions/:id', optionalAuth, (req, res) => {
  const db = getDb();
  const comp = db.competitions.find((c) => c.id === req.params.id);
  if (!comp) {
    res.status(404).json({ error: 'Olimpiada topilmadi.' });
    return;
  }
  const formatted = formatCompetitionForViewer(db, comp, req.user);
  res.json({ competition: formatted, serverNow: formatted.serverNow });
});

communityRouter.post('/competitions/:id/register', requireAuth, async (req, res) => {
  const db = getDb();
  const comp = db.competitions.find((c) => c.id === req.params.id);
  if (!comp) {
    res.status(404).json({ error: 'Olimpiada topilmadi.' });
    return;
  }
  const eligibility = checkCompEligibility(db, comp, req.user);
  if (!eligibility.eligible) {
    res.status(403).json({ error: eligibility.reason });
    return;
  }
  const runtimeStatus = getCompRuntimeStatus(comp);
  if (runtimeStatus === 'finished') {
    res.status(400).json({ error: 'Ushbu olimpiada allaqachon yakunlangan.' });
    return;
  }
  let reg = db.competitionRegistrations.find(
    (r) => r.competitionId === comp.id && r.userId === req.user!.id
  );
  if (reg) {
    res.json({ registration: reg, competition: formatCompetitionForViewer(db, comp, req.user) });
    return;
  }
  if (comp.registeredCount >= comp.maxParticipants && req.user!.role !== 'ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
    res.status(409).json({ error: 'Ishtirokchilar soni to‘lgan.' });
    return;
  }
  reg = {
    id: createId('creg'),
    competitionId: comp.id,
    userId: req.user!.id,
    userName: req.user!.fullName,
    submissionText: '',
    problemSubmissions: {},
    score: null,
    rank: null,
    certificateId: null,
    submittedAt: null,
    registeredAt: new Date().toISOString(),
  };
  db.competitionRegistrations.push(reg);
  comp.registeredCount += 1;
  awardXP(req.user!.id, 30, `Olimpiadaga ro'yxatdan o'tdi: ${comp.titleUz}`, 'comp_reg', comp.id);
  pushNotification(
    req.user!.id,
    'Olimpiada tasdiqlandi',
    `${comp.titleUz} musobaqasiga muvaffaqiyatli yozildingiz. Boshlanish vaqti kelganda masalalar avtomatik ochiladi.`,
    'competition',
    'competitions'
  );
  await saveDb();
  res.status(201).json({ registration: reg, competition: formatCompetitionForViewer(db, comp, req.user) });
});

communityRouter.post('/competitions/:id/problems/:problemId/submit', requireAuth, async (req, res) => {
  const db = getDb();
  const comp = db.competitions.find((c) => c.id === req.params.id);
  if (!comp) {
    res.status(404).json({ error: 'Olimpiada topilmadi.' });
    return;
  }
  const eligibility = checkCompEligibility(db, comp, req.user);
  if (!eligibility.eligible) {
    res.status(403).json({ error: eligibility.reason });
    return;
  }
  const runtimeStatus = getCompRuntimeStatus(comp);
  if (runtimeStatus === 'upcoming') {
    res.status(400).json({ error: 'Olimpiada hali boshlanmagan. Boshlanish vaqtini kuting.' });
    return;
  }
  if (runtimeStatus === 'finished') {
    res.status(400).json({ error: 'Olimpiada yakunlangan. Yechim qabul qilinmaydi.' });
    return;
  }
  const problem = (comp.problems || []).find((p) => p.id === req.params.problemId);
  if (!problem) {
    res.status(404).json({ error: 'Masala topilmadi.' });
    return;
  }
  const answer = String(req.body?.answer || '').trim().slice(0, 8000);
  if (!answer) {
    res.status(400).json({ error: 'Yechimingizni kiriting.' });
    return;
  }

  let reg = db.competitionRegistrations.find(
    (r) => r.competitionId === comp.id && r.userId === req.user!.id
  );
  const nowIso = new Date().toISOString();
  if (!reg) {
    reg = {
      id: createId('creg'),
      competitionId: comp.id,
      userId: req.user!.id,
      userName: req.user!.fullName,
      submissionText: '',
      problemSubmissions: {},
      score: null,
      rank: null,
      certificateId: null,
      submittedAt: nowIso,
      registeredAt: nowIso,
    };
    db.competitionRegistrations.push(reg);
    comp.registeredCount += 1;
  }
  if (!reg.problemSubmissions) reg.problemSubmissions = {};
  const isFirstSubmissionForProblem = !reg.problemSubmissions[problem.id];
  reg.problemSubmissions[problem.id] = {
    answer,
    submittedAt: nowIso,
    score: reg.problemSubmissions[problem.id]?.score ?? null,
    feedback: reg.problemSubmissions[problem.id]?.feedback,
  };
  reg.submittedAt = nowIso;

  // Keep combined text synced for legacy exports/previews
  reg.submissionText = (comp.problems || [])
    .filter((p) => reg!.problemSubmissions?.[p.id])
    .map((p) => `[${p.label}] ${p.title}:\n${reg!.problemSubmissions![p.id].answer}`)
    .join('\n\n')
    .slice(0, 12000);

  if (isFirstSubmissionForProblem) {
    awardXP(
      req.user!.id,
      20,
      `Olimpiada masalasi (${problem.label}) yuborildi: ${comp.titleUz}`,
      'comp_problem_submit',
      `${comp.id}:${problem.id}`
    );
  }
  await saveDb();
  res.json({
    registration: reg,
    awardedXp: isFirstSubmissionForProblem ? 20 : 0,
    competition: formatCompetitionForViewer(db, comp, req.user),
  });
});

communityRouter.post('/competitions/:id/submit', requireAuth, async (req, res) => {
  const db = getDb();
  const comp = db.competitions.find((c) => c.id === req.params.id);
  if (!comp) {
    res.status(404).json({ error: 'Olimpiada topilmadi.' });
    return;
  }
  const eligibility = checkCompEligibility(db, comp, req.user);
  if (!eligibility.eligible) {
    res.status(403).json({ error: eligibility.reason });
    return;
  }
  const runtimeStatus = getCompRuntimeStatus(comp);
  if (runtimeStatus === 'upcoming') {
    res.status(400).json({ error: 'Olimpiada hali boshlanmagan.' });
    return;
  }
  if (runtimeStatus === 'finished') {
    res.status(400).json({ error: 'Olimpiada yakunlangan.' });
    return;
  }
  const submissionText = String(req.body?.submissionText || '').trim().slice(0, 8000);
  if (!submissionText) {
    res.status(400).json({ error: 'Yechimingizni kiriting' });
    return;
  }
  let reg = db.competitionRegistrations.find(
    (r) => r.competitionId === comp.id && r.userId === req.user!.id
  );
  const nowIso = new Date().toISOString();
  if (!reg) {
    reg = {
      id: createId('creg'),
      competitionId: comp.id,
      userId: req.user!.id,
      userName: req.user!.fullName,
      submissionText,
      problemSubmissions: {},
      score: null,
      rank: null,
      certificateId: null,
      submittedAt: nowIso,
      registeredAt: nowIso,
    };
    db.competitionRegistrations.push(reg);
    comp.registeredCount += 1;
  } else {
    reg.submissionText = submissionText;
    reg.submittedAt = nowIso;
  }
  awardXP(req.user!.id, 50, `Olimpiada yechimi topshirildi: ${comp.titleUz}`, 'comp_submit', comp.id);
  await saveDb();
  res.json({ registration: reg });
});

// --- Gamification & Leaderboard ---
communityRouter.get('/gamification', requireAuth, (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const profile = getOrCreateProfile(userId);
  const today = todayDateKey();
  const week = weekDateKey();

  const todayAi = db.aiMessages.filter((m) => m.userId === userId && m.role === 'user' && m.createdAt.slice(0, 10) === today).length;
  const todayQuizzes = db.quizAttempts.filter((a) => a.userId === userId && a.submittedAt.slice(0, 10) === today).length;
  const totalLessons = db.enrollments
    .filter((e) => e.userId === userId)
    .reduce((s, e) => s + e.completedLessonIds.length, 0);

  const challenges = db.challenges.map((ch) => {
    const periodKey = ch.kind === 'daily' ? today : week;
    const claimed = db.challengeClaims.some(
      (cl) => cl.userId === userId && cl.challengeId === ch.id && cl.periodKey === periodKey
    );
    let progress = 0;
    if (ch.targetAction === 'ai_chat') progress = todayAi;
    if (ch.targetAction === 'quiz') progress = todayQuizzes;
    if (ch.targetAction === 'lesson') progress = totalLessons;
    return { ...ch, progress, claimed, canClaim: !claimed && progress >= ch.targetCount, periodKey };
  });

  const achievements = db.achievements.map((ach) => ({
    ...ach,
    unlocked: db.userAchievements.some((ua) => ua.userId === userId && ua.achievementId === ach.id),
    unlockedAt: db.userAchievements.find((ua) => ua.userId === userId && ua.achievementId === ach.id)?.unlockedAt || null,
  }));

  const certificates = db.certificates.filter((c) => c.userId === userId);
  res.json({ profile, challenges, achievements, certificates, transactions: db.xpTransactions.filter((t) => t.userId === userId).slice(0, 20) });
});

communityRouter.post('/gamification/challenges/:id/claim', requireAuth, async (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const ch = db.challenges.find((c) => c.id === req.params.id);
  if (!ch) {
    res.status(404).json({ error: 'Challenge not found' });
    return;
  }
  const today = todayDateKey();
  const periodKey = ch.kind === 'daily' ? today : weekDateKey();
  const already = db.challengeClaims.some(
    (cl) => cl.userId === userId && cl.challengeId === ch.id && cl.periodKey === periodKey
  );
  if (already) {
    res.status(409).json({ error: 'Mukofot allaqachon olingan.' });
    return;
  }
  let progress = 0;
  if (ch.targetAction === 'ai_chat') {
    progress = db.aiMessages.filter((m) => m.userId === userId && m.role === 'user' && m.createdAt.slice(0, 10) === today).length;
  } else if (ch.targetAction === 'quiz') {
    progress = db.quizAttempts.filter((a) => a.userId === userId && a.submittedAt.slice(0, 10) === today).length;
  } else if (ch.targetAction === 'lesson') {
    progress = db.enrollments.filter((e) => e.userId === userId).reduce((s, e) => s + e.completedLessonIds.length, 0);
  }
  if (progress < ch.targetCount) {
    res.status(400).json({ error: 'Topshiriq hali bajarilmagan.' });
    return;
  }
  db.challengeClaims.push({
    id: createId('cclaim'),
    userId,
    challengeId: ch.id,
    periodKey,
    claimedAt: new Date().toISOString(),
  });
  const xpRes = awardXP(userId, ch.xpReward, `Topshiriq: ${ch.titleUz}`, 'challenge', `${ch.id}:${periodKey}`);
  await saveDb();
  res.json({ ok: true, xp: xpRes });
});

communityRouter.get('/leaderboard', optionalAuth, (req, res) => {
  const db = getDb();
  const scope = String(req.query.scope || 'global');
  const schoolFilter = typeof req.query.school === 'string' ? req.query.school.trim().toLowerCase() : '';
  const now = Date.now();
  const windowMs = scope === 'weekly' ? 7 * 86400000 : scope === 'monthly' ? 30 * 86400000 : Infinity;

  const entries = db.users
    .filter((u) => !u.isSuspended)
    .map((u) => {
      const p = getOrCreateProfile(u.id);
      if (!p.showInLeaderboard && u.id !== req.user?.id) return null;
      if (schoolFilter && !p.school.toLowerCase().includes(schoolFilter)) return null;
      const periodXp =
        windowMs === Infinity
          ? p.xp
          : db.xpTransactions
              .filter((tx) => tx.userId === u.id && now - new Date(tx.createdAt).getTime() <= windowMs)
              .reduce((s, tx) => s + tx.amount, 0);
      return {
        userId: u.id,
        fullName: u.fullName,
        username: u.username,
        uniqueCode: u.uniqueCode,
        school: p.school || '—',
        grade: p.grade,
        level: p.level,
        streakDays: p.streakDays,
        xp: periodXp,
        totalXp: p.xp,
        isCurrentUser: req.user?.id === u.id,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((a, b) => b.xp - a.xp)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  res.json({ leaderboard: entries.slice(0, 50) });
});

// --- Notifications ---
communityRouter.get('/notifications', requireAuth, (req, res) => {
  const items = getDb()
    .notifications.filter((n) => n.userId === req.user!.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 40);
  res.json({
    notifications: items,
    unreadCount: items.filter((n) => !n.isRead).length,
  });
});

communityRouter.post('/notifications/read-all', requireAuth, async (req, res) => {
  for (const n of getDb().notifications) {
    if (n.userId === req.user!.id) n.isRead = true;
  }
  await saveDb();
  res.json({ ok: true });
});

// --- Marketplace & Subscriptions ---
communityRouter.get('/marketplace', optionalAuth, (req, res) => {
  const db = getDb();
  const orders = req.user
    ? db.orders.filter((o) => o.userId === req.user!.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];
  const card = db.platformSettings.manualPaymentCard;
  let activePlanCode: 'free' | 'plus' | 'pro' = 'free';
  if (req.user) {
    const profile = getOrCreateProfile(req.user.id);
    if (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN') {
      activePlanCode = 'pro';
    } else if (profile.isPremium) {
      activePlanCode = profile.premiumPlanCode || 'plus';
    }
  }
  res.json({
    paidCourses: db.courses.filter((c) => c.isPublished && (c.priceUzs > 0 || c.isPremium)),
    plans: db.platformSettings.subscriptionPlans,
    commissionPercent: db.platformSettings.marketplaceCommissionPercent,
    manualPaymentEnabled: Boolean(card?.enabled),
    paymentCard: card?.enabled ? card : null,
    activePlanCode,
    orders,
  });
});

const orderSchema = z.object({
  itemType: z.enum(['course', 'subscription']),
  itemId: z.string().min(2),
  provider: z.enum(['card_transfer', 'click', 'payme', 'uzum']).default('card_transfer'),
  senderInfo: z.string().trim().max(120).optional(),
  transferRef: z.string().trim().max(120).optional(),
  receiptName: z.string().trim().max(120).optional(),
  receiptMime: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']).optional(),
  receiptDataUrl: z.string().max(6_000_000).optional(),
});

communityRouter.post('/marketplace/orders', requireAuth, async (req, res) => {
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Buyurtma ma’lumotlari noto‘g‘ri.' });
    return;
  }
  const db = getDb();
  if (parsed.data.provider === 'card_transfer' && !parsed.data.senderInfo?.trim()) {
    res.status(400).json({ error: 'Iltimos, yuboruvchi ismi yoki kartaning oxirgi 4 raqamini kiriting.' });
    return;
  }
  if (parsed.data.receiptDataUrl && !parsed.data.receiptDataUrl.startsWith('data:')) {
    res.status(400).json({ error: 'Chek fayli formati noto‘g‘ri.' });
    return;
  }
  if (parsed.data.receiptDataUrl && parsed.data.receiptMime) {
    if (!parsed.data.receiptDataUrl.startsWith(`data:${parsed.data.receiptMime};base64,`)) {
      res.status(400).json({ error: 'Chek MIME turi mos kelmadi.' });
      return;
    }
  }

  let itemTitle = '';
  let amountUzs = 0;

  if (parsed.data.itemType === 'course') {
    const course = db.courses.find((c) => c.id === parsed.data.itemId);
    if (!course) {
      res.status(404).json({ error: 'Course not found' });
      return;
    }
    itemTitle = course.titleUz;
    amountUzs = course.priceUzs;
  } else {
    if (req.user!.role === 'ADMIN' || req.user!.role === 'SUPER_ADMIN') {
      res.status(400).json({ error: 'Admin va Super Admin hisoblariga eng oliy EduCore Pro tarifi avtomatik biriktirilgan.' });
      return;
    }
    const plan = db.platformSettings.subscriptionPlans.find(
      (p) => p.id === parsed.data.itemId || p.code === parsed.data.itemId
    );
    if (!plan) {
      res.status(404).json({ error: 'Subscription plan not found' });
      return;
    }
    if (plan.priceMonthlyUzs <= 0) {
      res.status(400).json({ error: 'Bepul tarif uchun to‘lov talab qilinmaydi.' });
      return;
    }
    const dupPending = db.orders.find(
      (o) =>
        o.userId === req.user!.id &&
        o.itemType === 'subscription' &&
        o.itemId === plan.id &&
        o.status === 'pending_verification'
    );
    if (dupPending) {
      res.status(409).json({
        error: `Sizda "${plan.nameUz}" bo‘yicha tekshirilayotgan buyurtma (${dupPending.orderNumber}) allaqachon mavjud.`,
      });
      return;
    }
    itemTitle = plan.nameUz;
    amountUzs = plan.priceMonthlyUzs;
  }

  const commission = Math.round((amountUzs * db.platformSettings.marketplaceCommissionPercent) / 100);
  const now = new Date().toISOString();
  // Never invent successful payments: orders remain pending_verification until server/admin confirms transfer.
  const order = {
    id: createId('ord'),
    orderNumber: `ORD-${Date.now().toString().slice(-6)}`,
    userId: req.user!.id,
    userName: req.user!.fullName,
    itemType: parsed.data.itemType,
    itemId: parsed.data.itemId,
    itemTitle,
    amountUzs,
    platformCommissionUzs: commission,
    provider: parsed.data.provider,
    senderInfo: parsed.data.senderInfo || undefined,
    transferRef: parsed.data.transferRef || undefined,
    receiptName: parsed.data.receiptName || undefined,
    receiptMime: parsed.data.receiptMime || undefined,
    receiptDataUrl: parsed.data.receiptDataUrl || undefined,
    status: 'pending_verification' as const,
    createdAt: now,
    updatedAt: now,
  };
  db.orders.unshift(order);

  pushNotification(
    req.user!.id,
    `Buyurtma qabul qilindi: ${order.orderNumber}`,
    `${itemTitle} (${amountUzs.toLocaleString('uz-UZ')} UZS) — administrator to‘lovni tekshirgach faollashtiriladi.`,
    'subscription',
    'marketplace'
  );
  // Notify all admins & super admins about the incoming card transfer
  for (const u of db.users) {
    if (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN') {
      pushNotification(
        u.id,
        `Yangi karta to'lovi: ${order.orderNumber}`,
        `${req.user!.fullName} — ${itemTitle} (${amountUzs.toLocaleString('uz-UZ')} UZS). Tekshirish kutilmoqda.`,
        'subscription',
        'admin'
      );
    }
  }
  await saveDb();
  res.status(201).json({ order });
});

communityRouter.post('/reports', requireAuth, async (req, res) => {
  const targetType = ['course', 'review', 'message', 'quiz'].includes(req.body?.targetType)
    ? req.body.targetType
    : 'course';
  const targetId = String(req.body?.targetId || '').slice(0, 80);
  const reason = String(req.body?.reason || '').trim().slice(0, 500);
  if (!reason) {
    res.status(400).json({ error: 'Reason required' });
    return;
  }
  const report = {
    id: createId('rep'),
    reporterId: req.user!.id,
    reporterName: req.user!.fullName,
    targetType,
    targetId,
    reason,
    status: 'open' as const,
    createdAt: new Date().toISOString(),
  };
  getDb().reportedContent.unshift(report);
  await saveDb();
  res.status(201).json({ report });
});

// --- News & Platform Updates Hub ---
communityRouter.get('/news', optionalAuth, (req, res) => {
  const db = getDb();
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const userId = req.user?.id || null;

  let items = db.announcements.map((ann) => {
    const likesArr = Array.isArray(ann.likes) ? ann.likes : [];
    return {
      id: ann.id,
      title: ann.title,
      body: ann.body,
      audience: ann.audience,
      category: ann.category || 'announcement',
      isPinned: Boolean(ann.isPinned),
      ctaLabel: ann.ctaLabel || null,
      ctaView: ann.ctaView || null,
      likesCount: likesArr.length,
      hasLiked: userId ? likesArr.includes(userId) : false,
      views: ann.views ?? 0,
      createdBy: ann.createdBy,
      createdAt: ann.createdAt,
    };
  });

  if (category && category !== 'all') {
    items = items.filter((item) => item.category === category);
  }
  if (q) {
    items = items.filter((item) =>
      `${item.title} ${item.body} ${item.createdBy}`.toLowerCase().includes(q)
    );
  }

  items.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });

  res.json({ news: items });
});

communityRouter.post('/news/:id/like', requireAuth, async (req, res) => {
  const db = getDb();
  const ann = db.announcements.find((a) => a.id === req.params.id);
  if (!ann) {
    res.status(404).json({ error: 'Yangilik topilmadi.' });
    return;
  }
  if (!Array.isArray(ann.likes)) ann.likes = [];
  const uid = req.user!.id;
  const idx = ann.likes.indexOf(uid);
  let hasLiked = false;
  if (idx === -1) {
    ann.likes.push(uid);
    hasLiked = true;
  } else {
    ann.likes.splice(idx, 1);
  }
  await saveDb();
  res.json({ id: ann.id, likesCount: ann.likes.length, hasLiked });
});

communityRouter.post('/news/:id/view', optionalAuth, async (req, res) => {
  const db = getDb();
  const ann = db.announcements.find((a) => a.id === req.params.id);
  if (!ann) {
    res.status(404).json({ error: 'Yangilik topilmadi.' });
    return;
  }
  ann.views = (ann.views ?? 0) + 1;
  await saveDb();
  res.json({ id: ann.id, views: ann.views });
});

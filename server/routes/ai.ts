import { Router } from 'express';
import { z } from 'zod';
import { awardXP, getDb, getOrCreateProfile, saveDb } from '../db/store.ts';
import { createRateLimiter, requireAuth } from '../middleware/auth.ts';
import {
  analyzeDocumentWithGemini,
  buildTutorSystemInstruction,
  checkAndReserveAiQuota,
  generateCodeAiReply,
  generateDailyStudyPlan,
  generateStructuredQuiz,
  getActiveModel,
  getEffectiveAiLimit,
  logAiUsage,
  refundAiQuota,
  streamTutorReply,
} from '../services/gemini.ts';
import type { AIConversation, AIMessage, Quiz } from '../types.ts';
import { createId, todayDateKey } from '../utils/crypto.ts';

export const aiRouter = Router();

const aiLimiter = createRateLimiter(60_000, 20, 'ai');

const modeEnum = z.enum([
  'socratic',
  'quick',
  'detailed',
  'exam_prep',
  'math_solver',
  'code_tutor',
  'essay_review',
  'vocab_trainer',
  'mentor',
  'summarizer',
]);

const createConversationSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  subject: z.string().min(1).max(60).default('Matematika'),
  mode: modeEnum.default('socratic'),
  language: z.enum(['uz', 'en', 'ru']).default('uz'),
  grade: z.string().max(32).default('9-sinf'),
  explanationDepth: z.enum(['concise', 'balanced', 'deep']).default('balanced'),
});

const chatRequestSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().min(1).max(8000),
  subject: z.string().min(1).max(60).default('Matematika'),
  mode: modeEnum.default('socratic'),
  language: z.enum(['uz', 'en', 'ru']).default('uz'),
  grade: z.string().max(32).default('9-sinf'),
  explanationDepth: z.enum(['concise', 'balanced', 'deep']).default('balanced'),
  attachment: z
    .object({
      name: z.string().max(120),
      mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
      base64Data: z.string().max(6_000_000),
    })
    .optional(),
});

aiRouter.get('/conversations', requireAuth, (req, res) => {
  const list = getDb()
    .aiConversations.filter((c) => c.userId === req.user!.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ conversations: list });
});

aiRouter.post('/conversations', requireAuth, async (req, res) => {
  const parsed = createConversationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation settings' });
    return;
  }
  const now = new Date().toISOString();
  const conv: AIConversation = {
    id: createId('conv'),
    userId: req.user!.id,
    title: parsed.data.title || `${parsed.data.subject} — Yangi suhbat`,
    subject: parsed.data.subject,
    mode: parsed.data.mode,
    language: parsed.data.language,
    grade: parsed.data.grade,
    explanationDepth: parsed.data.explanationDepth,
    createdAt: now,
    updatedAt: now,
  };
  getDb().aiConversations.unshift(conv);
  await saveDb();
  res.status(201).json({ conversation: conv });
});

aiRouter.get('/conversations/:id/messages', requireAuth, (req, res) => {
  const conv = getDb().aiConversations.find(
    (c) => c.id === req.params.id && c.userId === req.user!.id
  );
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const messages = getDb().aiMessages.filter((m) => m.conversationId === conv.id);
  res.json({ conversation: conv, messages });
});

aiRouter.patch('/conversations/:id', requireAuth, async (req, res) => {
  const conv = getDb().aiConversations.find(
    (c) => c.id === req.params.id && c.userId === req.user!.id
  );
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    conv.title = req.body.title.trim().slice(0, 100);
  }
  if (typeof req.body?.subject === 'string') conv.subject = req.body.subject.slice(0, 60);
  if (typeof req.body?.grade === 'string') conv.grade = req.body.grade.slice(0, 32);
  if (modeEnum.safeParse(req.body?.mode).success) conv.mode = req.body.mode;
  if (['uz', 'en', 'ru'].includes(req.body?.language)) conv.language = req.body.language;
  if (['concise', 'balanced', 'deep'].includes(req.body?.explanationDepth)) {
    conv.explanationDepth = req.body.explanationDepth;
  }
  conv.updatedAt = new Date().toISOString();
  await saveDb();
  res.json({ conversation: conv });
});

aiRouter.delete('/conversations/:id', requireAuth, async (req, res) => {
  const db = getDb();
  const idx = db.aiConversations.findIndex(
    (c) => c.id === req.params.id && c.userId === req.user!.id
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const convId = db.aiConversations[idx].id;
  db.aiConversations.splice(idx, 1);
  db.aiMessages = db.aiMessages.filter((m) => m.conversationId !== convId);
  await saveDb();
  res.json({ ok: true });
});

aiRouter.get('/usage', requireAuth, (req, res) => {
  const db = getDb();
  const profile = getOrCreateProfile(req.user!.id);
  const limit = getEffectiveAiLimit(req.user!.id);
  const userLogs = db.aiUsageLogs.filter((l) => l.userId === req.user!.id).slice(0, 20);
  res.json({
    usedToday: profile.aiRequestsToday,
    limit,
    remaining: Math.max(0, limit - profile.aiRequestsToday),
    model: getActiveModel(),
    aiEnabled: db.platformSettings.aiEnabled,
    recentLogs: userLogs,
  });
});

aiRouter.post('/chat', requireAuth, aiLimiter, async (req, res) => {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid AI chat request' });
    return;
  }
  const db = getDb();
  const quota = checkAndReserveAiQuota(req.user!.id);
  if (!quota.allowed) {
    logAiUsage({
      userId: req.user!.id,
      endpoint: '/api/ai/chat',
      model: db.platformSettings.primaryAiModel,
      inputText: parsed.data.message,
      outputText: '',
      latencyMs: 0,
      status: 'rate_limited',
      errorMessage: quota.reason,
    });
    await saveDb();
    res.status(429).json({ error: quota.reason });
    return;
  }

  // Find or create conversation owned by this user
  let conv = parsed.data.conversationId
    ? db.aiConversations.find(
        (c) => c.id === parsed.data.conversationId && c.userId === req.user!.id
      )
    : undefined;

  const now = new Date().toISOString();
  if (!conv) {
    const cleanTitle = parsed.data.message.trim().slice(0, 52) || `${parsed.data.subject} savoli`;
    conv = {
      id: createId('conv'),
      userId: req.user!.id,
      title: cleanTitle,
      subject: parsed.data.subject,
      mode: parsed.data.mode,
      language: parsed.data.language,
      grade: parsed.data.grade,
      explanationDepth: parsed.data.explanationDepth,
      createdAt: now,
      updatedAt: now,
    };
    db.aiConversations.unshift(conv);
  } else {
    conv.subject = parsed.data.subject;
    conv.mode = parsed.data.mode;
    conv.language = parsed.data.language;
    conv.grade = parsed.data.grade;
    conv.explanationDepth = parsed.data.explanationDepth;
    conv.updatedAt = now;
  }

  const history = db.aiMessages
    .filter((m) => m.conversationId === conv!.id)
    .map((m) => ({ role: m.role, content: m.content }));

  const userMsg: AIMessage = {
    id: createId('aim'),
    conversationId: conv.id,
    userId: req.user!.id,
    role: 'user',
    content: parsed.data.message,
    attachmentName: parsed.data.attachment?.name,
    attachmentType: parsed.data.attachment?.mimeType,
    createdAt: now,
  };
  db.aiMessages.push(userMsg);
  await saveDb();

  // Stream response via Server-Sent Events
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('meta', { conversationId: conv.id, conversation: conv, remaining: quota.remaining, limit: quota.limit });

  try {
    const systemInstruction = buildTutorSystemInstruction({
      language: parsed.data.language,
      subject: parsed.data.subject,
      grade: parsed.data.grade,
      mode: parsed.data.mode,
      explanationDepth: parsed.data.explanationDepth,
    });

    const result = await streamTutorReply({
      userId: req.user!.id,
      history,
      userPrompt: parsed.data.message,
      systemInstruction,
      language: parsed.data.language,
      mode: parsed.data.mode,
      explanationDepth: parsed.data.explanationDepth,
      attachment: parsed.data.attachment
        ? {
            mimeType: parsed.data.attachment.mimeType,
            base64Data: parsed.data.attachment.base64Data,
          }
        : undefined,
      onDelta: (chunk) => {
        sendEvent('delta', { text: chunk });
      },
    });

    const assistantMsg: AIMessage = {
      id: createId('aim'),
      conversationId: conv.id,
      userId: req.user!.id,
      role: 'assistant',
      content: result.fullText,
      tokensUsed: result.tokensUsed,
      latencyMs: result.latencyMs,
      model: result.model,
      createdAt: new Date().toISOString(),
    };
    db.aiMessages.push(assistantMsg);
    conv.updatedAt = assistantMsg.createdAt;
    const xpResult = awardXP(
      req.user!.id,
      10,
      'EduCore AI Ustoz bilan mashg‘ulot',
      'ai_message',
      userMsg.id
    );
    await saveDb();

    sendEvent('done', {
      message: assistantMsg,
      model: result.model,
      latencyMs: result.latencyMs,
      xp: xpResult,
    });
    res.end();
  } catch (err) {
    refundAiQuota(req.user!.id);
    const message = err instanceof Error ? err.message : 'AI xizmatida xatolik yuz berdi';
    logAiUsage({
      userId: req.user!.id,
      endpoint: '/api/ai/chat',
      model: getActiveModel(),
      inputText: parsed.data.message,
      outputText: '',
      latencyMs: 0,
      status: 'error',
      errorMessage: message,
    });
    await saveDb();
    sendEvent('error', { error: message });
    res.end();
  }
});

const quizGenSchema = z.object({
  subject: z.string().min(2).max(60),
  topic: z.string().min(2).max(120),
  grade: z.string().min(1).max(32).default('9-sinf'),
  difficulty: z.enum(['easy', 'medium', 'hard', 'olympiad']).default('medium'),
  count: z.number().int().min(2).max(10).default(5),
  language: z.enum(['uz', 'en', 'ru']).default('uz'),
});

aiRouter.post('/generate-quiz', requireAuth, aiLimiter, async (req, res) => {
  const parsed = quizGenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid quiz parameters' });
    return;
  }
  const quota = checkAndReserveAiQuota(req.user!.id);
  if (!quota.allowed) {
    res.status(429).json({ error: quota.reason });
    return;
  }
  try {
    const generated = await generateStructuredQuiz({
      userId: req.user!.id,
      ...parsed.data,
    });
    const quiz: Quiz = {
      id: createId('quiz'),
      title: generated.title,
      subject: parsed.data.subject,
      topic: parsed.data.topic,
      grade: parsed.data.grade,
      difficulty: parsed.data.difficulty,
      timeLimitMinutes: Math.max(5, parsed.data.count * 2),
      language: parsed.data.language,
      isAIGenerated: true,
      isPremium: false,
      creatorId: req.user!.id,
      questions: generated.questions,
      createdAt: new Date().toISOString(),
    };
    getDb().quizzes.unshift(quiz);
    await saveDb();
    res.status(201).json({ quiz, remaining: quota.remaining });
  } catch (err) {
    refundAiQuota(req.user!.id);
    await saveDb();
    const msg = err instanceof Error ? err.message : 'Quiz generation failed';
    res.status(502).json({ error: msg });
  }
});

aiRouter.post('/study-plan', requireAuth, aiLimiter, async (req, res) => {
  const quota = checkAndReserveAiQuota(req.user!.id);
  if (!quota.allowed) {
    res.status(429).json({ error: quota.reason });
    return;
  }
  const db = getDb();
  const profile = getOrCreateProfile(req.user!.id);
  const attempts = db.quizAttempts.filter((a) => a.userId === req.user!.id);
  const weakTopics = attempts
    .filter((a) => a.scorePercent < 70)
    .map((a) => a.subject)
    .slice(0, 4);
  try {
    const generated = await generateDailyStudyPlan({
      userId: req.user!.id,
      language: (req.body?.language as 'uz' | 'en' | 'ru') || profile.language || 'uz',
      grade: profile.grade,
      interests: profile.interests,
      weakTopics,
      dailyGoalMinutes: profile.dailyGoalMinutes || 45,
    });
    const dateKey = todayDateKey();
    const existingIdx = db.dailyStudyPlans.findIndex(
      (p) => p.userId === req.user!.id && p.dateKey === dateKey
    );
    const plan = {
      id: createId('plan'),
      userId: req.user!.id,
      dateKey,
      subjectFocus: generated.subjectFocus,
      summary: generated.summary,
      tasks: generated.tasks.map((t) => ({
        id: createId('pt'),
        ...t,
        completed: false,
      })),
      createdAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) db.dailyStudyPlans[existingIdx] = plan;
    else db.dailyStudyPlans.unshift(plan);
    await saveDb();
    res.json({ plan });
  } catch (err) {
    refundAiQuota(req.user!.id);
    await saveDb();
    const msg = err instanceof Error ? err.message : 'Study plan generation failed';
    res.status(502).json({ error: msg });
  }
});

const analyzeSchema = z.object({
  prompt: z.string().max(2000).optional().default(''),
  mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
  base64Data: z.string().min(10).max(6_000_000),
  language: z.enum(['uz', 'en', 'ru']).default('uz'),
});

aiRouter.post('/analyze-pdf', requireAuth, aiLimiter, async (req, res) => {
  const parsed = analyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid PDF or image file required' });
    return;
  }
  const quota = checkAndReserveAiQuota(req.user!.id);
  if (!quota.allowed) {
    res.status(429).json({ error: quota.reason });
    return;
  }
  try {
    const result = await analyzeDocumentWithGemini({
      userId: req.user!.id,
      ...parsed.data,
    });
    res.json(result);
  } catch (err) {
    refundAiQuota(req.user!.id);
    await saveDb();
    const msg = err instanceof Error ? err.message : 'Document analysis failed';
    res.status(502).json({ error: msg });
  }
});

// --- Dedicated Code AI Studio (maxsus Kod AI) ---
const codeAiSchema = z.object({
  language: z.enum(['python', 'javascript', 'typescript', 'cpp', 'sql', 'sklearn', 'html_css']).default('python'),
  mode: z.enum(['write', 'debug', 'explain', 'optimize', 'tests', 'olympiad']).default('write'),
  prompt: z.string().min(3).max(4000),
  codeInput: z.string().max(16000).optional().default(''),
  uiLanguage: z.enum(['uz', 'en', 'ru']).optional().default('uz'),
});

aiRouter.get('/code/history', requireAuth, (req, res) => {
  const db = getDb();
  const profile = getOrCreateProfile(req.user!.id);
  const dailyLimit = getEffectiveAiLimit(req.user!.id);
  const today = todayDateKey();
  const dailyUsed = profile.aiQuotaDate === today ? profile.aiRequestsToday : 0;
  const items = (db.codeAiHistory || [])
    .filter((item) => item.userId === req.user!.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
  res.json({
    items,
    dailyUsed,
    dailyLimit,
    quotaRemaining: Math.max(0, dailyLimit - dailyUsed),
  });
});

aiRouter.post('/code', requireAuth, aiLimiter, async (req, res) => {
  const parsed = codeAiSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Topshiriq matnini (kamida 3 ta belgi) va dasturlash tilini to‘g‘ri kiriting.' });
    return;
  }
  const quota = checkAndReserveAiQuota(req.user!.id);
  if (!quota.allowed) {
    res.status(429).json({ error: quota.reason });
    return;
  }
  try {
    const result = await generateCodeAiReply({
      userId: req.user!.id,
      language: parsed.data.language,
      mode: parsed.data.mode,
      prompt: parsed.data.prompt,
      codeInput: parsed.data.codeInput,
      uiLanguage: parsed.data.uiLanguage,
    });
    const db = getDb();
    if (!Array.isArray(db.codeAiHistory)) db.codeAiHistory = [];
    const item = {
      id: createId('codeai'),
      userId: req.user!.id,
      language: parsed.data.language,
      mode: parsed.data.mode,
      prompt: parsed.data.prompt.slice(0, 4000),
      codeInput: parsed.data.codeInput.slice(0, 16000),
      output: result.output,
      model: result.model,
      latencyMs: result.latencyMs,
      createdAt: new Date().toISOString(),
    };
    db.codeAiHistory.unshift(item);
    // Keep at most 50 history items per user
    const userItems = db.codeAiHistory.filter((h) => h.userId === req.user!.id);
    if (userItems.length > 50) {
      const dropIds = new Set(userItems.slice(50).map((h) => h.id));
      db.codeAiHistory = db.codeAiHistory.filter((h) => !dropIds.has(h.id));
    }
    awardXP(req.user!.id, 8, `Kod AI (${parsed.data.language} · ${parsed.data.mode})`, 'code_ai', item.id);
    const profile = getOrCreateProfile(req.user!.id);
    const dailyLimit = getEffectiveAiLimit(req.user!.id);
    const today = todayDateKey();
    const dailyUsed = profile.aiQuotaDate === today ? profile.aiRequestsToday : 0;
    await saveDb();
    res.json({
      item,
      dailyUsed,
      dailyLimit,
      quotaRemaining: Math.max(0, dailyLimit - dailyUsed),
    });
  } catch (err) {
    refundAiQuota(req.user!.id);
    await saveDb();
    const msg = err instanceof Error ? err.message : 'Kod AI javob berishda xatolik yuz berdi.';
    res.status(502).json({ error: msg });
  }
});

aiRouter.delete('/code/history/:id', requireAuth, async (req, res) => {
  const db = getDb();
  if (!Array.isArray(db.codeAiHistory)) {
    res.status(404).json({ error: 'Yozuv topilmadi.' });
    return;
  }
  const idx = db.codeAiHistory.findIndex((h) => h.id === req.params.id && h.userId === req.user!.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Yozuv topilmadi.' });
    return;
  }
  db.codeAiHistory.splice(idx, 1);
  await saveDb();
  res.json({ ok: true });
});


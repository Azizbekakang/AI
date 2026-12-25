import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Plus, XCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import { saveQuizAttemptSnapshot } from '../lib/firestoreSync';
import { getT } from '../lib/i18n';
import { formatDateShort } from '../lib/utils';
import type { AuthUser, Language, QuizSummary } from '../types';
import { Button, Card, EmptyState, Input, Modal, PageHeader, Select } from '../components/ui/Primitives';

interface AttemptResult {
  attempt: { id?: string; scorePercent: number; earnedPoints: number; totalPoints: number; xpAwarded: number };
  breakdown: Array<{
    questionId: string;
    prompt: string;
    answer: string;
    correctAnswer: string;
    isCorrect: boolean;
    explanation: string;
    pointsEarned: number;
  }>;
}

export function QuizzesPage({
  user,
  lang,
  onRequireAuth,
  onToast,
}: {
  user: AuthUser | null;
  lang: Language;
  onRequireAuth: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [history, setHistory] = useState<
    Array<{ id: string; quizTitle: string; subject: string; scorePercent: number; xpAwarded: number; submittedAt: string }>
  >([]);
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [activeQuiz, setActiveQuiz] = useState<QuizSummary | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // AI Generator modal
  const [showGen, setShowGen] = useState(false);
  const [genSubject, setGenSubject] = useState('Matematika');
  const [genTopic, setGenTopic] = useState('');
  const [genGrade, setGenGrade] = useState('9-sinf');
  const [genDifficulty, setGenDifficulty] = useState<'easy' | 'medium' | 'hard' | 'olympiad'>('medium');
  const [genCount, setGenCount] = useState(5);
  const [generating, setGenerating] = useState(false);

  async function loadQuizzes() {
    try {
      const qs = subjectFilter !== 'all' ? `?subject=${encodeURIComponent(subjectFilter)}` : '';
      const res = await apiFetch<{ quizzes: QuizSummary[]; myAttempts: typeof history }>(`/api/quizzes${qs}`);
      setQuizzes(res.quizzes || []);
      setHistory(res.myAttempts || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Testlar yuklanmadi', 'error');
    }
  }

  useEffect(() => {
    loadQuizzes();
  }, [subjectFilter]);

  const submitRef = useRef<() => void>(() => {});
  submitRef.current = () => {
    void handleSubmitQuiz();
  };

  useEffect(() => {
    if (!activeQuiz || result || timeLeft <= 0) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          submitRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeQuiz?.id, result, timeLeft > 0]);

  function startQuiz(quiz: QuizSummary) {
    if (!user) {
      onRequireAuth();
      return;
    }
    const shuffledQuestions = [...quiz.questions].sort(() => Math.random() - 0.5).map((q) => ({
      ...q,
      options: q.type === 'multiple_choice' ? [...q.options].sort(() => Math.random() - 0.5) : q.options,
    }));
    setActiveQuiz({ ...quiz, questions: shuffledQuestions });
    setAnswers({});
    setResult(null);
    setTimeLeft(quiz.timeLimitMinutes * 60);
    setStartedAt(Date.now());
  }

  async function handleSubmitQuiz() {
    if (!activeQuiz || submitting) return;
    setSubmitting(true);
    try {
      const durationSeconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const res = await apiFetch<AttemptResult>(`/api/quizzes/${activeQuiz.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers, durationSeconds }),
      });
      setResult(res);
      void saveQuizAttemptSnapshot(res.attempt.id || `att_${Date.now()}`, {
        quizId: activeQuiz.id,
        quizTitle: activeQuiz.title,
        subject: activeQuiz.subject,
        scorePercent: res.attempt.scorePercent,
        earnedPoints: res.attempt.earnedPoints,
        totalPoints: res.attempt.totalPoints,
        durationSeconds,
      }).catch(() => {});
      onToast(`Natija: ${res.attempt.scorePercent}% (+${res.attempt.xpAwarded} XP)`, 'success');
      loadQuizzes();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Yuborishda xatolik', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGenerateAI(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setGenerating(true);
    try {
      const res = await apiFetch<{ quiz: QuizSummary }>('/api/ai/generate-quiz', {
        method: 'POST',
        body: JSON.stringify({
          subject: genSubject,
          topic: genTopic,
          grade: genGrade,
          difficulty: genDifficulty,
          count: genCount,
          language: lang,
        }),
      });
      setShowGen(false);
      setGenTopic('');
      await loadQuizzes();
      startQuiz(res.quiz);
      onToast('AI test muvaffaqiyatli yaratildi!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI test yaratishda xatolik', 'error');
    } finally {
      setGenerating(false);
    }
  }

  const mm = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const ss = String(timeLeft % 60).padStart(2, '0');

  if (activeQuiz) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">{activeQuiz.title}</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeQuiz.subject} · {activeQuiz.grade} · {activeQuiz.difficulty}
            </p>
          </div>
          {!result && (
            <div className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
              <Clock className="h-4 w-4" />
              {mm}:{ss}
            </div>
          )}
        </div>

        {result ? (
          <div className="space-y-4">
            <Card className="p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">Yakuniy natija</p>
                <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {result.attempt.scorePercent}%
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {result.attempt.earnedPoints} / {result.attempt.totalPoints} ball · +{result.attempt.xpAwarded} XP
                </p>
              </div>
              <Button onClick={() => { setActiveQuiz(null); setResult(null); }}>
                Testlar ro‘yxatiga qaytish
              </Button>
            </Card>
            {result.breakdown.map((b, i) => (
              <Card key={b.questionId} className="p-5">
                <div className="flex items-start gap-2.5">
                  {b.isCorrect ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-1" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-1" />
                  )}
                  <div className="space-y-1.5 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {i + 1}. {b.prompt}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Sizning javobingiz: <span className="font-mono font-semibold">{b.answer || '—'}</span> · To‘g‘ri javob: <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{b.correctAnswer}</span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {b.explanation}
                    </p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {activeQuiz.questions.map((q, idx) => (
              <Card key={q.id} className="p-5 space-y-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {idx + 1}. {q.prompt} <span className="text-xs font-normal text-slate-400">({q.points} ball)</span>
                </p>
                {q.type === 'short_answer' ? (
                  <Input
                    value={answers[q.id] || ''}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    placeholder="Javobni kiriting..."
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt) => {
                      const selected = answers[q.id] === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAnswers({ ...answers, [q.id]: opt.id })}
                          className={`rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                            selected
                              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-100 font-medium'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          {opt.text}
                        </button>
                      );
                    })}
                  </div>
                )}
              </Card>
            ))}
            <div className="flex items-center justify-between pt-2">
              <Button variant="outline" onClick={() => setActiveQuiz(null)}>{t.common.cancel}</Button>
              <Button onClick={handleSubmitQuiz} disabled={submitting}>
                {submitting ? '...' : 'Testni yakunlash va tekshirish'}
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.quizzes}
        subtitle="Vaqtli imtihonlar, avtomatik baholash va Gemini AI test generatori"
        actions={
          <Button onClick={() => (user ? setShowGen(true) : onRequireAuth())}>
            <Plus className="h-4 w-4" />
            AI test yaratish
          </Button>
        }
      />

      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 w-fit flex-wrap">
        {['all', 'Matematika', 'Fizika', 'Dasturlash', 'Kimyo', 'Ingliz tili'].map((sub) => (
          <button
            key={sub}
            type="button"
            onClick={() => setSubjectFilter(sub)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              subjectFilter === sub ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
            }`}
          >
            {sub === 'all' ? t.common.all : sub}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {quizzes.map((q) => (
          <Card key={q.id} className="p-5 flex flex-col justify-between">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {q.subject} · {q.grade} · {q.difficulty}{q.isAIGenerated ? ' · AI' : ''}
              </p>
              <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                {q.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {q.questionCount} savol · {q.timeLimitMinutes} {t.common.minutes} · {q.totalPoints} ball
              </p>
            </div>
            <Button className="mt-5 w-full" size="sm" onClick={() => startQuiz(q)}>
              Testni boshlash
            </Button>
          </Card>
        ))}
      </div>

      {history.length > 0 && (
        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
            Oldingi natijalar
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-5 py-2.5 font-medium">Test</th>
                  <th className="text-left px-5 py-2.5 font-medium">Fan</th>
                  <th className="text-right px-5 py-2.5 font-medium">Natija</th>
                  <th className="text-right px-5 py-2.5 font-medium">XP</th>
                  <th className="text-right px-5 py-2.5 font-medium">Sana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-2.5 font-medium">{h.quizTitle}</td>
                    <td className="px-5 py-2.5 text-slate-500">{h.subject}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums">{h.scorePercent}%</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">+{h.xpAwarded}</td>
                    <td className="px-5 py-2.5 text-right text-xs text-slate-500 tabular-nums">{formatDateShort(h.submittedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={showGen} title="AI test yaratish (EduCore AI)" onClose={() => setShowGen(false)}>
        <form onSubmit={handleGenerateAI} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Fan</label>
              <Select value={genSubject} onChange={(e) => setGenSubject(e.target.value)}>
                <option value="Matematika">Matematika</option>
                <option value="Fizika">Fizika</option>
                <option value="Kimyo">Kimyo</option>
                <option value="Biologiya">Biologiya</option>
                <option value="Dasturlash">Dasturlash</option>
                <option value="Ingliz tili">Ingliz tili</option>
                <option value="Tarix">Tarix</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Sinf</label>
              <Input value={genGrade} onChange={(e) => setGenGrade(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Mavzu</label>
            <Input
              required
              value={genTopic}
              onChange={(e) => setGenTopic(e.target.value)}
              placeholder="Masalan: Kvadrat tenglamalar, Optika, Python sikllar..."
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Qiyinlik</label>
              <Select value={genDifficulty} onChange={(e) => setGenDifficulty(e.target.value as 'easy' | 'medium' | 'hard' | 'olympiad')}>
                <option value="easy">Oson</option>
                <option value="medium">O‘rta</option>
                <option value="hard">Qiyin</option>
                <option value="olympiad">Olimpiada</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Savollar soni</label>
              <Input type="number" min={2} max={10} value={genCount} onChange={(e) => setGenCount(Number(e.target.value))} />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={generating}>
            {generating ? 'AI test tuzmoqda...' : 'Test yaratish va boshlash'}
          </Button>
        </form>
      </Modal>
    </div>
  );
}

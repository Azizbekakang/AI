import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, BookMarked, CheckCircle2, Circle, Code2, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import { apiFetch } from '../api/client';
import { getT } from '../lib/i18n';
import { formatDateShort, pickLocalized } from '../lib/utils';
import type { AuthUser, CourseItem, Language, UserProfile } from '../types';
import { Button, Card, EmptyState, PageHeader, Skeleton, SmartImage } from '../components/ui/Primitives';
import type { NavKey } from '../lib/i18n';

interface DashboardData {
  profile: UserProfile;
  stats: {
    completedLessons: number;
    enrolledCount: number;
    quizzesTaken: number;
    avgQuizScore: number;
    certificatesCount: number;
    aiUsedToday: number;
    aiDailyLimit: number;
  };
  enrolledCourses: Array<CourseItem & { enrollment: { progressPercent: number; completedLessonIds: string[] } }>;
  recommendedCourses: CourseItem[];
  recentQuizzes: Array<{ id: string; quizTitle: string; subject: string; scorePercent: number; submittedAt: string }>;
  subjectPerformance: Array<{ subject: string; avgScore: number; attempts: number }>;
  strongSubjects: string[];
  weakSubjects: string[];
  dailyXp: Array<{ day: string; xp: number }>;
  studyPlan: {
    id: string;
    subjectFocus: string;
    summary: string;
    tasks: Array<{ id: string; title: string; subject: string; durationMinutes: number; completed: boolean }>;
  } | null;
  recentActivity: Array<{ id: string; amount: number; reason: string; createdAt: string }>;
  announcements: Array<{ id: string; title: string; body: string; createdAt: string }>;
  upcomingCompetitions: Array<{ id: string; titleUz: string; titleEn: string; titleRu: string; startsAt: string; status: string }>;
}

export function DashboardPage({
  user,
  lang,
  onNavigate,
  onToast,
}: {
  user: AuthUser;
  lang: Language;
  onNavigate: (view: NavKey, courseId?: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [generatingPlan, setGeneratingPlan] = useState(false);

  async function loadDashboard() {
    try {
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Dashboard yuklanmadi', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleGeneratePlan() {
    setGeneratingPlan(true);
    try {
      const res = await apiFetch<{ plan: DashboardData['studyPlan'] }>('/api/ai/study-plan', {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      setData((prev) => (prev ? { ...prev, studyPlan: res.plan } : prev));
      onToast(lang === 'en' ? 'Daily AI study plan created' : lang === 'ru' ? 'AI-план создан' : "Kunlik AI o'quv reja yaratildi", 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI reja tuzilmadi', 'error');
    } finally {
      setGeneratingPlan(false);
    }
  }

  async function handleToggleTask(planId: string, taskId: string) {
    try {
      const res = await apiFetch<{ plan: DashboardData['studyPlan'] }>(
        `/api/study-plan/${planId}/toggle/${taskId}`,
        { method: 'POST' }
      );
      setData((prev) => (prev ? { ...prev, studyPlan: res.plan } : prev));
      loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14 w-72" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Skeleton className="h-72 lg:col-span-2" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  const goalPercent = Math.min(
    100,
    Math.round((data.profile.completedMinutesToday / Math.max(1, data.profile.dailyGoalMinutes)) * 100)
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${t.dashboard.welcome}, ${user.fullName.split(' ')[0]}`}
        subtitle={`${user.uniqueCode} · ${data.profile.grade} · ${t.dashboard.subtitle}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(user.role === 'TEACHER' || user.role === 'COURSE_CREATOR') && (
              <Button variant="outline" onClick={() => onNavigate('teacher-panel')}>
                <BookMarked className="h-4 w-4" />
                O‘qituvchi paneli
              </Button>
            )}
            {user.role === 'MENTOR' && (
              <Button variant="outline" onClick={() => onNavigate('mentor-panel')}>
                <UserCheck className="h-4 w-4" />
                Mentor paneli
              </Button>
            )}
            {user.role === 'MODERATOR' && (
              <Button variant="outline" onClick={() => onNavigate('moderator-panel')}>
                <ShieldCheck className="h-4 w-4" />
                Moderator paneli
              </Button>
            )}
            {(user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') && (
              <Button variant="outline" onClick={() => onNavigate('admin')}>
                <ShieldCheck className="h-4 w-4" />
                Admin panel
              </Button>
            )}
            <Button variant="outline" onClick={() => onNavigate('code-ai')}>
              <Code2 className="h-4 w-4" />
              Kod AI
            </Button>
            <Button onClick={() => onNavigate('ai-tutor')}>
              EduCore AI Ustoz
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        }
      />

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-px bg-slate-200 dark:bg-slate-800 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="p-5 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.totalXp}</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {data.profile.xp}
          </p>
          <p className="mt-0.5 text-xs text-indigo-600 dark:text-indigo-400">
            {t.common.level} {data.profile.level}
          </p>
        </div>
        <div className="p-5 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.common.streak}</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {data.profile.streakDays}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t.common.days}</p>
        </div>
        <div className="p-5 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.dailyGoal}</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {goalPercent}%
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {data.profile.completedMinutesToday}/{data.profile.dailyGoalMinutes} {t.common.minutes}
          </p>
        </div>
        <div className="p-5 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.avgScore}</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {data.stats.avgQuizScore}%
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {data.stats.completedLessons} {t.dashboard.completedLessons.toLowerCase()}
          </p>
        </div>
        <div className="p-5 bg-white dark:bg-slate-900 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.aiUsage}</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {data.stats.aiUsedToday}/{data.stats.aiDailyLimit}
          </p>
          <p className="mt-0.5 text-xs text-emerald-600 dark:text-emerald-400">
            {user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'
              ? 'EduCore Pro (Admin)'
              : data.profile.isPremium
              ? `EduCore ${(data.profile.premiumPlanCode || 'plus').toUpperCase()}`
              : 'Bepul (10/kun)'}
          </p>
        </div>
      </div>

      {/* Charts + AI Daily Study Plan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.dashboard.weeklyProgress}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">7 {t.common.days}</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.dailyXp}>
                <defs>
                  <linearGradient id="xpFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={34} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid rgba(148,163,184,0.25)',
                    background: '#0f172a',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area type="monotone" dataKey="xp" stroke="#6366f1" strokeWidth={2} fill="url(#xpFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t.dashboard.strengths}</p>
              <p className="mt-1 font-medium text-emerald-700 dark:text-emerald-400">
                {data.strongSubjects.length ? data.strongSubjects.join(' · ') : '—'}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t.dashboard.focusAreas}</p>
              <p className="mt-1 font-medium text-amber-700 dark:text-amber-400">
                {data.weakSubjects.length ? data.weakSubjects.join(' · ') : '—'}
              </p>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-5 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.dashboard.studyPlan}
              </h2>
              <Button
                size="sm"
                variant="outline"
                onClick={handleGeneratePlan}
                disabled={generatingPlan}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${generatingPlan ? 'animate-spin' : ''}`} />
                {t.dashboard.generatePlan}
              </Button>
            </div>

            {data.studyPlan ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {data.studyPlan.summary}
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.studyPlan.tasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => handleToggleTask(data.studyPlan!.id, task.id)}
                      className="w-full py-2.5 flex items-start gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-md px-1 transition-colors"
                    >
                      {task.completed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium ${task.completed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}`}>
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {task.subject} · {task.durationMinutes} {t.common.minutes}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState
                title={t.dashboard.studyPlan}
                description="EduCore AI Ustoz sizning sinfingiz va qiziqishlaringizga mos kunlik reja tuzib beradi."
                action={
                  <Button size="sm" onClick={handleGeneratePlan} disabled={generatingPlan}>
                    {t.dashboard.generatePlan}
                  </Button>
                }
              />
            )}
          </div>
        </Card>
      </div>

      {/* Subject Performance & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6 p-6">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            {t.dashboard.subjectPerformance}
          </h2>
          {data.subjectPerformance.length > 0 ? (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.subjectPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={34} />
                  <Tooltip
                    contentStyle={{ borderRadius: '10px', background: '#0f172a', color: '#f8fafc', fontSize: '12px', border: 'none' }}
                  />
                  <Bar dataKey="avgScore" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              title={t.common.empty}
              description="Birinchi testni topshirganingizdan so‘ng fanlar bo‘yicha natija diagrammasi paydo bo‘ladi."
              action={<Button size="sm" variant="outline" onClick={() => onNavigate('quizzes')}>{t.nav.quizzes}</Button>}
            />
          )}
        </Card>

        <Card className="lg:col-span-6 p-6">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            {t.dashboard.recentActivity}
          </h2>
          {data.recentActivity.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentActivity.slice(0, 6).map((act) => (
                <div key={act.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="text-slate-800 dark:text-slate-200 truncate">{act.reason}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{formatDateShort(act.createdAt)}</p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                    +{act.amount} XP
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title={t.common.empty}
              description="Darslar, testlar va AI mashg‘ulotlar bu yerda aks etadi."
            />
          )}
        </Card>
      </div>

      {/* Continue Learning & Recommended Courses */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {data.enrolledCourses.length > 0 ? t.dashboard.continueLearning : t.dashboard.recommended}
          </h2>
          <Button variant="ghost" size="sm" onClick={() => onNavigate('courses')}>
            {t.common.viewAll}
          </Button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {(data.enrolledCourses.length > 0 ? data.enrolledCourses : data.recommendedCourses).slice(0, 3).map((course) => (
            <Card
              key={course.id}
              onClick={() => onNavigate('courses', course.id)}
              className="overflow-hidden cursor-pointer hover:border-indigo-400/70 transition-colors"
            >
              <div className="aspect-[16/9] bg-slate-100 dark:bg-slate-800">
                <SmartImage src={course.thumbnailUrl} alt={pickLocalized(lang, course, 'title')} className="w-full h-full object-cover" />
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {course.gradeRange} · {course.instructorName}
                </p>
                <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">
                  {pickLocalized(lang, course, 'title')}
                </h3>
                {course.enrollment && (
                  <div className="mt-3">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-indigo-600 dark:bg-indigo-400" style={{ width: `${course.enrollment.progressPercent}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {course.enrollment.progressPercent}% {t.common.completed.toLowerCase()}
                    </p>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* News & PDF Highlights */}
      {data.announcements.length > 0 && (
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              So‘nggi yangiliklar & PDF qo‘llanmalar · {data.upcomingCompetitions.length} {t.nav.competitions.toLowerCase()}
            </p>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('news')}>
              {t.common.viewAll}
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.announcements.slice(0, 2).map((ann) => (
              <button
                key={ann.id}
                type="button"
                onClick={() => onNavigate('news')}
                className="text-left rounded-lg p-3 -m-1 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors space-y-1"
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">{ann.title}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">{ann.body}</p>
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

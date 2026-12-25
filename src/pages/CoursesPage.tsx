import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Lock,
  PlayCircle,
  Plus,
  Search,
  Star,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { saveEnrollmentSnapshot } from '../lib/firestoreSync';
import { getT } from '../lib/i18n';
import { formatUzs, pickLocalized, safeEmbedUrl, youtubeWatchUrl } from '../lib/utils';
import type { AuthUser, CourseItem, CourseModuleItem, Language, LessonItem } from '../types';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  SmartImage,
  Textarea,
} from '../components/ui/Primitives';
import { downloadPdfFromApi, PdfViewerModal } from '../components/ui/PdfViewerModal';

interface CategoryItem {
  id: string;
  slug: string;
  nameUz: string;
  nameEn: string;
  nameRu: string;
}

export function CoursesPage({
  user,
  lang,
  initialCourseId,
  onRequireAuth,
  onAskAi,
  onOpenMarketplace,
  onToast,
}: {
  user: AuthUser | null;
  lang: Language;
  initialCourseId?: string | null;
  onRequireAuth: () => void;
  onAskAi?: (prompt: string, subject: string) => void;
  onOpenMarketplace?: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [pricing, setPricing] = useState('all');
  const [loading, setLoading] = useState(true);

  // Course detail view
  const [detail, setDetail] = useState<{
    course: CourseItem;
    modules: CourseModuleItem[];
    lessons: LessonItem[];
    reviews: Array<{ id: string; userName: string; rating: number; comment: string; createdAt: string }>;
    enrollment: { progressPercent: number; completedLessonIds: string[]; bookmarked: boolean } | null;
    hasAccess?: boolean;
  } | null>(null);
  const [activeLesson, setActiveLesson] = useState<LessonItem | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Create Course modal
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState('mathematics');
  const [newPrice, setNewPrice] = useState(0);
  const [newLevel, setNewLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');

  // Add Lesson modal
  const [showAddLesson, setShowAddLesson] = useState(false);
  const [lesTitle, setLesTitle] = useState('');
  const [lesModuleId, setLesModuleId] = useState('');
  const [lesType, setLesType] = useState<'text' | 'video' | 'pdf'>('text');
  const [lesVideoUrl, setLesVideoUrl] = useState('');
  const [lesDuration, setLesDuration] = useState(25);
  const [lesContent, setLesContent] = useState('');
  const [lesFreePreview, setLesFreePreview] = useState(true);

  // Add Module modal
  const [showAddModule, setShowAddModule] = useState(false);
  const [modTitle, setModTitle] = useState('');

  // PDF viewer modal
  const [pdfPreview, setPdfPreview] = useState<{ title: string; path: string } | null>(null);

  const canCreate =
    user && ['TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role);

  async function loadCatalog() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (selectedCategory !== 'all') params.set('category', selectedCategory);
      if (pricing !== 'all') params.set('pricing', pricing);
      const res = await apiFetch<{ courses: CourseItem[]; categories: CategoryItem[] }>(
        `/api/courses?${params.toString()}`
      );
      setCourses(res.courses || []);
      setCategories(res.categories || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Kurslar yuklanmadi', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCatalog();
  }, [selectedCategory, pricing]);

  useEffect(() => {
    if (initialCourseId) openCourse(initialCourseId);
  }, [initialCourseId]);

  async function openCourse(id: string) {
    try {
      const res = await apiFetch<typeof detail>(`/api/courses/${id}`);
      if (res) {
        setDetail(res);
        setActiveLesson(res.lessons?.[0] || null);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Kurs topilmadi', 'error');
    }
  }

  async function handleEnroll() {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!detail) return;
    try {
      const res = await apiFetch<{ enrollment: NonNullable<typeof detail>['enrollment'] }>(
        `/api/courses/${detail.course.id}/enroll`,
        { method: 'POST' }
      );
      setDetail({ ...detail, enrollment: res.enrollment });
      if (res.enrollment) void saveEnrollmentSnapshot(detail.course.id, res.enrollment).catch(() => {});
      onToast('Kursga muvaffaqiyatli yozildingiz!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Yozilishda xatolik', 'error');
    }
  }

  async function handleBookmark() {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!detail) return;
    try {
      const res = await apiFetch<{ enrollment: NonNullable<typeof detail>['enrollment'] }>(
        `/api/courses/${detail.course.id}/bookmark`,
        { method: 'POST' }
      );
      setDetail({ ...detail, enrollment: res.enrollment });
      if (res.enrollment) void saveEnrollmentSnapshot(detail.course.id, res.enrollment).catch(() => {});
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function handleCompleteLesson(lessonId: string) {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!detail) return;
    try {
      const res = await apiFetch<{ enrollment: NonNullable<typeof detail>['enrollment'] }>(
        `/api/courses/${detail.course.id}/lessons/${lessonId}/complete`,
        { method: 'POST' }
      );
      setDetail({ ...detail, enrollment: res.enrollment });
      if (res.enrollment) void saveEnrollmentSnapshot(detail.course.id, res.enrollment).catch(() => {});
      onToast('Dars tugatildi · XP qo‘shildi!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function handleAddReview(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!detail || !reviewComment.trim()) return;
    try {
      const res = await apiFetch<{ reviews: NonNullable<typeof detail>['reviews']; ratingAvg: number }>(
        `/api/courses/${detail.course.id}/reviews`,
        {
          method: 'POST',
          body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
        }
      );
      setDetail({
        ...detail,
        reviews: res.reviews,
        course: { ...detail.course, ratingAvg: res.ratingAvg },
      });
      setReviewComment('');
      onToast('Fikringiz saqlandi', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/courses', {
        method: 'POST',
        body: JSON.stringify({
          titleUz: newTitle,
          descriptionUz: newDesc,
          categorySlug: newCat,
          priceUzs: Number(newPrice) || 0,
          isPremium: Number(newPrice) > 0,
          level: newLevel,
          language: lang,
        }),
      });
      setShowCreate(false);
      setNewTitle('');
      setNewDesc('');
      onToast('Yangi kurs yaratildi', 'success');
      loadCatalog();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Kurs yaratilmadi', 'error');
    }
  }

  async function handleAddLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !lesTitle.trim()) return;
    try {
      const res = await apiFetch<{ lesson: LessonItem }>(`/api/courses/${detail.course.id}/lessons`, {
        method: 'POST',
        body: JSON.stringify({
          moduleId: lesModuleId || detail.modules?.[0]?.id,
          titleUz: lesTitle.trim(),
          type: lesType,
          videoUrl: lesType === 'video' && lesVideoUrl.trim() ? lesVideoUrl.trim() : undefined,
          durationMinutes: Number(lesDuration) || 25,
          content: lesContent.trim(),
          isFreePreview: lesFreePreview,
        }),
      });
      const updatedLessons = [...detail.lessons, res.lesson];
      setDetail({ ...detail, lessons: updatedLessons });
      setActiveLesson(res.lesson);
      setShowAddLesson(false);
      setLesTitle('');
      setLesVideoUrl('');
      setLesContent('');
      onToast('Yangi dars qo‘shildi', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Dars qo‘shishda xatolik', 'error');
    }
  }

  async function handleAddModule(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !modTitle.trim()) return;
    try {
      const res = await apiFetch<{ module: CourseModuleItem }>(
        `/api/courses/${detail.course.id}/modules`,
        {
          method: 'POST',
          body: JSON.stringify({ titleUz: modTitle.trim() }),
        }
      );
      setDetail({ ...detail, modules: [...detail.modules, res.module] });
      setLesModuleId(res.module.id);
      setShowAddModule(false);
      setModTitle('');
      onToast('Yangi modul qo‘shildi', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Modul qo‘shishda xatolik', 'error');
    }
  }

  function categoryToSubject(slug: string): string {
    const map: Record<string, string> = {
      mathematics: 'Matematika',
      physics: 'Fizika',
      programming: 'Dasturlash',
      'artificial-intelligence': "Sun'iy intellekt",
      english: 'Ingliz tili',
      korean: 'Ingliz tili',
      russian: 'Tarix',
      history: 'Tarix',
      science: 'Kimyo',
      'exam-preparation': 'Matematika',
    };
    return map[slug] || 'Matematika';
  }

  if (detail) {
    const embed = safeEmbedUrl(activeLesson?.videoUrl);
    const doneIds = new Set(detail.enrollment?.completedLessonIds || []);
    const activeIndex = activeLesson
      ? detail.lessons.findIndex((l) => l.id === activeLesson.id)
      : -1;
    const prevLesson = activeIndex > 0 ? detail.lessons[activeIndex - 1] : null;
    const nextLesson =
      activeIndex >= 0 && activeIndex < detail.lessons.length - 1
        ? detail.lessons[activeIndex + 1]
        : null;
    const isAdminOrOwner = Boolean(
      user &&
        (user.role === 'ADMIN' ||
          user.role === 'SUPER_ADMIN' ||
          detail.course.instructorId === user.id)
    );
    const hasCourseAccess = Boolean(
      detail.hasAccess ??
        (isAdminOrOwner || (!detail.course.isPremium && detail.course.priceUzs === 0))
    );
    const canReadLesson = Boolean(
      !activeLesson || (!activeLesson.isLocked && (activeLesson.isFreePreview || hasCourseAccess))
    );
    const groupedModules =
      detail.modules && detail.modules.length > 0
        ? detail.modules.map((m) => ({
            module: m,
            lessons: detail.lessons.filter((l) => l.moduleId === m.id),
          }))
        : [
            {
              module: {
                id: 'default',
                courseId: detail.course.id,
                titleUz: 'Darslar',
                titleEn: 'Lessons',
                titleRu: 'Уроки',
                orderIndex: 1,
              },
              lessons: detail.lessons,
            },
          ];
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setDetail(null)}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300 hover:text-indigo-600"
        >
          <ArrowLeft className="h-4 w-4" />
          {t.common.back}
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-6">
            <Card className="overflow-hidden">
              <div className="aspect-[16/9] bg-slate-900 relative">
                {embed ? (
                  <iframe
                    src={embed}
                    title={activeLesson ? pickLocalized(lang, activeLesson, 'title') : ''}
                    className="w-full h-full"
                    allowFullScreen
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <SmartImage
                    src={detail.course.thumbnailUrl}
                    alt={pickLocalized(lang, detail.course, 'title')}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {detail.course.gradeRange} · {detail.course.instructorName} · {detail.course.ratingAvg} ★ ({detail.course.ratingCount})
                  </span>
                  {activeIndex >= 0 && (
                    <span className="font-mono tabular-nums">
                      Dars {activeIndex + 1} / {detail.lessons.length}
                    </span>
                  )}
                </div>
                <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                  {activeLesson
                    ? pickLocalized(lang, activeLesson, 'title')
                    : pickLocalized(lang, detail.course, 'title')}
                </h1>

                {canReadLesson ? (
                  <div className="mt-4 prose-educore text-slate-700 dark:text-slate-300">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {activeLesson?.content || pickLocalized(lang, detail.course, 'description')}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div className="mt-5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-5 space-y-3">
                    <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold text-sm">
                      <Lock className="h-4 w-4 shrink-0" />
                      Ushbu dars kurs obunachilari uchun ochiladi
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Dastlabki tanishuv darslarini bepul o‘qishingiz mumkin. To‘liq kursga kirish uchun kursga yoziling yoki Marketplace bo‘limidan karta orqali to‘lov qiling.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={handleEnroll}>
                        {t.common.enroll}
                      </Button>
                      {onOpenMarketplace && (
                        <Button size="sm" variant="outline" onClick={onOpenMarketplace}>
                          Marketplace / Premium
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                {activeLesson && (
                  <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {activeLesson.durationMinutes} {t.common.minutes} · +{activeLesson.xpReward} XP · {activeLesson.type.toUpperCase()}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {embed && youtubeWatchUrl(activeLesson.videoUrl) && (
                          <a
                            href={youtubeWatchUrl(activeLesson.videoUrl) || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            YouTube’da ochish
                          </a>
                        )}
                        {canReadLesson && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setPdfPreview({
                                  title: pickLocalized(lang, activeLesson, 'title'),
                                  path: `/api/courses/${detail.course.id}/lessons/${activeLesson.id}/pdf`,
                                })
                              }
                            >
                              <FileText className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                              PDF ko‘rish
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                const ok = await downloadPdfFromApi(
                                  `/api/courses/${detail.course.id}/lessons/${activeLesson.id}/pdf`,
                                  `${activeLesson.titleUz.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`,
                                  (msg) => onToast(msg, 'error')
                                );
                                if (ok) onToast('Dars PDF fayli yuklab olindi', 'success');
                              }}
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF yuklash
                            </Button>
                          </>
                        )}
                        {onAskAi && canReadLesson && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              onAskAi(
                                `"${pickLocalized(lang, activeLesson, 'title')}" mavzusi bo‘yicha qisqa tushuntirish va 2 ta amaliy mashq bering.`,
                                categoryToSubject(detail.course.categorySlug)
                              )
                            }
                          >
                            <Bot className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                            AI Ustozdan so‘rash
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant={doneIds.has(activeLesson.id) ? 'outline' : 'primary'}
                          onClick={() => handleCompleteLesson(activeLesson.id)}
                          disabled={doneIds.has(activeLesson.id) || !canReadLesson}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {doneIds.has(activeLesson.id) ? t.common.completed : 'Darsni tugatish'}
                        </Button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!prevLesson}
                        onClick={() => prevLesson && setActiveLesson(prevLesson)}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Oldingi dars
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!nextLesson}
                        onClick={() => nextLesson && setActiveLesson(nextLesson)}
                      >
                        Keyingi dars
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </Card>

            {/* Reviews */}
            <Card className="p-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                Sharhlar ({detail.reviews.length})
              </h2>
              <form onSubmit={handleAddReview} className="space-y-3 mb-6">
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setReviewRating(n)}
                      className={`p-1 ${n <= reviewRating ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'}`}
                    >
                      <Star className="h-4 w-4 fill-current" />
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Kurs haqida fikringizni yozing..."
                  />
                  <Button type="submit" size="sm">{t.common.submit}</Button>
                </div>
              </form>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {detail.reviews.map((r) => (
                  <div key={r.id} className="py-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{r.userName}</span>
                      <span className="text-amber-500 font-mono">{r.rating}/5</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{r.comment}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="lg:col-span-4 space-y-4">
            <Card className="p-5">
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatUzs(detail.course.priceUzs, lang)}
              </p>
              {detail.enrollment && (
                <div className="mt-3">
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${detail.enrollment.progressPercent}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {detail.enrollment.progressPercent}% {t.common.completed.toLowerCase()}
                  </p>
                </div>
              )}
              <div className="mt-4 flex gap-2">
                {!detail.enrollment || !hasCourseAccess ? (
                  <Button className="flex-1" onClick={handleEnroll}>{t.common.enroll}</Button>
                ) : (
                  <Button className="flex-1" variant="outline" disabled>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Yozilgan
                  </Button>
                )}
                <Button variant="outline" onClick={handleBookmark} aria-label="Bookmark">
                  <Bookmark className={`h-4 w-4 ${detail.enrollment?.bookmarked ? 'fill-indigo-600 text-indigo-600' : ''}`} />
                </Button>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Modullar ({groupedModules.length}) · Darslar ({detail.lessons.length})
                </span>
                {isAdminOrOwner && (
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowAddModule(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Modul
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLesModuleId(detail.modules?.[0]?.id || '');
                        setShowAddLesson(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Dars
                    </button>
                  </div>
                )}
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[620px] overflow-y-auto">
                {groupedModules.map(({ module: mod, lessons: modLessons }) => {
                  const modDone = modLessons.filter((l) => doneIds.has(l.id)).length;
                  return (
                    <div key={mod.id}>
                      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 leading-snug">
                          {pickLocalized(lang, mod, 'title')}
                        </p>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                          {modDone}/{modLessons.length}
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {modLessons.length === 0 ? (
                          <p className="px-4 py-2.5 text-[11px] text-slate-400">Hozircha dars yo‘q</p>
                        ) : (
                          modLessons.map((les) => {
                            const isDone = doneIds.has(les.id);
                            const isActive = activeLesson?.id === les.id;
                            const locked = Boolean(
                              les.isLocked ?? (!les.isFreePreview && !hasCourseAccess)
                            );
                            return (
                              <button
                                key={les.id}
                                type="button"
                                onClick={() => setActiveLesson(les)}
                                className={`w-full px-4 py-3 text-left flex items-start gap-2.5 transition-colors ${
                                  isActive
                                    ? 'bg-indigo-50 dark:bg-indigo-950/40'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                }`}
                              >
                                {isDone ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                                ) : locked ? (
                                  <Lock className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                                ) : les.type === 'video' ? (
                                  <PlayCircle className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                                ) : (
                                  <FileText className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug">
                                    {pickLocalized(lang, les, 'title')}
                                  </p>
                                  <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                    {les.durationMinutes} {t.common.minutes} · +{les.xpReward} XP
                                    {les.isFreePreview ? ' · Bepul ko‘rish' : ''}
                                  </p>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>

        <Modal open={showAddLesson} title="Yangi dars qo‘shish" onClose={() => setShowAddLesson(false)}>
          <form onSubmit={handleAddLesson} className="space-y-3.5">
            <Input
              required
              value={lesTitle}
              onChange={(e) => setLesTitle(e.target.value)}
              placeholder="Dars mavzusi"
            />
            {detail.modules.length > 0 && (
              <Select value={lesModuleId} onChange={(e) => setLesModuleId(e.target.value)}>
                {detail.modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.titleUz}
                  </option>
                ))}
              </Select>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Select value={lesType} onChange={(e) => setLesType(e.target.value as 'text' | 'video' | 'pdf')}>
                <option value="text">Matnli dars (Markdown)</option>
                <option value="video">Video dars (Embed)</option>
                <option value="pdf">Qo‘llanma / PDF</option>
              </Select>
              <Input
                type="number"
                min={5}
                max={240}
                value={lesDuration}
                onChange={(e) => setLesDuration(Number(e.target.value))}
                placeholder="Daqiqa"
              />
            </div>
            {lesType === 'video' && (
              <Input
                value={lesVideoUrl}
                onChange={(e) => setLesVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/embed/..."
              />
            )}
            <Textarea
              required
              rows={6}
              value={lesContent}
              onChange={(e) => setLesContent(e.target.value)}
              placeholder="Dars matni (Markdown qo‘llab-quvvatlanadi: ## Sarlavha, **qalin**, jadval, kod blok...)"
            />
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={lesFreePreview}
                onChange={(e) => setLesFreePreview(e.target.checked)}
                className="rounded border-slate-300"
              />
              Bepul tanishuv darsi (hamma ko‘ra olsin)
            </label>
            <Button type="submit" className="w-full">
              {t.common.create}
            </Button>
          </form>
        </Modal>

        <Modal open={showAddModule} title="Yangi modul qo‘shish" onClose={() => setShowAddModule(false)}>
          <form onSubmit={handleAddModule} className="space-y-4">
            <Input
              required
              value={modTitle}
              onChange={(e) => setModTitle(e.target.value)}
              placeholder="Modul nomi (masalan: 4-modul: Amaliy loyiha)"
            />
            <Button type="submit" className="w-full">
              {t.common.create}
            </Button>
          </form>
        </Modal>

        <PdfViewerModal
          open={Boolean(pdfPreview)}
          title={pdfPreview?.title || ''}
          pdfPath={pdfPreview?.path || null}
          onClose={() => setPdfPreview(null)}
          onToast={onToast}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.courses}
        subtitle="Matematika, Fizika, Dasturlash, Sun’iy Intellekt va Imtihon tayyorgarligi"
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" />
              Yangi kurs
            </Button>
          ) : undefined
        }
      />

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadCatalog()}
            placeholder="Kurs nomi yoki o'qituvchi..."
            className="pl-10"
          />
        </div>
        <Select value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)} className="md:w-52">
          <option value="all">{t.common.all}</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.slug}>
              {pickLocalized(lang, cat, 'name')}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 shrink-0">
          {['all', 'free', 'paid'].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPricing(p)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                pricing === p ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              {p === 'all' ? t.common.all : p === 'free' ? t.common.free : t.common.premium}
            </button>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={loadCatalog}>
          Qidirish
        </Button>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500 py-10">{t.common.loading}</div>
      ) : courses.length === 0 ? (
        <EmptyState title={t.common.empty} description="Qidiruv shartlarini o‘zgartirib ko‘ring." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {courses.map((course) => (
            <Card
              key={course.id}
              onClick={() => openCourse(course.id)}
              className="overflow-hidden cursor-pointer hover:border-indigo-400/70 transition-colors flex flex-col"
            >
              <div className="aspect-[16/10] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <SmartImage
                  src={course.thumbnailUrl}
                  alt={pickLocalized(lang, course, 'title')}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {course.gradeRange} · {course.level} · {course.lessonCount || 0} dars
                  </p>
                  <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                    {pickLocalized(lang, course, 'title')}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {pickLocalized(lang, course, 'description')}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 truncate">{course.instructorName}</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0">
                    {formatUzs(course.priceUzs, lang)}
                  </span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={showCreate} title="Yangi kurs yaratish" onClose={() => setShowCreate(false)}>
        <form onSubmit={handleCreateCourse} className="space-y-4">
          <Input required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Kurs nomi" />
          <Textarea required rows={3} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Kurs tavsifi" />
          <div className="grid grid-cols-2 gap-3">
            <Select value={newCat} onChange={(e) => setNewCat(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>{c.nameUz}</option>
              ))}
            </Select>
            <Select value={newLevel} onChange={(e) => setNewLevel(e.target.value as 'beginner' | 'intermediate' | 'advanced')}>
              <option value="beginner">Boshlang‘ich</option>
              <option value="intermediate">O‘rta</option>
              <option value="advanced">Yuqori</option>
            </Select>
          </div>
          <Input
            type="number"
            min={0}
            value={newPrice}
            onChange={(e) => setNewPrice(Number(e.target.value))}
            placeholder="Narx (UZS, 0 = bepul)"
          />
          <Button type="submit" className="w-full">{t.common.create}</Button>
        </form>
      </Modal>
    </div>
  );
}

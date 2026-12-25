import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import { apiFetch, ApiError } from '../api/client';
import { AuthUser, Language } from '../types';
import { Button, Card, EmptyState, Input, Modal, PageHeader, Select, Skeleton, Textarea } from '../components/ui/Primitives';
import { NavKey } from '../lib/i18n';

interface RolePanelProps {
  user: AuthUser;
  lang: Language;
  onNavigate: (view: NavKey) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

interface TeacherOverview {
  user: {
    id: string;
    fullName: string;
    role: string;
    roleApprovalStatus?: string | null;
  };
  summary: {
    coursesCount: number;
    publishedCoursesCount: number;
    lessonsCount: number;
    booksCount: number;
    videosCount: number;
    quizzesCount: number;
    quizAttemptsCount: number;
    enrollmentsCount: number;
    completedEnrollmentsCount: number;
    avgRating: number;
  };
  courses: Array<{
    id: string;
    titleUz: string;
    level: string;
    isPremium: boolean;
    enrolledCount: number;
    ratingAvg: number;
    isPublished?: boolean;
    lessonCount?: number;
  }>;
  books: Array<{
    id: string;
    titleUz: string;
    author: string;
    pages: number;
    isPremium: boolean;
  }>;
  videos: Array<{
    id: string;
    titleUz: string;
    durationMinutes: number;
    viewsCount?: number;
    isPremium: boolean;
  }>;
  quizzes: Array<{
    id: string;
    title: string;
    subject: string;
    difficulty: string;
    questionCount?: number;
  }>;
  recentReviews: Array<{
    id: string;
    userName?: string;
    rating: number;
    comment: string;
    createdAt: string;
  }>;
}

interface MentorOverview {
  profile: {
    id: string;
    userId: string;
    fullName?: string;
    title?: string;
    bio?: string;
    availability: 'available' | 'busy' | 'offline';
    rating?: number;
    sessionsCompleted?: number;
  } | null;
  summary: {
    pendingRequests: number;
    acceptedRequests: number;
    declinedRequests: number;
    activeChats: number;
    sessionsCompleted: number;
    rating: number;
  };
  requests: Array<{
    id: string;
    studentName?: string;
    studentEmail?: string;
    topic?: string;
    message?: string;
    status: 'pending' | 'accepted' | 'declined';
    replyMessage?: string;
    createdAt: string;
  }>;
  chats: Array<{
    id: string;
    studentName?: string;
    topic?: string;
    lastMessage?: string;
    updatedAt?: string;
  }>;
}

interface ModeratorOverview {
  summary: {
    openReports: number;
    resolvedReports: number;
    dismissedReports: number;
    announcementsCount: number;
    reviewsCount: number;
    pendingRoleRequests: number;
    totalUsers: number;
  };
  reports: Array<{
    id: string;
    reason?: string;
    description?: string;
    targetType?: string;
    targetId?: string;
    reporterName?: string;
    status: 'open' | 'resolved' | 'dismissed';
    createdAt: string;
  }>;
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    audience?: string;
    category?: string;
    isPinned?: boolean;
    createdAt: string;
  }>;
  recentReviews: Array<{
    id: string;
    userName?: string;
    courseTitle?: string;
    rating: number;
    comment: string;
    createdAt: string;
  }>;
  users: Array<{
    id: string;
    fullName: string;
    email: string;
    role: string;
    status?: string;
    requestedRole?: string | null;
    roleApprovalStatus?: string | null;
  }>;
}

const fmtDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('uz-UZ', { day: '2-digit', month: 'short', year: 'numeric' });
};

function StatTile({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string | number;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}) {
  return (
    <Card className="p-4 border-slate-800 bg-slate-900/90">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-400">{label}</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-50 tabular-nums">{value}</p>
        </div>
        <div className={`p-2 rounded-lg border ${accent}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
    </Card>
  );
}

/* ============================================================================
 * TEACHER / COURSE_CREATOR PANEL
 * ========================================================================== */
export const TeacherPanel: React.FC<RolePanelProps> = ({ user, onNavigate, onToast }) => {
  const [data, setData] = useState<TeacherOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'courses' | 'books' | 'videos' | 'quizzes' | 'reviews'>('courses');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<TeacherOverview>('/api/roles/teacher/overview');
      setData(res);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'O‘qituvchi panelini yuklab bo‘lmadi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="O‘qituvchi paneli"
        subtitle={`${user.fullName} — kurslar, darsliklar, videolar, testlar va talabalar fikrlari boshqaruvi`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load}>
              <RefreshCw className="w-3.5 h-3.5" /> Yangilash
            </Button>
            <Button size="sm" onClick={() => onNavigate('courses')}>
              <BookMarked className="w-3.5 h-3.5" /> Kurslar bo‘limi
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('quizzes')}>
              <ClipboardList className="w-3.5 h-3.5" /> Testlar
            </Button>
          </>
        }
      />

      {data?.user.roleApprovalStatus === 'pending' && (
        <div className="rounded-xl border border-amber-800/80 bg-amber-950/40 px-4 py-3 text-sm text-amber-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>O‘qituvchi profilingiz admin tasdig‘ini kutmoqda. Tasdiqlangach barcha kontent yuklash imkoniyatlari ochiladi.</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : !data ? (
        <EmptyState
          icon={BookMarked}
          title="Ma’lumot yuklanmadi"
          description="Qayta urinish tugmasini bosing."
          action={<Button size="sm" onClick={load}>Qayta yuklash</Button>}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile label="Kurslar" value={data.summary.coursesCount} icon={GraduationCap} accent="bg-indigo-500/10 border-indigo-500/30 text-indigo-300" />
            <StatTile label="Darslar" value={data.summary.lessonsCount} icon={BookOpen} accent="bg-sky-500/10 border-sky-500/30 text-sky-300" />
            <StatTile label="Yozilgan talabalar" value={data.summary.enrollmentsCount} icon={Users} accent="bg-emerald-500/10 border-emerald-500/30 text-emerald-300" />
            <StatTile label="O‘rtacha reyting" value={data.summary.avgRating ? data.summary.avgRating.toFixed(1) : '—'} icon={Star} accent="bg-amber-500/10 border-amber-500/30 text-amber-300" />
            <StatTile label="Chop etilgan kurs" value={data.summary.publishedCoursesCount} icon={CheckCircle2} accent="bg-teal-500/10 border-teal-500/30 text-teal-300" />
            <StatTile label="Tugatgan talabalar" value={data.summary.completedEnrollmentsCount} icon={UserCheck} accent="bg-violet-500/10 border-violet-500/30 text-violet-300" />
            <StatTile label="Kitoblar / Videolar" value={`${data.summary.booksCount} / ${data.summary.videosCount}`} icon={Video} accent="bg-cyan-500/10 border-cyan-500/30 text-cyan-300" />
            <StatTile label="Testlar / Urinishlar" value={`${data.summary.quizzesCount} / ${data.summary.quizAttemptsCount}`} icon={ClipboardList} accent="bg-rose-500/10 border-rose-500/30 text-rose-300" />
          </div>

          <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
            {([
              ['courses', `Kurslar (${data.courses.length})`],
              ['books', `Kitoblar (${data.books.length})`],
              ['videos', `Videolar (${data.videos.length})`],
              ['quizzes', `Testlar (${data.quizzes.length})`],
              ['reviews', `Sharhlar (${data.recentReviews.length})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  tab === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'courses' && (
            data.courses.length === 0 ? (
              <EmptyState icon={GraduationCap} title="Hozircha kurslar yo‘q" description="Kurslar bo‘limidan yangi kurs qo‘shishingiz mumkin." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.courses.map((c) => (
                  <Card key={c.id} className="p-4 border-slate-800 bg-slate-900/90 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100">{c.titleUz}</h3>
                        <p className="text-xs text-slate-400 mt-0.5 capitalize">{c.level} · {c.isPremium ? 'Premium' : 'Bepul'}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-medium border ${c.isPublished === false ? 'border-amber-800 bg-amber-950/60 text-amber-300' : 'border-emerald-800 bg-emerald-950/60 text-emerald-300'}`}>
                        {c.isPublished === false ? 'Qoralama' : 'Faol'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
                      <span>{c.enrolledCount} talaba</span>
                      <span>Reyting: {c.ratingAvg ? c.ratingAvg.toFixed(1) : '—'}</span>
                    </div>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'books' && (
            data.books.length === 0 ? (
              <EmptyState icon={BookOpen} title="Kitoblar yo‘q" description="Kutubxonaga AI yoki dasturlash darsliklarini qo‘shing." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.books.map((b) => (
                  <Card key={b.id} className="p-4 border-slate-800 bg-slate-900/90">
                    <h3 className="text-sm font-semibold text-slate-100">{b.titleUz}</h3>
                    <p className="text-xs text-slate-400 mt-1">{b.author} · {b.pages} bet</p>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className={b.isPremium ? 'text-amber-300' : 'text-emerald-300'}>
                        {b.isPremium ? 'Premium (10 bet bepul)' : 'To‘liq bepul'}
                      </span>
                      <button type="button" onClick={() => onNavigate('library')} className="text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer">
                        Ochish
                      </button>
                    </div>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'videos' && (
            data.videos.length === 0 ? (
              <EmptyState icon={Video} title="Video darslar yo‘q" description="Video bo‘limida yangi darslarni ko‘rish mumkin." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.videos.map((v) => (
                  <Card key={v.id} className="p-4 border-slate-800 bg-slate-900/90 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">{v.titleUz}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{v.durationMinutes} daqiqa · {v.viewsCount || 0} ko‘rish</p>
                    </div>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded border ${v.isPremium ? 'border-amber-800 text-amber-300 bg-amber-950/50' : 'border-emerald-800 text-emerald-300 bg-emerald-950/50'}`}>
                      {v.isPremium ? 'Premium' : 'Bepul'}
                    </span>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'quizzes' && (
            data.quizzes.length === 0 ? (
              <EmptyState icon={ClipboardList} title="Testlar yo‘q" description="Testlar bo‘limida yangi savollar yarating." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.quizzes.map((q) => (
                  <Card key={q.id} className="p-4 border-slate-800 bg-slate-900/90">
                    <h3 className="text-sm font-semibold text-slate-100">{q.title}</h3>
                    <p className="text-xs text-slate-400 mt-1">{q.subject} · {q.difficulty} · {q.questionCount || 0} savol</p>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'reviews' && (
            data.recentReviews.length === 0 ? (
              <EmptyState icon={Star} title="Hozircha sharhlar yo‘q" description="Talabalarning kurslaringizga qoldirgan baholari shu yerda chiqadi." />
            ) : (
              <div className="space-y-3">
                {data.recentReviews.map((r) => (
                  <Card key={r.id} className="p-4 border-slate-800 bg-slate-900/90">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-100">{r.userName || 'Talaba'}</p>
                      <span className="text-xs text-amber-300 font-medium">{r.rating} / 5 · {fmtDate(r.createdAt)}</span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{r.comment}</p>
                  </Card>
                ))}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
};

/* ============================================================================
 * MENTOR PANEL
 * ========================================================================== */
export const MentorPanel: React.FC<RolePanelProps> = ({ user, onNavigate, onToast }) => {
  const [data, setData] = useState<MentorOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [availability, setAvailability] = useState<'available' | 'busy' | 'offline'>('available');
  const [title, setTitle] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<MentorOverview>('/api/roles/mentor/overview');
      setData(res);
      if (res.profile) {
        setAvailability(res.profile.availability || 'available');
        setTitle(res.profile.title || '');
        setBio(res.profile.bio || '');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Mentor panelini yuklab bo‘lmadi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/roles/mentor/availability', {
        method: 'PATCH',
        body: JSON.stringify({ availability, title: title.trim() || undefined, bio: bio.trim() || undefined }),
      });
      onToast('Mentor holati va profil yangilandi.', 'success');
      await load();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Saqlashda xatolik.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const respond = async (id: string, action: 'accept' | 'decline') => {
    setBusyReqId(id);
    try {
      await apiFetch(`/api/roles/mentor/requests/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action, replyMessage: (replyMap[id] || '').trim() || undefined }),
      });
      onToast(action === 'accept' ? 'So‘rov qabul qilindi.' : 'So‘rov rad etildi.', 'success');
      await load();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Amalni bajarib bo‘lmadi.', 'error');
    } finally {
      setBusyReqId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mentor paneli"
        subtitle={`${user.fullName} — shogirdlar so‘rovlari, holat va faol suhbatlar boshqaruvi`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load}>
              <RefreshCw className="w-3.5 h-3.5" /> Yangilash
            </Button>
            <Button size="sm" onClick={() => onNavigate('mentors')}>
              <MessageSquare className="w-3.5 h-3.5" /> Suhbatlarga o‘tish
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : !data ? (
        <EmptyState icon={UserCheck} title="Ma’lumot yuklanmadi" action={<Button size="sm" onClick={load}>Qayta yuklash</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <StatTile label="Kutilayotgan so‘rovlar" value={data.summary.pendingRequests} icon={ClipboardList} accent="bg-amber-500/10 border-amber-500/30 text-amber-300" />
            <StatTile label="Qabul qilingan" value={data.summary.acceptedRequests} icon={CheckCircle2} accent="bg-emerald-500/10 border-emerald-500/30 text-emerald-300" />
            <StatTile label="Faol chatlar" value={data.summary.activeChats} icon={MessageSquare} accent="bg-indigo-500/10 border-indigo-500/30 text-indigo-300" />
            <StatTile label="O‘tkazilgan sessiyalar" value={data.summary.sessionsCompleted} icon={GraduationCap} accent="bg-sky-500/10 border-sky-500/30 text-sky-300" />
            <StatTile label="Rad etilgan" value={data.summary.declinedRequests} icon={XCircle} accent="bg-rose-500/10 border-rose-500/30 text-rose-300" />
            <StatTile label="Reyting" value={data.summary.rating ? data.summary.rating.toFixed(1) : '—'} icon={Star} accent="bg-violet-500/10 border-violet-500/30 text-violet-300" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="p-5 border-slate-800 bg-slate-900/90 lg:col-span-1">
              <h2 className="text-sm font-semibold text-slate-100 mb-4">Holat va profil</h2>
              <form onSubmit={saveProfile} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Bandlik holati</label>
                  <Select value={availability} onChange={(e) => setAvailability(e.target.value as 'available' | 'busy' | 'offline')}>
                    <option value="available">Bo‘sh (qabul qilaman)</option>
                    <option value="busy">Band</option>
                    <option value="offline">Oflayn</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Yo‘nalish / Lavozim</label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Masalan: AI & Python Mentori" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Qisqa bio</label>
                  <Textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={4} maxLength={400} placeholder="Talabalarga qanday yordam bera olasiz..." />
                </div>
                <Button type="submit" disabled={saving} className="w-full" size="sm">
                  {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                </Button>
              </form>
            </Card>

            <Card className="p-5 border-slate-800 bg-slate-900/90 lg:col-span-2 space-y-4">
              <h2 className="text-sm font-semibold text-slate-100">Mentorlik so‘rovlari ({data.requests.length})</h2>
              {data.requests.length === 0 ? (
                <EmptyState icon={Users} title="Hozircha so‘rovlar yo‘q" description="Talabalar sizga murojaat qilganda shu yerda ko‘rinadi." />
              ) : (
                <div className="space-y-3">
                  {data.requests.map((r) => (
                    <div key={r.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-100">{r.studentName || 'Talaba'}</p>
                          <p className="text-xs text-slate-400">{r.topic || 'Umumiy konsultatsiya'} · {fmtDate(r.createdAt)}</p>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                          r.status === 'accepted'
                            ? 'border-emerald-800 bg-emerald-950/60 text-emerald-300'
                            : r.status === 'declined'
                            ? 'border-rose-800 bg-rose-950/60 text-rose-300'
                            : 'border-amber-800 bg-amber-950/60 text-amber-300'
                        }`}>
                          {r.status === 'accepted' ? 'Qabul qilingan' : r.status === 'declined' ? 'Rad etilgan' : 'Kutilmoqda'}
                        </span>
                      </div>
                      {r.message && <p className="text-xs text-slate-300 leading-relaxed">{r.message}</p>}
                      {r.status === 'pending' && (
                        <div className="pt-2 space-y-2">
                          <Input
                            value={replyMap[r.id] || ''}
                            onChange={(e) => setReplyMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                            placeholder="Ixtiyoriy javob xabari..."
                          />
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              disabled={busyReqId === r.id}
                              onClick={() => respond(r.id, 'accept')}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Qabul qilish
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busyReqId === r.id}
                              onClick={() => respond(r.id, 'decline')}
                            >
                              <XCircle className="w-3.5 h-3.5" /> Rad etish
                            </Button>
                          </div>
                        </div>
                      )}
                      {r.replyMessage && (
                        <p className="text-xs text-indigo-300 border-t border-slate-800 pt-2">Javobingiz: {r.replyMessage}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

/* ============================================================================
 * MODERATOR PANEL
 * ========================================================================== */
export const ModeratorPanel: React.FC<RolePanelProps> = ({ user, onNavigate, onToast }) => {
  const [data, setData] = useState<ModeratorOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'reports' | 'announcements' | 'reviews' | 'users'>('reports');
  const [annOpen, setAnnOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<'all' | 'students' | 'teachers' | 'mentors'>('all');
  const [annCategory, setAnnCategory] = useState<'announcement' | 'platform' | 'olympiad' | 'tip' | 'release'>('platform');
  const [annPinned, setAnnPinned] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ModeratorOverview>('/api/roles/moderator/overview');
      setData(res);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Moderator panelini yuklab bo‘lmadi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const resolveReport = async (id: string, status: 'resolved' | 'dismissed') => {
    try {
      await apiFetch(`/api/roles/moderator/reports/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      onToast(status === 'resolved' ? 'Shikoyat hal qilindi.' : 'Shikoyat yopildi.', 'success');
      await load();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Xatolik yuz berdi.', 'error');
    }
  };

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiFetch('/api/roles/moderator/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle.trim(),
          body: annBody.trim(),
          audience: annAudience,
          category: annCategory,
          isPinned: annPinned,
        }),
      });
      onToast('Yangilik / e’lon chop etildi.', 'success');
      setAnnOpen(false);
      setAnnTitle('');
      setAnnBody('');
      setAnnPinned(false);
      await load();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'E’lon yaratib bo‘lmadi.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const deleteAnnouncement = async (id: string) => {
    try {
      await apiFetch(`/api/roles/moderator/announcements/${id}`, { method: 'DELETE' });
      onToast('E’lon o‘chirildi.', 'success');
      await load();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'O‘chirib bo‘lmadi.', 'error');
    }
  };

  const deleteReview = async (id: string) => {
    try {
      await apiFetch(`/api/roles/moderator/reviews/${id}`, { method: 'DELETE' });
      onToast('Sharh o‘chirildi.', 'success');
      await load();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Sharhni o‘chirib bo‘lmadi.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Moderator paneli"
        subtitle={`${user.fullName} — shikoyatlar, sharhlar, e’lonlar va xavfsizlik nazorati`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load}>
              <RefreshCw className="w-3.5 h-3.5" /> Yangilash
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('news')}>
              <Megaphone className="w-3.5 h-3.5" /> Yangiliklar
            </Button>
            <Button size="sm" onClick={() => setAnnOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Yangi e’lon
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : !data ? (
        <EmptyState icon={ShieldCheck} title="Ma’lumot yuklanmadi" action={<Button size="sm" onClick={load}>Qayta yuklash</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile label="Ochiq shikoyatlar" value={data.summary.openReports} icon={AlertTriangle} accent="bg-amber-500/10 border-amber-500/30 text-amber-300" />
            <StatTile label="Hal qilingan" value={data.summary.resolvedReports} icon={CheckCircle2} accent="bg-emerald-500/10 border-emerald-500/30 text-emerald-300" />
            <StatTile label="E’lonlar soni" value={data.summary.announcementsCount} icon={Megaphone} accent="bg-indigo-500/10 border-indigo-500/30 text-indigo-300" />
            <StatTile label="Kutilayotgan rollar" value={data.summary.pendingRoleRequests} icon={UserCheck} accent="bg-sky-500/10 border-sky-500/30 text-sky-300" />
          </div>

          <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
            {([
              ['reports', `Shikoyatlar (${data.reports.length})`],
              ['announcements', `E’lonlar (${data.announcements.length})`],
              ['reviews', `Sharhlar (${data.recentReviews.length})`],
              ['users', `Foydalanuvchilar (${data.users.length})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  tab === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'reports' && (
            data.reports.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="Shikoyatlar yo‘q" description="Platformada hozircha ochiq shikoyat mavjud emas." />
            ) : (
              <div className="space-y-3">
                {data.reports.map((rep) => (
                  <Card key={rep.id} className="p-4 border-slate-800 bg-slate-900/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-100">{rep.reason || 'Shikoyat'}</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {rep.description || rep.targetType || 'Kontent'} · {fmtDate(rep.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {rep.status === 'open' ? (
                        <>
                          <Button size="sm" onClick={() => resolveReport(rep.id, 'resolved')}>Hal qilindi</Button>
                          <Button size="sm" variant="outline" onClick={() => resolveReport(rep.id, 'dismissed')}>Bekor</Button>
                        </>
                      ) : (
                        <span className="text-xs font-medium text-emerald-300 capitalize">{rep.status}</span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'announcements' && (
            data.announcements.length === 0 ? (
              <EmptyState icon={Megaphone} title="E’lonlar yo‘q" description="Yangi e’lon yaratish tugmasini bosing." />
            ) : (
              <div className="space-y-3">
                {data.announcements.map((a) => (
                  <Card key={a.id} className="p-4 border-slate-800 bg-slate-900/90 flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        {a.isPinned && <Pin className="w-3.5 h-3.5 text-amber-400" />}
                        <h3 className="text-sm font-semibold text-slate-100">{a.title}</h3>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">{a.body}</p>
                      <p className="text-[11px] text-slate-500 mt-1.5">{a.category || 'platform'} · {a.audience || 'all'} · {fmtDate(a.createdAt)}</p>
                    </div>
                    <Button size="sm" variant="danger" onClick={() => deleteAnnouncement(a.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'reviews' && (
            data.recentReviews.length === 0 ? (
              <EmptyState icon={Star} title="Sharhlar yo‘q" />
            ) : (
              <div className="space-y-3">
                {data.recentReviews.map((rev) => (
                  <Card key={rev.id} className="p-4 border-slate-800 bg-slate-900/90 flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-100">{rev.userName || 'Foydalanuvchi'} · {rev.rating}/5</p>
                      <p className="text-xs text-slate-300 mt-1">{rev.comment}</p>
                      <p className="text-[11px] text-slate-500 mt-1">{fmtDate(rev.createdAt)}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => deleteReview(rev.id)}>
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    </Button>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'users' && (
            <Card className="border-slate-800 bg-slate-900/90 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Foydalanuvchi</th>
                    <th className="px-4 py-3 font-medium">Email</th>
                    <th className="px-4 py-3 font-medium">Rol</th>
                    <th className="px-4 py-3 font-medium">Holat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.users.slice(0, 60).map((u) => (
                    <tr key={u.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 text-slate-100 font-medium">{u.fullName}</td>
                      <td className="px-4 py-2.5 text-slate-400">{u.email}</td>
                      <td className="px-4 py-2.5 text-indigo-300">{u.role}</td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {u.roleApprovalStatus === 'pending' ? 'Tasdiq kutilmoqda' : u.status || 'active'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Yangi yangilik / e’lon yaratish">
        <form onSubmit={createAnnouncement} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Sarlavha</label>
            <Input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} minLength={3} maxLength={160} required placeholder="Masalan: Yangi AI olimpiadasi" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Matn</label>
            <Textarea value={annBody} onChange={(e) => setAnnBody(e.target.value)} minLength={10} maxLength={3000} rows={5} required placeholder="Yangilik tafsilotlari..." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Auditoriya</label>
              <Select value={annAudience} onChange={(e) => setAnnAudience(e.target.value as 'all' | 'students' | 'teachers' | 'mentors')}>
                <option value="all">Barchaga</option>
                <option value="students">Talabalarga</option>
                <option value="teachers">O‘qituvchilarga</option>
                <option value="mentors">Mentorlarga</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Toifa</label>
              <Select value={annCategory} onChange={(e) => setAnnCategory(e.target.value as 'announcement' | 'platform' | 'olympiad' | 'tip' | 'release')}>
                <option value="platform">Platforma</option>
                <option value="olympiad">Olimpiada</option>
                <option value="release">Yangilanish</option>
                <option value="tip">Maslahat</option>
                <option value="announcement">E’lon</option>
              </Select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" checked={annPinned} onChange={(e) => setAnnPinned(e.target.checked)} className="rounded border-slate-700 bg-slate-950" />
            Yuqoriga qadab qo‘yish (Pinned)
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAnnOpen(false)}>Bekor qilish</Button>
            <Button type="submit" disabled={creating}>{creating ? 'Saqlanmoqda...' : 'Chop etish'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

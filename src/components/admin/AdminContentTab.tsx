import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Edit3,
  Eye,
  EyeOff,
  FileQuestion,
  GraduationCap,
  Search,
  Trash2,
  Trophy,
  Video,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import { formatUzs } from '../../lib/utils';
import { Button, Card, EmptyState, Input, Modal, Select } from '../ui/Primitives';

interface AdminCourseRow {
  id: string;
  titleUz: string;
  categorySlug: string;
  instructorName: string;
  level: string;
  priceUzs: number;
  isPremium: boolean;
  isPublished: boolean;
  enrolledCount: number;
  ratingAvg: number;
  moduleCount: number;
  lessonCount: number;
}

interface AdminBookRow {
  id: string;
  titleUz: string;
  author: string;
  categorySlug: string;
  pages: number;
  grade: string;
  isPremium: boolean;
}

interface AdminVideoRow {
  id: string;
  titleUz: string;
  subject: string;
  teacherName: string;
  durationMinutes: number;
  views: number;
  isPremium: boolean;
}

interface AdminQuizRow {
  id: string;
  title: string;
  subject: string;
  grade: string;
  difficulty: string;
  questionCount: number;
  attemptsCount: number;
  isAIGenerated: boolean;
  isPremium: boolean;
}

interface AdminCompRow {
  id: string;
  titleUz: string;
  categorySlug: string;
  difficulty: string;
  status: 'upcoming' | 'live' | 'finished';
  registeredCount: number;
  maxParticipants: number;
}

interface ContentPayload {
  courses: AdminCourseRow[];
  books: AdminBookRow[];
  videos: AdminVideoRow[];
  quizzes: AdminQuizRow[];
  competitions: AdminCompRow[];
}

type SubTab = 'courses' | 'books' | 'videos' | 'quizzes' | 'competitions';

export function AdminContentTab({
  isFullAdmin,
  onChanged,
  onToast,
}: {
  isFullAdmin: boolean;
  onChanged: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [subTab, setSubTab] = useState<SubTab>('courses');
  const [data, setData] = useState<ContentPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [editCourse, setEditCourse] = useState<AdminCourseRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: SubTab; id: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadContent() {
    setLoading(true);
    try {
      const res = await apiFetch<ContentPayload>('/api/admin/content');
      setData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Kontent ro‘yxati yuklanmadi', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadContent();
  }, []);

  async function updateCourse(id: string, payload: Partial<Pick<AdminCourseRow, 'isPublished' | 'isPremium' | 'priceUzs' | 'titleUz'>>) {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/courses/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      onToast('Kurs yangilandi', 'success');
      setEditCourse(null);
      await loadContent();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function updateCompetitionStatus(id: string, status: AdminCompRow['status']) {
    try {
      await apiFetch(`/api/admin/competitions/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      onToast('Musobaqa holati yangilandi', 'success');
      await loadContent();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/${confirmDelete.kind}/${confirmDelete.id}`, {
        method: 'DELETE',
      });
      onToast(`O‘chirildi: ${confirmDelete.title}`, 'success');
      setConfirmDelete(null);
      await loadContent();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi', 'error');
    } finally {
      setBusy(false);
    }
  }

  const q = query.trim().toLowerCase();
  const filteredCourses = (data?.courses || []).filter(
    (c) => !q || `${c.titleUz} ${c.instructorName} ${c.categorySlug}`.toLowerCase().includes(q)
  );
  const filteredBooks = (data?.books || []).filter(
    (b) => !q || `${b.titleUz} ${b.author} ${b.categorySlug}`.toLowerCase().includes(q)
  );
  const filteredVideos = (data?.videos || []).filter(
    (v) => !q || `${v.titleUz} ${v.subject} ${v.teacherName}`.toLowerCase().includes(q)
  );
  const filteredQuizzes = (data?.quizzes || []).filter(
    (qz) => !q || `${qz.title} ${qz.subject} ${qz.grade}`.toLowerCase().includes(q)
  );
  const filteredComps = (data?.competitions || []).filter(
    (c) => !q || `${c.titleUz} ${c.categorySlug} ${c.status}`.toLowerCase().includes(q)
  );

  const tabs: Array<{ id: SubTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'courses', label: 'Kurslar', count: data?.courses.length || 0, icon: GraduationCap },
    { id: 'books', label: 'Kitoblar', count: data?.books.length || 0, icon: BookOpen },
    { id: 'videos', label: 'Videolar', count: data?.videos.length || 0, icon: Video },
    { id: 'quizzes', label: 'Testlar', count: data?.quizzes.length || 0, icon: FileQuestion },
    { id: 'competitions', label: 'Olimpiadalar', count: data?.competitions.length || 0, icon: Trophy },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 overflow-x-auto">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  subTab === t.id ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
                <span className="font-mono text-[10px] opacity-70 tabular-nums">{t.count}</span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kontent qidirish..."
            className="pl-8 py-1.5 text-xs"
          />
        </div>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-xs text-slate-500">Kontent yuklanmoqda...</Card>
      ) : subTab === 'courses' ? (
        filteredCourses.length === 0 ? (
          <EmptyState icon={GraduationCap} title="Kurslar topilmadi" description="Qidiruv so‘zini o‘zgartirib ko‘ring." />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3">Kurs</th>
                  <th className="text-left px-4 py-3">Tarkib</th>
                  <th className="text-right px-4 py-3">Narx</th>
                  <th className="text-right px-4 py-3">O‘quvchilar</th>
                  <th className="text-left px-4 py-3">Holat</th>
                  {isFullAdmin && <th className="text-right px-4 py-3">Amallar</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCourses.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{c.titleUz}</p>
                      <p className="text-xs text-slate-500">{c.instructorName} · {c.categorySlug}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {c.moduleCount} modul · {c.lessonCount} dars
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                      {c.priceUzs > 0 ? formatUzs(c.priceUzs) : 'Bepul'}
                      {c.isPremium && <span className="block text-[10px] text-amber-600 dark:text-amber-400 font-sans font-semibold">Premium</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{c.enrolledCount}</td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <span className={c.isPublished ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'}>
                        {c.isPublished ? 'Nashrda' : 'Yashirin'}
                      </span>
                    </td>
                    {isFullAdmin && (
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <Button size="sm" variant="outline" onClick={() => setEditCourse({ ...c })} title="Tahrirlash">
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateCourse(c.id, { isPublished: !c.isPublished })}
                          title={c.isPublished ? 'Yashirish' : 'Nashr qilish'}
                        >
                          {c.isPublished ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setConfirmDelete({ kind: 'courses', id: c.id, title: c.titleUz })}
                          title="O‘chirish"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : subTab === 'books' ? (
        filteredBooks.length === 0 ? (
          <EmptyState icon={BookOpen} title="Kitoblar topilmadi" />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3">Kitob</th>
                  <th className="text-left px-4 py-3">Sinf / Bo‘lim</th>
                  <th className="text-right px-4 py-3">Sahifa</th>
                  <th className="text-left px-4 py-3">Tur</th>
                  {isFullAdmin && <th className="text-right px-4 py-3">Amal</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredBooks.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{b.titleUz}</p>
                      <p className="text-xs text-slate-500">{b.author}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{b.grade} · {b.categorySlug}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{b.pages}</td>
                    <td className="px-4 py-3 text-xs">{b.isPremium ? 'Premium' : 'Bepul'}</td>
                    {isFullAdmin && (
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setConfirmDelete({ kind: 'books', id: b.id, title: b.titleUz })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : subTab === 'videos' ? (
        filteredVideos.length === 0 ? (
          <EmptyState icon={Video} title="Videodarslar topilmadi" />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3">Video</th>
                  <th className="text-left px-4 py-3">Fan</th>
                  <th className="text-right px-4 py-3">Davomiyligi</th>
                  <th className="text-right px-4 py-3">Ko‘rishlar</th>
                  <th className="text-left px-4 py-3">Tur</th>
                  {isFullAdmin && <th className="text-right px-4 py-3">Amal</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVideos.map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{v.titleUz}</p>
                      <p className="text-xs text-slate-500">{v.teacherName}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{v.subject}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{v.durationMinutes} daq</td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{v.views}</td>
                    <td className="px-4 py-3 text-xs">{v.isPremium ? 'Premium' : 'Bepul'}</td>
                    {isFullAdmin && (
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setConfirmDelete({ kind: 'videos', id: v.id, title: v.titleUz })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : subTab === 'quizzes' ? (
        filteredQuizzes.length === 0 ? (
          <EmptyState icon={FileQuestion} title="Testlar topilmadi" />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3">Test</th>
                  <th className="text-left px-4 py-3">Fan / Sinf</th>
                  <th className="text-right px-4 py-3">Savollar</th>
                  <th className="text-right px-4 py-3">Yechilgan</th>
                  <th className="text-left px-4 py-3">Manba</th>
                  {isFullAdmin && <th className="text-right px-4 py-3">Amal</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredQuizzes.map((qz) => (
                  <tr key={qz.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{qz.title}</p>
                      <p className="text-xs text-slate-500">{qz.difficulty}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{qz.subject} · {qz.grade}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{qz.questionCount}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{qz.attemptsCount}</td>
                    <td className="px-4 py-3 text-xs">{qz.isAIGenerated ? 'AI' : 'Ustoz'}</td>
                    {isFullAdmin && (
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setConfirmDelete({ kind: 'quizzes', id: qz.id, title: qz.title })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : filteredComps.length === 0 ? (
        <EmptyState icon={Trophy} title="Olimpiadalar topilmadi" />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
              <tr>
                <th className="text-left px-4 py-3">Olimpiada</th>
                <th className="text-left px-4 py-3">Daraja</th>
                <th className="text-right px-4 py-3">Qatnashchilar</th>
                <th className="text-left px-4 py-3">Holat</th>
                {isFullAdmin && <th className="text-right px-4 py-3">Amal</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredComps.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{c.titleUz}</p>
                    <p className="text-xs text-slate-500">{c.categorySlug}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{c.difficulty}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {c.registeredCount} / {c.maxParticipants}
                  </td>
                  <td className="px-4 py-3">
                    {isFullAdmin ? (
                      <Select
                        value={c.status}
                        onChange={(e) => updateCompetitionStatus(c.id, e.target.value as AdminCompRow['status'])}
                        className="w-32 py-1 text-xs"
                      >
                        <option value="upcoming">Kutilmoqda</option>
                        <option value="live">Faol (live)</option>
                        <option value="finished">Tugagan</option>
                      </Select>
                    ) : (
                      <span className="text-xs">{c.status}</span>
                    )}
                  </td>
                  {isFullAdmin && (
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setConfirmDelete({ kind: 'competitions', id: c.id, title: c.titleUz })}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal
        open={Boolean(editCourse)}
        title="Kursni tahrirlash"
        onClose={() => setEditCourse(null)}
        maxWidth="max-w-md"
      >
        {editCourse && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void updateCourse(editCourse.id, {
                titleUz: editCourse.titleUz,
                priceUzs: Math.max(0, Math.round(Number(editCourse.priceUzs) || 0)),
                isPremium: editCourse.isPremium,
                isPublished: editCourse.isPublished,
              });
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="block text-slate-500 mb-1">Kurs nomi</label>
              <Input
                required
                value={editCourse.titleUz}
                onChange={(e) => setEditCourse({ ...editCourse, titleUz: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Narxi (UZS, 0 = bepul)</label>
              <Input
                type="number"
                min={0}
                value={editCourse.priceUzs}
                onChange={(e) => setEditCourse({ ...editCourse, priceUzs: Number(e.target.value) })}
              />
            </div>
            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editCourse.isPremium}
                  onChange={(e) => setEditCourse({ ...editCourse, isPremium: e.target.checked })}
                />
                Premium obuna talab qiladi
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editCourse.isPublished}
                  onChange={(e) => setEditCourse({ ...editCourse, isPublished: e.target.checked })}
                />
                Platformada nashr qilingan
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setEditCourse(null)}>
                Bekor qilish
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? 'Saqlanmoqda...' : 'Saqlash'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        title="O‘chirishni tasdiqlang"
        onClose={() => setConfirmDelete(null)}
        maxWidth="max-w-sm"
      >
        {confirmDelete && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-white">{confirmDelete.title}</strong> yozuvini butunlay o‘chirmoqchimisiz? Bu amalni ortga qaytarib bo‘lmaydi.
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setConfirmDelete(null)}>
                Bekor qilish
              </Button>
              <Button size="sm" variant="danger" disabled={busy} onClick={executeDelete}>
                {busy ? 'O‘chirilmoqda...' : 'Ha, o‘chirish'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

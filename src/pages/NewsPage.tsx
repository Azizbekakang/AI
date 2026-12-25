import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Eye,
  FileText,
  Heart,
  Megaphone,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { getT, type NavKey } from '../lib/i18n';
import { formatDateShort } from '../lib/utils';
import type { AuthUser, Language } from '../types';
import { Button, Card, EmptyState, Input, Modal, PageHeader, Select, Textarea } from '../components/ui/Primitives';

interface NewsItem {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'students' | 'teachers' | 'mentors';
  category: 'announcement' | 'platform' | 'olympiad' | 'tip' | 'release';
  isPinned: boolean;
  ctaLabel: string | null;
  ctaView: string | null;
  likesCount: number;
  hasLiked: boolean;
  views: number;
  createdBy: string;
  createdAt: string;
}

const CATEGORY_META: Record<
  NewsItem['category'],
  { label: string; badge: string }
> = {
  release: { label: 'Yangi imkoniyat', badge: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' },
  platform: { label: 'Platforma', badge: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300' },
  olympiad: { label: 'Olimpiada', badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' },
  tip: { label: 'Maslahat', badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  announcement: { label: 'E’lon', badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
};

const VALID_VIEWS = new Set<NavKey>([
  'dashboard', 'ai-tutor', 'code-ai', 'courses', 'quizzes', 'library', 'videos',
  'mentors', 'competitions', 'leaderboard', 'marketplace', 'profile', 'news',
  'teacher-panel', 'mentor-panel', 'moderator-panel',
]);

export function NewsPage({
  user,
  lang,
  onNavigate,
  onRequireAuth,
  onToast,
}: {
  user: AuthUser | null;
  lang: Language;
  onNavigate: (view: NavKey) => void;
  onRequireAuth: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [items, setItems] = useState<NewsItem[]>([]);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeArticle, setActiveArticle] = useState<NewsItem | null>(null);

  // Admin publish modal
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [newCategory, setNewCategory] = useState<NewsItem['category']>('release');
  const [audience, setAudience] = useState<'all' | 'students' | 'teachers' | 'mentors'>('all');
  const [isPinned, setIsPinned] = useState(false);
  const [ctaView, setCtaView] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');

  const isAdmin = Boolean(user && ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role));

  async function loadNews() {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (category !== 'all') p.set('category', category);
      if (query.trim()) p.set('q', query.trim());
      const res = await apiFetch<{ news: NewsItem[] }>(`/api/news?${p.toString()}`);
      setItems(res.news || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Yangiliklar yuklanmadi', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNews();
  }, [category]);

  async function handleOpenArticle(item: NewsItem) {
    setActiveArticle(item);
    try {
      const res = await apiFetch<{ views: number }>(`/api/news/${item.id}/view`, { method: 'POST' });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, views: res.views } : x)));
      setActiveArticle((prev) => (prev && prev.id === item.id ? { ...prev, views: res.views } : prev));
    } catch {
      // ignore view bump failure
    }
  }

  async function handleLike(e: React.MouseEvent, item: NewsItem) {
    e.stopPropagation();
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<{ likesCount: number; hasLiked: boolean }>(`/api/news/${item.id}/like`, {
        method: 'POST',
      });
      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id ? { ...x, likesCount: res.likesCount, hasLiked: res.hasLiked } : x
        )
      );
      if (activeArticle?.id === item.id) {
        setActiveArticle({ ...activeArticle, likesCount: res.likesCount, hasLiked: res.hasLiked });
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function handleCreateNews(e: React.FormEvent) {
    e.preventDefault();
    try {
      const url = user?.role === 'MODERATOR' ? '/api/roles/moderator/announcements' : '/api/admin/announcements';
      await apiFetch(url, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          category: newCategory,
          audience,
          isPinned,
          ...(ctaView ? { ctaView, ctaLabel: ctaLabel.trim() || 'Ochish' } : {}),
        }),
      });
      setShowCreate(false);
      setTitle('');
      setBody('');
      setIsPinned(false);
      setCtaView('');
      setCtaLabel('');
      onToast('Yangilik nashr etildi', 'success');
      loadNews();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Nashr etib bo‘lmadi', 'error');
    }
  }

  async function handleDelete(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    try {
      const url = user?.role === 'MODERATOR' ? `/api/roles/moderator/announcements/${id}` : `/api/admin/announcements/${id}`;
      await apiFetch(url, { method: 'DELETE' });
      if (activeArticle?.id === id) setActiveArticle(null);
      onToast('Yangilik o‘chirildi', 'info');
      loadNews();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi', 'error');
    }
  }

  function handleCta(view: string | null) {
    if (!view) return;
    if (VALID_VIEWS.has(view as NavKey)) {
      setActiveArticle(null);
      onNavigate(view as NavKey);
    }
  }

  const featured = items.find((i) => i.isPinned) || items[0] || null;
  const rest = featured ? items.filter((i) => i.id !== featured.id) : items;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.news}
        subtitle="EduCore-AI platforma yangilanishlari, olimpiada e’lonlari, PDF darsliklar va o‘quv maslahatlari"
        actions={
          isAdmin ? (
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" /> Yangilik qo‘shish
            </Button>
          ) : undefined
        }
      />

      {/* Quick Feature Shortcuts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-indigo-400 transition-colors"
        >
          <FileText className="h-4 w-4 text-rose-600 dark:text-rose-400 mb-2" />
          <p className="text-xs font-semibold text-slate-900 dark:text-white">PDF Kutubxona</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Haqiqiy PDF kitoblar</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('courses')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-indigo-400 transition-colors"
        >
          <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400 mb-2" />
          <p className="text-xs font-semibold text-slate-900 dark:text-white">PDF Darslar</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Yuklab olinadigan konspekt</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('ai-tutor')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-indigo-400 transition-colors"
        >
          <Bot className="h-4 w-4 text-cyan-600 dark:text-cyan-400 mb-2" />
          <p className="text-xs font-semibold text-slate-900 dark:text-white">AI Ustoz</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Sokratik tahlil va yordam</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('competitions')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-indigo-400 transition-colors"
        >
          <Trophy className="h-4 w-4 text-amber-600 dark:text-amber-400 mb-2" />
          <p className="text-xs font-semibold text-slate-900 dark:text-white">Olimpiadalar</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Rasmiy PDF sertifikat</p>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'all', label: t.common.all },
            { key: 'release', label: 'Yangi imkoniyat' },
            { key: 'platform', label: 'Platforma' },
            { key: 'olympiad', label: 'Olimpiada' },
            { key: 'tip', label: 'Maslahatlar' },
            { key: 'announcement', label: 'E’lonlar' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategory(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                category === tab.key
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative md:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadNews()}
            placeholder="Yangilik qidirish..."
            className="pl-9"
          />
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500 py-8">{t.common.loading}</div>
      ) : items.length === 0 ? (
        <EmptyState title="Yangiliklar topilmadi" description="Boshqa kategoriya yoki qidiruv so‘zini sinab ko‘ring." />
      ) : (
        <div className="space-y-5">
          {/* Featured Spotlight */}
          {featured && (
            <div
              onClick={() => handleOpenArticle(featured)}
              className="cursor-pointer rounded-2xl border border-indigo-200 dark:border-indigo-900/70 bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 text-white p-6 sm:p-8 shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  {featured.isPinned ? (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Pin className="h-3.5 w-3.5" /> MUHIM YANGILIK
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-indigo-300">
                      <Sparkles className="h-3.5 w-3.5" /> ASOSIY
                    </span>
                  )}
                  <span className="text-slate-400">·</span>
                  <span className="text-cyan-300">{CATEGORY_META[featured.category].label}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-300">{formatDateShort(featured.createdAt)}</span>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, featured.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/10"
                    aria-label="Delete news"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold leading-snug max-w-3xl">
                {featured.title}
              </h2>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed max-w-3xl line-clamp-3 whitespace-pre-line">
                {featured.body}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs text-slate-300">
                  <button
                    type="button"
                    onClick={(e) => handleLike(e, featured)}
                    className={`inline-flex items-center gap-1.5 hover:text-rose-300 transition-colors ${
                      featured.hasLiked ? 'text-rose-400' : ''
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${featured.hasLiked ? 'fill-current' : ''}`} />
                    <span className="tabular-nums">{featured.likesCount}</span>
                  </button>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Eye className="h-3.5 w-3.5" /> {featured.views}
                  </span>
                </div>
                {featured.ctaView && (
                  <Button
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCta(featured.ctaView);
                    }}
                  >
                    {featured.ctaLabel || 'Ochish'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Feed Grid */}
          {rest.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {rest.map((item) => {
                const meta = CATEGORY_META[item.category] || CATEGORY_META.announcement;
                return (
                  <Card
                    key={item.id}
                    onClick={() => handleOpenArticle(item)}
                    className="p-5 flex flex-col justify-between cursor-pointer hover:border-indigo-400/70 transition-colors"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${meta.badge}`}>
                          {meta.label}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {formatDateShort(item.createdAt)}
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={(e) => handleDelete(e, item.id)}
                              className="p-1 text-slate-400 hover:text-rose-500"
                              aria-label="Delete news"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3 whitespace-pre-line">
                        {item.body}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={(e) => handleLike(e, item)}
                          className={`inline-flex items-center gap-1 hover:text-rose-500 transition-colors ${
                            item.hasLiked ? 'text-rose-500 font-semibold' : ''
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${item.hasLiked ? 'fill-current' : ''}`} />
                          <span className="tabular-nums">{item.likesCount}</span>
                        </button>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Eye className="h-3.5 w-3.5" /> {item.views}
                        </span>
                      </div>
                      {item.ctaView ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCta(item.ctaView);
                          }}
                          className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          {item.ctaLabel || 'Ochish'} <ArrowRight className="h-3 w-3" />
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                          O‘qish
                        </span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Article Reader Modal */}
      <Modal
        open={Boolean(activeArticle)}
        title={activeArticle ? CATEGORY_META[activeArticle.category].label : ''}
        onClose={() => setActiveArticle(null)}
        maxWidth="max-w-2xl"
      >
        {activeArticle && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Megaphone className="h-3.5 w-3.5 text-indigo-500" />
              <span>{activeArticle.createdBy}</span>
              <span>·</span>
              <span>{formatDateShort(activeArticle.createdAt)}</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white leading-snug">
              {activeArticle.title}
            </h2>
            <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {activeArticle.body}
            </div>
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 text-xs text-slate-500">
                <button
                  type="button"
                  onClick={(e) => handleLike(e, activeArticle)}
                  className={`inline-flex items-center gap-1.5 hover:text-rose-500 ${
                    activeArticle.hasLiked ? 'text-rose-500 font-semibold' : ''
                  }`}
                >
                  <Heart className={`h-4 w-4 ${activeArticle.hasLiked ? 'fill-current' : ''}`} />
                  <span className="tabular-nums">{activeArticle.likesCount}</span>
                </button>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Eye className="h-4 w-4" /> {activeArticle.views} ko‘rildi
                </span>
              </div>
              {activeArticle.ctaView && (
                <Button size="sm" onClick={() => handleCta(activeArticle.ctaView)}>
                  {activeArticle.ctaLabel || 'Ochish'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Admin Publish News Modal */}
      <Modal open={showCreate} title="Yangi yangilik nashr etish" onClose={() => setShowCreate(false)} maxWidth="max-w-lg">
        <form onSubmit={handleCreateNews} className="space-y-3.5">
          <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Yangilik sarlavhasi" />
          <div className="grid grid-cols-2 gap-3">
            <Select value={newCategory} onChange={(e) => setNewCategory(e.target.value as NewsItem['category'])}>
              <option value="release">Yangi imkoniyat</option>
              <option value="platform">Platforma</option>
              <option value="olympiad">Olimpiada</option>
              <option value="tip">Maslahat</option>
              <option value="announcement">E’lon</option>
            </Select>
            <Select value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)}>
              <option value="all">Barcha foydalanuvchilar</option>
              <option value="students">Talabalar</option>
              <option value="teachers">O‘qituvchilar</option>
              <option value="mentors">Mentorlar</option>
            </Select>
          </div>
          <Textarea required rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder="To‘liq yangilik matni..." />
          <div className="grid grid-cols-2 gap-3">
            <Select value={ctaView} onChange={(e) => setCtaView(e.target.value)}>
              <option value="">Tugma havolasiz</option>
              <option value="library">Kutubxona (PDF)</option>
              <option value="courses">Kurslar</option>
              <option value="ai-tutor">AI Ustoz</option>
              <option value="code-ai">Kod AI</option>
              <option value="quizzes">Testlar</option>
              <option value="competitions">Olimpiadalar</option>
              <option value="marketplace">Premium & Bozor</option>
              <option value="teacher-panel">O‘qituvchi paneli</option>
              <option value="mentor-panel">Mentor paneli</option>
              <option value="moderator-panel">Moderator paneli</option>
            </Select>
            <Input
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="Tugma matni (masalan: Ochish)"
              disabled={!ctaView}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded border-slate-300"
            />
            Asosiy yangilik sifatida yuqoriga qadash (Pin)
          </label>
          <Button type="submit" className="w-full">Nashr etish</Button>
        </form>
      </Modal>
    </div>
  );
}

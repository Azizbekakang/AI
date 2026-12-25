import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bookmark,
  BookOpen,
  Bot,
  CheckCircle2,
  Crown,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { saveBookProgressSnapshot, saveVideoProgressSnapshot } from '../lib/firestoreSync';
import { getT } from '../lib/i18n';
import { pickLocalized, safeEmbedUrl, youtubeWatchUrl } from '../lib/utils';
import type { AuthUser, Language, UserProfile } from '../types';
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

interface BookItem {
  id: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  author: string;
  categorySlug: string;
  description: string;
  pages: number;
  grade: string;
  coverTone: string;
  sampleContent: string[];
  chapterCount?: number;
  hasUploadedPdf?: boolean;
  allowDownload: boolean;
  isPremium: boolean;
  isLocked?: boolean;
  previewPages?: number;
  isPreviewLocked?: boolean;
  uploadedBy?: string;
  progress: { currentPage: number; bookmarked: boolean } | null;
}

export function LibraryPage({
  user,
  profile,
  lang,
  onRequireAuth,
  onOpenMarketplace,
  onAskAi,
  onToast,
}: {
  user: AuthUser | null;
  profile?: UserProfile | null;
  lang: Language;
  onRequireAuth: () => void;
  onOpenMarketplace?: () => void;
  onAskAi?: (prompt: string, subject: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [books, setBooks] = useState<BookItem[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [activeBook, setActiveBook] = useState<BookItem | null>(null);
  const [pageIdx, setPageIdx] = useState(0);

  // Add book modal
  const [showUpload, setShowUpload] = useState(false);
  const [titleUz, setTitleUz] = useState('');
  const [author, setAuthor] = useState('');
  const [bookCat, setBookCat] = useState('mathematics');
  const [bookGrade, setBookGrade] = useState('9–11 sinf');
  const [bookPages, setBookPages] = useState(120);
  const [bookDesc, setBookDesc] = useState('');
  const [sampleText, setSampleText] = useState('');
  const [pdfDataUrl, setPdfDataUrl] = useState<string>('');
  const [pdfFileName, setPdfFileName] = useState<string>('');
  const [isPremiumBook, setIsPremiumBook] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    path: string;
    allowDownload: boolean;
    isPreviewLocked?: boolean;
    previewPages?: number;
    totalPages?: number;
  } | null>(null);

  const isAdmin = Boolean(user && (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'));
  const canUpload = Boolean(
    user && ['TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role)
  );
  const hasPremiumAccess = Boolean(isAdmin || profile?.isPremium);

  async function loadBooks() {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (query.trim()) p.set('q', query.trim());
      if (category !== 'all') p.set('category', category);
      const res = await apiFetch<{ books: BookItem[] }>(`/api/books?${p.toString()}`);
      setBooks(res.books || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Kutubxona yuklanmadi', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBooks();
  }, [category]);

  async function saveProgress(book: BookItem, currentPage: number, bookmarked?: boolean) {
    if (!user) return;
    try {
      const res = await apiFetch<{ progress: { currentPage: number; bookmarked: boolean } }>(
        `/api/books/${book.id}/progress`,
        {
          method: 'POST',
          body: JSON.stringify({ currentPage, bookmarked }),
        }
      );
      setBooks((prev) =>
        prev.map((b) => (b.id === book.id ? { ...b, progress: res.progress } : b))
      );
      if (activeBook?.id === book.id) {
        setActiveBook({ ...activeBook, progress: res.progress });
      }
      void saveBookProgressSnapshot(book.id, res.progress).catch(() => {});
    } catch {
      // ignore silent sync error
    }
  }

  async function handleDownloadBook(book: BookItem) {
    const ok = await downloadPdfFromApi(
      `/api/books/${book.id}/pdf`,
      `${book.titleUz.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`,
      (msg) => onToast(msg, 'error')
    );
    if (ok) onToast('Haqiqiy PDF kitob yuklab olindi', 'success');
  }

  function handlePdfFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setPdfDataUrl('');
      setPdfFileName('');
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      onToast('Faqat .pdf formatidagi fayl tanlang', 'error');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onToast('PDF fayl hajmi 5 MB dan oshmasligi kerak', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPdfDataUrl(reader.result);
        setPdfFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleUploadBook(e: React.FormEvent) {
    e.preventDefault();
    if (!sampleText.trim() && !pdfDataUrl) {
      onToast('Kitob matnini yozing yoki haqiqiy .pdf fayl yuklang', 'error');
      return;
    }
    try {
      await apiFetch('/api/books', {
        method: 'POST',
        body: JSON.stringify({
          titleUz: titleUz.trim(),
          author: author.trim(),
          categorySlug: bookCat,
          grade: bookGrade.trim() || '9–11 sinf',
          pages: Number(bookPages) || 120,
          description: bookDesc.trim(),
          sampleContent: sampleText.trim(),
          ...(pdfDataUrl ? { pdfDataUrl } : {}),
          isPremium: isPremiumBook,
          allowDownload: true,
        }),
      });
      setShowUpload(false);
      setTitleUz('');
      setAuthor('');
      setBookDesc('');
      setSampleText('');
      setPdfDataUrl('');
      setPdfFileName('');
      setIsPremiumBook(false);
      onToast('Yangi kitob kutubxonaga qo‘shildi', 'success');
      loadBooks();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function handleDeleteBook(bookId: string) {
    try {
      await apiFetch(`/api/books/${bookId}`, { method: 'DELETE' });
      if (activeBook?.id === bookId) setActiveBook(null);
      onToast('Kitob o‘chirildi', 'info');
      loadBooks();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi', 'error');
    }
  }

  function bookCategoryToSubject(slug: string): string {
    const map: Record<string, string> = {
      ai: "Sun’iy intellekt",
      mathematics: 'Matematika',
      physics: 'Fizika',
      programming: 'Dasturlash',
      english: 'Ingliz tili',
      chemistry: 'Kimyo',
      biology: 'Biologiya',
      literature: 'Tarix',
    };
    return map[slug] || 'Matematika';
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.library}
        subtitle="Elektron darsliklar, olimpiada qo‘llanmalari va boblarga bo‘lingan qulay o‘qish rejimi"
        actions={
          canUpload ? (
            <Button size="sm" onClick={() => setShowUpload(true)}>
              <Plus className="h-4 w-4" /> Kitob qo‘shish
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadBooks()}
            placeholder="Kitob nomi yoki muallif..."
            className="pl-10"
          />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="sm:w-48">
          <option value="all">{t.common.all}</option>
          <option value="ai">Sun’iy intellekt</option>
          <option value="mathematics">Matematika</option>
          <option value="physics">Fizika</option>
          <option value="programming">Dasturlash</option>
          <option value="english">Ingliz tili</option>
          <option value="chemistry">Kimyo</option>
          <option value="biology">Biologiya</option>
          <option value="literature">Tarix / Adabiyot</option>
        </Select>
        <Button variant="outline" size="sm" onClick={loadBooks}>
          Qidirish
        </Button>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500 py-8">{t.common.loading}</div>
      ) : books.length === 0 ? (
        <EmptyState title={t.common.empty} description="Qidiruv so‘zini yoki fanni o‘zgartirib ko‘ring." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {books.map((book) => {
            const previewLocked = Boolean(book.isPreviewLocked ?? (!hasPremiumAccess && book.pages > 10));
            const canDelete = Boolean(isAdmin || (user && book.uploadedBy === user.id));
            return (
              <Card key={book.id} className="overflow-hidden flex flex-col">
                <div className={`aspect-[3/4] max-h-52 bg-gradient-to-br ${book.coverTone} p-5 flex flex-col justify-between text-white relative`}>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium opacity-90">
                    <span>{bookCategoryToSubject(book.categorySlug)} · {book.grade}</span>
                    {previewLocked ? (
                      <span className="font-mono font-semibold text-amber-300">10 bet bepul</span>
                    ) : book.isPremium ? (
                      <span className="font-mono font-semibold text-amber-300">Pro</span>
                    ) : null}
                  </div>
                  <div>
                    <h3 className="text-base font-bold leading-snug line-clamp-3">
                      {pickLocalized(lang, book, 'title')}
                    </h3>
                    <p className="mt-1.5 text-xs opacity-80">{book.author}</p>
                  </div>
                </div>
                <div className="p-4 flex flex-col flex-1 justify-between">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {book.description}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-2 tabular-nums">
                      {book.pages} bet · {book.chapterCount ?? book.sampleContent.length} bob · PDF
                    </p>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Button
                      size="sm"
                      className="flex-1"
                      variant={previewLocked ? 'outline' : 'primary'}
                      onClick={() => {
                        setActiveBook(book);
                        setPageIdx(0);
                        if (user) {
                          const targetPage = hasPremiumAccess
                            ? book.progress?.currentPage || 1
                            : Math.min(10, book.progress?.currentPage || 1);
                          saveProgress(book, targetPage);
                        }
                      }}
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      {previewLocked ? '10 bet bepul' : 'O‘qish'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        user
                          ? saveProgress(book, book.progress?.currentPage || 1, !book.progress?.bookmarked)
                          : onRequireAuth()
                      }
                      aria-label="Bookmark"
                    >
                      <Bookmark
                        className={`h-3.5 w-3.5 ${
                          book.progress?.bookmarked ? 'fill-indigo-600 text-indigo-600' : ''
                        }`}
                      />
                    </Button>
                    {canDelete && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteBook(book.id)}
                        aria-label="Delete book"
                        className="text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-2"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(activeBook)}
        title={activeBook ? pickLocalized(lang, activeBook, 'title') : ''}
        onClose={() => setActiveBook(null)}
        maxWidth="max-w-3xl"
      >
        {activeBook && (() => {
          const activePreviewLocked = Boolean(
            activeBook.isPreviewLocked ?? (!hasPremiumAccess && activeBook.pages > 10)
          );
          const showUpgradeBanner = activePreviewLocked || (activeBook.isPremium && !hasPremiumAccess);
          const canDownloadPdf = hasPremiumAccess && (activeBook.allowDownload || isAdmin);
          const previewLimit = activeBook.previewPages ?? 10;
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  {activeBook.author} · {activeBook.pages} bet ·{' '}
                  {activeBook.sampleContent.length > 0
                    ? `Bob ${pageIdx + 1}/${activeBook.sampleContent.length}`
                    : `${activeBook.chapterCount ?? 0} bob`}
                  {activePreviewLocked ? ` · ${previewLimit} bet bepul` : ''}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPdfPreview({
                        title: pickLocalized(lang, activeBook, 'title'),
                        path: `/api/books/${activeBook.id}/pdf`,
                        allowDownload: canDownloadPdf,
                        isPreviewLocked: activePreviewLocked,
                        previewPages: previewLimit,
                        totalPages: activeBook.pages,
                      })
                    }
                  >
                    <FileText className="h-3.5 w-3.5 text-rose-400" />
                    {activePreviewLocked ? `PDF ko‘rish (${previewLimit} bet)` : 'PDF ko‘rish'}
                  </Button>
                  {canDownloadPdf && (
                    <Button size="sm" variant="outline" onClick={() => handleDownloadBook(activeBook)}>
                      <Download className="h-3.5 w-3.5" />
                      PDF yuklash
                    </Button>
                  )}
                  {onAskAi && (!activeBook.isPremium || hasPremiumAccess || activeBook.sampleContent.length > 0) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onAskAi(
                          `"${pickLocalized(lang, activeBook, 'title')}" kitobining ${pageIdx + 1}-bobi bo‘yicha qisqa konspekt va 3 ta tekshiruv savoli bering.`,
                          bookCategoryToSubject(activeBook.categorySlug)
                        );
                        setActiveBook(null);
                      }}
                    >
                      <Bot className="h-3.5 w-3.5 text-indigo-400" />
                      AI konspekt
                    </Button>
                  )}
                </div>
              </div>

              {showUpgradeBanner && (
                <div className="rounded-xl border border-amber-800/70 bg-amber-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Crown className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-100/90 leading-relaxed">
                      <p className="font-semibold text-amber-200">
                        Bepul tarifda faqat dastlabki {previewLimit} bet ochiq
                      </p>
                      <p className="text-amber-200/75 mt-0.5">
                        Qolgan {Math.max(0, activeBook.pages - previewLimit)} bet va PDF yuklab olish Premium tarifda ochiladi.
                      </p>
                    </div>
                  </div>
                  {onOpenMarketplace && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setActiveBook(null);
                        onOpenMarketplace();
                      }}
                    >
                      <Crown className="h-3.5 w-3.5" />
                      Premium tarifga o‘tish
                    </Button>
                  )}
                </div>
              )}

              {activeBook.sampleContent.length > 0 ? (
                <>
                  {activeBook.sampleContent.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeBook.sampleContent.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            setPageIdx(i);
                            saveProgress(activeBook, hasPremiumAccess ? (i + 1) * 10 : Math.min(10, (i + 1) * 10));
                          }}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                            pageIdx === i
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {i + 1}-bob
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-6 prose-educore text-slate-200 min-h-[240px] max-h-[55vh] overflow-y-auto">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {activeBook.sampleContent[pageIdx] || ''}
                    </ReactMarkdown>
                  </div>

                  {activeBook.sampleContent.length > 1 && (
                    <div className="flex items-center justify-between gap-3">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pageIdx <= 0}
                        onClick={() => {
                          const next = pageIdx - 1;
                          setPageIdx(next);
                          saveProgress(activeBook, hasPremiumAccess ? (next + 1) * 10 : Math.min(10, (next + 1) * 10));
                        }}
                      >
                        Oldingi bob
                      </Button>
                      <Button
                        size="sm"
                        disabled={pageIdx >= activeBook.sampleContent.length - 1}
                        onClick={() => {
                          const next = pageIdx + 1;
                          setPageIdx(next);
                          saveProgress(activeBook, hasPremiumAccess ? (next + 1) * 10 : Math.min(10, (next + 1) * 10));
                        }}
                      >
                        Keyingi bob
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-6 text-center space-y-2">
                  <p className="text-sm text-slate-300">
                    Ushbu kitobni to‘g‘ridan-to‘g‘ri PDF ko‘rinishida ochib o‘qishingiz mumkin.
                  </p>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      <Modal open={showUpload} title="Kutubxonaga kitob qo‘shish" onClose={() => setShowUpload(false)} maxWidth="max-w-lg">
        <form onSubmit={handleUploadBook} className="space-y-3.5">
          <Input required value={titleUz} onChange={(e) => setTitleUz(e.target.value)} placeholder="Kitob nomi" />
          <div className="grid grid-cols-2 gap-3">
            <Input required value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Muallif (masalan: Azizbek Abduraimov)" />
            <Select value={bookCat} onChange={(e) => setBookCat(e.target.value)}>
              <option value="ai">Sun’iy intellekt</option>
              <option value="mathematics">Matematika</option>
              <option value="physics">Fizika</option>
              <option value="programming">Dasturlash</option>
              <option value="english">Ingliz tili</option>
              <option value="chemistry">Kimyo</option>
              <option value="biology">Biologiya</option>
              <option value="literature">Tarix / Adabiyot</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input value={bookGrade} onChange={(e) => setBookGrade(e.target.value)} placeholder="Sinf (masalan: 9–11 sinf)" />
            <Input
              type="number"
              min={1}
              max={2000}
              value={bookPages}
              onChange={(e) => setBookPages(Number(e.target.value))}
              placeholder="Betlar soni"
            />
          </div>
          <Input value={bookDesc} onChange={(e) => setBookDesc(e.target.value)} placeholder="Qisqa tavsif" />
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-3 space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-200 block">
              Haqiqiy PDF fayl yuklash (ixtiyoriy, maks 5 MB)
            </label>
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={handlePdfFileSelect}
              className="block w-full text-xs text-slate-500 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-indigo-700 hover:file:bg-indigo-100 dark:file:bg-indigo-950 dark:file:text-indigo-300"
            />
            {pdfFileName && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono truncate">
                Tanlandi: {pdfFileName}
              </p>
            )}
          </div>
          <Textarea
            rows={5}
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
            placeholder="Yoki kitob matnini yozing (Markdown qo‘llab-quvvatlanadi. Boblarni ajratish uchun alohida qatorda --- yozing). PDF fayl yuklanmasa, ushbu matndan avtomatik haqiqiy PDF yaratiladi."
          />
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={isPremiumBook}
              onChange={(e) => setIsPremiumBook(e.target.checked)}
              className="rounded border-slate-300"
            />
            Faqat Premium / Pro obunachilar uchun
          </label>
          <Button type="submit" className="w-full">{t.common.save}</Button>
        </form>
      </Modal>

      <PdfViewerModal
        open={Boolean(pdfPreview)}
        title={pdfPreview?.title || ''}
        pdfPath={pdfPreview?.path || null}
        allowDownload={pdfPreview?.allowDownload ?? false}
        isPreviewLocked={pdfPreview?.isPreviewLocked}
        previewPages={pdfPreview?.previewPages}
        totalPages={pdfPreview?.totalPages}
        onUpgrade={
          onOpenMarketplace
            ? () => {
                setPdfPreview(null);
                setActiveBook(null);
                onOpenMarketplace();
              }
            : undefined
        }
        onClose={() => setPdfPreview(null)}
        onToast={onToast}
      />
    </div>
  );
}

interface VideoItem {
  id: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  subject: string;
  playlistName: string;
  teacherName: string;
  durationMinutes: number;
  thumbnailUrl: string;
  embedUrl: string;
  description: string;
  isPremium: boolean;
  isLocked?: boolean;
  views: number;
  progress: { completed: boolean } | null;
}

export function VideosPage({
  user,
  profile,
  lang,
  onRequireAuth,
  onOpenMarketplace,
  onAskAi,
  onToast,
}: {
  user: AuthUser | null;
  profile?: UserProfile | null;
  lang: Language;
  onRequireAuth: () => void;
  onOpenMarketplace?: () => void;
  onAskAi?: (prompt: string, subject: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [active, setActive] = useState<VideoItem | null>(null);
  const [subjectFilter, setSubjectFilter] = useState('all');

  // Add video modal
  const [showAddVideo, setShowAddVideo] = useState(false);
  const [vidTitle, setVidTitle] = useState('');
  const [vidUrl, setVidUrl] = useState('');
  const [vidSubject, setVidSubject] = useState('Matematika');
  const [vidPlaylist, setVidPlaylist] = useState('EduCore Video Darslar');
  const [vidDuration, setVidDuration] = useState(20);
  const [vidDesc, setVidDesc] = useState('');
  const [vidPremium, setVidPremium] = useState(false);

  const isAdmin = Boolean(user && (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'));
  const canCreate = Boolean(
    user && ['TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role)
  );
  const hasPremiumAccess = Boolean(isAdmin || profile?.isPremium);

  async function loadVideos() {
    try {
      const res = await apiFetch<{ videos: VideoItem[] }>('/api/videos');
      const list = res.videos || [];
      setVideos(list);
      if (list.length && (!active || !list.some((x) => x.id === active.id))) {
        setActive(list[0]);
      } else if (active) {
        const refreshed = list.find((x) => x.id === active.id);
        if (refreshed) setActive(refreshed);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Videolar yuklanmadi', 'error');
    }
  }

  useEffect(() => {
    loadVideos();
  }, []);

  async function markWatched(video: VideoItem) {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch(`/api/videos/${video.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ completed: true, watchedSeconds: video.durationMinutes * 60 }),
      });
      void saveVideoProgressSnapshot(video.id, {
        watchedSeconds: video.durationMinutes * 60,
        completed: true,
      }).catch(() => {});
      onToast('+25 XP · Video dars tugallandi', 'success');
      loadVideos();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function handleAddVideo(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ video: VideoItem }>('/api/videos', {
        method: 'POST',
        body: JSON.stringify({
          titleUz: vidTitle.trim(),
          embedUrl: vidUrl.trim(),
          subject: vidSubject,
          playlistName: vidPlaylist.trim() || 'EduCore Video Darslar',
          durationMinutes: Number(vidDuration) || 20,
          description: vidDesc.trim(),
          isPremium: vidPremium,
        }),
      });
      setShowAddVideo(false);
      setVidTitle('');
      setVidUrl('');
      setVidDesc('');
      setVidPremium(false);
      setActive(res.video);
      onToast('Yangi video dars qo‘shildi', 'success');
      loadVideos();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Video qo‘shilmadi', 'error');
    }
  }

  async function handleDeleteVideo(id: string) {
    try {
      await apiFetch(`/api/videos/${id}`, { method: 'DELETE' });
      onToast('Video o‘chirildi', 'info');
      loadVideos();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi', 'error');
    }
  }

  const subjects = ['all', ...Array.from(new Set(videos.map((v) => v.subject)))];
  const filteredVideos =
    subjectFilter === 'all' ? videos : videos.filter((v) => v.subject === subjectFilter);
  const embed = safeEmbedUrl(active?.embedUrl);
  const watchLink = youtubeWatchUrl(active?.embedUrl);
  const activeLocked = Boolean(active?.isLocked ?? (active?.isPremium && !hasPremiumAccess));

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.videos}
        subtitle="O‘qituvchilarning tizimli video darslari, pleylistlari va tekshirilgan YouTube darslari"
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => setShowAddVideo(true)}>
              <Plus className="h-4 w-4" /> Video qo‘shish
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap gap-2">
        {subjects.map((sub) => (
          <button
            key={sub}
            type="button"
            onClick={() => setSubjectFilter(sub)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              subjectFilter === sub
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {sub === 'all' ? t.common.all : sub}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8">
          {active && (
            <Card className="overflow-hidden">
              <div className="aspect-[16/9] bg-slate-950 relative">
                {activeLocked ? (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white space-y-3 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950">
                    <Lock className="h-8 w-8 text-amber-400" />
                    <p className="text-base font-bold">Premium video dars</p>
                    <p className="text-xs text-slate-300 max-w-sm">
                      Ushbu dars EduCore Plus / Pro obunachilari va Adminlar uchun ochiq.
                    </p>
                    {onOpenMarketplace && (
                      <Button size="sm" onClick={onOpenMarketplace}>
                        Obunalarga o‘tish
                      </Button>
                    )}
                  </div>
                ) : embed ? (
                  <iframe
                    key={embed}
                    src={embed}
                    title={pickLocalized(lang, active, 'title')}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                ) : (
                  <SmartImage src={active.thumbnailUrl} alt={active.titleUz} className="w-full h-full object-cover" />
                )}
              </div>
              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {active.subject} · {active.playlistName} · {active.views} ko‘rilgan
                  </span>
                  {active.isPremium && <span className="font-mono font-semibold text-amber-600">PRO</span>}
                </div>
                <h2 className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white">
                  {pickLocalized(lang, active, 'title')}
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {active.description}
                </p>
                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">{active.teacherName}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {watchLink && !activeLocked && (
                      <a
                        href={watchLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        YouTube’da ochish
                      </a>
                    )}
                    {onAskAi && !activeLocked && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          onAskAi(
                            `"${pickLocalized(lang, active, 'title')}" video darsi bo‘yicha asosiy formulalar va qisqa konspekt bering.`,
                            active.subject
                          )
                        }
                      >
                        <Bot className="h-3.5 w-3.5 text-indigo-600" />
                        AI tushuntirish
                      </Button>
                    )}
                    {isAdmin && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        onClick={() => handleDeleteVideo(active.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={active.progress?.completed ? 'outline' : 'primary'}
                      disabled={active.progress?.completed || activeLocked}
                      onClick={() => markWatched(active)}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {active.progress?.completed ? t.common.completed : 'Ko‘rib bo‘ldim (+25 XP)'}
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>

        <div className="lg:col-span-4 space-y-2.5 max-h-[680px] overflow-y-auto">
          {filteredVideos.map((v) => {
            const locked = Boolean(v.isLocked ?? (v.isPremium && !hasPremiumAccess));
            return (
              <Card
                key={v.id}
                onClick={() => setActive(v)}
                className={`p-3 cursor-pointer flex items-center gap-3 transition-colors ${
                  active?.id === v.id
                    ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                    : 'hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="w-24 aspect-[16/10] rounded-lg overflow-hidden shrink-0 bg-slate-800 relative">
                  <SmartImage src={v.thumbnailUrl} alt={v.titleUz} className="w-full h-full object-cover" />
                  {locked ? (
                    <Lock className="h-4 w-4 text-amber-400 absolute bottom-1.5 right-1.5 drop-shadow" />
                  ) : (
                    <Play className="h-4 w-4 text-white absolute bottom-1.5 right-1.5 drop-shadow" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                    {pickLocalized(lang, v, 'title')}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {v.subject} · {v.durationMinutes} {t.common.minutes}
                    {v.isPremium ? ' · PRO' : ''}
                    {v.progress?.completed ? ' · ✓' : ''}
                  </p>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      <Modal open={showAddVideo} title="Yangi video dars qo‘shish" onClose={() => setShowAddVideo(false)} maxWidth="max-w-lg">
        <form onSubmit={handleAddVideo} className="space-y-3.5">
          <Input required value={vidTitle} onChange={(e) => setVidTitle(e.target.value)} placeholder="Video dars nomi" />
          <Input
            required
            value={vidUrl}
            onChange={(e) => setVidUrl(e.target.value)}
            placeholder="YouTube yoki Vimeo havolasi (watch?v=..., youtu.be/...)"
          />
          <div className="grid grid-cols-2 gap-3">
            <Select value={vidSubject} onChange={(e) => setVidSubject(e.target.value)}>
              <option value="Matematika">Matematika</option>
              <option value="Fizika">Fizika</option>
              <option value="Dasturlash">Dasturlash</option>
              <option value="Sun'iy intellekt">Sun'iy intellekt</option>
              <option value="Kimyo">Kimyo</option>
              <option value="Ingliz tili">Ingliz tili</option>
            </Select>
            <Input
              type="number"
              min={1}
              max={240}
              value={vidDuration}
              onChange={(e) => setVidDuration(Number(e.target.value))}
              placeholder="Daqiqa"
            />
          </div>
          <Input value={vidPlaylist} onChange={(e) => setVidPlaylist(e.target.value)} placeholder="Pleylist nomi" />
          <Textarea rows={3} value={vidDesc} onChange={(e) => setVidDesc(e.target.value)} placeholder="Video haqida qisqa tavsif..." />
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={vidPremium}
              onChange={(e) => setVidPremium(e.target.checked)}
              className="rounded border-slate-300"
            />
            Faqat Premium / Pro obunachilar uchun
          </label>
          <Button type="submit" className="w-full">{t.common.create}</Button>
        </form>
      </Modal>
    </div>
  );
}

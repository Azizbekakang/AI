import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  FileText,
  Globe,
  Lock,
  Play,
  Send,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import { formatDateShort, pickLocalized } from '../../lib/utils';
import type { AuthUser, Language } from '../../types';
import { Button, Card, EmptyState, Textarea } from '../ui/Primitives';
import { downloadPdfFromApi, PdfViewerModal } from '../ui/PdfViewerModal';

interface CompProblem {
  id: string;
  label: string;
  title: string;
  statement: string;
  inputFormat?: string;
  outputFormat?: string;
  examples?: { input: string; output: string }[];
  points: number;
  timeLimit?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'olympiad';
}

interface CompCertificate {
  id: string;
  code: string;
  title: string;
  rankLabel?: string;
  scoreText?: string;
  issuedAt: string;
}

interface CompLeaderboardRow {
  id: string;
  userId: string;
  userName: string;
  score: number | null;
  rank: number;
  submittedAt: string | null;
  hasCertificate: boolean;
  rankLabel: string | null;
}

interface CompRegistration {
  id: string;
  competitionId: string;
  userId: string;
  submissionText: string;
  problemSubmissions?: Record<
    string,
    { answer: string; submittedAt: string; score?: number | null; feedback?: string }
  >;
  score: number | null;
  rank: number | null;
  certificateId?: string | null;
  submittedAt: string | null;
  registeredAt: string;
}

interface CompItem {
  id: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  categorySlug: string;
  description: string;
  rules: string;
  prizeText: string;
  difficulty: string;
  startsAt: string;
  endsAt: string;
  registeredCount: number;
  maxParticipants: number;
  status: 'upcoming' | 'live' | 'finished';
  runtimeStatus: 'upcoming' | 'live' | 'finished';
  serverNow: string;
  visibility: 'public' | 'private';
  minLeaderboardRank: number | null;
  allowedCount: number;
  eligibility: {
    eligible: boolean;
    reason: string;
    userRank: number | null;
    accessRuleText: string;
  };
  problemsCount: number;
  problemLabels: string[];
  problemsLocked: boolean;
  problems: CompProblem[];
  myRegistration: CompRegistration | null;
  myCertificate: CompCertificate | null;
  leaderboard: CompLeaderboardRow[];
}

type FilterKey = 'all' | 'live' | 'upcoming' | 'public' | 'private' | 'finished';
type ArenaTab = 'problems' | 'rules' | 'leaderboard';

function formatCountdown(ms: number) {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    days,
    hours,
    minutes,
    seconds,
    compact: days > 0 ? `${days}k ${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
  };
}

function diffLabel(d?: string) {
  if (d === 'easy') return { text: 'Oson', cls: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300' };
  if (d === 'medium') return { text: 'O‘rta', cls: 'text-sky-700 bg-sky-50 dark:bg-sky-950/50 dark:text-sky-300' };
  if (d === 'hard') return { text: 'Qiyin', cls: 'text-amber-700 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-300' };
  if (d === 'olympiad') return { text: 'Olimpiada', cls: 'text-rose-700 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-300' };
  if (d === 'regional') return { text: 'Viloyat', cls: 'text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-300' };
  if (d === 'national') return { text: 'Respublika', cls: 'text-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 dark:text-indigo-300' };
  if (d === 'international') return { text: 'Xalqaro', cls: 'text-purple-700 bg-purple-50 dark:bg-purple-950/50 dark:text-purple-300' };
  return { text: d || '—', cls: 'text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-300' };
}

function categoryName(slug: string) {
  switch (slug) {
    case 'math': return 'Matematika';
    case 'programming': return 'Dasturlash';
    case 'ai': return 'AI & Data';
    case 'physics': return 'Fizika';
    case 'english': return 'Ingliz tili';
    default: return 'Aralash';
  }
}

export function CompetitionsSection({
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
  const [list, setList] = useState<CompItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [activeComp, setActiveComp] = useState<CompItem | null>(null);
  const [arenaTab, setArenaTab] = useState<ArenaTab>('problems');
  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [monoEditor, setMonoEditor] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [certPreview, setCertPreview] = useState<{ title: string; pdfPath: string; filename: string } | null>(null);

  // Synced server clock
  const clockOffsetRef = useRef(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const autoRefreshedRef = useRef<Set<string>>(new Set());

  const loadList = useCallback(async () => {
    try {
      const res = await apiFetch<{ competitions: CompItem[]; serverNow?: string }>('/api/competitions');
      if (res.serverNow) {
        const srv = Date.parse(res.serverNow);
        if (Number.isFinite(srv)) {
          clockOffsetRef.current = srv - Date.now();
        }
      }
      setList(res.competitions || []);
      setActiveComp((prev) => {
        if (!prev) return null;
        return (res.competitions || []).find((c) => c.id === prev.id) || prev;
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Olimpiadalar yuklanmadi', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  const loadSingle = useCallback(async (id: string) => {
    try {
      const res = await apiFetch<{ competition: CompItem; serverNow?: string }>(`/api/competitions/${id}`);
      if (res.serverNow) {
        const srv = Date.parse(res.serverNow);
        if (Number.isFinite(srv)) {
          clockOffsetRef.current = srv - Date.now();
        }
      }
      const c = res.competition;
      setActiveComp(c);
      setList((prev) => prev.map((item) => (item.id === c.id ? c : item)));
      if (c.problems.length > 0) {
        setSelectedProblemId((curr) =>
          curr && c.problems.some((p) => p.id === curr) ? curr : c.problems[0].id
        );
      }
      const savedDrafts: Record<string, string> = {};
      if (c.myRegistration?.problemSubmissions) {
        for (const [pid, sub] of Object.entries(c.myRegistration.problemSubmissions)) {
          savedDrafts[pid] = sub.answer;
        }
      }
      setAnswerDrafts((prev) => ({ ...savedDrafts, ...prev }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Olimpiada ochilmadi', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    void loadList();
  }, [loadList, user?.id]);

  // 1-second tick for live countdowns & auto-start refresh
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = Date.now() + clockOffsetRef.current;
      setNowMs(current);

      for (const comp of list) {
        const startMs = Date.parse(comp.startsAt);
        const endMs = Date.parse(comp.endsAt);
        const startKey = `start:${comp.id}`;
        const endKey = `end:${comp.id}`;

        if (comp.runtimeStatus === 'upcoming' && Number.isFinite(startMs) && current >= startMs && !autoRefreshedRef.current.has(startKey)) {
          autoRefreshedRef.current.add(startKey);
          void loadList();
          if (activeComp?.id === comp.id) {
            void loadSingle(comp.id);
            onToast(`${comp.titleUz} boshlandi! A–E masalalar ochildi.`, 'success');
          }
        }
        if (comp.runtimeStatus === 'live' && Number.isFinite(endMs) && current >= endMs && !autoRefreshedRef.current.has(endKey)) {
          autoRefreshedRef.current.add(endKey);
          void loadList();
          if (activeComp?.id === comp.id) {
            void loadSingle(comp.id);
            onToast(`${comp.titleUz} yakunlandi.`, 'info');
          }
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [list, activeComp?.id, loadList, loadSingle, onToast]);

  async function openArena(comp: CompItem) {
    setActiveComp(comp);
    setArenaTab(comp.runtimeStatus === 'finished' ? 'leaderboard' : 'problems');
    if (comp.problems.length > 0) {
      setSelectedProblemId(comp.problems[0].id);
    } else {
      setSelectedProblemId(null);
    }
    const saved: Record<string, string> = {};
    if (comp.myRegistration?.problemSubmissions) {
      for (const [pid, sub] of Object.entries(comp.myRegistration.problemSubmissions)) {
        saved[pid] = sub.answer;
      }
    }
    setAnswerDrafts(saved);
    await loadSingle(comp.id);
  }

  async function handleRegister(comp: CompItem, openAfter = false) {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!comp.eligibility.eligible) {
      onToast(comp.eligibility.reason, 'error');
      return;
    }
    setBusyId(comp.id);
    try {
      const res = await apiFetch<{ competition: CompItem }>(`/api/competitions/${comp.id}/register`, {
        method: 'POST',
      });
      onToast('Olimpiadaga ro‘yxatdan o‘tdingiz (+30 XP)!', 'success');
      await loadList();
      if (openAfter || activeComp?.id === comp.id) {
        setActiveComp(res.competition);
        if (res.competition.problems.length > 0) {
          setSelectedProblemId(res.competition.problems[0].id);
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ro‘yxatdan o‘tishda xatolik', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubmitProblem(comp: CompItem, problem: CompProblem) {
    if (!user) {
      onRequireAuth();
      return;
    }
    const answer = (answerDrafts[problem.id] || '').trim();
    if (!answer) {
      onToast('Yechim yoki javobingizni kiriting', 'error');
      return;
    }
    setBusyId(problem.id);
    try {
      const res = await apiFetch<{ competition: CompItem; awardedXp: number }>(
        `/api/competitions/${comp.id}/problems/${problem.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answer }),
        }
      );
      setActiveComp(res.competition);
      setList((prev) => prev.map((c) => (c.id === res.competition.id ? res.competition : c)));
      onToast(
        res.awardedXp > 0
          ? `${problem.label} masala yechimi saqlandi (+${res.awardedXp} XP)!`
          : `${problem.label} masala yechimi yangilandi!`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Yuborishda xatolik', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function copyExample(key: string, value: string) {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  }

  function openCertificatePdf(cert: CompCertificate) {
    setCertPreview({
      title: `Sertifikat: ${cert.title}`,
      pdfPath: `/api/certificates/${cert.id}/pdf`,
      filename: `${cert.code}.pdf`,
    });
  }

  const filteredList = useMemo(() => {
    return list.filter((c) => {
      if (filter === 'all') return true;
      if (filter === 'live') return c.runtimeStatus === 'live';
      if (filter === 'upcoming') return c.runtimeStatus === 'upcoming';
      if (filter === 'finished') return c.runtimeStatus === 'finished';
      if (filter === 'public') return c.visibility === 'public';
      if (filter === 'private') return c.visibility === 'private';
      return true;
    });
  }, [list, filter]);

  const counts = useMemo(
    () => ({
      all: list.length,
      live: list.filter((c) => c.runtimeStatus === 'live').length,
      upcoming: list.filter((c) => c.runtimeStatus === 'upcoming').length,
      priv: list.filter((c) => c.visibility === 'private').length,
    }),
    [list]
  );

  // ================= ARENA VIEW =================
  if (activeComp) {
    const startMs = Date.parse(activeComp.startsAt);
    const endMs = Date.parse(activeComp.endsAt);
    const isUpcoming = activeComp.runtimeStatus === 'upcoming';
    const isLive = activeComp.runtimeStatus === 'live';
    const isFinished = activeComp.runtimeStatus === 'finished';
    const countdown = formatCountdown(isUpcoming ? startMs - nowMs : endMs - nowMs);
    const activeProblem = activeComp.problems.find((p) => p.id === selectedProblemId) || activeComp.problems[0] || null;
    const submittedMap = activeComp.myRegistration?.problemSubmissions || {};
    const solvedCount = activeComp.problems.filter((p) => Boolean(submittedMap[p.id])).length;
    const totalPoints = activeComp.problems.reduce((s, p) => s + (p.points || 0), 0);

    return (
      <div className="space-y-5">
        {/* Arena Top Bar */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="p-5 sm:p-6 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveComp(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-200 hover:text-white transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Barcha olimpiadalarga qaytish
                </button>

                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full ${
                      isLive
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : isUpcoming
                        ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/30'
                        : 'bg-white/10 text-slate-300 border border-white/15'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-400 animate-pulse' : isUpcoming ? 'bg-indigo-300' : 'bg-slate-400'}`} />
                    {isLive ? 'JARAYONDA' : isUpcoming ? 'BOSHLANISHI KUTILMOQDA' : 'YAKUNLANGAN'}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border ${
                      activeComp.visibility === 'private'
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/30'
                        : 'bg-sky-500/20 text-sky-200 border-sky-400/30'
                    }`}
                  >
                    {activeComp.visibility === 'private' ? <Lock className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
                    {activeComp.visibility === 'private' ? 'MAXFIY' : 'OCHIQ'}
                  </span>

                  <span className="text-indigo-200/80 uppercase tracking-wider">{categoryName(activeComp.categorySlug)}</span>
                </div>

                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                  {pickLocalized(lang, activeComp, 'title')}
                </h1>
                <p className="text-xs text-slate-300 max-w-2xl">
                  {activeComp.description}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
                {!isFinished && (
                  <div className="rounded-xl bg-white/10 border border-white/15 backdrop-blur-xs px-4 py-2.5 text-center min-w-[170px]">
                    <p className="text-[10px] uppercase tracking-wider text-indigo-200 font-medium">
                      {isUpcoming ? 'Boshlanishigacha' : 'Tugashigacha'}
                    </p>
                    <p className="font-mono text-2xl font-bold tabular-nums tracking-tight text-white mt-0.5">
                      {countdown.compact}
                    </p>
                  </div>
                )}

                {activeComp.myCertificate && (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold border-0"
                      onClick={() => openCertificatePdf(activeComp.myCertificate!)}
                    >
                      <Award className="h-4 w-4" />
                      Sertifikatni ko‘rish
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-white/25 text-white hover:bg-white/10"
                      onClick={() =>
                        void downloadPdfFromApi(
                          `/api/certificates/${activeComp.myCertificate!.id}/pdf`,
                          `${activeComp.myCertificate!.code}.pdf`,
                          (msg) => onToast(msg, 'error')
                        )
                      }
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sub-navigation bar */}
          <div className="px-4 sm:px-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60">
            <div className="flex items-center gap-1 py-2">
              {(
                [
                  { id: 'problems', label: `Masalalar (${activeComp.problemLabels.join(', ') || '—'})` },
                  { id: 'rules', label: 'Qoidalar & Mukofot' },
                  { id: 'leaderboard', label: `Reyting (${activeComp.leaderboard.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setArenaTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    arenaTab === t.id
                      ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {activeComp.problems.length > 0 && (
              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 py-2 tabular-nums">
                <span>
                  Yuborildi: <strong className="text-slate-900 dark:text-white">{solvedCount}/{activeComp.problems.length}</strong>
                </span>
                {activeComp.myRegistration?.score !== null && activeComp.myRegistration?.score !== undefined && (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Ball: {activeComp.myRegistration.score} / {totalPoints}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Earned Certificate Banner */}
        {activeComp.myCertificate && (
          <div className="rounded-xl border border-amber-300/70 dark:border-amber-800/60 bg-gradient-to-r from-amber-50 to-orange-50/70 dark:from-amber-950/40 dark:to-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-amber-950 dark:text-amber-200">
                  {activeComp.myCertificate.rankLabel || 'Rasmiy Olimpiada Sertifikati'}
                </p>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80 font-mono">
                  {activeComp.myCertificate.code}
                  {activeComp.myCertificate.scoreText ? ` · ${activeComp.myCertificate.scoreText}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => openCertificatePdf(activeComp.myCertificate!)}>
                <FileText className="h-3.5 w-3.5" />
                PDF ochish
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  void downloadPdfFromApi(
                    `/api/certificates/${activeComp.myCertificate!.id}/pdf`,
                    `${activeComp.myCertificate!.code}.pdf`,
                    (msg) => onToast(msg, 'error')
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                Yuklab olish
              </Button>
            </div>
          </div>
        )}

        {/* ARENA TAB: PROBLEMS */}
        {arenaTab === 'problems' && (
          <>
            {!activeComp.eligibility.eligible ? (
              <Card className="p-8 sm:p-12 text-center space-y-4">
                <div className="mx-auto h-14 w-14 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Lock className="h-7 w-7" />
                </div>
                <div className="max-w-md mx-auto space-y-1.5">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Maxfiy olimpiada — kirish cheklangan</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">{activeComp.eligibility.reason}</p>
                </div>
                {!user && (
                  <Button onClick={onRequireAuth}>Tizimga kirish</Button>
                )}
              </Card>
            ) : activeComp.problemsLocked && isUpcoming ? (
              <Card className="p-8 sm:p-12 text-center space-y-5">
                <div className="mx-auto h-14 w-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Clock className="h-7 w-7" />
                </div>
                <div className="space-y-1.5 max-w-lg mx-auto">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {activeComp.myRegistration
                      ? 'Ro‘yxatdan o‘tdingiz! Boshlanishini kutmoqdamiz'
                      : 'Olimpiada tez orada boshlanadi'}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Boshlanish vaqti: <strong className="text-slate-800 dark:text-slate-200">{formatDateShort(activeComp.startsAt)}</strong>.
                    Vaqt 00:00:00 bo‘lishi bilan <strong>{activeComp.problemLabels.join(', ')}</strong> masalalari avtomatik ochiladi.
                  </p>
                </div>
                <div className="inline-grid grid-cols-4 gap-2 sm:gap-3 font-mono tabular-nums">
                  {[
                    { v: countdown.days, l: 'kun' },
                    { v: countdown.hours, l: 'soat' },
                    { v: countdown.minutes, l: 'daqiqa' },
                    { v: countdown.seconds, l: 'soniya' },
                  ].map((b) => (
                    <div
                      key={b.l}
                      className="min-w-[64px] sm:min-w-[78px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-3"
                    >
                      <p className="text-2xl sm:text-3xl font-bold text-indigo-600 dark:text-indigo-400">
                        {String(b.v).padStart(2, '0')}
                      </p>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500 mt-0.5">{b.l}</p>
                    </div>
                  ))}
                </div>
                {!activeComp.myRegistration && (
                  <div className="pt-2">
                    <Button
                      size="lg"
                      disabled={busyId === activeComp.id}
                      onClick={() => handleRegister(activeComp, true)}
                    >
                      <ShieldCheck className="h-4 w-4" />
                      {busyId === activeComp.id ? 'Ro‘yxatdan o‘tilmoqda...' : 'Hoziroq ro‘yxatdan o‘tish (+30 XP)'}
                    </Button>
                  </div>
                )}
              </Card>
            ) : activeComp.problems.length === 0 ? (
              <Card className="p-8">
                <EmptyState title="Masalalar hali qo‘shilmagan" description="Admin masalalarni qo‘shgach shu yerda A, B, C, D, E shaklida chiqadi." />
              </Card>
            ) : (
              <div className="space-y-4">
                {/* Interactive A / B / C / D / E Letter Tabs */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {activeComp.problems.map((p) => {
                    const isSelected = activeProblem?.id === p.id;
                    const sub = submittedMap[p.id];
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedProblemId(p.id)}
                        className={`group relative flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition-all ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                            : sub
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-slate-900 dark:text-white hover:border-emerald-500'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white hover:border-indigo-400'
                        }`}
                      >
                        <span
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg font-mono text-lg font-extrabold ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : sub
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          {p.label}
                        </span>
                        <div className="hidden sm:block pr-1">
                          <p className={`text-xs font-bold leading-tight max-w-[140px] truncate ${isSelected ? 'text-white' : ''}`}>
                            {p.title}
                          </p>
                          <p className={`text-[11px] font-mono tabular-nums mt-0.5 ${isSelected ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                            {sub?.score !== null && sub?.score !== undefined ? `${sub.score}/` : ''}{p.points} ball
                          </p>
                        </div>
                        {sub && (
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${isSelected ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-400'}`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Problem Panel */}
                {activeProblem && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <Card className="lg:col-span-7 p-6 space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                        <div className="flex items-start gap-3">
                          <div className="h-11 w-11 rounded-xl bg-indigo-600 text-white font-mono text-xl font-extrabold flex items-center justify-center shrink-0">
                            {activeProblem.label}
                          </div>
                          <div>
                            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                              {activeProblem.title}
                            </h2>
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                              <span className={`px-2 py-0.5 rounded-md font-medium ${diffLabel(activeProblem.difficulty).cls}`}>
                                {diffLabel(activeProblem.difficulty).text}
                              </span>
                              <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                                {activeProblem.points} ball
                              </span>
                              {activeProblem.timeLimit && (
                                <span className="text-slate-500 inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {activeProblem.timeLimit}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="prose prose-sm dark:prose-invert max-w-none">
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                          {activeProblem.statement}
                        </p>
                      </div>

                      {(activeProblem.inputFormat || activeProblem.outputFormat) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {activeProblem.inputFormat && (
                            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Kirish formati</p>
                              <p className="text-xs text-slate-700 dark:text-slate-300">{activeProblem.inputFormat}</p>
                            </div>
                          )}
                          {activeProblem.outputFormat && (
                            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Chiqish formati</p>
                              <p className="text-xs text-slate-700 dark:text-slate-300">{activeProblem.outputFormat}</p>
                            </div>
                          )}
                        </div>
                      )}

                      {activeProblem.examples && activeProblem.examples.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Namunalar</p>
                          {activeProblem.examples.map((ex, i) => (
                            <div
                              key={i}
                              className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3"
                            >
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <span className="text-[10px] font-semibold uppercase text-slate-500">Kirish #{i + 1}</span>
                                  <button
                                    type="button"
                                    onClick={() => copyExample(`in_${i}`, ex.input)}
                                    className="text-slate-400 hover:text-indigo-500"
                                    title="Nusxa olish"
                                  >
                                    {copiedKey === `in_${i}` ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                                  </button>
                                </div>
                                <pre className="font-mono text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap">{ex.input}</pre>
                              </div>
                              <div className="sm:border-l sm:border-slate-200 dark:sm:border-slate-800 sm:pl-3">
                                <div className="flex items-center justify-between mb-1">
                                  <span className="text-[10px] font-semibold uppercase text-slate-500">Chiqish #{i + 1}</span>
                                  <button
                                    type="button"
                                    onClick={() => copyExample(`out_${i}`, ex.output)}
                                    className="text-slate-400 hover:text-indigo-500"
                                    title="Nusxa olish"
                                  >
                                    {copiedKey === `out_${i}` ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                                  </button>
                                </div>
                                <pre className="font-mono text-xs text-emerald-700 dark:text-emerald-300 whitespace-pre-wrap">{ex.output}</pre>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </Card>

                    {/* Independent Answer Submission Card */}
                    <Card className="lg:col-span-5 p-6 flex flex-col space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {activeProblem.label} masala yechimi
                          </h3>
                          {submittedMap[activeProblem.id] && (
                            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                              Saqlangan: {formatDateShort(submittedMap[activeProblem.id].submittedAt)}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setMonoEditor((v) => !v)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium border transition-colors ${
                            monoEditor
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          Kod rejimi
                        </button>
                      </div>

                      {submittedMap[activeProblem.id]?.score !== null &&
                        submittedMap[activeProblem.id]?.score !== undefined && (
                          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 tabular-nums">
                            Hakam bahosi: {submittedMap[activeProblem.id].score} / {activeProblem.points} ball
                          </div>
                        )}

                      <Textarea
                        rows={11}
                        disabled={isFinished}
                        value={answerDrafts[activeProblem.id] || ''}
                        onChange={(e) =>
                          setAnswerDrafts((prev) => ({ ...prev, [activeProblem.id]: e.target.value }))
                        }
                        placeholder={
                          isFinished
                            ? 'Olimpiada yakunlangan.'
                            : `${activeProblem.label} masala bo‘yicha asoslangan yechimingiz, formula yoki kodingizni yozing...`
                        }
                        className={`flex-1 ${monoEditor ? 'font-mono text-xs' : 'text-sm'}`}
                      />

                      {!isFinished && (
                        <Button
                          className="w-full"
                          disabled={busyId === activeProblem.id}
                          onClick={() => handleSubmitProblem(activeComp, activeProblem)}
                        >
                          <Send className="h-4 w-4" />
                          {busyId === activeProblem.id
                            ? 'Yuborilmoqda...'
                            : submittedMap[activeProblem.id]
                            ? `${activeProblem.label} yechimni yangilash`
                            : `${activeProblem.label} yechimni yuborish (+20 XP)`}
                        </Button>
                      )}
                    </Card>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ARENA TAB: RULES */}
        {arenaTab === 'rules' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Card className="p-6 space-y-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Olimpiada qoidalari</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                {activeComp.rules}
              </p>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-500">
                <p><strong>Kirish talabi:</strong> {activeComp.eligibility.accessRuleText}</p>
                <p><strong>Boshlanish:</strong> {formatDateShort(activeComp.startsAt)}</p>
                <p><strong>Tugash:</strong> {formatDateShort(activeComp.endsAt)}</p>
              </div>
            </Card>
            <Card className="p-6 space-y-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                Mukofotlar va Sertifikat
              </h3>
              <p className="text-sm text-slate-700 dark:text-slate-200">{activeComp.prizeText}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Olimpiada yakunlangach, hakamlar barcha yechimlarni baholaydi va g‘oliblarga rasmiy muhrlangan PDF Diplom (1-o‘rin Oltin, 2-o‘rin Kumush, 3-o‘rin Bronza) hamda qatnashchilarga tasdiqlangan sertifikat beriladi.
              </p>
            </Card>
          </div>
        )}

        {/* ARENA TAB: LEADERBOARD */}
        {arenaTab === 'leaderboard' && (
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                Olimpiada natijalari
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">{activeComp.leaderboard.length} baholangan</span>
            </div>
            {activeComp.leaderboard.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  title="Natijalar hali e’lon qilinmagan"
                  description="Admin yechimlarni baholagach, yakuniy reyting va g‘oliblar shu yerda chiqadi."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-slate-500 bg-slate-50 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800">
                    <tr>
                      <th className="text-left px-5 py-3">O‘rin</th>
                      <th className="text-left px-5 py-3">Ishtirokchi</th>
                      <th className="text-left px-5 py-3">Unvon / Diplom</th>
                      <th className="text-right px-5 py-3">Ball</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeComp.leaderboard.map((row) => (
                      <tr
                        key={row.id}
                        className={row.userId === user?.id ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''}
                      >
                        <td className="px-5 py-3 font-mono font-bold tabular-nums">
                          {row.rank === 1 ? (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-slate-950 text-xs">1</span>
                          ) : row.rank === 2 ? (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-300 text-slate-900 text-xs">2</span>
                          ) : row.rank === 3 ? (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-400 text-slate-950 text-xs">3</span>
                          ) : (
                            `#${row.rank}`
                          )}
                        </td>
                        <td className="px-5 py-3 font-semibold text-slate-900 dark:text-white">{row.userName}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">
                          {row.rankLabel ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 font-medium">
                              <Award className="h-3 w-3" />
                              {row.rankLabel}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                          {row.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        <PdfViewerModal
          open={Boolean(certPreview)}
          title={certPreview?.title || 'Sertifikat'}
          pdfPath={certPreview?.pdfPath || null}
          onClose={() => setCertPreview(null)}
          onToast={onToast}
        />
      </div>
    );
  }

  // ================= CATALOG VIEW =================
  return (
    <div className="space-y-6">
      {/* Editorial Hero */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-amber-300">
              <Trophy className="h-3.5 w-3.5" />
              EduCore-AI Arena
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Respublika & Maxfiy Olimpiadalar
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Ro‘yxatdan o‘ting — boshlanish vaqti kelganda A, B, C, D, E masalalar avtomatik ochiladi. Eng yaxshi ishtirokchilarga rasmiy PDF diplom va sertifikatlar beriladi.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 shrink-0 font-mono tabular-nums">
            <div className="rounded-xl bg-white/10 border border-white/10 px-4 py-3 text-center">
              <p className="text-2xl font-bold text-emerald-300">{counts.live}</p>
              <p className="text-[10px] uppercase tracking-wider text-slate-300">Jarayonda</p>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 px-4 py-3 text-center">
              <p className="text-2xl font-bold text-indigo-300">{counts.upcoming}</p>
              <p className="text-[10px] uppercase tracking-wider text-slate-300">Yaqinda</p>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 px-4 py-3 text-center">
              <p className="text-2xl font-bold text-amber-300">{counts.priv}</p>
              <p className="text-[10px] uppercase tracking-wider text-slate-300">Maxfiy</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 overflow-x-auto w-fit max-w-full">
        {(
          [
            { id: 'all', label: 'Barchasi' },
            { id: 'live', label: 'Jarayonda' },
            { id: 'upcoming', label: 'Yaqinda' },
            { id: 'public', label: 'Ochiq' },
            { id: 'private', label: 'Maxfiy' },
            { id: 'finished', label: 'Yakunlangan' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              filter === f.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 animate-pulse" />
          ))}
        </div>
      ) : filteredList.length === 0 ? (
        <Card className="p-10">
          <EmptyState title="Bu bo‘limda olimpiada topilmadi" description="Boshqa filtrni tanlab ko‘ring." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredList.map((c) => {
            const isLive = c.runtimeStatus === 'live';
            const isUpcoming = c.runtimeStatus === 'upcoming';
            const isFinished = c.runtimeStatus === 'finished';
            const targetMs = isUpcoming ? Date.parse(c.startsAt) : Date.parse(c.endsAt);
            const cd = formatCountdown(targetMs - nowMs);
            const fillPct = Math.min(100, Math.round((c.registeredCount / Math.max(1, c.maxParticipants)) * 100));

            return (
              <Card
                key={c.id}
                className="p-6 flex flex-col justify-between hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
              >
                <div className="space-y-4">
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full ${
                          isLive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : isUpcoming
                            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : isUpcoming ? 'bg-indigo-500' : 'bg-slate-400'}`} />
                        {isLive ? 'LIVE' : isUpcoming ? 'YAQINDA' : 'YAKUNLANGAN'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full ${
                          c.visibility === 'private'
                            ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                        }`}
                      >
                        {c.visibility === 'private' ? <Lock className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
                        {c.visibility === 'private' ? 'Maxfiy' : 'Ochiq'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full ${diffLabel(c.difficulty).cls}`}>
                        {diffLabel(c.difficulty).text}
                      </span>
                    </div>

                    {!isFinished && (
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-indigo-500" />
                        {cd.compact}
                      </span>
                    )}
                  </div>

                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      {categoryName(c.categorySlug)}
                    </p>
                    <h3 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white leading-snug">
                      {pickLocalized(lang, c, 'title')}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                      {c.description}
                    </p>
                  </div>

                  {/* Problem letters strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(c.problemLabels.length > 0 ? c.problemLabels : []).map((lbl) => (
                        <span
                          key={lbl}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs font-bold text-slate-800 dark:text-slate-100"
                        >
                          {lbl}
                        </span>
                      ))}
                      <span className="text-[11px] text-slate-500 ml-1">
                        {c.problemsCount} ta masala
                      </span>
                    </div>
                    {c.visibility === 'private' && (
                      <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                        {c.eligibility.accessRuleText}
                      </span>
                    )}
                  </div>

                  {/* Progress & Meta */}
                  <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Trophy className="h-3.5 w-3.5 text-amber-500" />
                        <span className="truncate max-w-[260px]">{c.prizeText}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-500 shrink-0">
                        <Users className="h-3.5 w-3.5" />
                        {c.registeredCount}/{c.maxParticipants}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${fillPct}%` }} />
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {c.myCertificate && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-300"
                      onClick={() => openCertificatePdf(c.myCertificate!)}
                    >
                      <Award className="h-3.5 w-3.5" />
                      Sertifikat
                    </Button>
                  )}

                  {!c.eligibility.eligible ? (
                    <Button size="sm" variant="outline" className="flex-1" onClick={() => openArena(c)}>
                      <Lock className="h-3.5 w-3.5 text-amber-500" />
                      Kirish talablarini ko‘rish
                    </Button>
                  ) : c.myRegistration || isFinished ? (
                    <Button size="sm" className="flex-1" onClick={() => openArena(c)}>
                      <Play className="h-3.5 w-3.5" />
                      {isLive ? 'Arenaga kirish' : isUpcoming ? 'Kutish xonasi' : 'Natijalarni ko‘rish'}
                    </Button>
                  ) : isLive ? (
                    <>
                      <Button size="sm" className="flex-1" onClick={() => openArena(c)}>
                        <Play className="h-3.5 w-3.5" />
                        Arenani ochish
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === c.id}
                        onClick={() => handleRegister(c, true)}
                      >
                        Qatnashish
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      className="flex-1"
                      disabled={busyId === c.id}
                      onClick={() => handleRegister(c, true)}
                    >
                      {busyId === c.id ? 'Yozilmoqda...' : 'Ro‘yxatdan o‘tish (+30 XP)'}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <PdfViewerModal
        open={Boolean(certPreview)}
        title={certPreview?.title || 'Sertifikat'}
        pdfPath={certPreview?.pdfPath || null}
        onClose={() => setCertPreview(null)}
        onToast={onToast}
      />
    </div>
  );
}

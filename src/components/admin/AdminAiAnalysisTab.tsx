import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import { formatDateShort, formatUzs } from '../../lib/utils';
import { Button, Card, EmptyState, Textarea } from '../ui/Primitives';

export type AdminAnalysisFocus = 'all' | 'users' | 'content' | 'revenue' | 'ai' | 'security';

export interface AdminAnalysisResult {
  id: string;
  focus: AdminAnalysisFocus;
  question: string;
  analysis: string;
  model: string;
  latencyMs: number;
  generatedAt: string;
}

interface SnapshotSummary {
  totalUsers: number;
  premiumSubscribers: number;
  totalCourses: number;
  totalLessons: number;
  totalQuizzes: number;
  verifiedRevenueUzs: number;
  aiRequestsTotal: number;
  aiErrors: number;
  aiAvgLatencyMs: number;
  aiSuccessRatePercent?: number;
  pendingOrdersCount: number;
  pendingRoleRequestsCount?: number;
  openReportsCount: number;
}

const FOCUS_OPTIONS: Array<{
  id: AdminAnalysisFocus;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'all', label: 'To‘liq tahlil', desc: 'Butun platforma auditi', icon: Sparkles },
  { id: 'users', label: 'Foydalanuvchilar', desc: 'O‘sish, rollar va faollik', icon: Users },
  { id: 'content', label: 'Kontent', desc: 'Kurs, test, kitob va video', icon: BookOpen },
  { id: 'revenue', label: 'Daromad & Obuna', desc: 'To‘lovlar va tariflar', icon: Wallet },
  { id: 'ai', label: 'AI holati', desc: 'Tezlik, xarajat va xatolar', icon: Activity },
  { id: 'security', label: 'Xavfsizlik', desc: 'Moderatsiya va ruxsatlar', icon: ShieldCheck },
];

const QUICK_QUESTIONS = [
  'Hozir saytdagi eng muhim 3 ta muammo va yechimi nima?',
  'Obuna va daromadni oshirish uchun qanday amaliy qadamlar tavsiya qilasan?',
  'AI tizimining tezligi va xatolarini qanday yaxshilash mumkin?',
  'Qaysi kurs yoki kontent yo‘nalishini ko‘paytirish kerak?',
];

export function AdminAiAnalysisTab({
  metrics,
  onToast,
}: {
  metrics: SnapshotSummary | null;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [focus, setFocus] = useState<AdminAnalysisFocus>('all');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [history, setHistory] = useState<AdminAnalysisResult[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const activeReport = history.find((h) => h.id === activeId) || history[0] || null;

  async function runAnalysis(targetFocus: AdminAnalysisFocus, customQuestion?: string) {
    setLoading(true);
    setError('');
    setFocus(targetFocus);
    try {
      const q = (customQuestion ?? '').trim();
      const res = await apiFetch<{
        analysis: string;
        model: string;
        latencyMs: number;
        generatedAt: string;
        focus: AdminAnalysisFocus;
        question: string;
      }>('/api/admin/ai-analyze', {
        method: 'POST',
        body: JSON.stringify({
          focus: targetFocus,
          question: q || undefined,
          language: 'uz',
        }),
      });

      const entry: AdminAnalysisResult = {
        id: `${Date.now()}`,
        focus: res.focus || targetFocus,
        question: res.question || q,
        analysis: res.analysis,
        model: res.model,
        latencyMs: res.latencyMs,
        generatedAt: res.generatedAt,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 8));
      setActiveId(entry.id);
      if (customQuestion !== undefined) setQuestion('');
      onToast('AI tahlili tayyor', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI tahlilini olishda xatolik yuz berdi.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function copyReport(entry: AdminAnalysisResult) {
    try {
      await navigator.clipboard.writeText(entry.analysis);
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId(null), 1800);
      onToast('Hisobot nusxalandi', 'success');
    } catch {
      onToast('Nusxalab bo‘lmadi', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {metrics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-4">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Auditoriya</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">{metrics.totalUsers}</p>
            <p className="text-xs text-slate-500 tabular-nums">
              {metrics.premiumSubscribers} Premium · {metrics.pendingRoleRequestsCount || 0} so‘rov
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Kontent bazasi</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">{metrics.totalCourses}</p>
            <p className="text-xs text-slate-500 tabular-nums">
              {metrics.totalLessons} dars · {metrics.totalQuizzes} test
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Tushum</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">{formatUzs(metrics.verifiedRevenueUzs)}</p>
            <p className="text-xs text-slate-500 tabular-nums">{metrics.pendingOrdersCount} kutilayotgan buyurtma</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">AI ishonchlilik</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">
              {metrics.aiSuccessRatePercent ?? 100}%
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {metrics.aiErrors} xato · {metrics.aiAvgLatencyMs} ms
            </p>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="p-5 lg:col-span-5 space-y-5 h-fit">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-500" />
              AI Platforma Tahlilchisi
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Gemini real platforma ko‘rsatkichlarini (shaxsiy parol va maxfiy ma’lumotlarsiz) tahlil qilib, aniq hisobot va tavsiyalar beradi.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {FOCUS_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = focus === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loading}
                  onClick={() => runAnalysis(opt.id)}
                  className={`text-left p-3 rounded-xl border transition-colors ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  } disabled:opacity-60`}
                >
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 shrink-0 ${isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'}`} />
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{opt.label}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              AI dan ixtiyoriy savol so‘rang
            </label>
            <Textarea
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Masalan: Oxirgi 14 kunda AI xatolari va obunalar holati qanday?"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => runAnalysis('all', q)}
                  className="text-left text-[11px] px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <Button
              type="button"
              className="w-full"
              disabled={loading}
              onClick={() => runAnalysis(focus, question)}
            >
              {loading ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Gemini tahlil qilmoqda...
                </>
              ) : (
                <>
                  <TrendingUp className="h-4 w-4" />
                  {question.trim() ? 'Savolni tahlil qilish' : 'To‘liq tahlilni boshlash'}
                </>
              )}
            </Button>
          </div>

          {history.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                Ushbu sessiyadagi hisobotlar ({history.length})
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {history.map((item) => {
                  const isActive = activeReport?.id === item.id;
                  const focusLabel = FOCUS_OPTIONS.find((f) => f.id === item.focus)?.label || item.focus;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveId(item.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                        isActive
                          ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30 text-slate-900 dark:text-white'
                          : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <p className="font-medium truncate">
                        {item.question ? item.question : focusLabel}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
                        {formatDateShort(item.generatedAt)} · {item.latencyMs} ms
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </Card>

        <Card className="p-6 lg:col-span-7 min-h-[420px] flex flex-col">
          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Tahlil bajarilmadi</p>
                <p>{error}</p>
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center py-16 text-center space-y-3">
              <RefreshCw className="h-8 w-8 text-indigo-500 animate-spin" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Platforma ma’lumotlari tahlil qilinmoqda...
              </p>
              <p className="text-xs text-slate-500 max-w-sm">
                Foydalanuvchilar, kurslar, testlar, buyurtmalar, AI xatolari va moderatsiya navbati o‘rganilmoqda.
              </p>
            </div>
          ) : activeReport ? (
            <div className="flex flex-col h-full">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {activeReport.question
                      ? `Savol: ${activeReport.question}`
                      : `AI hisobot: ${FOCUS_OPTIONS.find((f) => f.id === activeReport.focus)?.label || activeReport.focus}`}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    {activeReport.model} · {activeReport.latencyMs} ms · {formatDateShort(activeReport.generatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => copyReport(activeReport)}>
                    {copiedId === activeReport.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === activeReport.id ? 'Nusxalandi' : 'Nusxalash'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => runAnalysis(activeReport.focus, activeReport.question || undefined)}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Yangilash
                  </Button>
                </div>
              </div>
              <div className="prose prose-sm dark:prose-invert max-w-none prose-headings:text-slate-900 dark:prose-headings:text-white prose-h2:text-base prose-h2:mt-5 prose-h2:mb-2 prose-p:leading-relaxed prose-li:my-0.5 overflow-y-auto">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeReport.analysis}</ReactMarkdown>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <EmptyState
                icon={Sparkles}
                title="AI tahlilini boshlashga tayyor"
                description="Chap tomondan tahlil yo‘nalishini tanlang yoki platforma bo‘yicha o‘zingizning savolingizni yozing."
                action={
                  <Button size="sm" onClick={() => runAnalysis('all')}>
                    <Sparkles className="h-4 w-4" />
                    To‘liq tahlil olish
                  </Button>
                }
              />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

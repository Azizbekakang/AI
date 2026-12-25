import { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  Code2,
  Copy,
  History,
  Loader2,
  Play,
  Sparkles,
  Trash2,
  Crown,
  Zap,
  AlertCircle,
} from 'lucide-react';
import { apiFetch, ApiError } from '../api/client';
import type { AuthUser, CodeAiHistoryItem, Language, UserProfile } from '../types';
import { Button, Card, EmptyState, PageHeader, Select, Textarea } from '../components/ui/Primitives';

type CodeAiLanguage =
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'cpp'
  | 'sql'
  | 'sklearn'
  | 'html_css';

type CodeAiMode = 'write' | 'debug' | 'explain' | 'optimize' | 'tests' | 'olympiad';

interface CodeAIPageProps {
  user: AuthUser;
  profile: UserProfile | null;
  lang: Language;
  onOpenMarketplace: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

interface CodeHistoryResponse {
  items: CodeAiHistoryItem[];
  dailyUsed: number;
  dailyLimit: number;
  quotaRemaining: number;
}

interface CodeGenerateResponse {
  item: CodeAiHistoryItem;
  dailyUsed: number;
  dailyLimit: number;
  quotaRemaining: number;
}

const LANGUAGES: { value: CodeAiLanguage; label: string }[] = [
  { value: 'python', label: 'Python' },
  { value: 'sklearn', label: 'Scikit-Learn / ML' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'cpp', label: 'C++ (Olimpiada)' },
  { value: 'sql', label: 'SQL' },
  { value: 'html_css', label: 'HTML / CSS' },
];

const MODES: { value: CodeAiMode; label: Record<Language, string>; desc: Record<Language, string> }[] = [
  {
    value: 'write',
    label: { uz: 'Kod yozish', en: 'Write code', ru: 'Написать код' },
    desc: { uz: 'Yangi yechim yaratish', en: 'Generate solution', ru: 'Создать решение' },
  },
  {
    value: 'debug',
    label: { uz: 'Xatoni topish', en: 'Debug', ru: 'Отладка' },
    desc: { uz: 'Bug va xatolarni tuzatish', en: 'Find and fix bugs', ru: 'Найти и исправить баги' },
  },
  {
    value: 'explain',
    label: { uz: 'Tushuntirish', en: 'Explain', ru: 'Объяснить' },
    desc: { uz: 'Qatorma-qator sharh', en: 'Line-by-line guide', ru: 'Построчный разбор' },
  },
  {
    value: 'optimize',
    label: { uz: 'Optimallashtirish', en: 'Optimize', ru: 'Оптимизация' },
    desc: { uz: 'Tezlik va toza kod', en: 'Speed & clean code', ru: 'Скорость и чистота' },
  },
  {
    value: 'tests',
    label: { uz: 'Test yozish', en: 'Write tests', ru: 'Тесты' },
    desc: { uz: 'Unit test va edge-case', en: 'Unit tests & edge cases', ru: 'Юнит-тесты и кейсы' },
  },
  {
    value: 'olympiad',
    label: { uz: 'Olimpiada yechimi', en: 'Olympiad', ru: 'Олимпиада' },
    desc: { uz: 'Algoritmik tahlil (O(N))', en: 'Algorithmic analysis', ru: 'Алгоритмический разбор' },
  },
];

const QUICK_PROMPTS: { language: CodeAiLanguage; mode: CodeAiMode; label: string; prompt: string; code?: string }[] = [
  {
    language: 'sklearn',
    mode: 'write',
    label: 'ML Pipeline (Sklearn)',
    prompt: 'Scikit-Learn da ColumnTransformer va Pipeline bilan RandomForestClassifier modelini tuzib, 5-fold cross-validation bilan baholovchi to‘liq kod yoz.',
  },
  {
    language: 'cpp',
    mode: 'olympiad',
    label: 'Olimpiada: Dijkstra',
    prompt: 'C++ tilida vaznli grafda eng qisqa yo‘lni topuvchi Dijkstra algoritmini O((V+E) log V) da yoz va tushuntir.',
  },
  {
    language: 'python',
    mode: 'debug',
    label: 'Python xatoni tuzatish',
    prompt: 'Quyidagi funksiyada nima xato va uni qanday to‘g‘ri yozish kerak?',
    code: 'def avg(nums):\n    total = 0\n    for i in range(len(nums)):\n        total += nums[i]\n    return total / len(nums)\n\nprint(avg([]))',
  },
  {
    language: 'sql',
    mode: 'optimize',
    label: 'SQL so‘rovni tezlashtirish',
    prompt: 'Top 5 eng faol talabalarni oxirgi 30 kundagi XP bo‘yicha chiqaruvchi optimal SQL so‘rov yoz va indeks tavsiya qil.',
  },
];

const COPY = {
  uz: {
    title: 'Maxsus Kod AI Studio',
    subtitle: 'Dasturlash, Scikit-Learn ML, SQL va Olimpiada masalalari uchun maxsus AI yordamchi.',
    language: 'Dasturlash tili',
    mode: 'Rejim',
    promptLabel: 'Vazifa yoki savol',
    promptPlaceholder: 'Masalan: Python da binarniy qidiruv algoritmini yoz va vaqt murakkabligini tushuntir...',
    codeLabel: 'Mavjud kod (ixtiyoriy)',
    codePlaceholder: '// Kodingizni shu yerga qo‘ying (debug, tushuntirish yoki optimallashtirish uchun)',
    run: 'AI bilan bajarish',
    running: 'Yaratilmoqda...',
    copy: 'Nusxalash',
    copied: 'Nusxalandi',
    result: 'AI Natijasi',
    emptyResult: 'Til va rejimni tanlang, savol yozing va "AI bilan bajarish" tugmasini bosing.',
    history: 'So‘rovlar tarixi',
    emptyHistory: 'Hozircha kod so‘rovlari yo‘q.',
    quota: 'Kunlik limit',
    upgrade: 'Premiumga o‘tish',
    limitReached: 'Bugungi bepul AI limitingiz tugadi. Cheklovsiz ishlash uchun Premium tarifga o‘ting.',
    quickTitle: 'Tezkor andozalar',
    deleteOk: 'Tarixdan o‘chirildi',
    promptMin: 'Kamida 3 ta belgi kiriting.',
  },
  en: {
    title: 'Dedicated Code AI Studio',
    subtitle: 'Specialized AI workspace for coding, Scikit-Learn ML, SQL, and Olympiad problems.',
    language: 'Programming language',
    mode: 'Mode',
    promptLabel: 'Task or question',
    promptPlaceholder: 'Example: Write binary search in Python and explain its time complexity...',
    codeLabel: 'Existing code (optional)',
    codePlaceholder: '// Paste your code here for debugging, explanation, or optimization',
    run: 'Run with AI',
    running: 'Generating...',
    copy: 'Copy',
    copied: 'Copied',
    result: 'AI Output',
    emptyResult: 'Pick a language and mode, enter your prompt, and press Run with AI.',
    history: 'History',
    emptyHistory: 'No code requests yet.',
    quota: 'Daily limit',
    upgrade: 'Upgrade to Premium',
    limitReached: 'Your daily free AI limit is reached. Upgrade to Premium for higher limits.',
    quickTitle: 'Quick templates',
    deleteOk: 'Deleted from history',
    promptMin: 'Enter at least 3 characters.',
  },
  ru: {
    title: 'Специальный Код AI Студия',
    subtitle: 'Специализированный AI для кода, Scikit-Learn ML, SQL и олимпиадных задач.',
    language: 'Язык программирования',
    mode: 'Режим',
    promptLabel: 'Задача или вопрос',
    promptPlaceholder: 'Например: Напиши бинарный поиск на Python и объясни сложность...',
    codeLabel: 'Исходный код (необязательно)',
    codePlaceholder: '// Вставьте ваш код сюда для отладки, разбора или оптимизации',
    run: 'Запустить с AI',
    running: 'Генерация...',
    copy: 'Копировать',
    copied: 'Скопировано',
    result: 'Ответ AI',
    emptyResult: 'Выберите язык и режим, введите задачу и нажмите "Запустить с AI".',
    history: 'История запросов',
    emptyHistory: 'Пока нет запросов.',
    quota: 'Дневной лимит',
    upgrade: 'Перейти на Premium',
    limitReached: 'Дневной бесплатный лимит AI исчерпан. Перейдите на Premium.',
    quickTitle: 'Быстрые шаблоны',
    deleteOk: 'Удалено из истории',
    promptMin: 'Введите минимум 3 символа.',
  },
};

export function CodeAIPage({ user, profile, lang, onOpenMarketplace, onToast }: CodeAIPageProps) {
  const c = COPY[lang] || COPY.uz;

  const [language, setLanguage] = useState<CodeAiLanguage>('python');
  const [mode, setMode] = useState<CodeAiMode>('write');
  const [prompt, setPrompt] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const [history, setHistory] = useState<CodeAiHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [activeItem, setActiveItem] = useState<CodeAiHistoryItem | null>(null);
  const [dailyUsed, setDailyUsed] = useState(0);
  const isFreePlan = !profile?.isPremium && (profile?.premiumPlanCode || 'free') === 'free';
  const activePlanLabel = isFreePlan
    ? 'Bepul tarif'
    : (profile?.premiumPlanCode || 'plus').toUpperCase();
  const [dailyLimit, setDailyLimit] = useState(
    profile?.premiumDailyAiLimit ?? (isFreePlan ? 10 : 150)
  );
  const [quotaRemaining, setQuotaRemaining] = useState(
    profile?.premiumDailyAiLimit ?? (isFreePlan ? 10 : 150)
  );

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const data = await apiFetch<CodeHistoryResponse>('/api/ai/code/history');
      setHistory(data.items || []);
      setDailyUsed(data.dailyUsed ?? 0);
      setDailyLimit(data.dailyLimit ?? 10);
      setQuotaRemaining(data.quotaRemaining ?? Math.max(0, (data.dailyLimit ?? 10) - (data.dailyUsed ?? 0)));
      if (!activeItem && data.items?.length) {
        setActiveItem(data.items[0]);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        onToast(err.message, 'error');
      }
    } finally {
      setLoadingHistory(false);
    }
  }, [activeItem, onToast]);

  useEffect(() => {
    void loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const handleRun = async () => {
    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setErrorMsg(c.promptMin);
      return;
    }
    setErrorMsg('');
    setRunning(true);
    try {
      const data = await apiFetch<CodeGenerateResponse>('/api/ai/code', {
        method: 'POST',
        body: JSON.stringify({
          language,
          mode,
          prompt: trimmed,
          codeInput: codeInput.trim() ? codeInput : undefined,
          uiLanguage: lang,
        }),
      });
      setActiveItem(data.item);
      setHistory((prev) => [data.item, ...prev.filter((i) => i.id !== data.item.id)]);
      setDailyUsed(data.dailyUsed);
      setDailyLimit(data.dailyLimit);
      setQuotaRemaining(data.quotaRemaining);
      onToast('+8 XP', 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Server xatosi';
      setErrorMsg(msg);
      onToast(msg, 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/ai/code/history/${id}`, { method: 'DELETE' });
      setHistory((prev) => prev.filter((item) => item.id !== id));
      if (activeItem?.id === id) {
        setActiveItem(null);
      }
      onToast(c.deleteOk, 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Xatolik', 'error');
    }
  };

  const handleCopy = async () => {
    if (!activeItem?.output) return;
    try {
      await navigator.clipboard.writeText(activeItem.output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('Nusxalab bo‘lmadi', 'error');
    }
  };

  const quotaPct = dailyLimit > 0 ? Math.min(100, Math.round((dailyUsed / dailyLimit) * 100)) : 0;
  const isLimitReached = quotaRemaining <= 0;

  return (
    <div className="space-y-6 text-slate-100">
      <PageHeader
        title={c.title}
        subtitle={c.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2 text-xs">
              <Zap className="h-4 w-4 text-amber-400" />
              <span className="text-slate-400">{c.quota}:</span>
              <span className="font-semibold text-white">
                {dailyUsed} / {dailyLimit}
              </span>
              {profile && (
                <span className="ml-1 border-l border-slate-700 pl-2 text-sky-400 font-semibold">
                  {profile.xp} XP
                </span>
              )}
            </div>
            {isFreePlan && (
              <Button variant="secondary" size="sm" onClick={onOpenMarketplace}>
                <Crown className="h-4 w-4 text-amber-400" />
                {c.upgrade}
              </Button>
            )}
          </div>
        }
      />

      {/* Daily Quota Bar */}
      <Card className="p-4 bg-slate-900/80 border-slate-800">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="text-slate-300 font-medium">
            {c.quota}: {dailyUsed} / {dailyLimit} ({quotaRemaining} qoldi)
          </span>
          <span className={quotaPct >= 90 ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
            {activePlanLabel}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full transition-all duration-300 ${
              quotaPct >= 90 ? 'bg-rose-500' : quotaPct >= 65 ? 'bg-amber-500' : 'bg-sky-500'
            }`}
            style={{ width: `${quotaPct}%` }}
          />
        </div>
        {isLimitReached && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
              {c.limitReached}
            </span>
            <Button size="sm" variant="primary" onClick={onOpenMarketplace}>
              {c.upgrade}
            </Button>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Workspace */}
        <div className="space-y-5 lg:col-span-8">
          <Card className="p-5 bg-slate-900/80 border-slate-800 space-y-4">
            {/* Quick templates */}
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                {c.quickTitle}
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setLanguage(tpl.language);
                      setMode(tpl.mode);
                      setPrompt(tpl.prompt);
                      setCodeInput(tpl.code || '');
                      setErrorMsg('');
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:bg-slate-800 transition"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  {c.language}
                </label>
                <Select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as CodeAiLanguage)}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  {c.mode}
                </label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {MODES.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setMode(m.value)}
                      className={`rounded-lg border px-2 py-2 text-left text-xs font-medium transition ${
                        mode === m.value
                          ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                          : 'border-slate-700 bg-slate-800/60 text-slate-300 hover:border-slate-600'
                      }`}
                      title={m.desc[lang]}
                    >
                      {m.label[lang]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                {c.promptLabel}
              </label>
              <Textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={c.promptPlaceholder}
                rows={4}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                {c.codeLabel}
              </label>
              <textarea
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder={c.codePlaceholder}
                rows={6}
                spellCheck={false}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-xs leading-relaxed text-emerald-300 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-3">
              <Button
                variant="primary"
                onClick={handleRun}
                disabled={running || isLimitReached}
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {c.running}
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    {c.run}
                  </>
                )}
              </Button>
            </div>
          </Card>

          {/* Output Card */}
          <Card className="p-5 bg-slate-900/80 border-slate-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-white">{c.result}</h2>
                {activeItem && (
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-sky-300 uppercase">
                    {activeItem.language} · {activeItem.mode}
                  </span>
                )}
              </div>
              {activeItem && (
                <Button variant="ghost" size="sm" onClick={handleCopy}>
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      {c.copied}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      {c.copy}
                    </>
                  )}
                </Button>
              )}
            </div>

            {activeItem ? (
              <div className="prose-educore max-w-none text-sm text-slate-200">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeItem.output}</ReactMarkdown>
              </div>
            ) : (
              <EmptyState
                icon={Code2}
                title={c.result}
                description={c.emptyResult}
              />
            )}
          </Card>
        </div>

        {/* History Sidebar */}
        <div className="lg:col-span-4">
          <Card className="p-4 bg-slate-900/80 border-slate-800 sticky top-24">
            <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-slate-400" />
                <h3 className="text-sm font-semibold text-white">{c.history}</h3>
              </div>
              <span className="text-xs text-slate-400">{history.length}</span>
            </div>

            {loadingHistory ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-16 rounded-xl bg-slate-800/70 animate-pulse" />
                ))}
              </div>
            ) : history.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">{c.emptyHistory}</p>
            ) : (
              <div className="max-h-[580px] space-y-2 overflow-y-auto pr-1">
                {history.map((item) => {
                  const selected = activeItem?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`group rounded-xl border p-3 transition cursor-pointer ${
                        selected
                          ? 'border-sky-500/70 bg-sky-500/10'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                      }`}
                      onClick={() => setActiveItem(item)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                            <span>{item.language}</span>
                            <span className="text-slate-600">•</span>
                            <span className="text-slate-400">{item.mode}</span>
                          </div>
                          <p className="line-clamp-2 text-xs text-slate-200">{item.prompt}</p>
                          <p className="mt-1 text-[10px] text-slate-500">
                            {new Date(item.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDelete(item.id);
                          }}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 transition"
                          title="O‘chirish"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Code2,
  FileText,
  History,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { apiFetch, streamAIChat } from '../api/client';
import { getT } from '../lib/i18n';
import type { AIConversation, AILearningMode, AIMessage, Language } from '../types';
import { Button, Card, Input, Select, Textarea } from '../components/ui/Primitives';

const SUBJECTS = [
  'Matematika',
  'Algebra',
  'Geometriya',
  'Fizika',
  'Kimyo',
  'Biologiya',
  'Tarix',
  'Ingliz tili',
  'Dasturlash',
  "Sun'iy intellekt",
];

const MODES: Array<{ value: AILearningMode; labelUz: string; labelEn: string; labelRu: string }> = [
  { value: 'socratic', labelUz: 'Sokratik ustoz', labelEn: 'Socratic Tutor', labelRu: 'Сократический' },
  { value: 'quick', labelUz: 'Tezkor javob', labelEn: 'Quick Answer', labelRu: 'Быстрый ответ' },
  { value: 'detailed', labelUz: 'Batafsil tushuntirish', labelEn: 'Detailed Explanation', labelRu: 'Подробное объяснение' },
  { value: 'math_solver', labelUz: 'Bosqichma-bosqich matematika', labelEn: 'Math Step-by-Step', labelRu: 'Пошаговая математика' },
  { value: 'exam_prep', labelUz: 'Imtihon / DTM tayyorgarlik', labelEn: 'Exam Prep', labelRu: 'Подготовка к экзамену' },
  { value: 'code_tutor', labelUz: 'Kod tahlili & debug', labelEn: 'Code Debug & Explain', labelRu: 'Анализ кода' },
  { value: 'essay_review', labelUz: 'Insho tekshirish', labelEn: 'Essay Correction', labelRu: 'Проверка эссе' },
  { value: 'vocab_trainer', labelUz: "Lug'at mashqi", labelEn: 'Vocabulary Trainer', labelRu: 'Тренажер слов' },
  { value: 'mentor', labelUz: 'Akademik mentor', labelEn: 'Mentor Mode', labelRu: 'Режим ментора' },
  { value: 'summarizer', labelUz: 'Dars konspekti', labelEn: 'Lesson Summarizer', labelRu: 'Конспект урока' },
];

const QUICK_PROMPTS = [
  'x² - 5x + 6 = 0 tenglamani bosqichma-bosqich tushuntiring',
  "Python'da rekursiya nima? Oddiy misol bilan ko'rsating",
  'Nyutonning 2-qonuniga doir 2 ta imtihon masalasi bering',
  "IELTS Writing Task 2 uchun kuchli kirish paragrafi qanday yoziladi?",
];

function friendlyModelLabel(model: string): string {
  if (model.includes('lite')) return 'Gemini 3.5 Flash';
  if (model.includes('helium')) return 'Gemini 4 Flash';
  return 'EduCore AI';
}

export function AITutorPage({
  lang,
  initialPrompt,
  initialSubject,
  onConsumeInitialPrompt,
  onOpenCodeAi,
  onToast,
}: {
  lang: Language;
  initialPrompt?: string | null;
  initialSubject?: string | null;
  onConsumeInitialPrompt?: () => void;
  onOpenCodeAi?: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [tab, setTab] = useState<'chat' | 'pdf'>('chat');
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [limit, setLimit] = useState<number | null>(null);
  const [activeModel, setActiveModel] = useState('gemini-3.5-flash-lite');
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  // Settings & responsive panels
  const [subject, setSubject] = useState('Matematika');
  const [mode, setMode] = useState<AILearningMode>('socratic');
  const [grade, setGrade] = useState('9-sinf');
  const [depth, setDepth] = useState<'concise' | 'balanced' | 'deep'>('balanced');
  const [replyLang, setReplyLang] = useState<Language>(lang);
  const [showSettings, setShowSettings] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<'none' | 'history' | 'settings'>('none');

  // Multimodal attachment
  const [attachment, setAttachment] = useState<{ name: string; mimeType: string; base64Data: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Voice input
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  // PDF Analyzer tab
  const [pdfFile, setPdfFile] = useState<{ name: string; mimeType: string; base64Data: string } | null>(null);
  const [pdfPrompt, setPdfPrompt] = useState('');
  const [pdfResult, setPdfResult] = useState('');
  const [analyzingPdf, setAnalyzingPdf] = useState(false);

  useEffect(() => {
    setReplyLang(lang);
  }, [lang]);

  useEffect(() => {
    loadInitial();
  }, []);

  useEffect(() => {
    if (initialPrompt) {
      setTab('chat');
      setActiveConvId(null);
      setMessages([]);
      setInputText(initialPrompt);
      if (initialSubject && SUBJECTS.includes(initialSubject)) {
        setSubject(initialSubject);
      }
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, initialSubject]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  async function loadInitial() {
    try {
      const [convRes, usageRes] = await Promise.all([
        apiFetch<{ conversations: AIConversation[] }>('/api/ai/conversations'),
        apiFetch<{ remaining: number; limit: number; model: string }>('/api/ai/usage'),
      ]);
      setConversations(convRes.conversations || []);
      setRemaining(usageRes.remaining);
      setLimit(usageRes.limit);
      setActiveModel(usageRes.model);
      if (convRes.conversations?.length > 0 && !activeConvId && !initialPrompt) {
        selectConversation(convRes.conversations[0].id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI yuklanmadi', 'error');
    }
  }

  async function selectConversation(id: string) {
    setActiveConvId(id);
    setMobilePanel('none');
    setLastFailedPrompt(null);
    try {
      const res = await apiFetch<{ conversation: AIConversation; messages: AIMessage[] }>(
        `/api/ai/conversations/${id}/messages`
      );
      setMessages(res.messages || []);
      setSubject(res.conversation.subject);
      setMode(res.conversation.mode);
      setGrade(res.conversation.grade);
      setDepth(res.conversation.explanationDepth);
      setReplyLang(res.conversation.language);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Suhbat ochilmadi', 'error');
    }
  }

  function startNewChat() {
    setActiveConvId(null);
    setMessages([]);
    setAttachment(null);
    setLastFailedPrompt(null);
    setMobilePanel('none');
  }

  async function deleteConversation(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await apiFetch(`/api/ai/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "O'chirishda xatolik", 'error');
    }
  }

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>, target: 'chat' | 'pdf') {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onToast('Fayl hajmi 4 MB dan oshmasligi kerak', 'error');
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      onToast('Faqat PNG, JPG, WEBP yoki PDF fayl ruxsat etiladi', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64Data = result.includes(',') ? result.split(',')[1] : result;
      const obj = { name: file.name, mimeType: file.type, base64Data };
      if (target === 'chat') setAttachment(obj);
      else setPdfFile(obj);
    };
    reader.readAsDataURL(file);
  }

  function toggleVoice() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRec = (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRec) {
      onToast('Brauzer ovozli kiritishni qo‘llab-quvvatlamaydi', 'info');
      return;
    }
    const rec = new (SpeechRec as new () => {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
      stop: () => void;
    })();
    rec.lang = replyLang === 'ru' ? 'ru-RU' : replyLang === 'en' ? 'en-US' : 'uz-UZ';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) setInputText((prev) => `${prev ? `${prev} ` : ''}${transcript}`);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  function speakText(text: string) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/[#*`>_~]/g, '').slice(0, 1200);
    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = replyLang === 'ru' ? 'ru-RU' : replyLang === 'en' ? 'en-US' : 'uz-UZ';
    window.speechSynthesis.speak(utt);
  }

  async function handleSend(promptOverride?: string, isRetry = false) {
    const text = (promptOverride ?? inputText).trim();
    if (!text || streaming) return;
    if (!promptOverride) setInputText('');
    setLastFailedPrompt(null);

    const tempUserId = `u_${Date.now()}`;
    const tempAiId = `a_${Date.now()}`;
    setMessages((prev) => {
      const cleaned = isRetry
        ? prev.filter((m) => !(m.role === 'assistant' && m.content.startsWith('Xatolik:')))
        : prev;
      return [
        ...cleaned,
        ...(isRetry
          ? []
          : [
              {
                id: tempUserId,
                conversationId: activeConvId || 'temp',
                role: 'user' as const,
                content: text,
                attachmentName: attachment?.name,
                createdAt: new Date().toISOString(),
              },
            ]),
        {
          id: tempAiId,
          conversationId: activeConvId || 'temp',
          role: 'assistant' as const,
          content: '',
          createdAt: new Date().toISOString(),
        },
      ];
    });

    const currentAttachment = isRetry ? null : attachment;
    if (!isRetry) setAttachment(null);
    setStreaming(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    let accText = '';
    await streamAIChat(
      {
        conversationId: activeConvId || undefined,
        message: text,
        subject,
        mode,
        grade,
        language: replyLang,
        explanationDepth: depth,
        attachment: currentAttachment || undefined,
      },
      {
        onMeta: (meta) => {
          setActiveConvId(meta.conversationId);
          setRemaining(meta.remaining);
          setLimit(meta.limit);
          const conv = meta.conversation as AIConversation;
          setConversations((prev) => {
            const exists = prev.some((c) => c.id === conv.id);
            return exists ? prev.map((c) => (c.id === conv.id ? conv : c)) : [conv, ...prev];
          });
        },
        onDelta: (chunk) => {
          accText += chunk;
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAiId ? { ...m, content: accText } : m))
          );
        },
        onDone: (done) => {
          const finalMsg = done.message as AIMessage;
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAiId ? finalMsg : m))
          );
          if (done.model) setActiveModel(done.model);
          if (done.xp?.awarded) {
            onToast('+10 XP · EduCore AI Ustoz', 'success');
          }
          if (done.xp?.unlockedAchievements?.length) {
            onToast(`Yangi yutuq: ${done.xp.unlockedAchievements[0]}`, 'success');
          }
        },
        onError: (err) => {
          setLastFailedPrompt(text);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId
                ? { ...m, content: `Xatolik: ${err}` }
                : m
            )
          );
          onToast(err, 'error');
        },
      },
      ctrl.signal
    );
    setStreaming(false);
  }

  async function handleAnalyzePdf(e: React.FormEvent) {
    e.preventDefault();
    if (!pdfFile) {
      onToast('PDF yoki rasm tanlang', 'error');
      return;
    }
    setAnalyzingPdf(true);
    setPdfResult('');
    try {
      const res = await apiFetch<{ analysis: string }>('/api/ai/analyze-pdf', {
        method: 'POST',
        body: JSON.stringify({
          prompt: pdfPrompt,
          mimeType: pdfFile.mimeType,
          base64Data: pdfFile.base64Data,
          language: replyLang,
        }),
      });
      setPdfResult(res.analysis);
      onToast('Hujjat tahlili tayyor', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'PDF tahlil xatosi', 'error');
    } finally {
      setAnalyzingPdf(false);
    }
  }

  const settingsFields = (
    <div className="space-y-3.5">
      <div>
        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">{t.ai.mode}</label>
        <Select value={mode} onChange={(e) => setMode(e.target.value as AILearningMode)}>
          {MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {lang === 'en' ? m.labelEn : lang === 'ru' ? m.labelRu : m.labelUz}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">{t.ai.subject}</label>
        <Select value={subject} onChange={(e) => setSubject(e.target.value)}>
          {SUBJECTS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </Select>
      </div>
      <div>
        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">{t.ai.grade}</label>
        <Input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="9-sinf" />
      </div>
      <div>
        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">{t.ai.depth}</label>
        <Select value={depth} onChange={(e) => setDepth(e.target.value as 'concise' | 'balanced' | 'deep')}>
          <option value="concise">Qisqa va aniq</option>
          <option value="balanced">Muvozanatli</option>
          <option value="deep">Chuqur tushuntirish</option>
        </Select>
      </div>
      <div>
        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">{t.ai.language}</label>
        <Select value={replyLang} onChange={(e) => setReplyLang(e.target.value as Language)}>
          <option value="uz">O‘zbek (Lotin)</option>
          <option value="en">English</option>
          <option value="ru">Русский</option>
        </Select>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-3 h-[calc(100dvh-112px)] min-h-[540px]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            {t.ai.title}
          </h1>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'chat' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              {t.ai.chatTab}
            </button>
            <button
              type="button"
              onClick={() => setTab('pdf')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'pdf' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              {t.ai.pdfTab}
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="hidden sm:inline tabular-nums">
            {friendlyModelLabel(activeModel)} · {remaining !== null && limit !== null ? `${t.ai.remaining}: ${remaining}/${limit}` : '...'}
          </span>
          {onOpenCodeAi && (
            <Button size="sm" variant="outline" onClick={onOpenCodeAi}>
              <Code2 className="h-3.5 w-3.5" />
              Kod AI
            </Button>
          )}
          {tab === 'chat' && (
            <>
              <Button
                size="sm"
                variant="outline"
                className="lg:hidden"
                onClick={() => setMobilePanel((p) => (p === 'history' ? 'none' : 'history'))}
              >
                <History className="h-3.5 w-3.5" />
                Tarix
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="lg:hidden"
                onClick={() => setMobilePanel((p) => (p === 'settings' ? 'none' : 'settings'))}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t.ai.settings}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="hidden lg:inline-flex"
                onClick={() => setShowSettings((s) => !s)}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t.ai.settings}
              </Button>
            </>
          )}
        </div>
      </div>

      {tab === 'pdf' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 min-h-0 overflow-y-auto">
          <Card className="lg:col-span-5 p-5 sm:p-6 h-fit">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
              {t.ai.pdfTab}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
              Darslik sahifasi, PDF konspekt yoki masala rasmini yuklang — EduCore AI Ustoz uni tahlil qilib, asosiy tushunchalar va savollar tuzadi.
            </p>
            <form onSubmit={handleAnalyzePdf} className="space-y-4">
              <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 cursor-pointer hover:border-indigo-500 transition-colors">
                <FileText className="h-7 w-7 text-slate-400 mb-2" />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 text-center">
                  {pdfFile ? pdfFile.name : 'PDF / PNG / JPG (max 4 MB)'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleFilePick(e, 'pdf')}
                />
              </label>
              <Textarea
                rows={4}
                value={pdfPrompt}
                onChange={(e) => setPdfPrompt(e.target.value)}
                placeholder="Masalan: Ushbu hujjatdagi asosiy formulalarni ajratib bering va 3 ta test savoli tuzing..."
              />
              <Button type="submit" className="w-full" disabled={analyzingPdf}>
                {analyzingPdf ? t.ai.thinking : t.ai.analyzeBtn}
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-7 p-5 sm:p-6 overflow-y-auto">
            {pdfResult ? (
              <div className="prose-educore text-slate-800 dark:text-slate-200">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{pdfResult}</ReactMarkdown>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400 py-16 text-center">
                Hujjat tahlili natijasi shu yerda ko‘rinadi.
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0 relative">
          {/* Mobile expandable panel */}
          {mobilePanel !== 'none' && (
            <Card className="lg:hidden p-4 space-y-3 shrink-0 max-h-72 overflow-y-auto">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-semibold">
                  {mobilePanel === 'history' ? 'Suhbatlar tarixi' : t.ai.settings}
                </span>
                <button
                  type="button"
                  onClick={() => setMobilePanel('none')}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {mobilePanel === 'history' ? (
                <div className="space-y-2">
                  <Button className="w-full" size="sm" onClick={startNewChat}>
                    <Plus className="h-3.5 w-3.5" />
                    {t.ai.newChat}
                  </Button>
                  {conversations.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">{t.common.empty}</p>
                  ) : (
                    conversations.map((conv) => (
                      <div
                        key={conv.id}
                        onClick={() => selectConversation(conv.id)}
                        className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between gap-2 ${
                          activeConvId === conv.id ? 'bg-indigo-50 dark:bg-indigo-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <span className="text-xs font-medium truncate">{conv.title}</span>
                        <button
                          type="button"
                          onClick={(e) => deleteConversation(conv.id, e)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                settingsFields
              )}
            </Card>
          )}

          {/* Desktop Conversation History */}
          <Card className="hidden lg:flex lg:col-span-3 flex-col min-h-0 overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800">
              <Button className="w-full" size="sm" onClick={startNewChat}>
                <Plus className="h-3.5 w-3.5" />
                {t.ai.newChat}
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
              {conversations.length === 0 ? (
                <p className="p-4 text-xs text-slate-400">{t.common.empty}</p>
              ) : (
                conversations.map((conv) => (
                  <div
                    key={conv.id}
                    onClick={() => selectConversation(conv.id)}
                    className={`p-3 cursor-pointer flex items-start justify-between gap-2 group transition-colors ${
                      activeConvId === conv.id
                        ? 'bg-indigo-50 dark:bg-indigo-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {conv.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {conv.subject} · {conv.mode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => deleteConversation(conv.id, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 transition-opacity"
                      title={t.common.delete}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* Main Chat Thread */}
          <Card className={`${showSettings ? 'lg:col-span-6' : 'lg:col-span-9'} flex flex-col min-h-0 overflow-hidden`}>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-6">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {t.ai.title}
                  </h2>
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    Savolingizni yozing yoki rasm/PDF biriktiring. Men tayyor javob berish o‘rniga, tushunib olishingizga yordam beraman.
                  </p>
                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => handleSend(qp)}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-left text-xs text-slate-700 dark:text-slate-300 hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition-colors leading-snug"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => {
                  const isError = m.role === 'assistant' && m.content.startsWith('Xatolik:');
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[92%] sm:max-w-[88%] rounded-xl px-4 py-3 text-sm ${
                          m.role === 'user'
                            ? 'bg-indigo-600 text-white'
                            : isError
                            ? 'border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200'
                            : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {m.attachmentName && (
                          <p className="text-[11px] opacity-80 mb-1.5 flex items-center gap-1">
                            <Paperclip className="h-3 w-3" /> {m.attachmentName}
                          </p>
                        )}
                        {m.role === 'assistant' ? (
                          m.content ? (
                            isError ? (
                              <div className="space-y-2.5">
                                <p className="text-xs leading-relaxed">{m.content}</p>
                                {lastFailedPrompt && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleSend(lastFailedPrompt, true)}
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    Qayta urinish
                                  </Button>
                                )}
                              </div>
                            ) : (
                              <div className="prose-educore">
                                <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                              </div>
                            )
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce" />
                              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:120ms]" />
                              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:240ms]" />
                              <span className="ml-1">{t.ai.thinking}</span>
                            </span>
                          )
                        ) : (
                          <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                        )}
                      </div>
                      {m.role === 'assistant' && m.content && !isError && (
                        <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400 px-1">
                          <button
                            type="button"
                            onClick={() => speakText(m.content)}
                            className="inline-flex items-center gap-1 hover:text-indigo-500 transition-colors"
                          >
                            <Volume2 className="h-3 w-3" /> Tinglash
                          </button>
                          {m.latencyMs ? (
                            <span className="tabular-nums font-mono">{(m.latencyMs / 1000).toFixed(1)}s</span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <div className="border-t border-slate-200 dark:border-slate-800 p-3 bg-white dark:bg-slate-900 shrink-0">
              {attachment && (
                <div className="mb-2 flex items-center justify-between rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs">
                  <span className="truncate flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                    <Paperclip className="h-3.5 w-3.5" /> {attachment.name}
                  </span>
                  <button type="button" onClick={() => setAttachment(null)} className="text-slate-400 hover:text-slate-700">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => handleFilePick(e, 'chat')}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  title={t.ai.attach}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors shrink-0"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleVoice}
                  title={listening ? t.ai.stopVoice : t.ai.voiceInput}
                  className={`p-2.5 rounded-lg border transition-colors shrink-0 ${
                    listening
                      ? 'border-rose-500 bg-rose-50 text-rose-600 dark:bg-rose-950/50'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600'
                  }`}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <Textarea
                  rows={1}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={t.ai.placeholder}
                  className="min-h-[42px] max-h-32 resize-none"
                />
                {streaming ? (
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => {
                      abortRef.current?.abort();
                      setStreaming(false);
                    }}
                  >
                    <Square className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button type="button" onClick={() => handleSend()} disabled={!inputText.trim()}>
                    <Send className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {/* Desktop AI Settings Panel */}
          {showSettings && (
            <Card className="hidden lg:flex lg:col-span-3 flex-col p-4 space-y-4 overflow-y-auto">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2.5">
                {t.ai.settings}
              </h3>
              {settingsFields}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

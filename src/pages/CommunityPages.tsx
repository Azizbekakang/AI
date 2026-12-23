import React, { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, Send, Trophy } from 'lucide-react';
import { apiFetch, getAccessToken } from '../api/client';
import { getT } from '../lib/i18n';
import { formatDateShort, pickLocalized } from '../lib/utils';
import type { AuthUser, Language } from '../types';
import { Button, Card, EmptyState, Input, Modal, PageHeader, Textarea } from '../components/ui/Primitives';

interface MentorProfile {
  id: string;
  userId: string;
  mentorCode: string;
  fullName: string;
  title: string;
  subjects: string[];
  bio: string;
  availability: string;
  experienceYears: number;
  rating: number;
  isOnline?: boolean;
}

interface ChatItem {
  id: string;
  subject: string;
  otherParticipant: { id: string; name: string; role: string; code: string; isOnline: boolean };
  lastMessage: { text: string; createdAt: string } | null;
  unreadCount: number;
}

interface ChatMsg {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  text: string;
  readBy: string[];
  createdAt: string;
}

export function MentorsPage({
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
  const t = getT(lang);
  const [mentors, setMentors] = useState<MentorProfile[]>([]);
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [requestMentor, setRequestMentor] = useState<MentorProfile | null>(null);
  const [reqSubject, setReqSubject] = useState('Matematika');
  const [reqMessage, setReqMessage] = useState('');
  const wsRef = useRef<WebSocket | null>(null);

  async function loadAll() {
    try {
      const mRes = await apiFetch<{ mentors: MentorProfile[] }>('/api/mentors');
      setMentors(mRes.mentors || []);
      if (user) {
        const cRes = await apiFetch<{ chats: ChatItem[] }>('/api/chats');
        setChats(cRes.chats || []);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadAll();
  }, [user?.id]);

  // Real WebSocket connection for live mentor chat
  useEffect(() => {
    if (!user) return;
    const token = getAccessToken();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws${token ? `?token=${encodeURIComponent(token)}` : ''}`);
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'room:history' && Array.isArray(data.messages)) {
          setMessages(data.messages);
        } else if (data.type === 'chat:message' && data.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
          );
        }
      } catch {
        // ignore
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [user?.id]);

  async function openChat(chatId: string) {
    setActiveChatId(chatId);
    try {
      const res = await apiFetch<{ messages: ChatMsg[] }>(`/api/chats/${chatId}/messages`);
      setMessages(res.messages || []);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'room:join', chatId }));
        wsRef.current.send(JSON.stringify({ type: 'chat:read', chatId }));
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Chat ochilmadi', 'error');
    }
  }

  async function sendMessage() {
    if (!activeChatId || !text.trim()) return;
    const content = text.trim();
    setText('');
    const clientId = `cm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'chat:send', chatId: activeChatId, text: content, clientId })
      );
      return;
    }
    // REST fallback if socket is reconnecting
    try {
      const res = await apiFetch<{ message: ChatMsg }>(`/api/chats/${activeChatId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text: content }),
      });
      setMessages((prev) => [...prev, res.message]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xabar yuborilmadi', 'error');
    }
  }

  async function handleRequestMentor(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!requestMentor) return;
    try {
      const res = await apiFetch<{ chat: { id: string } }>('/api/mentors/requests', {
        method: 'POST',
        body: JSON.stringify({
          mentorUserId: requestMentor.userId,
          subject: reqSubject,
          message: reqMessage,
        }),
      });
      setRequestMentor(null);
      setReqMessage('');
      onToast('Mentor bilan suhbat ochildi', 'success');
      await loadAll();
      openChat(res.chat.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.mentors}
        subtitle="Real vaqtda WebSocket mentor chati va tajribali ustozlar katalogi"
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {mentors.map((m) => (
          <Card key={m.id} className="p-5 flex flex-col justify-between">
            <div>
              <p className="text-xs text-slate-500">
                {m.mentorCode} · {m.experienceYears} yil tajriba · {m.rating} ★
              </p>
              <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">{m.fullName}</h3>
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mt-0.5">{m.title}</p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{m.bio}</p>
              <p className="mt-2 text-xs text-slate-500">{m.subjects.join(' · ')}</p>
            </div>
            <Button
              size="sm"
              className="mt-4 w-full"
              onClick={() => (user ? setRequestMentor(m) : onRequireAuth())}
            >
              Mentor bilan bog‘lanish
            </Button>
          </Card>
        ))}
      </div>

      {user && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[380px]">
          <Card className="lg:col-span-4 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
              Suhbatlar ({chats.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {chats.length === 0 ? (
                <p className="p-4 text-xs text-slate-400">Hozircha suhbat yo‘q. Yuqoridagi mentorlardan birini tanlang.</p>
              ) : (
                chats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openChat(c.id)}
                    className={`w-full p-4 text-left transition-colors ${
                      activeChatId === c.id ? 'bg-indigo-50 dark:bg-indigo-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">{c.otherParticipant.name}</span>
                      <span className="text-[11px] text-slate-500">
                        {c.otherParticipant.isOnline ? 'Online' : 'Offline'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {c.lastMessage?.text || c.subject}
                    </p>
                  </button>
                ))
              )}
            </div>
          </Card>

          <Card className="lg:col-span-8 flex flex-col overflow-hidden">
            {activeChatId ? (
              <>
                <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-80">
                  {messages.map((m) => {
                    const mine = m.senderId === user.id;
                    return (
                      <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[80%] rounded-xl px-4 py-2.5 text-sm ${
                            mine ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {m.text}
                        </div>
                        <span className="text-[10px] text-slate-400 mt-0.5 px-1">
                          {m.senderName} · {m.readBy.length > 1 ? 'O‘qilgan' : 'Yuborilgan'}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="border-t border-slate-200 dark:border-slate-800 p-3 flex gap-2">
                  <Input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
                    placeholder="Xabar yozing..."
                  />
                  <Button onClick={sendMessage} disabled={!text.trim()}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center p-8 text-sm text-slate-400">
                Chap tarafdan suhbatni tanlang yoki mentorga yangi so‘rov yuboring.
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal open={Boolean(requestMentor)} title={`So'rov: ${requestMentor?.fullName || ''}`} onClose={() => setRequestMentor(null)}>
        <form onSubmit={handleRequestMentor} className="space-y-4">
          <Input required value={reqSubject} onChange={(e) => setReqSubject(e.target.value)} placeholder="Fan (masalan: Algebra)" />
          <Textarea required rows={3} value={reqMessage} onChange={(e) => setReqMessage(e.target.value)} placeholder="Savolingiz yoki maqsadingiz..." />
          <Button type="submit" className="w-full">{t.common.submit}</Button>
        </form>
      </Modal>
    </div>
  );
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
  status: string;
  sampleProblem: string;
  myRegistration: { submissionText: string; score: number | null; submittedAt: string | null } | null;
}

export function CompetitionsPage({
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
  const t = getT(lang);
  const [list, setList] = useState<CompItem[]>([]);
  const [active, setActive] = useState<CompItem | null>(null);
  const [submission, setSubmission] = useState('');

  async function load() {
    try {
      const res = await apiFetch<{ competitions: CompItem[] }>('/api/competitions');
      setList(res.competitions || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Yuklanmadi', 'error');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function register(comp: CompItem) {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch(`/api/competitions/${comp.id}/register`, { method: 'POST' });
      onToast('Olimpiadaga ro‘yxatdan o‘tdingiz (+30 XP)!', 'success');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function submitSolution(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !user) return;
    try {
      await apiFetch(`/api/competitions/${active.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ submissionText: submission }),
      });
      setActive(null);
      setSubmission('');
      onToast('Yechim qabul qilindi (+50 XP)!', 'success');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.competitions}
        subtitle="Matematika, Dasturlash, AI/ML va tabiiy fanlar bo‘yicha ochiq olimpiadalar"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {list.map((c) => (
          <Card key={c.id} className="p-6 flex flex-col justify-between">
            <div>
              <p className="text-xs text-slate-500">
                {c.categorySlug} · {c.difficulty} ·{' '}
                {c.status === 'active' || c.status === 'open'
                  ? 'Ochiq'
                  : c.status === 'upcoming'
                  ? 'Yaqinda'
                  : 'Yakunlangan'}
              </p>
              <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                {pickLocalized(lang, c, 'title')}
              </h3>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{c.description}</p>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <p><strong>Mukofot:</strong> {c.prizeText}</p>
                <p className="tabular-nums">Ishtirokchilar: {c.registeredCount} / {c.maxParticipants}</p>
                <p className="tabular-nums">Tugash sanasi: {formatDateShort(c.endsAt)}</p>
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              {c.myRegistration ? (
                <Button size="sm" className="flex-1" variant="outline" onClick={() => { setActive(c); setSubmission(c.myRegistration?.submissionText || ''); }}>
                  Yechim yuborish
                </Button>
              ) : (
                <Button size="sm" className="flex-1" onClick={() => register(c)}>
                  Qatnashish
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>

      <Modal open={Boolean(active)} title={active ? pickLocalized(lang, active, 'title') : ''} onClose={() => setActive(null)} maxWidth="max-w-xl">
        {active && (
          <form onSubmit={submitSolution} className="space-y-4">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm">
              <p className="text-xs font-semibold text-slate-500 mb-1">Namuna masala</p>
              <p className="text-slate-800 dark:text-slate-200">{active.sampleProblem}</p>
            </div>
            <Textarea required rows={5} value={submission} onChange={(e) => setSubmission(e.target.value)} placeholder="Asoslangan yechimingizni bu yerga yozing..." />
            <Button type="submit" className="w-full">{t.common.submit}</Button>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function LeaderboardPage({
  user,
  lang,
  onToast,
}: {
  user: AuthUser | null;
  lang: Language;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [scope, setScope] = useState<'global' | 'weekly' | 'monthly'>('global');
  const [rows, setRows] = useState<
    Array<{ rank: number; userId: string; fullName: string; uniqueCode: string; school: string; grade: string; level: number; streakDays: number; xp: number; isCurrentUser: boolean }>
  >([]);
  const [gamification, setGamification] = useState<{
    challenges: Array<{ id: string; titleUz: string; titleEn: string; titleRu: string; kind: string; xpReward: number; progress: number; targetCount: number; claimed: boolean; canClaim: boolean }>;
    achievements: Array<{ id: string; titleUz: string; titleEn: string; titleRu: string; descriptionUz: string; unlocked: boolean; xpReward: number }>;
  } | null>(null);

  async function load() {
    try {
      const lb = await apiFetch<{ leaderboard: typeof rows }>(`/api/leaderboard?scope=${scope}`);
      setRows(lb.leaderboard || []);
      if (user) {
        const gm = await apiFetch<typeof gamification>('/api/gamification');
        setGamification(gm);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    load();
  }, [scope, user?.id]);

  async function claimChallenge(id: string) {
    try {
      await apiFetch(`/api/gamification/challenges/${id}/claim`, { method: 'POST' });
      onToast('Mukofot XP qo‘shildi!', 'success');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.leaderboard}
        subtitle="Global, haftalik va oylik reyting, kundalik topshiriqlar hamda yutuqlar"
        actions={
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
            {(['global', 'weekly', 'monthly'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScope(s)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  scope === s ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                }`}
              >
                {s === 'global' ? 'Global' : s === 'weekly' ? 'Haftalik' : 'Oylik'}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-sm font-semibold">
            <Trophy className="h-4 w-4 text-amber-500" />
            Reyting jadvali
          </div>
          {rows.length === 0 ? (
            <div className="p-6">
              <EmptyState title={t.common.empty} description="Ilk ballarni to‘plab, reytingda peshqadam bo‘ling." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="text-left px-4 py-2.5">#</th>
                    <th className="text-left px-4 py-2.5">O‘quvchi</th>
                    <th className="text-left px-4 py-2.5">Sinf / Maktab</th>
                    <th className="text-right px-4 py-2.5">Daraja</th>
                    <th className="text-right px-4 py-2.5">XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((r) => (
                    <tr key={r.userId} className={r.isCurrentUser ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''}>
                      <td className="px-4 py-2.5 font-mono tabular-nums">{r.rank}</td>
                      <td className="px-4 py-2.5 font-medium">{r.fullName}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">{r.grade} · {r.school}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.level}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-indigo-600 dark:text-indigo-400">{r.xp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="lg:col-span-5 space-y-5">
          {gamification && (
            <>
              <Card className="p-5">
                <h2 className="text-sm font-semibold mb-3">Kunlik & Haftalik topshiriqlar</h2>
                <div className="space-y-3">
                  {gamification.challenges.map((ch) => (
                    <div key={ch.id} className="flex items-center justify-between gap-3 text-xs border-b border-slate-100 dark:border-slate-800 pb-3 last:border-0 last:pb-0">
                      <div>
                        <p className="font-medium text-slate-800 dark:text-slate-200">{pickLocalized(lang, ch, 'title')}</p>
                        <p className="text-slate-500 tabular-nums mt-0.5">{Math.min(ch.progress, ch.targetCount)}/{ch.targetCount} · +{ch.xpReward} XP</p>
                      </div>
                      {ch.claimed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Button size="sm" variant="outline" disabled={!ch.canClaim} onClick={() => claimChallenge(ch.id)}>
                          Olish
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5">
                <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <Award className="h-4 w-4 text-indigo-500" />
                  Yutuqlar
                </h2>
                <div className="space-y-2.5">
                  {gamification.achievements.map((a) => (
                    <div key={a.id} className={`flex items-start justify-between gap-2 text-xs ${a.unlocked ? '' : 'opacity-50'}`}>
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{pickLocalized(lang, a, 'title')}</p>
                        <p className="text-slate-500">{a.descriptionUz}</p>
                      </div>
                      <span className="font-mono tabular-nums shrink-0">+{a.xpReward} XP</span>
                    </div>
                  ))}
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

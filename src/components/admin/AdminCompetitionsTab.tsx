import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  Clock,
  Edit3,
  Globe,
  Lock,
  Plus,
  Search,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import { formatDateShort } from '../../lib/utils';
import { Button, Card, EmptyState, Input, Modal, Select, Textarea } from '../ui/Primitives';

interface AdminCompProblem {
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

interface AdminCompReg {
  id: string;
  competitionId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userCode: string;
  userXp: number;
  submissionText: string;
  problemSubmissions?: Record<
    string,
    { answer: string; submittedAt: string; score?: number | null; feedback?: string }
  >;
  score: number | null;
  rank: number | null;
  certificateId?: string | null;
  certificateCode?: string | null;
  certificateRankLabel?: string | null;
  submittedAt: string | null;
  registeredAt: string;
}

interface AdminCompetition {
  id: string;
  titleUz: string;
  titleEn: string;
  titleRu: string;
  categorySlug: string;
  description: string;
  rules: string;
  prizeText: string;
  difficulty: 'regional' | 'national' | 'international';
  startsAt: string;
  endsAt: string;
  maxParticipants: number;
  registeredCount: number;
  status: 'upcoming' | 'live' | 'finished';
  runtimeStatus: 'upcoming' | 'live' | 'finished';
  visibility: 'public' | 'private';
  allowedUserIds: string[];
  minLeaderboardRank: number | null;
  problems: AdminCompProblem[];
  registrations: AdminCompReg[];
}

interface CandidateUser {
  id: string;
  fullName: string;
  email: string;
  uniqueCode: string;
  role: string;
  xp: number;
  rank: number;
}

function toDatetimeLocalValue(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function emptyProblem(idx: number): AdminCompProblem {
  return {
    id: `prob_new_${Date.now()}_${idx}`,
    label: String.fromCharCode(65 + idx),
    title: '',
    statement: '',
    inputFormat: '',
    outputFormat: '',
    examples: [{ input: '', output: '' }],
    points: idx === 0 ? 15 : idx === 1 ? 20 : 25,
    timeLimit: '15 daq',
    difficulty: idx === 0 ? 'easy' : idx === 1 ? 'medium' : 'hard',
  };
}

export function AdminCompetitionsTab({
  onChanged,
  onToast,
}: {
  onChanged: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [competitions, setCompetitions] = useState<AdminCompetition[]>([]);
  const [candidateUsers, setCandidateUsers] = useState<CandidateUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleUz, setTitleUz] = useState('');
  const [categorySlug, setCategorySlug] = useState('math');
  const [difficulty, setDifficulty] = useState<'regional' | 'national' | 'international'>('national');
  const [statusOverride, setStatusOverride] = useState<'upcoming' | 'live' | 'finished'>('upcoming');
  const [prizeText, setPrizeText] = useState('Oltin, Kumush, Bronza diplom va XP');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('Har bir masala bo‘yicha yechim alohida yuboriladi. Ko‘chirish taqiqlanadi.');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [maxParticipants, setMaxParticipants] = useState(300);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [minLeaderboardRank, setMinLeaderboardRank] = useState<string>('');
  const [allowedUserIds, setAllowedUserIds] = useState<string[]>([]);
  const [userPickerQuery, setUserPickerQuery] = useState('');
  const [problems, setProblems] = useState<AdminCompProblem[]>([]);

  // Grading modal state
  const [gradingComp, setGradingComp] = useState<AdminCompetition | null>(null);
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<string, { problemScores: Record<string, string>; totalScore: string; rankLabel: string }>
  >({});

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<AdminCompetition | null>(null);

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ competitions: AdminCompetition[]; candidateUsers: CandidateUser[] }>(
        '/api/admin/competitions'
      );
      setCompetitions(res.competitions || []);
      setCandidateUsers(res.candidateUsers || []);
      setGradingComp((prev) =>
        prev ? (res.competitions || []).find((c) => c.id === prev.id) || null : null
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Olimpiadalar yuklanmadi', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadCompetitions();
  }, [loadCompetitions]);

  function openCreate() {
    const now = new Date();
    const start = new Date(now.getTime() + 60 * 60 * 1000);
    const end = new Date(now.getTime() + 4 * 60 * 60 * 1000);
    setEditingId(null);
    setTitleUz('');
    setCategorySlug('math');
    setDifficulty('national');
    setStatusOverride('upcoming');
    setPrizeText('Oltin, Kumush, Bronza diplom va 500 XP');
    setDescription('');
    setRules('Har bir masala bo‘yicha asoslangan yechim alohida yuboriladi.');
    setStartsAt(toDatetimeLocalValue(start.toISOString()));
    setEndsAt(toDatetimeLocalValue(end.toISOString()));
    setMaxParticipants(300);
    setVisibility('public');
    setMinLeaderboardRank('');
    setAllowedUserIds([]);
    setUserPickerQuery('');
    setProblems([emptyProblem(0), emptyProblem(1), emptyProblem(2)]);
    setEditorOpen(true);
  }

  function openEdit(comp: AdminCompetition) {
    setEditingId(comp.id);
    setTitleUz(comp.titleUz);
    setCategorySlug(comp.categorySlug);
    setDifficulty(comp.difficulty);
    setStatusOverride(comp.status);
    setPrizeText(comp.prizeText);
    setDescription(comp.description);
    setRules(comp.rules);
    setStartsAt(toDatetimeLocalValue(comp.startsAt));
    setEndsAt(toDatetimeLocalValue(comp.endsAt));
    setMaxParticipants(comp.maxParticipants);
    setVisibility(comp.visibility);
    setMinLeaderboardRank(comp.minLeaderboardRank ? String(comp.minLeaderboardRank) : '');
    setAllowedUserIds(comp.allowedUserIds || []);
    setUserPickerQuery('');
    setProblems(
      (comp.problems || []).map((p, idx) => ({
        ...p,
        label: String.fromCharCode(65 + idx),
        examples: p.examples && p.examples.length > 0 ? p.examples : [{ input: '', output: '' }],
      }))
    );
    setEditorOpen(true);
  }

  function updateProblemField(idx: number, patch: Partial<AdminCompProblem>) {
    setProblems((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, ...patch, label: String.fromCharCode(65 + i) } : p))
    );
  }

  function updateProblemExample(idx: number, exIdx: number, field: 'input' | 'output', value: string) {
    setProblems((prev) =>
      prev.map((p, i) => {
        if (i !== idx) return p;
        const ex = [...(p.examples || [{ input: '', output: '' }])];
        ex[exIdx] = { ...ex[exIdx], [field]: value };
        return { ...p, examples: ex };
      })
    );
  }

  function moveProblem(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= problems.length) return;
    setProblems((prev) => {
      const arr = [...prev];
      const [item] = arr.splice(idx, 1);
      arr.splice(nextIdx, 0, item);
      return arr.map((p, i) => ({ ...p, label: String.fromCharCode(65 + i) }));
    });
  }

  function removeProblem(idx: number) {
    setProblems((prev) =>
      prev.filter((_, i) => i !== idx).map((p, i) => ({ ...p, label: String.fromCharCode(65 + i) }))
    );
  }

  function toggleInviteUser(userId: string) {
    setAllowedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  async function saveCompetition(e: React.FormEvent) {
    e.preventDefault();
    if (!startsAt || !endsAt) {
      onToast('Boshlanish va tugash vaqtini kiriting', 'error');
      return;
    }
    const cleanProblems = problems
      .filter((p) => p.title.trim() && p.statement.trim())
      .map((p, idx) => ({
        id: p.id.startsWith('prob_new_') ? undefined : p.id,
        label: String.fromCharCode(65 + idx),
        title: p.title.trim(),
        statement: p.statement.trim(),
        inputFormat: p.inputFormat?.trim() || undefined,
        outputFormat: p.outputFormat?.trim() || undefined,
        examples: (p.examples || []).filter((ex) => ex.input.trim() || ex.output.trim()),
        points: Math.max(1, Number(p.points) || 20),
        timeLimit: p.timeLimit?.trim() || undefined,
        difficulty: p.difficulty || 'medium',
      }));

    if (cleanProblems.length === 0) {
      onToast('Kamida bitta masala (A) qo‘shing', 'error');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        titleUz: titleUz.trim(),
        categorySlug,
        difficulty,
        status: statusOverride,
        prizeText: prizeText.trim(),
        description: description.trim(),
        rules: rules.trim(),
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        maxParticipants: Math.max(1, Number(maxParticipants) || 300),
        visibility,
        allowedUserIds: visibility === 'private' ? allowedUserIds : [],
        minLeaderboardRank:
          visibility === 'private' && minLeaderboardRank.trim()
            ? Math.max(1, Number(minLeaderboardRank))
            : null,
        problems: cleanProblems,
      };
      if (editingId) {
        await apiFetch(`/api/admin/competitions/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Olimpiada yangilandi', 'success');
      } else {
        await apiFetch('/api/admin/competitions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Yangi olimpiada yaratildi', 'success');
      }
      setEditorOpen(false);
      await loadCompetitions();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Saqlashda xatolik', 'error');
    } finally {
      setBusy(false);
    }
  }

  function openGrading(comp: AdminCompetition) {
    setGradingComp(comp);
    const nextDrafts: typeof gradeDrafts = {};
    for (const r of comp.registrations) {
      const pScores: Record<string, string> = {};
      for (const p of comp.problems) {
        const sc = r.problemSubmissions?.[p.id]?.score;
        pScores[p.id] = sc !== null && sc !== undefined ? String(sc) : '';
      }
      nextDrafts[r.id] = {
        problemScores: pScores,
        totalScore: r.score !== null && r.score !== undefined ? String(r.score) : '',
        rankLabel: r.certificateRankLabel || '',
      };
    }
    setGradeDrafts(nextDrafts);
  }

  async function saveGrade(reg: AdminCompReg, awardCertificate: boolean) {
    if (!gradingComp) return;
    const draft = gradeDrafts[reg.id];
    if (!draft) return;

    const numericProblemScores: Record<string, number> = {};
    let hasPerProblem = false;
    let sum = 0;
    for (const [probId, val] of Object.entries(draft.problemScores)) {
      if (val.trim() !== '') {
        const n = Math.max(0, Number(val) || 0);
        numericProblemScores[probId] = n;
        sum += n;
        hasPerProblem = true;
      }
    }
    const total = draft.totalScore.trim() !== '' ? Math.max(0, Number(draft.totalScore) || 0) : hasPerProblem ? sum : 0;

    setBusy(true);
    try {
      await apiFetch(`/api/admin/competitions/${gradingComp.id}/grade`, {
        method: 'POST',
        body: JSON.stringify({
          registrationId: reg.id,
          problemScores: hasPerProblem ? numericProblemScores : undefined,
          totalScore: total,
          awardCertificate,
          rankLabel: draft.rankLabel.trim() || undefined,
        }),
      });
      onToast(
        awardCertificate ? `${reg.userName}: baholandi va sertifikat berildi!` : `${reg.userName}: ball saqlandi`,
        'success'
      );
      await loadCompetitions();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Baholashda xatolik', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function issueAllCertificates() {
    if (!gradingComp) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ issued: number }>(`/api/admin/competitions/${gradingComp.id}/issue-certificates`, {
        method: 'POST',
      });
      onToast(`${res.issued} ta ishtirokchiga rasmiy PDF sertifikat berildi!`, 'success');
      await loadCompetitions();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sertifikat berishda xatolik', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/competitions/${deleteTarget.id}`, { method: 'DELETE' });
      onToast('Olimpiada o‘chirildi', 'success');
      setDeleteTarget(null);
      await loadCompetitions();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'O‘chirishda xatolik', 'error');
    } finally {
      setBusy(false);
    }
  }

  const filteredCandidates = useMemo(() => {
    const q = userPickerQuery.trim().toLowerCase();
    if (!q) return candidateUsers.slice(0, 40);
    return candidateUsers
      .filter((u) => `${u.fullName} ${u.email} ${u.uniqueCode}`.toLowerCase().includes(q))
      .slice(0, 40);
  }, [candidateUsers, userPickerQuery]);

  const stats = useMemo(
    () => ({
      total: competitions.length,
      live: competitions.filter((c) => c.runtimeStatus === 'live').length,
      upcoming: competitions.filter((c) => c.runtimeStatus === 'upcoming').length,
      priv: competitions.filter((c) => c.visibility === 'private').length,
      regs: competitions.reduce((s, c) => s + c.registrations.length, 0),
    }),
    [competitions]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            Olimpiadalar boshqaruvi
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ochiq / Maxfiy olimpiadalar yarating, A–E masalalarni boshqaring, ruxsat va sertifikat bering
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-3.5 w-3.5" />
          Yangi olimpiada
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Jami', value: stats.total, tone: 'text-slate-900 dark:text-white' },
          { label: 'Jarayonda', value: stats.live, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Yaqinda', value: stats.upcoming, tone: 'text-indigo-600 dark:text-indigo-400' },
          { label: 'Maxfiy', value: stats.priv, tone: 'text-amber-600 dark:text-amber-400' },
          { label: 'Qatnashchilar', value: stats.regs, tone: 'text-slate-900 dark:text-white' },
        ].map((s) => (
          <Card key={s.label} className="p-3.5">
            <p className="text-[11px] text-slate-500">{s.label}</p>
            <p className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${s.tone}`}>{s.value}</p>
          </Card>
        ))}
      </div>

      {loading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Yuklanmoqda...</Card>
      ) : competitions.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            title="Hali olimpiada yo‘q"
            description="Birinchi ochiq yoki maxfiy olimpiadani yaratib, A–E masalalarni kiriting."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                Olimpiada yaratish
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {competitions.map((comp) => (
            <Card key={comp.id} className="p-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                        comp.runtimeStatus === 'live'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : comp.runtimeStatus === 'upcoming'
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {comp.runtimeStatus === 'live'
                        ? 'Jarayonda (LIVE)'
                        : comp.runtimeStatus === 'upcoming'
                        ? 'Yaqinda'
                        : 'Yakunlangan'}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                        comp.visibility === 'private'
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                      }`}
                    >
                      {comp.visibility === 'private' ? (
                        <>
                          <Lock className="h-3 w-3" />
                          Maxfiy
                          {comp.minLeaderboardRank ? ` · Top ${comp.minLeaderboardRank}` : ''}
                          {comp.allowedUserIds.length > 0 ? ` · ${comp.allowedUserIds.length} taklif` : ''}
                        </>
                      ) : (
                        <>
                          <Globe className="h-3 w-3" />
                          Ochiq
                        </>
                      )}
                    </span>

                    <span className="text-slate-500 uppercase tracking-wide">{comp.categorySlug}</span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    {comp.titleUz}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums">
                      {formatDateShort(comp.startsAt)} — {formatDateShort(comp.endsAt)}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Users className="h-3.5 w-3.5" />
                      {comp.registrations.length} / {comp.maxParticipants}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {comp.problems.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-mono text-slate-700 dark:text-slate-200"
                        title={p.title}
                      >
                        <strong>{p.label}</strong>
                        <span className="text-slate-400">· {p.points}b</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button size="sm" variant="outline" onClick={() => openGrading(comp)}>
                    <Award className="h-3.5 w-3.5 text-amber-500" />
                    Baholash ({comp.registrations.length})
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEdit(comp)}>
                    <Edit3 className="h-3.5 w-3.5" />
                    Tahrirlash
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setDeleteTarget(comp)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={editorOpen}
        title={editingId ? 'Olimpiadani tahrirlash' : 'Yangi olimpiada yaratish'}
        onClose={() => setEditorOpen(false)}
        maxWidth="max-w-4xl"
      >
        <form onSubmit={saveCompetition} className="space-y-6 max-h-[76vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Olimpiada nomi *
              </label>
              <Input
                required
                value={titleUz}
                onChange={(e) => setTitleUz(e.target.value)}
                placeholder="Masalan: Bahorgi Respublika Matematika Olimpiadasi"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Yo‘nalish</label>
              <Select value={categorySlug} onChange={(e) => setCategorySlug(e.target.value)}>
                <option value="math">Matematika</option>
                <option value="programming">Dasturlash / Algoritmlar</option>
                <option value="ai">AI / Data Science</option>
                <option value="physics">Fizika</option>
                <option value="english">Ingliz tili</option>
                <option value="mixed">Aralash</option>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Daraja</label>
                <Select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                >
                  <option value="regional">Viloyat</option>
                  <option value="national">Respublika</option>
                  <option value="international">Xalqaro</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Holat</label>
                <Select
                  value={statusOverride}
                  onChange={(e) => setStatusOverride(e.target.value as typeof statusOverride)}
                >
                  <option value="upcoming">Yaqinda (Vaqt kutadi)</option>
                  <option value="live">Jarayonda (LIVE)</option>
                  <option value="finished">Yakunlangan</option>
                </Select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Boshlanish vaqti *
              </label>
              <Input
                required
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Tugash vaqti *
              </label>
              <Input
                required
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Mukofot</label>
              <Input value={prizeText} onChange={(e) => setPrizeText(e.target.value)} />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Maksimal ishtirokchilar
              </label>
              <Input
                type="number"
                min={1}
                max={50000}
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value))}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tavsif *</label>
              <Textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Olimpiada haqida qisqacha ma’lumot..."
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Qoidalar</label>
              <Textarea
                rows={2}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
              />
            </div>
          </div>

          {/* Visibility / Access control */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-4 bg-slate-50/70 dark:bg-slate-950/50">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Kirish turi (Ochiq / Maxfiy)</h3>
                <p className="text-xs text-slate-500">
                  Maxfiy olimpiadada faqat tanlangan o‘quvchilar va/yoki reyting Top-N qatnashishi mumkin
                </p>
              </div>
              <div className="flex gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    visibility === 'public'
                      ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  Ochiq
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    visibility === 'private'
                      ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  Maxfiy
                </button>
              </div>
            </div>

            {visibility === 'private' && (
              <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Reyting bo‘yicha ruxsat (masalan: 10 = Top 10)
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={1000}
                      value={minLeaderboardRank}
                      onChange={(e) => setMinLeaderboardRank(e.target.value)}
                      placeholder="Bo‘sh qoldirish = faqat taklif bilan"
                    />
                  </div>
                  <p className="text-xs text-slate-500 pb-2">
                    Tanlangan foydalanuvchilar: <strong className="tabular-nums text-slate-900 dark:text-white">{allowedUserIds.length}</strong> ta
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={userPickerQuery}
                      onChange={(e) => setUserPickerQuery(e.target.value)}
                      placeholder="O‘quvchini ism, email yoki ID bo‘yicha qidirish..."
                      className="pl-8"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    {filteredCandidates.map((u) => {
                      const checked = allowedUserIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                            checked ? 'bg-amber-50/60 dark:bg-amber-950/25' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleInviteUser(u.id)}
                            />
                            <span className="font-mono text-[11px] text-slate-400 w-7">#{u.rank}</span>
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 dark:text-white truncate">{u.fullName}</p>
                              <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 shrink-0 tabular-nums">
                            {u.xp} XP
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* A-E Problems Builder */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Masalalar ({problems.map((_, i) => String.fromCharCode(65 + i)).join(', ')})
                </h3>
                <p className="text-xs text-slate-500">Har bir masala avtomatik A, B, C, D, E... harfi bilan chiqadi</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setProblems((prev) => [...prev, emptyProblem(prev.length)])}
              >
                <Plus className="h-3.5 w-3.5" />
                Masala {String.fromCharCode(65 + problems.length)} qo‘shish
              </Button>
            </div>

            <div className="space-y-3">
              {problems.map((p, idx) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white font-mono text-sm font-bold">
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">Masala {String.fromCharCode(65 + idx)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveProblem(idx, -1)}
                        disabled={idx === 0}
                        className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        title="Yuqoriga"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveProblem(idx, 1)}
                        disabled={idx === problems.length - 1}
                        className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        title="Pastga"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeProblem(idx)}
                        disabled={problems.length <= 1}
                        className="p-1.5 rounded-md text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30"
                        title="O‘chirish"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-6">
                      <Input
                        required
                        value={p.title}
                        onChange={(e) => updateProblemField(idx, { title: e.target.value })}
                        placeholder="Masala sarlavhasi"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min={1}
                        max={1000}
                        value={p.points}
                        onChange={(e) => updateProblemField(idx, { points: Number(e.target.value) })}
                        placeholder="Ball"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        value={p.timeLimit || ''}
                        onChange={(e) => updateProblemField(idx, { timeLimit: e.target.value })}
                        placeholder="15 daq"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Select
                        value={p.difficulty || 'medium'}
                        onChange={(e) =>
                          updateProblemField(idx, {
                            difficulty: e.target.value as AdminCompProblem['difficulty'],
                          })
                        }
                      >
                        <option value="easy">Oson</option>
                        <option value="medium">O‘rta</option>
                        <option value="hard">Qiyin</option>
                        <option value="olympiad">Olimpiada</option>
                      </Select>
                    </div>
                  </div>

                  <Textarea
                    required
                    rows={3}
                    value={p.statement}
                    onChange={(e) => updateProblemField(idx, { statement: e.target.value })}
                    placeholder="Masala shartini batafsil yozing..."
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      value={p.inputFormat || ''}
                      onChange={(e) => updateProblemField(idx, { inputFormat: e.target.value })}
                      placeholder="Kirish formati (ixtiyoriy)"
                    />
                    <Input
                      value={p.outputFormat || ''}
                      onChange={(e) => updateProblemField(idx, { outputFormat: e.target.value })}
                      placeholder="Chiqish formati (ixtiyoriy)"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      value={p.examples?.[0]?.input || ''}
                      onChange={(e) => updateProblemExample(idx, 0, 'input', e.target.value)}
                      placeholder="Namuna kirish (masalan: n = 12)"
                    />
                    <Input
                      value={p.examples?.[0]?.output || ''}
                      onChange={(e) => updateProblemExample(idx, 0, 'output', e.target.value)}
                      placeholder="Namuna chiqish (masalan: 6)"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 sticky bottom-0 bg-white dark:bg-slate-900 pb-1">
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              Bekor qilish
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saqlanmoqda...' : editingId ? 'O‘zgarishlarni saqlash' : 'Olimpiadani yaratish'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Grading & Certificates Modal */}
      <Modal
        open={Boolean(gradingComp)}
        title={gradingComp ? `Baholash & Sertifikatlar: ${gradingComp.titleUz}` : ''}
        onClose={() => setGradingComp(null)}
        maxWidth="max-w-4xl"
      >
        {gradingComp && (
          <div className="space-y-4 max-h-[76vh] overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50">
              <div className="text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Sertifikatlarni avtomatik tarqatish</p>
                <p className="opacity-80">Top 1–3 ga Oltin/Kumush/Bronza diplom, qolganlarga Ishtirokchi sertifikati beriladi.</p>
              </div>
              <Button size="sm" onClick={issueAllCertificates} disabled={busy || gradingComp.registrations.length === 0}>
                <Award className="h-3.5 w-3.5" />
                Top 3 va barchaga sertifikat
              </Button>
            </div>

            {gradingComp.registrations.length === 0 ? (
              <EmptyState title="Hozircha ro‘yxatdan o‘tgan ishtirokchi yo‘q" />
            ) : (
              <div className="space-y-4">
                {gradingComp.registrations.map((reg) => {
                  const draft = gradeDrafts[reg.id] || { problemScores: {}, totalScore: '', rankLabel: '' };
                  return (
                    <div
                      key={reg.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 bg-white dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            {reg.rank ? (
                              <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                #{reg.rank}
                              </span>
                            ) : null}
                            {reg.userName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {reg.userEmail} · {reg.userCode}
                            {reg.submittedAt ? ` · Yuborilgan: ${formatDateShort(reg.submittedAt)}` : ' · Hali yechim yuborilmagan'}
                          </p>
                        </div>
                        {reg.certificateCode && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[11px] font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {reg.certificateRankLabel || 'Sertifikat'} ({reg.certificateCode})
                          </span>
                        )}
                      </div>

                      {/* Submitted answers per problem letter */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {gradingComp.problems.map((p) => {
                          const sub = reg.problemSubmissions?.[p.id];
                          return (
                            <div
                              key={p.id}
                              className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  [{p.label}] {p.title}
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  max={p.points}
                                  placeholder={`/${p.points}`}
                                  value={draft.problemScores[p.id] ?? ''}
                                  onChange={(e) => {
                                    const nextScores = { ...draft.problemScores, [p.id]: e.target.value };
                                    const sum = Object.values(nextScores).reduce(
                                      (acc, v) => acc + (v.trim() !== '' ? Number(v) || 0 : 0),
                                      0
                                    );
                                    setGradeDrafts((prev) => ({
                                      ...prev,
                                      [reg.id]: {
                                        ...draft,
                                        problemScores: nextScores,
                                        totalScore: String(sum),
                                      },
                                    }));
                                  }}
                                  className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-right font-mono text-xs"
                                />
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400 whitespace-pre-wrap max-h-24 overflow-y-auto">
                                {sub?.answer || '— Javob yuborilmagan'}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <Input
                          type="number"
                          min={0}
                          placeholder="Jami ball"
                          value={draft.totalScore}
                          onChange={(e) =>
                            setGradeDrafts((prev) => ({
                              ...prev,
                              [reg.id]: { ...draft, totalScore: e.target.value },
                            }))
                          }
                          className="sm:w-28 font-mono"
                        />
                        <Input
                          placeholder="Diplom yorlig‘i (ixtiyoriy: 1-o‘rin · Oltin diplom)"
                          value={draft.rankLabel}
                          onChange={(e) =>
                            setGradeDrafts((prev) => ({
                              ...prev,
                              [reg.id]: { ...draft, rankLabel: e.target.value },
                            }))
                          }
                          className="flex-1"
                        />
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => saveGrade(reg, false)}>
                          Ballni saqlash
                        </Button>
                        <Button size="sm" disabled={busy} onClick={() => saveGrade(reg, true)}>
                          <Award className="h-3.5 w-3.5" />
                          Baholash & Sertifikat
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Olimpiadani o‘chirish"
        onClose={() => setDeleteTarget(null)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <strong>{deleteTarget?.titleUz}</strong> olimpiadasi va barcha qatnashchi yozuvlari butunlay o‘chiriladi. Davom etasizmi?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              Bekor qilish
            </Button>
            <Button variant="danger" size="sm" disabled={busy} onClick={confirmDelete}>
              O‘chirish
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Download } from 'lucide-react';
import { apiFetch, getAccessToken } from '../api/client';
import { formatDateShort, formatUzs } from '../lib/utils';
import type { AuthUser, UserRole } from '../types';
import { Button, Card, Input, Modal, PageHeader, Select, Textarea } from '../components/ui/Primitives';

interface ManualCardConfig {
  enabled: boolean;
  cardNumber: string;
  cardExpiry: string;
  cardHolder: string;
  bankName: string;
  instructionsUz: string;
}

interface OrderRow {
  id: string;
  orderNumber: string;
  userName: string;
  itemTitle: string;
  amountUzs: number;
  provider: string;
  senderInfo?: string;
  transferRef?: string;
  receiptName?: string;
  receiptMime?: string;
  receiptDataUrl?: string;
  status: string;
}

interface AdminMetrics {
  totalUsers: number;
  activeUsers: number;
  totalCourses: number;
  totalLessons: number;
  totalQuizzes: number;
  totalBooks: number;
  premiumSubscribers: number;
  verifiedRevenueUzs: number;
  pendingOrdersCount: number;
  openReportsCount: number;
  aiRequestsTotal: number;
  aiErrors: number;
  aiCostUsd: number;
  aiAvgLatencyMs: number;
}

export function AdminPanelPage({
  user,
  onToast,
}: {
  user: AuthUser;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<'overview' | 'users' | 'ai' | 'orders' | 'audit'>('overview');
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [users, setUsers] = useState<Array<AuthUser & { profile: { xp: number; isPremium: boolean; aiRequestsToday: number } }>>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [cardConfig, setCardConfig] = useState<ManualCardConfig | null>(null);
  const [previewOrder, setPreviewOrder] = useState<OrderRow | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; actorName: string; actorRole: string; action: string; targetType: string; details: string; createdAt: string }>>([]);
  const [aiData, setAiData] = useState<{
    dailySeries: Array<{ day: string; requests: number; tokens: number; costUsd: number }>;
    totals: { requests: number; tokens: number; costUsd: number; errors: number; avgLatencyMs: number };
    settings: {
      aiEnabled: boolean;
      primaryAiModel: string;
      freeDailyAiLimit: number;
      premiumDailyAiLimit: number;
      marketplaceCommissionPercent: number;
      aiSystemPromptOverride: string;
    };
  } | null>(null);

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [downloadingZip, setDownloadingZip] = useState(false);

  const isFullAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';

  async function loadDashboard() {
    try {
      const dash = await apiFetch<{
        metrics: AdminMetrics;
        recentOrders: OrderRow[];
        recentLogs: typeof auditLogs;
        manualPaymentCard?: ManualCardConfig;
      }>('/api/admin/dashboard');
      setMetrics(dash.metrics);
      setOrders(dash.recentOrders || []);
      setAuditLogs(dash.recentLogs || []);
      if (dash.manualPaymentCard) setCardConfig(dash.manualPaymentCard);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Admin ma’lumotlari yuklanmadi', 'error');
    }
  }

  async function loadUsers() {
    try {
      const res = await apiFetch<{ users: typeof users }>(`/api/admin/users?q=${encodeURIComponent(userSearch)}`);
      setUsers(res.users || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function loadAI() {
    if (!isFullAdmin) return;
    try {
      const res = await apiFetch<typeof aiData>('/api/admin/ai-usage');
      setAiData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI tahlil yuklanmadi', 'error');
    }
  }

  useEffect(() => {
    loadDashboard();
    if (tab === 'users') loadUsers();
    if (tab === 'ai') loadAI();
    if (tab === 'audit' && isFullAdmin) {
      apiFetch<{ logs: typeof auditLogs }>('/api/admin/audit-logs')
        .then((r) => setAuditLogs(r.logs || []))
        .catch(() => {});
    }
  }, [tab]);

  async function updateUser(id: string, payload: { role?: UserRole; isSuspended?: boolean; isPremium?: boolean }) {
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      onToast('Foydalanuvchi yangilandi', 'success');
      loadUsers();
      loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function verifyOrder(id: string, status: 'verified' | 'refunded' | 'cancelled') {
    try {
      await apiFetch(`/api/admin/orders/${id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      onToast(`Buyurtma holati: ${status}`, 'success');
      loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function saveCardConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!cardConfig) return;
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ manualPaymentCard: cardConfig }),
      });
      onToast('To‘lov kartasi ma’lumotlari saqlandi', 'success');
      loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function saveAISettings(e: React.FormEvent) {
    e.preventDefault();
    if (!aiData) return;
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(aiData.settings),
      });
      onToast('AI va platforma sozlamalari saqlandi', 'success');
      loadAI();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function publishAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: annTitle, body: annBody, audience: 'all' }),
      });
      setAnnTitle('');
      setAnnBody('');
      onToast('E’lon barcha foydalanuvchilarga chop etildi', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function handleDownloadSourceZip() {
    setDownloadingZip(true);
    try {
      const token = getAccessToken();
      const res = await fetch('/api/admin/export-zip', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'EduCore',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || 'ZIP yuklab bo‘lmadi');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'educore-ai-source.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onToast('educore-ai-source.zip yuklab olindi', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ZIP yuklashda xatolik', 'error');
    } finally {
      setDownloadingZip(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin boshqaruv paneli"
        subtitle={`${user.role} · Platforma analitikasi, AI limitlari, foydalanuvchilar va audit jurnali`}
        actions={
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 overflow-x-auto">
            {(['overview', 'users', ...(isFullAdmin ? ['ai', 'orders', 'audit'] : [])] as Array<typeof tab>).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  tab === k ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                }`}
              >
                {k === 'overview' ? 'Umumiy' : k === 'users' ? 'Foydalanuvchilar' : k === 'ai' ? 'AI Analitika' : k === 'orders' ? 'Buyurtmalar' : 'Audit Log'}
              </button>
            ))}
          </div>
        }
      />

      {tab === 'overview' && metrics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">Jami foydalanuvchilar</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.totalUsers}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{metrics.premiumSubscribers} Premium</p>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">Kontent</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.totalCourses}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{metrics.totalLessons} dars · {metrics.totalQuizzes} test</p>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">AI so‘rovlar</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.aiRequestsTotal}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">~${metrics.aiCostUsd} · {metrics.aiAvgLatencyMs} ms</p>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">Tasdiqlangan tushum</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{formatUzs(metrics.verifiedRevenueUzs)}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{metrics.pendingOrdersCount} kutilmoqda</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="p-6 lg:col-span-7">
              <h2 className="text-sm font-semibold mb-3">Yangi e’lon chop etish</h2>
              <form onSubmit={publishAnnouncement} className="space-y-3">
                <Input required value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="E’lon sarlavhasi" />
                <Textarea required rows={3} value={annBody} onChange={(e) => setAnnBody(e.target.value)} placeholder="Xabar matni..." />
                <Button size="sm" type="submit">Chop etish</Button>
              </form>
            </Card>
            {isFullAdmin && (
              <Card className="p-6 lg:col-span-5 flex flex-col justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Loyiha kodlarini eksport qilish
                  </h2>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Butun EduCore-AI manba kodini (.env va node_modules siz, toza holda) ZIP arxiv sifatida yuklab oling.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={handleDownloadSourceZip} disabled={downloadingZip} className="w-fit">
                  <Download className="h-4 w-4" />
                  {downloadingZip ? 'Tayyorlanmoqda...' : 'Kodlarni ZIP yuklab olish'}
                </Button>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex gap-2 max-w-md">
            <Input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Ism, email yoki ID..." />
            <Button size="sm" variant="outline" onClick={loadUsers}>Qidirish</Button>
          </div>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3">Foydalanuvchi</th>
                  <th className="text-left px-4 py-3">Rol</th>
                  <th className="text-right px-4 py-3">XP</th>
                  <th className="text-right px-4 py-3">AI bugun</th>
                  {isFullAdmin && <th className="text-right px-4 py-3">Amallar</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{u.fullName}</p>
                      <p className="text-xs text-slate-500">{u.email} · {u.uniqueCode}</p>
                    </td>
                    <td className="px-4 py-3">
                      {isFullAdmin ? (
                        <Select
                          value={u.role}
                          onChange={(e) => updateUser(u.id, { role: e.target.value as UserRole })}
                          className="w-40 py-1 text-xs"
                        >
                          <option value="STUDENT">STUDENT</option>
                          <option value="MENTOR">MENTOR</option>
                          <option value="TEACHER">TEACHER</option>
                          <option value="COURSE_CREATOR">COURSE_CREATOR</option>
                          <option value="MODERATOR">MODERATOR</option>
                          <option value="ADMIN">ADMIN</option>
                          {user.role === 'SUPER_ADMIN' && <option value="SUPER_ADMIN">SUPER_ADMIN</option>}
                        </Select>
                      ) : (
                        <span className="text-xs font-mono">{u.role}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{u.profile.xp}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{u.profile.aiRequestsToday}</td>
                    {isFullAdmin && (
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateUser(u.id, { isPremium: !u.profile.isPremium })}
                        >
                          {u.profile.isPremium ? 'Premium olib tashlash' : 'Premium berish'}
                        </Button>
                        <Button
                          size="sm"
                          variant={u.isSuspended ? 'primary' : 'danger'}
                          onClick={() => updateUser(u.id, { isSuspended: !u.isSuspended })}
                        >
                          {u.isSuspended ? 'Tiklash' : 'Bloklash'}
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'ai' && aiData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 p-6">
            <h2 className="text-sm font-semibold mb-4">Kunlik Gemini API so‘rovlari</h2>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={aiData.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip contentStyle={{ borderRadius: '10px', background: '#0f172a', color: '#fff', border: 'none' }} />
                  <Bar dataKey="requests" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-slate-500">Tokenlar (taxm.)</p>
                <p className="font-mono font-semibold text-base tabular-nums">{aiData.totals.tokens}</p>
              </div>
              <div>
                <p className="text-slate-500">Xarajat (taxm.)</p>
                <p className="font-mono font-semibold text-base tabular-nums">${aiData.totals.costUsd}</p>
              </div>
              <div>
                <p className="text-slate-500">Xatolar</p>
                <p className="font-mono font-semibold text-base tabular-nums">{aiData.totals.errors}</p>
              </div>
            </div>
          </Card>

          <Card className="lg:col-span-5 p-6">
            <h2 className="text-sm font-semibold mb-4">AI & Limit sozlamalari</h2>
            <form onSubmit={saveAISettings} className="space-y-3.5 text-xs">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiData.settings.aiEnabled}
                  onChange={(e) => setAiData({ ...aiData, settings: { ...aiData.settings, aiEnabled: e.target.checked } })}
                />
                AI xizmatlarini yoqish
              </label>
              <div>
                <label className="block text-slate-500 mb-1">Asosiy Gemini modeli</label>
                <Select
                  value={aiData.settings.primaryAiModel}
                  onChange={(e) => setAiData({ ...aiData, settings: { ...aiData.settings, primaryAiModel: e.target.value } })}
                >
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Tezkor — tavsiya etiladi)</option>
                  <option value="gemini-helium">Gemini Flash (gemini-helium)</option>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Bepul kunlik limit</label>
                  <Input
                    type="number"
                    value={aiData.settings.freeDailyAiLimit}
                    onChange={(e) => setAiData({ ...aiData, settings: { ...aiData.settings, freeDailyAiLimit: Number(e.target.value) } })}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Premium kunlik limit</label>
                  <Input
                    type="number"
                    value={aiData.settings.premiumDailyAiLimit}
                    onChange={(e) => setAiData({ ...aiData, settings: { ...aiData.settings, premiumDailyAiLimit: Number(e.target.value) } })}
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Bozor komissiyasi (%)</label>
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={aiData.settings.marketplaceCommissionPercent}
                  onChange={(e) => setAiData({ ...aiData, settings: { ...aiData.settings, marketplaceCommissionPercent: Number(e.target.value) } })}
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Qo‘shimcha tizim yo‘riqnomasi</label>
                <Textarea
                  rows={3}
                  value={aiData.settings.aiSystemPromptOverride}
                  onChange={(e) => setAiData({ ...aiData, settings: { ...aiData.settings, aiSystemPromptOverride: e.target.value } })}
                  placeholder="Masalan: Har bir javob oxirida 1 ta mustaqil mashq bering."
                />
              </div>
              <Button type="submit" size="sm" className="w-full">Saqlash</Button>
            </form>
          </Card>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-6">
          {cardConfig && (
            <Card className="p-6">
              <h2 className="text-sm font-semibold mb-4">Karta orqali to‘lov sozlamalari</h2>
              <form onSubmit={saveCardConfig} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Karta raqami</label>
                  <Input
                    required
                    value={cardConfig.cardNumber}
                    onChange={(e) => setCardConfig({ ...cardConfig, cardNumber: e.target.value })}
                    placeholder="9860086602360850"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Amal qilish muddati</label>
                  <Input
                    value={cardConfig.cardExpiry}
                    onChange={(e) => setCardConfig({ ...cardConfig, cardExpiry: e.target.value })}
                    placeholder="12/27"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Karta egasi</label>
                  <Input
                    required
                    value={cardConfig.cardHolder}
                    onChange={(e) => setCardConfig({ ...cardConfig, cardHolder: e.target.value })}
                    placeholder="Abdumannopova Odinaxon"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Karta turi / Bank</label>
                  <Input
                    value={cardConfig.bankName}
                    onChange={(e) => setCardConfig({ ...cardConfig, bankName: e.target.value })}
                    placeholder="HUMO"
                  />
                </div>
                <div className="md:col-span-2 lg:col-span-4">
                  <label className="block text-slate-500 mb-1">O‘quvchiga ko‘rsatma (UZ)</label>
                  <Input
                    value={cardConfig.instructionsUz}
                    onChange={(e) => setCardConfig({ ...cardConfig, instructionsUz: e.target.value })}
                  />
                </div>
                <div className="md:col-span-2 lg:col-span-4 flex items-center justify-between gap-4 pt-1">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cardConfig.enabled}
                      onChange={(e) => setCardConfig({ ...cardConfig, enabled: e.target.checked })}
                    />
                    Karta orqali to‘lovni yoqish
                  </label>
                  <Button type="submit" size="sm">Saqlash</Button>
                </div>
              </form>
            </Card>
          )}

          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3">Raqam</th>
                  <th className="text-left px-4 py-3">Xaridor</th>
                  <th className="text-left px-4 py-3">Mahsulot / Yuboruvchi</th>
                  <th className="text-right px-4 py-3">Summa</th>
                  <th className="text-left px-4 py-3">Holat</th>
                  <th className="text-right px-4 py-3">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-mono text-xs">{o.orderNumber}</td>
                    <td className="px-4 py-3">{o.userName}</td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{o.itemTitle}</p>
                      <p className="text-slate-500 mt-0.5">
                        {o.senderInfo || o.provider}
                        {o.transferRef ? ` · ${o.transferRef}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatUzs(o.amountUzs)}</td>
                    <td className="px-4 py-3 text-xs">{o.status}</td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {o.receiptDataUrl && (
                        <Button size="sm" variant="outline" onClick={() => setPreviewOrder(o)}>
                          Chek
                        </Button>
                      )}
                      {o.status === 'pending_verification' && (
                        <>
                          <Button size="sm" onClick={() => verifyOrder(o.id, 'verified')}>Tasdiqlash</Button>
                          <Button size="sm" variant="danger" onClick={() => verifyOrder(o.id, 'cancelled')}>Rad etish</Button>
                        </>
                      )}
                      {o.status === 'verified' && (
                        <Button size="sm" variant="outline" onClick={() => verifyOrder(o.id, 'refunded')}>Qaytarish</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Modal
            open={Boolean(previewOrder)}
            title={`To‘lov cheki: ${previewOrder?.orderNumber || ''}`}
            onClose={() => setPreviewOrder(null)}
            maxWidth="max-w-xl"
          >
            {previewOrder && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  {previewOrder.userName} · {previewOrder.senderInfo || '—'} · {formatUzs(previewOrder.amountUzs)}
                </p>
                {previewOrder.receiptDataUrl && previewOrder.receiptMime?.startsWith('image/') ? (
                  <img
                    src={previewOrder.receiptDataUrl}
                    alt="To'lov cheki"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 max-h-[60vh] object-contain bg-slate-50 dark:bg-slate-950"
                  />
                ) : previewOrder.receiptDataUrl ? (
                  <iframe
                    src={previewOrder.receiptDataUrl}
                    title="PDF chek"
                    className="w-full h-96 rounded-lg border border-slate-200 dark:border-slate-800"
                  />
                ) : null}
                {previewOrder.status === 'pending_verification' && (
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        verifyOrder(previewOrder.id, 'cancelled');
                        setPreviewOrder(null);
                      }}
                    >
                      Rad etish
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        verifyOrder(previewOrder.id, 'verified');
                        setPreviewOrder(null);
                      }}
                    >
                      Tasdiqlash
                    </Button>
                  </div>
                )}
              </div>
            )}
          </Modal>
        </div>
      )}

      {tab === 'audit' && (
        <Card className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
              <tr>
                <th className="text-left px-4 py-3">Vaqt</th>
                <th className="text-left px-4 py-3">Admin</th>
                <th className="text-left px-4 py-3">Amal</th>
                <th className="text-left px-4 py-3">Tafsilot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono tabular-nums">{formatDateShort(l.createdAt)}</td>
                  <td className="px-4 py-2.5">{l.actorName} ({l.actorRole})</td>
                  <td className="px-4 py-2.5 font-mono font-semibold">{l.action}</td>
                  <td className="px-4 py-2.5 text-slate-500">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

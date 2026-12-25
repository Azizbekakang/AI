import React, { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Megaphone,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch, apiFetchBlob } from '../api/client';
import { formatDateShort, formatUzs } from '../lib/utils';
import type { AuthUser, UserRole } from '../types';
import { AdminAiAnalysisTab } from '../components/admin/AdminAiAnalysisTab';
import { AdminCompetitionsTab } from '../components/admin/AdminCompetitionsTab';
import { AdminContentTab } from '../components/admin/AdminContentTab';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '../components/ui/Primitives';

interface ManualCardConfig {
  enabled: boolean;
  cardNumber: string;
  cardExpiry: string;
  cardHolder: string;
  bankName: string;
  instructionsUz: string;
}

interface SubscriptionPlanRow {
  id: string;
  code: 'free' | 'plus' | 'pro';
  nameUz: string;
  priceMonthlyUzs: number;
  dailyAiLimit: number;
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
  createdAt?: string;
}

interface ReportRow {
  id: string;
  reporterName: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  audience: string;
  createdBy: string;
  createdAt: string;
}

interface AiLogRow {
  id: string;
  userId: string;
  endpoint: string;
  model: string;
  inputTokensEst: number;
  outputTokensEst: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: 'success' | 'error' | 'rate_limited';
  errorMessage?: string;
  createdAt: string;
}

interface AuditLogRow {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  details: string;
  createdAt: string;
}

interface AdminMetrics {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  pendingRoleRequestsCount: number;
  totalCourses: number;
  publishedCourses: number;
  totalLessons: number;
  totalQuizzes: number;
  totalQuizAttempts: number;
  totalBooks: number;
  totalVideos: number;
  totalCompetitions: number;
  totalEnrollments: number;
  certificatesIssued: number;
  premiumSubscribers: number;
  verifiedRevenueUzs: number;
  pendingOrdersCount: number;
  openReportsCount: number;
  aiRequestsTotal: number;
  aiErrors: number;
  aiRateLimited: number;
  aiCostUsd: number;
  aiAvgLatencyMs: number;
  aiSuccessRatePercent: number;
}

type AdminTab =
  | 'overview'
  | 'ai-insights'
  | 'users'
  | 'content'
  | 'competitions'
  | 'orders'
  | 'ai'
  | 'moderation'
  | 'audit';

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_verification: 'Kutilmoqda',
  verified: 'Tasdiqlangan',
  cancelled: 'Rad etilgan',
  refunded: 'Qaytarilgan',
};

export function AdminPanelPage({
  user,
  onToast,
}: {
  user: AuthUser;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loadingDash, setLoadingDash] = useState(false);
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [roleDistribution, setRoleDistribution] = useState<Array<{ role: string; count: number }>>([]);
  const [topCourses, setTopCourses] = useState<Array<{ id: string; title: string; enrolledCount: number; lessonCount: number }>>([]);
  const [users, setUsers] = useState<
    Array<AuthUser & { profile: { xp: number; isPremium: boolean; premiumPlanCode?: string; aiRequestsToday: number } }>
  >([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [cardConfig, setCardConfig] = useState<ManualCardConfig | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlanRow[]>([]);
  const [previewOrder, setPreviewOrder] = useState<OrderRow | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [deleteUserTarget, setDeleteUserTarget] = useState<{ id: string; fullName: string; email: string } | null>(null);
  const [aiLogFilter, setAiLogFilter] = useState<'all' | 'success' | 'error' | 'rate_limited'>('all');
  const [aiData, setAiData] = useState<{
    dailySeries: Array<{ day: string; requests: number; tokens: number; costUsd: number }>;
    logs: AiLogRow[];
    totals: {
      requests: number;
      tokens: number;
      costUsd: number;
      errors: number;
      rateLimited: number;
      avgLatencyMs: number;
    };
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
  const [annAudience, setAnnAudience] = useState<'all' | 'students' | 'teachers' | 'mentors'>('all');
  const [annCategory, setAnnCategory] = useState<'announcement' | 'platform' | 'olympiad' | 'tip' | 'release'>('release');
  const [annPinned, setAnnPinned] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [downloadingZip, setDownloadingZip] = useState(false);

  const isFullAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
  const isSuperAdmin = user.role === 'SUPER_ADMIN';

  const loadDashboard = useCallback(async () => {
    setLoadingDash(true);
    try {
      const dash = await apiFetch<{
        metrics: AdminMetrics;
        roleDistribution?: Array<{ role: string; count: number }>;
        topCourses?: Array<{ id: string; title: string; enrolledCount: number; lessonCount: number }>;
        recentOrders: OrderRow[];
        recentLogs: AuditLogRow[];
        reports?: ReportRow[];
        announcements?: AnnouncementRow[];
        manualPaymentCard?: ManualCardConfig;
        subscriptionPlans?: SubscriptionPlanRow[];
      }>('/api/admin/dashboard');
      setMetrics(dash.metrics);
      setRoleDistribution(dash.roleDistribution || []);
      setTopCourses(dash.topCourses || []);
      setOrders(dash.recentOrders || []);
      setReports(dash.reports || []);
      setAnnouncements(dash.announcements || []);
      if (tab !== 'audit') {
        setAuditLogs(dash.recentLogs || []);
      }
      if (dash.manualPaymentCard) setCardConfig(dash.manualPaymentCard);
      if (dash.subscriptionPlans) setPlans(dash.subscriptionPlans);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Admin ma’lumotlari yuklanmadi', 'error');
    } finally {
      setLoadingDash(false);
    }
  }, [onToast, tab]);

  const loadUsers = useCallback(
    async (overrides?: { q?: string; role?: string; status?: string }) => {
      try {
        const q = overrides?.q ?? userSearch;
        const role = overrides?.role ?? userRoleFilter;
        const status = overrides?.status ?? userStatusFilter;
        const params = new URLSearchParams({
          q,
          role,
          status,
        });
        const res = await apiFetch<{ users: typeof users }>(`/api/admin/users?${params.toString()}`);
        setUsers(res.users || []);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Foydalanuvchilar yuklanmadi', 'error');
      }
    },
    [onToast, userRoleFilter, userSearch, userStatusFilter]
  );

  const loadAI = useCallback(
    async (statusFilter: 'all' | 'success' | 'error' | 'rate_limited' = aiLogFilter) => {
      if (!isFullAdmin) return;
      try {
        const res = await apiFetch<NonNullable<typeof aiData>>(
          `/api/admin/ai-usage?status=${encodeURIComponent(statusFilter)}`
        );
        setAiData(res);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'AI tahlil yuklanmadi', 'error');
      }
    },
    [aiLogFilter, isFullAdmin, onToast]
  );

  const loadAuditLogs = useCallback(async () => {
    if (!isFullAdmin) return;
    try {
      const res = await apiFetch<{ logs: AuditLogRow[] }>('/api/admin/audit-logs');
      setAuditLogs(res.logs || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Audit jurnali yuklanmadi', 'error');
    }
  }, [isFullAdmin, onToast]);

  useEffect(() => {
    void loadDashboard();
  }, []);

  useEffect(() => {
    if (tab === 'users') void loadUsers();
    if (tab === 'ai' && isFullAdmin) void loadAI(aiLogFilter);
    if (tab === 'audit' && isFullAdmin) void loadAuditLogs();
  }, [tab, isFullAdmin, aiLogFilter]);

  async function updateUser(
    id: string,
    payload: { role?: UserRole; isSuspended?: boolean; isPremium?: boolean }
  ) {
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      onToast('Foydalanuvchi yangilandi', 'success');
      await Promise.all([loadUsers(), loadDashboard()]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function confirmDeleteUser() {
    if (!deleteUserTarget) return;
    try {
      await apiFetch(`/api/admin/users/${deleteUserTarget.id}`, { method: 'DELETE' });
      onToast('Foydalanuvchi o‘chirildi', 'success');
      setDeleteUserTarget(null);
      await Promise.all([loadUsers(), loadDashboard()]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi', 'error');
    }
  }

  async function decideRoleRequest(id: string, approve: boolean) {
    try {
      await apiFetch(`/api/admin/users/${id}/approve-role`, {
        method: 'POST',
        body: JSON.stringify({ approve }),
      });
      onToast(
        approve ? 'Rol so‘rovi tasdiqlandi' : 'Rol so‘rovi rad etildi',
        approve ? 'success' : 'info'
      );
      await Promise.all([loadUsers(), loadDashboard()]);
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
      onToast(`Buyurtma holati: ${ORDER_STATUS_LABELS[status] || status}`, 'success');
      await loadDashboard();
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
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function savePlans(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = plans.map((p) => ({
        id: p.id,
        priceMonthlyUzs: Math.max(0, Math.round(Number(p.priceMonthlyUzs) || 0)),
        dailyAiLimit: Math.max(1, Math.min(10000, Math.round(Number(p.dailyAiLimit) || 1))),
      }));
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ subscriptionPlans: payload }),
      });
      onToast('Obuna tariflari saqlandi', 'success');
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function saveAISettings(e: React.FormEvent) {
    e.preventDefault();
    if (!aiData) return;
    try {
      const sanitized = {
        ...aiData.settings,
        freeDailyAiLimit: Math.max(1, Math.min(1000, Math.round(Number(aiData.settings.freeDailyAiLimit) || 1))),
        premiumDailyAiLimit: Math.max(10, Math.min(5000, Math.round(Number(aiData.settings.premiumDailyAiLimit) || 10))),
        marketplaceCommissionPercent: Math.max(
          0,
          Math.min(50, Math.round(Number(aiData.settings.marketplaceCommissionPercent) || 0))
        ),
      };
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(sanitized),
      });
      onToast('AI va platforma sozlamalari saqlandi', 'success');
      await loadAI(aiLogFilter);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function publishAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle,
          body: annBody,
          audience: annAudience,
          category: annCategory,
          isPinned: annPinned,
        }),
      });
      setAnnTitle('');
      setAnnBody('');
      setAnnPinned(false);
      onToast('Yangilik / e’lon chop etildi', 'success');
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function deleteAnnouncement(id: string) {
    try {
      await apiFetch(`/api/admin/announcements/${id}`, { method: 'DELETE' });
      onToast('E’lon o‘chirildi', 'success');
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function resolveReport(id: string, status: 'resolved' | 'dismissed') {
    try {
      await apiFetch(`/api/admin/reports/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      onToast(status === 'resolved' ? 'Shikoyat hal qilindi' : 'Shikoyat rad etildi', 'success');
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  }

  async function handleDownloadSourceZip() {
    setDownloadingZip(true);
    try {
      const { blob, filename } = await apiFetchBlob('/api/admin/export-zip');
      const zipBlob = blob.type === 'application/zip' ? blob : new Blob([blob], { type: 'application/zip' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'educore-ai-source.zip';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      onToast('educore-ai-source.zip yuklab olindi', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ZIP yuklashda xatolik', 'error');
    } finally {
      setDownloadingZip(false);
    }
  }

  const tabItems: Array<{ id: AdminTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Umumiy' },
    ...(isFullAdmin ? [{ id: 'ai-insights' as const, label: 'AI Tahlil' }] : []),
    { id: 'users', label: 'Foydalanuvchilar', count: metrics?.pendingRoleRequestsCount || undefined },
    { id: 'content', label: 'Kontent' },
    ...(isFullAdmin
      ? [
          { id: 'competitions' as const, label: 'Olimpiadalar' },
          { id: 'orders' as const, label: 'Buyurtmalar & Tariflar', count: metrics?.pendingOrdersCount || undefined },
          { id: 'ai' as const, label: 'AI Sozlamalari', count: metrics?.aiErrors || undefined },
        ]
      : []),
    { id: 'moderation', label: 'Moderatsiya', count: metrics?.openReportsCount || undefined },
    ...(isFullAdmin ? [{ id: 'audit' as const, label: 'Audit Log' }] : []),
  ];

  const filteredOrders = orders.filter(
    (o) => orderStatusFilter === 'all' || o.status === orderStatusFilter
  );

  const filteredAudit = auditLogs.filter((l) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return `${l.actorName} ${l.actorRole} ${l.action} ${l.targetType} ${l.details}`
      .toLowerCase()
      .includes(q);
  });

  const hasAlerts = Boolean(
    metrics &&
      (metrics.pendingRoleRequestsCount > 0 ||
        metrics.pendingOrdersCount > 0 ||
        metrics.openReportsCount > 0 ||
        metrics.aiErrors > 0)
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin boshqaruv paneli"
        subtitle={`${user.role} · Platforma analitikasi, AI tahlilchi, kontent, obunalar va xavfsizlik nazorati`}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void loadDashboard();
              if (tab === 'users') void loadUsers();
              if (tab === 'ai' && isFullAdmin) void loadAI(aiLogFilter);
              if (tab === 'audit' && isFullAdmin) void loadAuditLogs();
            }}
            disabled={loadingDash}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
            Yangilash
          </Button>
        }
      />

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 overflow-x-auto">
        {tabItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
              tab === item.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.id === 'ai-insights' && <Sparkles className="h-3.5 w-3.5 text-indigo-500" />}
            {item.id === 'competitions' && <Trophy className="h-3.5 w-3.5 text-amber-500" />}
            {item.label}
            {item.count ? (
              <span className="ml-0.5 rounded-md bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 px-1.5 py-0.5 text-[10px] font-mono tabular-nums">
                {item.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {tab === 'overview' && metrics && (
        <div className="space-y-6">
          {hasAlerts && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {metrics.pendingRoleRequestsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setUserStatusFilter('pending');
                    setTab('users');
                    void loadUsers({ status: 'pending' });
                  }}
                  className="text-left p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 transition-colors"
                >
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" />
                    {metrics.pendingRoleRequestsCount} rol so‘rovi kutilmoqda
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">O‘qituvchi / mentor tasdiqlash</p>
                </button>
              )}
              {isFullAdmin && metrics.pendingOrdersCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setOrderStatusFilter('pending_verification');
                    setTab('orders');
                  }}
                  className="text-left p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/50 transition-colors"
                >
                  <p className="text-xs font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <CreditCard className="h-3.5 w-3.5" />
                    {metrics.pendingOrdersCount} buyurtma tekshiruvda
                  </p>
                  <p className="text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5">Chekni ko‘rish va tasdiqlash</p>
                </button>
              )}
              {metrics.openReportsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setTab('moderation')}
                  className="text-left p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100/70 dark:hover:bg-rose-950/50 transition-colors"
                >
                  <p className="text-xs font-semibold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {metrics.openReportsCount} ochiq shikoyat
                  </p>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">Moderatsiya navbatiga o‘tish</p>
                </button>
              )}
              {isFullAdmin && metrics.aiErrors > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setAiLogFilter('error');
                    setTab('ai');
                  }}
                  className="text-left p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100/70 dark:hover:bg-rose-950/50 transition-colors"
                >
                  <p className="text-xs font-semibold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {metrics.aiErrors} ta AI xatolik
                  </p>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">AI loglarini tekshirish</p>
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-px bg-slate-200 dark:bg-slate-800 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">Jami foydalanuvchilar</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.totalUsers}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {metrics.activeUsers} faol · {metrics.suspendedUsers} bloklangan · {metrics.premiumSubscribers} Premium
              </p>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">Ta’lim kontenti</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.totalCourses}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {metrics.totalLessons} dars · {metrics.totalBooks} kitob · {metrics.totalVideos} video · {metrics.totalQuizzes} test
              </p>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">O‘quv faolligi</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.totalEnrollments}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {metrics.totalQuizAttempts} test urinish · {metrics.certificatesIssued} sertifikat
              </p>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">AI so‘rovlar</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.aiRequestsTotal}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {metrics.aiSuccessRatePercent}% muvaffaqiyat · ~${metrics.aiCostUsd} · {metrics.aiAvgLatencyMs} ms
              </p>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">Tasdiqlangan tushum</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{formatUzs(metrics.verifiedRevenueUzs)}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {metrics.pendingOrdersCount} buyurtma kutilmoqda
              </p>
            </div>
            <div className="p-5 bg-white dark:bg-slate-900">
              <p className="text-xs text-slate-500">Olimpiadalar & Moderatsiya</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.totalCompetitions}</p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {metrics.openReportsCount} ochiq shikoyat · {announcements.length} e’lon
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="p-6 lg:col-span-6">
              <h2 className="text-sm font-semibold mb-4">Eng mashhur kurslar (yozilishlar soni)</h2>
              {topCourses.length === 0 ? (
                <EmptyState title="Kurslar mavjud emas" />
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topCourses.map((c) => ({ name: c.title.slice(0, 18), enrolled: c.enrolledCount }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                      <Tooltip contentStyle={{ borderRadius: '10px', background: '#0f172a', color: '#fff', border: 'none' }} />
                      <Bar dataKey="enrolled" fill="#6366f1" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="p-6 lg:col-span-6">
              <h2 className="text-sm font-semibold mb-4">Foydalanuvchilar rollar bo‘yicha taqsimoti</h2>
              {roleDistribution.length === 0 ? (
                <EmptyState icon={Users} title="Hozircha ro‘yxatdan o‘tgan foydalanuvchilar yo‘q" />
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={roleDistribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="role" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                      <Tooltip contentStyle={{ borderRadius: '10px', background: '#0f172a', color: '#fff', border: 'none' }} />
                      <Bar dataKey="count" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          {isFullAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <Card className="p-6 lg:col-span-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-indigo-500" />
                    AI Platforma Tahlili
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                    Gemini yordamida foydalanuvchilar, kurslar, daromad, AI xatolari va moderatsiya holatini bir tugma bilan to‘liq tahlil qiling va amaliy tavsiyalar oling.
                  </p>
                </div>
                <Button size="sm" onClick={() => setTab('ai-insights')}>
                  <Sparkles className="h-4 w-4" />
                  AI Tahlilga o‘tish
                </Button>
              </Card>

              <Card className="p-6 lg:col-span-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Kodlarni ZIP eksport
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Toza manba kodi (.env va node_modules siz).
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={handleDownloadSourceZip} disabled={downloadingZip}>
                  <Download className="h-4 w-4" />
                  {downloadingZip ? 'Tayyorlanmoqda...' : 'ZIP yuklash'}
                </Button>
              </Card>
            </div>
          )}
        </div>
      )}

      {tab === 'ai-insights' && isFullAdmin && (
        <AdminAiAnalysisTab metrics={metrics} onToast={onToast} />
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadUsers();
                }}
                placeholder="Ism, email, username yoki ID..."
                className="pl-8"
              />
            </div>
            <Select
              value={userRoleFilter}
              onChange={(e) => {
                setUserRoleFilter(e.target.value);
                void loadUsers({ role: e.target.value });
              }}
              className="sm:w-44"
            >
              <option value="ALL">Barcha rollar</option>
              <option value="STUDENT">STUDENT</option>
              <option value="MENTOR">MENTOR</option>
              <option value="TEACHER">TEACHER</option>
              <option value="COURSE_CREATOR">COURSE_CREATOR</option>
              <option value="MODERATOR">MODERATOR</option>
              <option value="ADMIN">ADMIN</option>
              <option value="SUPER_ADMIN">SUPER_ADMIN</option>
            </Select>
            <Select
              value={userStatusFilter}
              onChange={(e) => {
                setUserStatusFilter(e.target.value);
                void loadUsers({ status: e.target.value });
              }}
              className="sm:w-44"
            >
              <option value="all">Barcha holatlar</option>
              <option value="pending">Rol kutilmoqda</option>
              <option value="premium">Faol Premium</option>
              <option value="active">Faol</option>
              <option value="suspended">Bloklangan</option>
            </Select>
            <Button size="sm" variant="outline" onClick={() => void loadUsers()}>
              Qidirish
            </Button>
          </div>

          {users.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Foydalanuvchilar topilmadi"
              description="Filtr yoki qidiruv so‘zini o‘zgartirib qayta urinib ko‘ring."
            />
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="text-left px-4 py-3">Foydalanuvchi</th>
                    <th className="text-left px-4 py-3">Rol</th>
                    <th className="text-left px-4 py-3">Holat / Tarif</th>
                    <th className="text-right px-4 py-3">XP</th>
                    <th className="text-right px-4 py-3">AI bugun</th>
                    {isFullAdmin && <th className="text-right px-4 py-3">Amallar</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => {
                    const isProtectedTarget = u.role === 'SUPER_ADMIN' && !isSuperAdmin;
                    const isSelf = u.id === user.id;
                    const canEditRow = isFullAdmin && !isProtectedTarget;
                    const hasPendingRole = u.roleApprovalStatus === 'pending' && Boolean(u.requestedRole);
                    return (
                      <tr key={u.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{u.fullName}</p>
                          <p className="text-xs text-slate-500">{u.email} · {u.uniqueCode}</p>
                          {hasPendingRole && (
                            <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              Tasdiqlash kutilmoqda: {u.requestedRole}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {canEditRow && !isSelf ? (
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
                              {isSuperAdmin && <option value="ADMIN">ADMIN</option>}
                              {isSuperAdmin && <option value="SUPER_ADMIN">SUPER_ADMIN</option>}
                            </Select>
                          ) : (
                            <span className="text-xs font-mono">{u.role}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className={u.isSuspended ? 'text-rose-600 font-medium' : 'text-emerald-600 dark:text-emerald-400 font-medium'}>
                            {u.isSuspended ? 'Bloklangan' : 'Faol'}
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            {u.profile.isPremium ? (u.profile.premiumPlanCode === 'pro' ? 'Pro' : 'Plus') : 'Bepul'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{u.profile.xp}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{u.profile.aiRequestsToday}</td>
                        {isFullAdmin && (
                          <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                            {hasPendingRole && (
                              <>
                                <Button size="sm" onClick={() => decideRoleRequest(u.id, true)}>
                                  Tasdiqlash
                                </Button>
                                <Button size="sm" variant="danger" onClick={() => decideRoleRequest(u.id, false)}>
                                  Rad etish
                                </Button>
                              </>
                            )}
                            {!isProtectedTarget ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => updateUser(u.id, { isPremium: !u.profile.isPremium })}
                                >
                                  {u.profile.isPremium ? 'Premium olish' : 'Premium berish'}
                                </Button>
                                {!isSelf && (
                                  <Button
                                    size="sm"
                                    variant={u.isSuspended ? 'primary' : 'outline'}
                                    onClick={() => updateUser(u.id, { isSuspended: !u.isSuspended })}
                                  >
                                    {u.isSuspended ? 'Tiklash' : 'Bloklash'}
                                  </Button>
                                )}
                                {isSuperAdmin && !isSelf && (
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    onClick={() => setDeleteUserTarget({ id: u.id, fullName: u.fullName, email: u.email })}
                                    title="Foydalanuvchini o‘chirish"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">Himoyalangan</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {tab === 'content' && (
        <AdminContentTab
          isFullAdmin={isFullAdmin}
          onChanged={() => void loadDashboard()}
          onToast={onToast}
        />
      )}

      {tab === 'competitions' && isFullAdmin && (
        <AdminCompetitionsTab
          onChanged={() => void loadDashboard()}
          onToast={onToast}
        />
      )}

      {tab === 'ai' && isFullAdmin && aiData && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-7 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold">Oxirgi 14 kunlik Gemini API so‘rovlari</h2>
                <Button size="sm" variant="outline" onClick={() => setTab('ai-insights')}>
                  <Sparkles className="h-3.5 w-3.5" />
                  AI tahlil
                </Button>
              </div>
              {aiData.dailySeries.every((d) => d.requests === 0) ? (
                <div className="h-60 flex items-center justify-center">
                  <EmptyState title="Hali AI so‘rovlar qayd etilmagan" />
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={aiData.dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                      <Tooltip contentStyle={{ borderRadius: '10px', background: '#0f172a', color: '#fff', border: 'none' }} />
                      <Bar dataKey="requests" fill="#6366f1" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <p className="text-slate-500">Tokenlar (taxm.)</p>
                  <p className="font-mono font-semibold text-base tabular-nums">{aiData.totals.tokens}</p>
                </div>
                <div>
                  <p className="text-slate-500">Xarajat (taxm.)</p>
                  <p className="font-mono font-semibold text-base tabular-nums">${aiData.totals.costUsd}</p>
                </div>
                <div>
                  <p className="text-slate-500">O‘rtacha vaqt</p>
                  <p className="font-mono font-semibold text-base tabular-nums">{aiData.totals.avgLatencyMs} ms</p>
                </div>
                <div>
                  <p className="text-slate-500">Xatolar / Limit</p>
                  <p className="font-mono font-semibold text-base tabular-nums">
                    {aiData.totals.errors} / {aiData.totals.rateLimited}
                  </p>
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
                      min={1}
                      max={1000}
                      value={aiData.settings.freeDailyAiLimit}
                      onChange={(e) =>
                        setAiData({ ...aiData, settings: { ...aiData.settings, freeDailyAiLimit: Number(e.target.value) } })
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Premium kunlik limit</label>
                    <Input
                      type="number"
                      min={10}
                      max={5000}
                      value={aiData.settings.premiumDailyAiLimit}
                      onChange={(e) =>
                        setAiData({ ...aiData, settings: { ...aiData.settings, premiumDailyAiLimit: Number(e.target.value) } })
                      }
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
                    onChange={(e) =>
                      setAiData({
                        ...aiData,
                        settings: { ...aiData.settings, marketplaceCommissionPercent: Number(e.target.value) },
                      })
                    }
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Qo‘shimcha tizim yo‘riqnomasi</label>
                  <Textarea
                    rows={3}
                    value={aiData.settings.aiSystemPromptOverride}
                    onChange={(e) =>
                      setAiData({ ...aiData, settings: { ...aiData.settings, aiSystemPromptOverride: e.target.value } })
                    }
                    placeholder="Masalan: Har bir javob oxirida 1 ta mustaqil mashq bering."
                  />
                </div>
                <Button type="submit" size="sm" className="w-full">
                  Saqlash
                </Button>
              </form>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">AI so‘rovlar va xatolar jurnali</h3>
              <Select
                value={aiLogFilter}
                onChange={(e) => setAiLogFilter(e.target.value as typeof aiLogFilter)}
                className="w-40 py-1 text-xs"
              >
                <option value="all">Barchasi</option>
                <option value="success">Muvaffaqiyatli</option>
                <option value="error">Xatolar</option>
                <option value="rate_limited">Limit (429)</option>
              </Select>
            </div>
            {aiData.logs.length === 0 ? (
              <div className="p-6">
                <EmptyState title="Tanlangan holat bo‘yicha AI loglari yo‘q" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                    <tr>
                      <th className="text-left px-4 py-2.5">Vaqt</th>
                      <th className="text-left px-4 py-2.5">Endpoint</th>
                      <th className="text-left px-4 py-2.5">Model</th>
                      <th className="text-right px-4 py-2.5">Token</th>
                      <th className="text-right px-4 py-2.5">Vaqt (ms)</th>
                      <th className="text-left px-4 py-2.5">Holat</th>
                      <th className="text-left px-4 py-2.5">Izoh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {aiData.logs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">{formatDateShort(l.createdAt)}</td>
                        <td className="px-4 py-2.5 font-mono">{l.endpoint}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-500">{l.model}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{l.inputTokensEst + l.outputTokensEst}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{l.latencyMs}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={
                              l.status === 'success'
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : l.status === 'rate_limited'
                                ? 'text-amber-600 dark:text-amber-400 font-medium'
                                : 'text-rose-600 dark:text-rose-400 font-medium'
                            }
                          >
                            {l.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 max-w-xs truncate">{l.errorMessage || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'orders' && isFullAdmin && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {cardConfig && (
              <Card className="p-6 lg:col-span-7">
                <h2 className="text-sm font-semibold mb-4">Karta orqali to‘lov sozlamalari</h2>
                <form onSubmit={saveCardConfig} className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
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
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Karta turi / Bank</label>
                    <Input
                      value={cardConfig.bankName}
                      onChange={(e) => setCardConfig({ ...cardConfig, bankName: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-slate-500 mb-1">O‘quvchiga ko‘rsatma (UZ)</label>
                    <Textarea
                      rows={2}
                      value={cardConfig.instructionsUz}
                      onChange={(e) => setCardConfig({ ...cardConfig, instructionsUz: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-between gap-4 pt-1">
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cardConfig.enabled}
                        onChange={(e) => setCardConfig({ ...cardConfig, enabled: e.target.checked })}
                      />
                      Karta orqali to‘lovni yoqish
                    </label>
                    <Button type="submit" size="sm">
                      Saqlash
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            {plans.length > 0 && (
              <Card className="p-6 lg:col-span-5">
                <h2 className="text-sm font-semibold mb-4">Obuna tariflari va kunlik AI limit</h2>
                <form onSubmit={savePlans} className="space-y-3 text-xs">
                  {plans.map((p, idx) => (
                    <div key={p.id} className="grid grid-cols-12 gap-2 items-end pb-2.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0">
                      <div className="col-span-4">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{p.nameUz}</p>
                        <p className="text-[10px] font-mono text-slate-500 uppercase">{p.code}</p>
                      </div>
                      <div className="col-span-4">
                        <label className="block text-[10px] text-slate-500 mb-0.5">Narx (UZS)</label>
                        <Input
                          type="number"
                          min={0}
                          value={p.priceMonthlyUzs}
                          onChange={(e) => {
                            const next = [...plans];
                            next[idx] = { ...p, priceMonthlyUzs: Number(e.target.value) };
                            setPlans(next);
                          }}
                          className="py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div className="col-span-4">
                        <label className="block text-[10px] text-slate-500 mb-0.5">AI/kun</label>
                        <Input
                          type="number"
                          min={1}
                          value={p.dailyAiLimit}
                          onChange={(e) => {
                            const next = [...plans];
                            next[idx] = { ...p, dailyAiLimit: Number(e.target.value) };
                            setPlans(next);
                          }}
                          className="py-1.5 text-xs font-mono"
                        />
                      </div>
                    </div>
                  ))}
                  <Button type="submit" size="sm" className="w-full">
                    Tariflarni saqlash
                  </Button>
                </form>
              </Card>
            )}
          </div>

          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Buyurtmalar ({filteredOrders.length})</h3>
              <Select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="w-44 py-1 text-xs"
              >
                <option value="all">Barchasi</option>
                <option value="pending_verification">Kutilmoqda</option>
                <option value="verified">Tasdiqlangan</option>
                <option value="cancelled">Rad etilgan</option>
                <option value="refunded">Qaytarilgan</option>
              </Select>
            </div>
            {filteredOrders.length === 0 ? (
              <div className="p-6">
                <EmptyState icon={CreditCard} title="Buyurtmalar topilmadi" />
              </div>
            ) : (
              <div className="overflow-x-auto">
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
                    {filteredOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{o.orderNumber}</td>
                        <td className="px-4 py-3">{o.userName}</td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{o.itemTitle}</p>
                          <p className="text-slate-500 mt-0.5">
                            {o.senderInfo || o.provider}
                            {o.transferRef ? ` · ${o.transferRef}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">{formatUzs(o.amountUzs)}</td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          {ORDER_STATUS_LABELS[o.status] || o.status}
                        </td>
                        <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                          {o.receiptDataUrl && (
                            <Button size="sm" variant="outline" onClick={() => setPreviewOrder(o)}>
                              Chek
                            </Button>
                          )}
                          {o.status === 'pending_verification' && (
                            <>
                              <Button size="sm" onClick={() => verifyOrder(o.id, 'verified')}>
                                Tasdiqlash
                              </Button>
                              <Button size="sm" variant="danger" onClick={() => verifyOrder(o.id, 'cancelled')}>
                                Rad etish
                              </Button>
                            </>
                          )}
                          {o.status === 'verified' && (
                            <Button size="sm" variant="outline" onClick={() => verifyOrder(o.id, 'refunded')}>
                              Qaytarish
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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
                        void verifyOrder(previewOrder.id, 'cancelled');
                        setPreviewOrder(null);
                      }}
                    >
                      Rad etish
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        void verifyOrder(previewOrder.id, 'verified');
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

      {tab === 'moderation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <Card className="p-6">
              <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-indigo-500" />
                Yangi e’lon chop etish
              </h2>
              <form onSubmit={publishAnnouncement} className="space-y-3 text-xs">
                <Input
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="E’lon sarlavhasi"
                />
                <Textarea
                  required
                  rows={3}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Xabar matni..."
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 mb-1">Kategoriya</label>
                    <Select
                      value={annCategory}
                      onChange={(e) => setAnnCategory(e.target.value as typeof annCategory)}
                    >
                      <option value="release">Yangi imkoniyat</option>
                      <option value="platform">Platforma</option>
                      <option value="olympiad">Olimpiada</option>
                      <option value="tip">Maslahat</option>
                      <option value="announcement">E’lon</option>
                    </Select>
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Kimlar uchun</label>
                    <Select
                      value={annAudience}
                      onChange={(e) => setAnnAudience(e.target.value as typeof annAudience)}
                    >
                      <option value="all">Barchaga</option>
                      <option value="students">Talabalarga</option>
                      <option value="teachers">O‘qituvchilarga</option>
                      <option value="mentors">Mentorlarga</option>
                    </Select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={annPinned}
                    onChange={(e) => setAnnPinned(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Asosiy yangilik sifatida yuqoriga qadash (Pin)
                </label>
                <Button size="sm" type="submit" className="w-full">
                  Chop etish
                </Button>
              </form>
            </Card>

            <Card className="p-6 space-y-3">
              <h3 className="text-sm font-semibold">Faol e’lonlar ({announcements.length})</h3>
              {announcements.length === 0 ? (
                <EmptyState icon={Megaphone} title="E’lonlar yo‘q" />
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto">
                  {announcements.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{a.title}</p>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{a.body}</p>
                        <p className="text-[10px] text-slate-400 mt-1 font-mono">
                          {a.audience} · {a.createdBy} · {formatDateShort(a.createdAt)}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => deleteAnnouncement(a.id)}
                        title="O‘chirish"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card className="p-6 lg:col-span-7">
            <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-500" />
              Shikoyatlar va moderatsiya navbati ({reports.length})
            </h2>
            {reports.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="Shikoyatlar yo‘q"
                description="Hozircha foydalanuvchilar tomonidan yuborilgan shikoyatlar mavjud emas."
              />
            ) : (
              <div className="space-y-3">
                {reports.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {r.targetType.toUpperCase()} · {r.targetId}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{r.reason}</p>
                      <p className="text-[10px] text-slate-500 mt-1 font-mono">
                        Yubordi: {r.reporterName} · {formatDateShort(r.createdAt)} · Holat: {r.status}
                      </p>
                    </div>
                    {r.status === 'open' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button size="sm" onClick={() => resolveReport(r.id, 'resolved')}>
                          Hal qilindi
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => resolveReport(r.id, 'dismissed')}>
                          Rad etish
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'audit' && isFullAdmin && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Amal, admin yoki tafsilot qidirish..."
              className="pl-8"
            />
          </div>
          {filteredAudit.length === 0 ? (
            <EmptyState icon={FileText} title="Audit yozuvlari topilmadi" />
          ) : (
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
                  {filteredAudit.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">{formatDateShort(l.createdAt)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {l.actorName} ({l.actorRole})
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold whitespace-nowrap">{l.action}</td>
                      <td className="px-4 py-2.5 text-slate-500">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      <Modal
        open={Boolean(deleteUserTarget)}
        title="Foydalanuvchini o‘chirish"
        onClose={() => setDeleteUserTarget(null)}
        maxWidth="max-w-sm"
      >
        {deleteUserTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-white">{deleteUserTarget.fullName}</strong> ({deleteUserTarget.email}) hisobini butunlay o‘chirmoqchimisiz?
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setDeleteUserTarget(null)}>
                Bekor qilish
              </Button>
              <Button size="sm" variant="danger" onClick={confirmDeleteUser}>
                O‘chirish
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}


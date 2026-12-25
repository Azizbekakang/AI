import React, { useEffect, useState } from 'react';
import { Award, Check, Copy, CreditCard, Download, FileText, Paperclip, X } from 'lucide-react';
import { apiFetch } from '../api/client';
import { ensureUserRecordInFirestore } from '../lib/firestoreSync';
import { getT } from '../lib/i18n';
import { formatDateShort, formatUzs, pickLocalized } from '../lib/utils';
import type { AuthUser, CourseItem, Language, SubscriptionPlan, UserProfile } from '../types';
import { Button, Card, Input, Modal, PageHeader, Select, Textarea } from '../components/ui/Primitives';
import { downloadPdfFromApi, PdfViewerModal } from '../components/ui/PdfViewerModal';

interface PaymentCardInfo {
  enabled: boolean;
  cardNumber: string;
  cardExpiry: string;
  cardHolder: string;
  bankName: string;
  instructionsUz: string;
  instructionsEn: string;
  instructionsRu: string;
}

function formatCardNumber(raw: string): string {
  return raw.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim();
}

export function MarketplacePage({
  user,
  profile,
  lang,
  onRequireAuth,
  onToast,
}: {
  user: AuthUser | null;
  profile?: UserProfile | null;
  lang: Language;
  onRequireAuth: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [paidCourses, setPaidCourses] = useState<CourseItem[]>([]);
  const [paymentCard, setPaymentCard] = useState<PaymentCardInfo | null>(null);
  const [activePlanCode, setActivePlanCode] = useState<'free' | 'plus' | 'pro'>('free');
  const [orders, setOrders] = useState<
    Array<{
      id: string;
      orderNumber: string;
      itemType: string;
      itemId: string;
      itemTitle: string;
      amountUzs: number;
      provider: string;
      senderInfo?: string;
      receiptName?: string;
      status: string;
      createdAt: string;
    }>
  >([]);
  const [checkoutItem, setCheckoutItem] = useState<{
    itemType: 'course' | 'subscription';
    itemId: string;
    title: string;
    amountUzs: number;
  } | null>(null);
  const [senderInfo, setSenderInfo] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [receipt, setReceipt] = useState<{ name: string; mimeType: string; dataUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  const isAdmin = Boolean(user && (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'));

  async function load() {
    setLoading(true);
    try {
      const res = await apiFetch<{
        plans: SubscriptionPlan[];
        paidCourses: CourseItem[];
        paymentCard: PaymentCardInfo | null;
        activePlanCode?: 'free' | 'plus' | 'pro';
        orders: typeof orders;
      }>('/api/marketplace');
      setPlans(res.plans || []);
      setPaidCourses(res.paidCourses || []);
      setPaymentCard(res.paymentCard || null);
      if (res.activePlanCode) setActivePlanCode(res.activePlanCode);
      setOrders(res.orders || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Obuna ma’lumotlari yuklanmadi', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [user?.id]);

  function openCheckout(item: NonNullable<typeof checkoutItem>) {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!paymentCard) {
      load();
    }
    setCheckoutItem(item);
  }

  async function copyCard() {
    if (!paymentCard?.cardNumber) return;
    try {
      await navigator.clipboard.writeText(paymentCard.cardNumber.replace(/\s+/g, ''));
      setCopied(true);
      onToast(
        lang === 'en' ? 'Card number copied' : lang === 'ru' ? 'Номер карты скопирован' : 'Karta raqami nusxalandi',
        'success'
      );
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast(paymentCard.cardNumber, 'info');
    }
  }

  function handleReceiptPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onToast('Chek fayli 4 MB dan oshmasligi kerak', 'error');
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      onToast('Faqat PNG, JPG, WEBP yoki PDF chek yuklash mumkin', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setReceipt({
        name: file.name,
        mimeType: file.type,
        dataUrl: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutItem) return;
    if (!senderInfo.trim()) {
      onToast('Iltimos, yuboruvchi ismi yoki karta oxirgi 4 raqamini kiriting', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ order: { orderNumber: string } }>('/api/marketplace/orders', {
        method: 'POST',
        body: JSON.stringify({
          itemType: checkoutItem.itemType,
          itemId: checkoutItem.itemId,
          provider: 'card_transfer',
          senderInfo: senderInfo.trim(),
          transferRef: transferRef.trim() || undefined,
          receiptName: receipt?.name,
          receiptMime: receipt?.mimeType,
          receiptDataUrl: receipt?.dataUrl,
        }),
      });
      setCheckoutItem(null);
      setSenderInfo('');
      setTransferRef('');
      setReceipt(null);
      onToast(
        `Buyurtma ${res.order.orderNumber} yuborildi. Administrator to‘lovni tekshirgach faollashtiriladi.`,
        'success'
      );
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Buyurtma xatosi', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const cardInstructions =
    lang === 'en'
      ? paymentCard?.instructionsEn
      : lang === 'ru'
      ? paymentCard?.instructionsRu
      : paymentCard?.instructionsUz;

  const effectivePlanCode: 'free' | 'plus' | 'pro' = isAdmin
    ? 'pro'
    : activePlanCode !== 'free'
    ? activePlanCode
    : profile?.isPremium
    ? profile.premiumPlanCode || 'plus'
    : 'free';

  return (
    <div className="space-y-8">
      <PageHeader
        title={t.nav.marketplace}
        subtitle="EduCore Premium obunalari va pullik kurslar · Karta orqali to‘lov (administrator tasdig‘i bilan)"
      />

      {isAdmin && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/40 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
          <div>
            <p className="font-semibold text-indigo-800 dark:text-indigo-300">
              Admin / Super Admin hisobi — eng oliy EduCore Pro tarifi avtomatik faol
            </p>
            <p className="mt-0.5 text-slate-600 dark:text-slate-300">
              Barcha pullik kurslar, kutubxona kitoblari, video darslar va kengaytirilgan AI Ustoz limitlari sizga bepul va muddatsiz ochiq.
            </p>
          </div>
          <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
            PRO · {user?.role}
          </span>
        </div>
      )}

      {/* Always-visible official card details for manual P2P transfer */}
      {paymentCard && (
        <Card className="p-5 sm:p-6 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border-slate-800 text-white">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex items-center gap-2 text-xs text-indigo-200 font-semibold">
                <CreditCard className="h-4 w-4" />
                <span>To‘lov uchun rasmiy {paymentCard.bankName} karta</span>
                {paymentCard.cardExpiry && (
                  <span className="font-mono tabular-nums opacity-90">· {paymentCard.cardExpiry}</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-2xl sm:text-3xl font-mono font-semibold tracking-wider tabular-nums">
                  {formatCardNumber(paymentCard.cardNumber)}
                </p>
                <button
                  type="button"
                  onClick={copyCard}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-medium transition-colors"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Nusxalandi' : 'Nusxalash'}
                </button>
              </div>
              <p className="text-sm font-medium text-slate-100">
                {paymentCard.cardHolder}
              </p>
            </div>
            <div className="lg:col-span-5 text-xs text-slate-300 leading-relaxed lg:border-l lg:border-white/15 lg:pl-5">
              {cardInstructions || "Belgilangan summani yuqoridagi kartaga o'tkazing va pastdagi tariflardan birini tanlab chekni yuboring."}
            </div>
          </div>
        </Card>
      )}

      {loading && plans.length === 0 ? (
        <div className="text-sm text-slate-500 py-8">{t.common.loading}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((plan) => {
            const feats = lang === 'en' ? plan.featuresEn : lang === 'ru' ? plan.featuresRu : plan.featuresUz;
            const isCurrent = Boolean(user && effectivePlanCode === plan.code);
            const hasPending = orders.some(
              (o) =>
                o.itemType === 'subscription' &&
                o.itemId === plan.id &&
                o.status === 'pending_verification'
            );
            return (
              <Card
                key={plan.id}
                className={`p-6 flex flex-col justify-between ${
                  isCurrent
                    ? 'border-emerald-500 dark:border-emerald-500'
                    : plan.code === 'plus'
                    ? 'border-indigo-500'
                    : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {pickLocalized(lang, plan, 'name')}
                    </h3>
                    {isCurrent && (
                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Faol
                      </span>
                    )}
                    {!isCurrent && hasPending && (
                      <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        Tekshirilmoqda
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatUzs(plan.priceMonthlyUzs, lang)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">{plan.dailyAiLimit} AI / kun</p>
                  <ul className="mt-5 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                    {feats.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Button
                  size="sm"
                  className="mt-6 w-full"
                  variant={isCurrent || plan.priceMonthlyUzs === 0 || isAdmin ? 'outline' : 'primary'}
                  disabled={plan.priceMonthlyUzs === 0 || isCurrent || hasPending || isAdmin}
                  onClick={() =>
                    openCheckout({
                      itemType: 'subscription',
                      itemId: plan.id,
                      title: pickLocalized(lang, plan, 'name'),
                      amountUzs: plan.priceMonthlyUzs,
                    })
                  }
                >
                  {isCurrent
                    ? isAdmin
                      ? 'Faol (Admin — eng oliy)'
                      : 'Faol tarifingiz'
                    : isAdmin
                    ? 'Admin hisobida ochiq'
                    : hasPending
                    ? 'Tekshirilmoqda...'
                    : plan.priceMonthlyUzs === 0
                    ? 'Bepul tarif'
                    : 'Karta orqali to‘lash'}
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      <div>
        <h2 className="text-base font-semibold mb-4">Premium kurslar bozori</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {paidCourses.map((c) => {
            const unlocked = Boolean(isAdmin || effectivePlanCode === 'pro' || effectivePlanCode === 'plus');
            const pending = orders.some(
              (o) => o.itemType === 'course' && o.itemId === c.id && o.status === 'pending_verification'
            );
            return (
              <Card key={c.id} className="p-5 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500">{c.instructorName} · {c.gradeRange}</p>
                  <h3 className="mt-1 text-sm font-semibold">{pickLocalized(lang, c, 'title')}</h3>
                  <p className="mt-2 font-mono text-lg font-bold tabular-nums">{formatUzs(c.priceUzs, lang)}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-4 w-full"
                  disabled={unlocked || pending}
                  onClick={() =>
                    openCheckout({
                      itemType: 'course',
                      itemId: c.id,
                      title: pickLocalized(lang, c, 'title'),
                      amountUzs: c.priceUzs,
                    })
                  }
                >
                  {unlocked
                    ? isAdmin
                      ? 'Admin uchun ochiq'
                      : 'Obunangizda ochiq'
                    : pending
                    ? 'Tekshirilmoqda...'
                    : 'Karta orqali sotib olish'}
                </Button>
              </Card>
            );
          })}
        </div>
      </div>

      {orders.length > 0 && (
        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
            Buyurtmalar tarixi
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-5 py-2.5">Raqam</th>
                  <th className="text-left px-5 py-2.5">Mahsulot</th>
                  <th className="text-left px-5 py-2.5">Yuboruvchi</th>
                  <th className="text-right px-5 py-2.5">Summa</th>
                  <th className="text-left px-5 py-2.5">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-5 py-2.5 font-mono text-xs">{o.orderNumber}</td>
                    <td className="px-5 py-2.5">{o.itemTitle}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-500">
                      {o.senderInfo || o.provider.toUpperCase()}
                      {o.receiptName ? ` · ${o.receiptName}` : ''}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums">{formatUzs(o.amountUzs, lang)}</td>
                    <td className="px-5 py-2.5 text-xs font-medium">
                      {o.status === 'pending_verification' ? (
                        <span className="text-amber-600 dark:text-amber-400">Tekshirilmoqda</span>
                      ) : o.status === 'verified' ? (
                        <span className="text-emerald-600 dark:text-emerald-400">Tasdiqlangan</span>
                      ) : o.status === 'cancelled' ? (
                        <span className="text-rose-600 dark:text-rose-400">Rad etilgan</span>
                      ) : (
                        <span className="text-slate-500">Qaytarilgan</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(checkoutItem)}
        title="Karta orqali to‘lov"
        onClose={() => setCheckoutItem(null)}
        maxWidth="max-w-lg"
      >
        {checkoutItem && (
          <form onSubmit={handleOrder} className="space-y-4">
            <div className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-3">
              <div>
                <p className="text-xs text-slate-500">To‘lanadigan mahsulot</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{checkoutItem.title}</p>
              </div>
              <p className="font-mono text-lg font-bold tabular-nums text-indigo-600 dark:text-indigo-400 shrink-0">
                {formatUzs(checkoutItem.amountUzs, lang)}
              </p>
            </div>

            {paymentCard ? (
              <div className="rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-5 text-white space-y-4">
                <div className="flex items-center justify-between text-xs text-indigo-200">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CreditCard className="h-4 w-4" />
                    {paymentCard.bankName}
                  </span>
                  <span className="font-mono tabular-nums">{paymentCard.cardExpiry}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xl sm:text-2xl font-mono font-semibold tracking-wider tabular-nums">
                    {formatCardNumber(paymentCard.cardNumber)}
                  </p>
                  <button
                    type="button"
                    onClick={copyCard}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-medium transition-colors shrink-0"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Nusxalandi' : 'Nusxalash'}
                  </button>
                </div>
                <p className="text-sm font-medium tracking-wide text-slate-100">
                  {paymentCard.cardHolder}
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-200">
                Hozirda karta orqali to‘lov vaqtincha o‘chirilgan.
              </div>
            )}

            {cardInstructions && (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {cardInstructions}
              </p>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Yuboruvchi ismi yoki karta oxirgi 4 raqami *
              </label>
              <Input
                required
                value={senderInfo}
                onChange={(e) => setSenderInfo(e.target.value)}
                placeholder="Masalan: Azizbek A. / **** 1234"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Tranzaksiya izohi yoki vaqti (ixtiyoriy)
              </label>
              <Input
                value={transferRef}
                onChange={(e) => setTransferRef(e.target.value)}
                placeholder="Masalan: 14:25 da Click orqali o‘tkazdim"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                To‘lov cheki skrinshoti (PNG, JPG, PDF — ixtiyoriy)
              </label>
              {receipt ? (
                <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs">
                  <span className="truncate flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5 text-indigo-500" />
                    {receipt.name}
                  </span>
                  <button type="button" onClick={() => setReceipt(null)} className="text-slate-400 hover:text-rose-500">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-4 py-3 text-xs text-slate-500 cursor-pointer hover:border-indigo-500 transition-colors">
                  <Paperclip className="h-4 w-4" />
                  Chek faylini yuklash (max 4 MB)
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    className="hidden"
                    onChange={handleReceiptPick}
                  />
                </label>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={submitting || !paymentCard}>
              {submitting ? 'Yuborilmoqda...' : 'To‘lovni yubordim — tekshirishga jo‘natish'}
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function ProfilePage({
  user,
  profile,
  lang,
  onUpdated,
  onToast,
}: {
  user: AuthUser;
  profile: UserProfile;
  lang: Language;
  onUpdated: (user: AuthUser, profile: UserProfile) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const t = getT(lang);
  const [fullName, setFullName] = useState(user.fullName);
  const [grade, setGrade] = useState(profile.grade);
  const [school, setSchool] = useState(profile.school);
  const [bio, setBio] = useState(profile.bio);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(profile.dailyGoalMinutes);
  const [showInLeaderboard, setShowInLeaderboard] = useState(profile.showInLeaderboard);
  const [language, setLanguage] = useState<Language>(profile.language);
  const [saving, setSaving] = useState(false);
  const [certs, setCerts] = useState<Array<{ id: string; code: string; title: string; issuedAt: string }>>([]);
  const [certPdf, setCertPdf] = useState<{ title: string; path: string } | null>(null);

  useEffect(() => {
    apiFetch<{ certificates: typeof certs }>('/api/gamification')
      .then((res) => setCerts(res.certificates || []))
      .catch(() => {});
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ user: AuthUser; profile: UserProfile }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          grade,
          school,
          bio,
          dailyGoalMinutes: Number(dailyGoalMinutes) || 45,
          showInLeaderboard,
          language,
        }),
      });
      onUpdated(res.user, res.profile);
      void ensureUserRecordInFirestore(res.user, res.profile).catch(() => {});
      onToast('Profil muvaffaqiyatli yangilandi', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={t.nav.profile}
        subtitle={`${user.uniqueCode} · @${user.username} · ${user.role}`}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-8 p-6">
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">F.I.Sh.</label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Sinf / daraja</label>
                <Input value={grade} onChange={(e) => setGrade(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Maktab / Universitet</label>
                <Input value={school} onChange={(e) => setSchool(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Til</label>
                <Select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
                  <option value="uz">O‘zbek (Lotin)</option>
                  <option value="en">English</option>
                  <option value="ru">Русский</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Bio</label>
              <Textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="O‘quv maqsadlaringiz haqida..." />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Kunlik maqsad (daqiqa)</label>
                <Input type="number" min={10} max={480} value={dailyGoalMinutes} onChange={(e) => setDailyGoalMinutes(Number(e.target.value))} />
              </div>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 mt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInLeaderboard}
                  onChange={(e) => setShowInLeaderboard(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Reyting jadvalida ko‘rinish
              </label>
            </div>
            <Button type="submit" disabled={saving}>{saving ? '...' : t.common.save}</Button>
          </form>
        </Card>

        <div className="lg:col-span-4 space-y-5">
          <Card className="p-5 space-y-3 text-sm">
            <p className="text-xs text-slate-500">Statistika</p>
            <div className="flex justify-between">
              <span className="text-slate-500">ID</span>
              <span className="font-mono">{user.uniqueCode}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">XP</span>
              <span className="font-mono tabular-nums font-semibold">{profile.xp}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{t.common.level}</span>
              <span className="font-mono tabular-nums">{profile.level}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{t.common.streak}</span>
              <span className="font-mono tabular-nums">{profile.streakDays} {t.common.days}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Obuna</span>
              <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                {user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'
                  ? 'PRO (Admin)'
                  : profile.isPremium
                  ? (profile.premiumPlanCode || 'plus').toUpperCase()
                  : 'Bepul'}
              </span>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-3">
              <Award className="h-4 w-4 text-indigo-500" />
              Sertifikatlar ({certs.length})
            </h3>
            {certs.length === 0 ? (
              <p className="text-xs text-slate-500">Kursni 100% tugatganda sertifikat bu yerda chiqadi.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {certs.map((c) => (
                  <div key={c.id} className="border-b border-slate-100 dark:border-slate-800 pb-2.5 last:border-0 space-y-1.5">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{c.title}</p>
                      <p className="text-slate-500 font-mono">{c.code} · {formatDateShort(c.issuedAt)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCertPdf({ title: `Sertifikat — ${c.title}`, path: `/api/certificates/${c.id}/pdf` })}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <FileText className="h-3 w-3" /> Ko‘rish
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await downloadPdfFromApi(
                            `/api/certificates/${c.id}/pdf`,
                            `EduCore_Sertifikat_${c.code}.pdf`,
                            (msg) => onToast(msg, 'error')
                          );
                          if (ok) onToast('Sertifikat PDF yuklab olindi', 'success');
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                      >
                        <Download className="h-3 w-3" /> PDF yuklash
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <PdfViewerModal
        open={Boolean(certPdf)}
        title={certPdf?.title || ''}
        pdfPath={certPdf?.path || null}
        onClose={() => setCertPdf(null)}
        onToast={onToast}
      />
    </div>
  );
}

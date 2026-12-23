import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Moon, Sun } from 'lucide-react';
import { apiFetch } from '../api/client';
import { getT } from '../lib/i18n';
import { formatUzs, pickLocalized } from '../lib/utils';
import type { CourseItem, Language, SubscriptionPlan } from '../types';
import { Button, Card, SmartImage } from '../components/ui/Primitives';

interface LandingProps {
  lang: Language;
  dark: boolean;
  onToggleDark: () => void;
  onChangeLang: (lang: Language) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onBrowseCourses: () => void;
}

export function LandingPage({
  lang,
  dark,
  onToggleDark,
  onChangeLang,
  onOpenAuth,
  onBrowseCourses,
}: LandingProps) {
  const t = getT(lang);
  const [counts, setCounts] = useState({ courses: 6, lessons: 36, quizzes: 3, books: 8 });
  const [featured, setFeatured] = useState<CourseItem[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);

  useEffect(() => {
    apiFetch<{
      counts: { courses: number; lessons: number; quizzes: number; books: number };
      featuredCourses: CourseItem[];
      subscriptionPlans: SubscriptionPlan[];
    }>('/api/overview')
      .then((res) => {
        if (res.counts) setCounts(res.counts);
        if (res.featuredCourses) setFeatured(res.featuredCourses);
        if (res.subscriptionPlans) setPlans(res.subscriptionPlans);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a href="#top" className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            EduCore-AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#courses" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
              {t.landing.navCourses}
            </a>
            <a href="#tutor" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
              {t.landing.navTutor}
            </a>
            <a href="#plans" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
              {t.landing.navPricing}
            </a>
            <button
              type="button"
              onClick={onBrowseCourses}
              className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0"
            >
              {t.landing.navLibrary}
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <Button size="sm" onClick={() => onOpenAuth('login')}>
              {t.landing.signIn}
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Split */}
      <section id="top" className="mx-auto max-w-7xl px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-4">
                <span>O‘zbekcha</span>
                <span aria-hidden="true">·</span>
                <span>English</span>
                <span aria-hidden="true">·</span>
                <span>Русский</span>
              </div>
              <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] font-extrabold leading-[1.08] tracking-tight text-slate-950 dark:text-white text-balance">
                {t.landing.heroTitle}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                {t.landing.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={() => onOpenAuth('register')}>
                  {t.landing.ctaPrimary}
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button size="lg" variant="outline" onClick={onBrowseCourses}>
                  {t.landing.ctaSecondary}
                </Button>
              </div>
            </div>

            <div className="mt-10 flex items-center gap-4 pt-6 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/60 dark:bg-slate-900">
                {(['uz', 'en', 'ru'] as Language[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onChangeLang(code)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      lang === code
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {code.toUpperCase()}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onToggleDark}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors whitespace-nowrap"
              >
                {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                {dark ? 'Light' : 'Dark'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 h-full min-h-[320px] relative">
              <SmartImage
                src="/src/assets/images/hero_educore_academy_1798003066996.jpg"
                alt="EduCore-AI learning atrium"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-6 text-white">
                <p className="text-xs text-indigo-200">
                  EduCore AI Ustoz · Gemini · Socratic Coaching
                </p>
                <p className="mt-1 text-base font-semibold">
                  Matematika, Fizika, Dasturlash, Sun’iy Intellekt va IELTS
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column Catalog Strip */}
        <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          {[
            { label: t.landing.statCourses, value: counts.courses },
            { label: t.landing.statLessons, value: counts.lessons },
            { label: t.landing.statQuizzes, value: counts.quizzes },
            { label: t.landing.statBooks, value: counts.books },
          ].map((stat) => (
            <div key={stat.label} className="p-5 sm:p-6 bg-white dark:bg-slate-900">
              <p className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums font-mono">
                {stat.value}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured Courses */}
      <section id="courses" className="mx-auto max-w-7xl px-6 py-16 border-t border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              {t.landing.sectionFeatured}
            </h2>
          </div>
          <Button variant="outline" size="sm" onClick={onBrowseCourses}>
            {t.common.viewAll}
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {featured.map((course) => (
            <Card
              key={course.id}
              onClick={onBrowseCourses}
              className="overflow-hidden cursor-pointer group hover:border-indigo-400/70 dark:hover:border-indigo-500/60 transition-colors flex flex-col"
            >
              <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800">
                <SmartImage
                  src={course.thumbnailUrl}
                  alt={pickLocalized(lang, course, 'title')}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>
              <div className="p-4 flex flex-col flex-1 justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {course.gradeRange} · {formatUzs(course.priceUzs, lang)}
                  </p>
                  <h3 className="mt-1.5 text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                    {pickLocalized(lang, course, 'title')}
                  </h3>
                </div>
                <p className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {course.instructorName} · {course.ratingAvg} ({course.ratingCount})
                </p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* AI Tutor Showcase */}
      <section id="tutor" className="mx-auto max-w-7xl px-6 py-16 border-t border-slate-200/80 dark:border-slate-800/80">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              {t.landing.sectionTutor}
            </h2>
            <ul className="mt-6 space-y-3.5 text-sm text-slate-600 dark:text-slate-300">
              {t.landing.tutorPoints.map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <Button onClick={() => onOpenAuth('register')}>
                EduCore AI Ustoz
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="lg:col-span-7">
            <Card className="overflow-hidden">
              <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-slate-100">EduCore AI Ustoz</span>
                <span>Matematika · Sokratik rejim · 9-sinf</span>
              </div>
              <div className="p-6 space-y-4 text-sm">
                <div className="ml-auto max-w-[82%] rounded-xl bg-indigo-600 text-white px-4 py-3">
                  x &gt; 0 bo‘lganda, x + 9/x ifodaning eng kichik qiymatini qanday topamiz?
                </div>
                <div className="mr-auto max-w-[90%] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-3 space-y-2 text-slate-800 dark:text-slate-200">
                  <p>
                    Ajoyib savol! Darhol javob berish o‘rniga, keling birga fikrlaymiz.
                  </p>
                  <p>
                    Musbat sonlar uchun <strong>AM-GM (Koshi)</strong> tengsizligi qanday yozilishini eslaysizmi? Agar <code className="font-mono text-indigo-600 dark:text-indigo-400">a = x</code> va <code className="font-mono text-indigo-600 dark:text-indigo-400">b = 9/x</code> desak, ularning ko‘paytmasi nimaga teng bo‘ladi?
                  </p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Plans */}
      <section id="plans" className="mx-auto max-w-7xl px-6 py-16 border-t border-slate-200/80 dark:border-slate-800/80">
        <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-950 dark:text-white mb-8">
          {t.landing.sectionPlans}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((plan) => {
            const feats = lang === 'en' ? plan.featuresEn : lang === 'ru' ? plan.featuresRu : plan.featuresUz;
            return (
              <Card
                key={plan.id}
                className={`p-6 flex flex-col justify-between ${
                  plan.code === 'plus' ? 'border-indigo-500 dark:border-indigo-400' : ''
                }`}
              >
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {pickLocalized(lang, plan, 'name')}
                  </h3>
                  <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums font-mono text-slate-950 dark:text-white">
                    {formatUzs(plan.priceMonthlyUzs, lang)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {plan.dailyAiLimit} AI / {t.common.days}
                  </p>
                  <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                    {feats.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Button
                  className="mt-8 w-full"
                  variant={plan.code === 'plus' ? 'primary' : 'outline'}
                  onClick={() => onOpenAuth('register')}
                >
                  {t.landing.ctaPrimary}
                </Button>
              </Card>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-8 px-6">
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>© 2026 EduCore-AI</span>
          <span>O‘zbekiston uchun zamonaviy AI ta’lim platformasi · HUMO karta orqali to‘lov</span>
        </div>
      </footer>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookMarked,
  BookOpen,
  Bot,
  Code2,
  GraduationCap,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  MessageSquare,
  Newspaper,
  Search,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Trophy,
  User,
  UserCheck,
  Video,
  X,
  ClipboardCheck,
  BarChart3,
} from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { apiFetch, registerAuthHandlers, setAccessToken, tryRefreshSession } from './api/client';
import { auth } from './lib/firebase';
import { getT, type NavKey } from './lib/i18n';
import type { AuthUser, Language, UserProfile } from './types';
import { AuthModal } from './components/AuthModal';
import { Button, Input, Modal, ToastStack } from './components/ui/Primitives';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { AITutorPage } from './pages/AITutorPage';
import { CoursesPage } from './pages/CoursesPage';
import { QuizzesPage } from './pages/QuizzesPage';
import { LibraryPage, VideosPage } from './pages/LibraryVideosPage';
import { CompetitionsPage, LeaderboardPage, MentorsPage } from './pages/CommunityPages';
import { MarketplacePage, ProfilePage } from './pages/MarketplaceProfilePage';
import { AdminPanelPage } from './pages/AdminPanelPage';
import { NewsPage } from './pages/NewsPage';
import { CodeAIPage } from './pages/CodeAIPage';
import { TeacherPanel, MentorPanel, ModeratorPanel } from './pages/RolePanelsPage';

export default function App() {
  const [lang, setLang] = useState<Language>('uz');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeView, setActiveView] = useState<NavKey>('dashboard');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [aiSeedPrompt, setAiSeedPrompt] = useState<string | null>(null);
  const [aiSeedSubject, setAiSeedSubject] = useState<string | null>(null);
  const [guestBrowse, setGuestBrowse] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Notifications
  const [showNotifs, setShowNotifs] = useState(false);
  const [notifs, setNotifs] = useState<Array<{ id: string; title: string; body: string; isRead: boolean }>>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Global Search
  const [showSearch, setShowSearch] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<{
    courses: Array<{ id: string; titleUz: string; instructorName: string }>;
    books: Array<{ id: string; titleUz: string; author: string }>;
    mentors: Array<{ id: string; fullName: string; title: string }>;
    competitions: Array<{ id: string; titleUz: string }>;
  } | null>(null);

  const [toasts, setToasts] = useState<Array<{ id: string; message: string; tone: 'info' | 'success' | 'error' }>>([]);

  const t = getT(lang);

  function addToast(message: string, tone: 'info' | 'success' | 'error' = 'info') {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }

  useEffect(() => {
    document.documentElement.classList.add('dark');
    document.body.classList.add('dark');
    document.documentElement.style.colorScheme = 'dark';
    try {
      window.localStorage.setItem('educore_theme', 'dark');
    } catch {
      // ignore
    }
  }, []);

  async function exchangeFirebaseSession() {
    const fbUser = auth.currentUser;
    if (!fbUser) return null;
    try {
      const idToken = await fbUser.getIdToken();
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'EduCore',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.accessToken && data?.user) {
        setAccessToken(data.accessToken);
        setUser(data.user as AuthUser);
        const p = data.profile as UserProfile;
        setProfile(p);
        if (p?.language) setLang(p.language);
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }

  useEffect(() => {
    registerAuthHandlers({
      onRecoverToken: async () => exchangeFirebaseSession(),
      onSessionExpired: () => {
        setUser((prev) => {
          if (prev) {
            setProfile(null);
            setAuthMode('login');
            setAuthModalOpen(true);
            addToast('Sessiya muddati tugadi. Iltimos, qaytadan tizimga kiring.', 'error');
          }
          return null;
        });
      },
    });
    return () => registerAuthHandlers({});
  }, []);

  useEffect(() => {
    let active = true;
    let bootSettled = false;

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active || !bootSettled || !fbUser) return;
      const res = await exchangeFirebaseSession();
      if (res?.user && active) {
        setBooting(false);
      }
    });

    tryRefreshSession()
      .then((res) => {
        if (!active) return;
        if (res?.user) {
          setUser(res.user as AuthUser);
          const p = res.profile as UserProfile;
          setProfile(p);
          if (p?.language) setLang(p.language);
        }
      })
      .finally(() => {
        bootSettled = true;
        if (active) setBooting(false);
      });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Silent session keep-alive so accounts stay signed in across long study sessions
  useEffect(() => {
    if (!user?.id) return;
    const silentRefresh = () => {
      tryRefreshSession()
        .then((res) => {
          if (res?.user) {
            setUser(res.user as AuthUser);
            if (res.profile) setProfile(res.profile as UserProfile);
          }
        })
        .catch(() => {});
    };
    const interval = window.setInterval(silentRefresh, 15 * 60 * 1000);
    const onVis = () => {
      if (!document.hidden) silentRefresh();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ notifications: typeof notifs; unreadCount: number }>('/api/notifications')
      .then((res) => {
        setNotifs(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      })
      .catch(() => {});
  }, [user?.id, activeView]);

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setAccessToken(null);
    setUser(null);
    setProfile(null);
    setGuestBrowse(false);
    setActiveView('dashboard');
    addToast('Tizimdan chiqdingiz', 'info');
  }

  async function handleGlobalSearch(q: string) {
    setSearchQ(q);
    if (!q.trim()) {
      setSearchResults(null);
      return;
    }
    try {
      const res = await apiFetch<typeof searchResults>(`/api/search?q=${encodeURIComponent(q)}`);
      setSearchResults(res);
    } catch {
      // ignore
    }
  }

  function defaultViewForRole(role: AuthUser['role']): NavKey {
    if (role === 'ADMIN' || role === 'SUPER_ADMIN') return 'admin';
    if (role === 'MODERATOR') return 'moderator-panel';
    if (role === 'MENTOR') return 'mentor-panel';
    if (role === 'TEACHER' || role === 'COURSE_CREATOR') return 'teacher-panel';
    return 'dashboard';
  }

  function navigate(view: NavKey, courseId?: string) {
    setActiveView(view);
    setSelectedCourseId(courseId || null);
    setSidebarOpen(false);
    if (!user && ['dashboard', 'ai-tutor', 'code-ai', 'profile', 'admin', 'teacher-panel', 'mentor-panel', 'moderator-panel'].includes(view)) {
      setAuthMode('login');
      setAuthModalOpen(true);
    }
  }

  const isTeacher = user && ['TEACHER', 'COURSE_CREATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role);
  const isMentor = user && ['MENTOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role);
  const isModerator = user && ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role);
  const isAdmin = user && ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role);

  const navGroups: Array<{ label: string; items: Array<{ key: NavKey; icon: React.ComponentType<{ className?: string }> }> }> = [
    {
      label: t.groups.learning,
      items: [
        ...(user ? [{ key: 'dashboard' as NavKey, icon: LayoutDashboard }] : []),
        { key: 'ai-tutor', icon: Bot },
        { key: 'code-ai', icon: Code2 },
        { key: 'courses', icon: BookOpen },
        { key: 'quizzes', icon: ClipboardCheck },
        { key: 'library', icon: Library },
        { key: 'videos', icon: Video },
      ],
    },
    {
      label: t.groups.community,
      items: [
        { key: 'news', icon: Newspaper },
        { key: 'mentors', icon: MessageSquare },
        { key: 'competitions', icon: Trophy },
        { key: 'leaderboard', icon: BarChart3 },
      ],
    },
    {
      label: t.groups.account,
      items: [
        { key: 'marketplace', icon: ShoppingBag },
        ...(user ? [{ key: 'profile' as NavKey, icon: User }] : []),
        ...(isTeacher ? [{ key: 'teacher-panel' as NavKey, icon: BookMarked }] : []),
        ...(isMentor ? [{ key: 'mentor-panel' as NavKey, icon: UserCheck }] : []),
        ...(isModerator ? [{ key: 'moderator-panel' as NavKey, icon: ShieldCheck }] : []),
        ...(isAdmin ? [{ key: 'admin' as NavKey, icon: Shield }] : []),
      ],
    },
  ];

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        EduCore-AI...
      </div>
    );
  }

  // Unauthenticated Landing Page
  if (!user && !guestBrowse) {
    return (
      <>
        <LandingPage
          lang={lang}
          onChangeLang={setLang}
          onOpenAuth={(mode) => {
            setAuthMode(mode);
            setAuthModalOpen(true);
          }}
          onBrowseCourses={() => {
            setGuestBrowse(true);
            setActiveView('courses');
          }}
        />
        <AuthModal
          open={authModalOpen}
          initialMode={authMode}
          lang={lang}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(u, p) => {
            setUser(u);
            setProfile(p);
            setLang(p.language || lang);
            setActiveView(defaultViewForRole(u.role));
            if (u.roleApprovalStatus === 'pending' && u.requestedRole) {
              addToast(`${u.requestedRole} so‘rovingiz yuborildi. Admin tasdiqlaganidan so‘ng ochiladi.`, 'info');
            } else {
              addToast(`Xush kelibsiz, ${u.fullName}!`, 'success');
            }
          }}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => (user ? setActiveView('dashboard') : setGuestBrowse(false))}
            className="flex items-center gap-2 text-base font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
          >
            <GraduationCap className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            EduCore-AI
          </button>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-slate-500">
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1.5">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map(({ key, icon: Icon }) => {
                  const active = activeView === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => navigate(key)}
                      className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{t.nav[key]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
          {user ? (
            <div className="space-y-2">
              <div className="px-2">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.fullName}</p>
                <p className="text-[11px] text-slate-500 truncate">{user.role} · {profile?.xp || 0} XP</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-600 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                {t.common.signOut}
              </button>
            </div>
          ) : (
            <Button className="w-full" size="sm" onClick={() => setAuthModalOpen(true)}>
              {t.landing.signIn}
            </Button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowSearch(true)}
              className="sm:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Search"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowSearch(true)}
              className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-400 hover:border-indigo-400 transition-colors w-64"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.common.searchPlaceholder}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(['uz', 'en', 'ru'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    lang === code ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>

            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifs((v) => !v)}
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors relative"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-indigo-600" />
                  )}
                </button>
                {showNotifs && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-3 z-50">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-semibold">{t.common.notifications}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch('/api/notifications/read-all', { method: 'POST' });
                          setUnreadCount(0);
                          setNotifs((p) => p.map((n) => ({ ...n, isRead: true })));
                        }}
                        className="text-[11px] text-indigo-600 hover:underline"
                      >
                        {t.common.markAllRead}
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-2">
                      {notifs.length === 0 ? (
                        <p className="text-xs text-slate-400 py-4 text-center">{t.common.noNotifications}</p>
                      ) : (
                        notifs.map((n) => (
                          <div key={n.id} className={`rounded-lg p-2.5 text-xs ${n.isRead ? 'opacity-70' : 'bg-indigo-50/50 dark:bg-indigo-950/30'}`}>
                            <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                            <p className="text-slate-500 mt-0.5">{n.body}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-7 max-w-[1440px] w-full mx-auto">
          {activeView === 'dashboard' && user && (
            <DashboardPage user={user} lang={lang} onNavigate={navigate} onToast={addToast} />
          )}
          {activeView === 'ai-tutor' && user && (
            <AITutorPage
              lang={lang}
              initialPrompt={aiSeedPrompt}
              initialSubject={aiSeedSubject}
              onConsumeInitialPrompt={() => {
                setAiSeedPrompt(null);
                setAiSeedSubject(null);
              }}
              onOpenCodeAi={() => navigate('code-ai')}
              onToast={addToast}
            />
          )}
          {activeView === 'code-ai' && user && (
            <CodeAIPage
              user={user}
              profile={profile}
              lang={lang}
              onOpenMarketplace={() => navigate('marketplace')}
              onToast={addToast}
            />
          )}
          {activeView === 'courses' && (
            <CoursesPage
              user={user}
              lang={lang}
              initialCourseId={selectedCourseId}
              onRequireAuth={() => { setAuthMode('login'); setAuthModalOpen(true); }}
              onOpenMarketplace={() => navigate('marketplace')}
              onAskAi={(prompt, subject) => {
                setAiSeedPrompt(prompt);
                setAiSeedSubject(subject);
                navigate('ai-tutor');
              }}
              onToast={addToast}
            />
          )}
          {activeView === 'quizzes' && (
            <QuizzesPage
              user={user}
              lang={lang}
              onRequireAuth={() => { setAuthMode('login'); setAuthModalOpen(true); }}
              onToast={addToast}
            />
          )}
          {activeView === 'library' && (
            <LibraryPage
              user={user}
              profile={profile}
              lang={lang}
              onRequireAuth={() => { setAuthMode('login'); setAuthModalOpen(true); }}
              onOpenMarketplace={() => navigate('marketplace')}
              onAskAi={(prompt, subject) => {
                setAiSeedPrompt(prompt);
                setAiSeedSubject(subject);
                navigate('ai-tutor');
              }}
              onToast={addToast}
            />
          )}
          {activeView === 'videos' && (
            <VideosPage
              user={user}
              profile={profile}
              lang={lang}
              onRequireAuth={() => { setAuthMode('login'); setAuthModalOpen(true); }}
              onOpenMarketplace={() => navigate('marketplace')}
              onAskAi={(prompt, subject) => {
                setAiSeedPrompt(prompt);
                setAiSeedSubject(subject);
                navigate('ai-tutor');
              }}
              onToast={addToast}
            />
          )}
          {activeView === 'mentors' && (
            <MentorsPage
              user={user}
              lang={lang}
              onRequireAuth={() => { setAuthMode('login'); setAuthModalOpen(true); }}
              onToast={addToast}
            />
          )}
          {activeView === 'competitions' && (
            <CompetitionsPage
              user={user}
              lang={lang}
              onRequireAuth={() => { setAuthMode('login'); setAuthModalOpen(true); }}
              onToast={addToast}
            />
          )}
          {activeView === 'leaderboard' && (
            <LeaderboardPage user={user} lang={lang} onToast={addToast} />
          )}
          {activeView === 'news' && (
            <NewsPage
              user={user}
              lang={lang}
              onNavigate={navigate}
              onRequireAuth={() => { setAuthMode('login'); setAuthModalOpen(true); }}
              onToast={addToast}
            />
          )}
          {activeView === 'marketplace' && (
            <MarketplacePage
              user={user}
              profile={profile}
              lang={lang}
              onRequireAuth={() => { setAuthMode('login'); setAuthModalOpen(true); }}
              onToast={addToast}
            />
          )}
          {activeView === 'profile' && user && profile && (
            <ProfilePage
              user={user}
              profile={profile}
              lang={lang}
              onUpdated={(u, p) => { setUser(u); setProfile(p); setLang(p.language); }}
              onToast={addToast}
            />
          )}
          {activeView === 'admin' && isAdmin && (
            <AdminPanelPage user={user} onToast={addToast} />
          )}
          {activeView === 'teacher-panel' && isTeacher && user && (
            <TeacherPanel user={user} lang={lang} onNavigate={navigate} onToast={addToast} />
          )}
          {activeView === 'mentor-panel' && isMentor && user && (
            <MentorPanel user={user} lang={lang} onNavigate={navigate} onToast={addToast} />
          )}
          {activeView === 'moderator-panel' && isModerator && user && (
            <ModeratorPanel user={user} lang={lang} onNavigate={navigate} onToast={addToast} />
          )}
          {!user && ['dashboard', 'ai-tutor', 'code-ai', 'profile', 'admin', 'teacher-panel', 'mentor-panel', 'moderator-panel'].includes(activeView) && (
            <div className="max-w-md mx-auto py-16 text-center space-y-4">
              <h2 className="text-xl font-bold">{t.landing.signIn}</h2>
              <p className="text-sm text-slate-500">
                Ushbu bo‘limdan foydalanish uchun tizimga kiring yoki bepul hisob yarating.
              </p>
              <Button onClick={() => setAuthModalOpen(true)}>{t.landing.signIn}</Button>
            </div>
          )}
        </main>
      </div>

      {/* Global Search Modal */}
      <Modal open={showSearch} title="Global qidiruv" onClose={() => setShowSearch(false)} maxWidth="max-w-xl">
        <div className="space-y-4">
          <Input
            autoFocus
            value={searchQ}
            onChange={(e) => handleGlobalSearch(e.target.value)}
            placeholder={t.common.searchPlaceholder}
          />
          {searchResults && (
            <div className="space-y-4 text-sm max-h-96 overflow-y-auto">
              {searchResults.courses.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-400 mb-1">Kurslar</p>
                  {searchResults.courses.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => { setShowSearch(false); navigate('courses', c.id); }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <p className="font-medium">{c.titleUz}</p>
                      <p className="text-xs text-slate-500">{c.instructorName}</p>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.books.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-400 mb-1">Kitoblar</p>
                  {searchResults.books.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => { setShowSearch(false); navigate('library'); }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <p className="font-medium">{b.titleUz}</p>
                      <p className="text-xs text-slate-500">{b.author}</p>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.mentors.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-400 mb-1">Mentorlar</p>
                  {searchResults.mentors.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => { setShowSearch(false); navigate('mentors'); }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <p className="font-medium">{m.fullName}</p>
                      <p className="text-xs text-slate-500">{m.title}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      <AuthModal
        open={authModalOpen}
        initialMode={authMode}
        lang={lang}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(u, p) => {
          setUser(u);
          setProfile(p);
          setLang(p.language || lang);
          setActiveView(defaultViewForRole(u.role));
          if (u.roleApprovalStatus === 'pending' && u.requestedRole) {
            addToast(`${u.requestedRole} so‘rovingiz yuborildi. Admin tasdiqlaganidan so‘ng ochiladi.`, 'info');
          } else {
            addToast(`Xush kelibsiz, ${u.fullName}!`, 'success');
          }
        }}
      />
      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { apiFetch, setAccessToken } from '../api/client';
import type { AuthUser, Language, UserProfile } from '../types';
import { Button, Input, Modal, Select } from './ui/Primitives';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register' | 'forgot' | 'admin';
  lang: Language;
  onClose: () => void;
  onSuccess: (user: AuthUser, profile: UserProfile) => void;
}

export function AuthModal({ open, initialMode = 'login', lang, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'admin'>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [requiresPasscode, setRequiresPasscode] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'STUDENT' | 'MENTOR' | 'TEACHER' | 'COURSE_CREATOR'>('STUDENT');
  const [grade, setGrade] = useState('9-sinf');
  const [school, setSchool] = useState('');
  const [passcode, setPasscode] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError('');
    setNotice('');
    apiFetch<{ needsAdminSetup: boolean; requiresPasscode: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        setNeedsAdminSetup(res.needsAdminSetup);
        setRequiresPasscode(res.requiresPasscode);
      })
      .catch(() => {});
  }, [open, initialMode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'forgot') {
        const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setNotice(res.message);
        return;
      }

      if (mode === 'admin') {
        const res = await apiFetch<{ accessToken: string; user: AuthUser; profile: UserProfile }>(
          '/api/auth/bootstrap-admin',
          {
            method: 'POST',
            body: JSON.stringify({ email, fullName, username, password, passcode }),
          }
        );
        setAccessToken(res.accessToken);
        onSuccess(res.user, res.profile);
        onClose();
        return;
      }

      if (mode === 'register') {
        const res = await apiFetch<{ accessToken: string; user: AuthUser; profile: UserProfile }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({ email, fullName, username, password, role, grade, school, language: lang }),
          }
        );
        setAccessToken(res.accessToken);
        onSuccess(res.user, res.profile);
        onClose();
        return;
      }

      const res = await apiFetch<{ accessToken: string; user: AuthUser; profile: UserProfile }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      setAccessToken(res.accessToken);
      onSuccess(res.user, res.profile);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik yuz berdi');
    } finally {
      setLoading(false);
    }
  }

  const title =
    mode === 'login'
      ? lang === 'en' ? 'Sign in to EduCore-AI' : lang === 'ru' ? 'Вход в EduCore-AI' : 'EduCore-AI ga kirish'
      : mode === 'register'
      ? lang === 'en' ? 'Create Account' : lang === 'ru' ? 'Регистрация' : "Ro'yxatdan o'tish"
      : mode === 'admin'
      ? 'Super Admin Setup'
      : lang === 'en' ? 'Reset Password' : lang === 'ru' ? 'Сброс пароля' : 'Parolni tiklash';

  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-md">
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 mb-5">
        <button
          type="button"
          onClick={() => { setMode('login'); setError(''); setNotice(''); }}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            mode === 'login' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {lang === 'en' ? 'Sign In' : lang === 'ru' ? 'Вход' : 'Kirish'}
        </button>
        <button
          type="button"
          onClick={() => { setMode('register'); setError(''); setNotice(''); }}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            mode === 'register' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {lang === 'en' ? 'Register' : lang === 'ru' ? 'Регистрация' : "Ro'yxatdan o'tish"}
        </button>
        {needsAdminSetup && (
          <button
            type="button"
            onClick={() => { setMode('admin'); setError(''); setNotice(''); }}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'admin' ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Admin Setup
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-200">
          {notice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {(mode === 'register' || mode === 'admin') && (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {lang === 'en' ? 'Full Name' : lang === 'ru' ? 'Полное имя' : 'F.I.Sh.'}
              </label>
              <Input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Azizbek Abduraimov"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Username
              </label>
              <Input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="azizbek_edu"
              />
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            Email
          </label>
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@school.uz"
          />
        </div>

        {mode !== 'forgot' && (
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {lang === 'en' ? 'Password' : lang === 'ru' ? 'Пароль' : 'Parol'}
            </label>
            <Input
              type="password"
              required
              minLength={mode === 'login' ? 1 : 8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
        )}

        {mode === 'register' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {lang === 'en' ? 'Role' : lang === 'ru' ? 'Роль' : 'Rol'}
              </label>
              <Select
                value={role}
                onChange={(e) => setRole(e.target.value as 'STUDENT' | 'MENTOR' | 'TEACHER' | 'COURSE_CREATOR')}
              >
                <option value="STUDENT">Student</option>
                <option value="MENTOR">Mentor</option>
                <option value="TEACHER">Teacher</option>
                <option value="COURSE_CREATOR">Course Creator</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {lang === 'en' ? 'Grade' : lang === 'ru' ? 'Класс' : 'Sinf'}
              </label>
              <Input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="9-sinf" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {lang === 'en' ? 'School / University (optional)' : lang === 'ru' ? 'Школа / ВУЗ' : 'Maktab / Universitet'}
              </label>
              <Input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Toshkent 1-sonli IDUM" />
            </div>
          </div>
        )}

        {mode === 'admin' && (
          <div className="space-y-2 rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 text-xs text-slate-600 dark:text-slate-300">
            <p>
              Birinchi Super Administrator hisobini bir martalik faollashtirish. Bu amal yakunlangandan so‘ng yopiladi.
            </p>
            {requiresPasscode && (
              <Input
                required
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="ADMIN_BOOTSTRAP_PASSCODE"
              />
            )}
          </div>
        )}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading
            ? '...'
            : mode === 'login'
            ? lang === 'en' ? 'Sign In' : lang === 'ru' ? 'Войти' : 'Kirish'
            : mode === 'register'
            ? lang === 'en' ? 'Create Account' : lang === 'ru' ? 'Создать аккаунт' : "Hisob yaratish"
            : mode === 'admin'
            ? 'Claim Super Admin'
            : lang === 'en' ? 'Send Reset Request' : lang === 'ru' ? 'Отправить' : "So'rov yuborish"}
        </Button>

        {mode === 'login' && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => { setMode('forgot'); setError(''); setNotice(''); }}
              className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              {lang === 'en' ? 'Forgot password?' : lang === 'ru' ? 'Забыли пароль?' : 'Parolni unutdingizmi?'}
            </button>
          </div>
        )}
      </form>
    </Modal>
  );
}

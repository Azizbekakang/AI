import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { apiFetch, setAccessToken } from '../api/client';
import { auth, googleProvider } from '../lib/firebase';
import { ensureUserRecordInFirestore } from '../lib/firestoreSync';
import type { AuthUser, Language, UserProfile } from '../types';
import { Button, Input, Modal, Select } from './ui/Primitives';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register' | 'forgot';
  lang: Language;
  onClose: () => void;
  onSuccess: (user: AuthUser, profile: UserProfile) => void;
}

export function AuthModal({ open, initialMode = 'login', lang, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'STUDENT' | 'MENTOR' | 'TEACHER' | 'COURSE_CREATOR'>('STUDENT');
  const [grade, setGrade] = useState('9-sinf');
  const [school, setSchool] = useState('');
  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError('');
    setNotice('');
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
          body: JSON.stringify({ email: email.trim(), password }),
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

  async function handleGoogleSignIn() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch<{ accessToken: string; user: AuthUser; profile: UserProfile }>(
        '/api/auth/google',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ idToken }),
        }
      );
      setAccessToken(res.accessToken);
      void ensureUserRecordInFirestore(res.user, res.profile).catch(() => {});
      onSuccess(res.user, res.profile);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google bilan kirishda xatolik');
    } finally {
      setLoading(false);
    }
  }

  const title =
    mode === 'login'
      ? lang === 'en' ? 'Sign in to EduCore-AI' : lang === 'ru' ? 'Вход в EduCore-AI' : 'EduCore-AI ga kirish'
      : mode === 'register'
      ? lang === 'en' ? 'Create Account' : lang === 'ru' ? 'Регистрация' : "Ro'yxatdan o'tish"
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
        {mode === 'register' && (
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
            {mode === 'login' ? 'Email yoki Login' : 'Email'}
          </label>
          <Input
            type={mode === 'login' ? 'text' : 'email'}
            autoComplete={mode === 'login' ? 'username' : 'email'}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={mode === 'login' ? 'email@school.uz yoki login' : 'name@school.uz'}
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
            {role !== 'STUDENT' && (
              <p className="col-span-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                {lang === 'en'
                  ? 'Mentor, Teacher, and Course Creator accounts start as Student until approved by an administrator.'
                  : lang === 'ru'
                  ? 'Роли Mentor, Teacher и Course Creator активируются после одобрения администратора.'
                  : 'Mentor, Teacher va Course Creator huquqlari administrator tasdiqlaganidan so‘ng ochiladi. Ungacha talaba sifatida foydalanasiz.'}
              </p>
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
            : lang === 'en' ? 'Send Reset Request' : lang === 'ru' ? 'Отправить' : "So'rov yuborish"}
        </Button>

        {(mode === 'login' || mode === 'register') && (
          <div className="pt-2 space-y-2.5">
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
              <span>{lang === 'en' ? 'or' : lang === 'ru' ? 'или' : 'yoki'}</span>
              <span className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={loading}
              onClick={handleGoogleSignIn}
            >
              {lang === 'en'
                ? 'Continue with Google'
                : lang === 'ru'
                ? 'Продолжить через Google'
                : 'Google bilan kirish (doimiy baza)'}
            </Button>
          </div>
        )}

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

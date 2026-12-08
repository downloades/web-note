'use client';

import React, { Suspense, useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Mail,
  Lock,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Loader2,
  StickyNote,
  Eye,
  EyeOff,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { isConnectionPauseError } from '@/lib/utils';
import { usePreferences } from '@/components/PreferencesProvider';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { preferences, updatePreferences } = usePreferences();

  const queryError = searchParams.get('error');
  const initialPaused =
    queryError === 'connection' ||
    queryError === 'env_missing' ||
    !isSupabaseConfigured();
  const initialErrorMsg =
    queryError === 'connection'
      ? '서버가 일시 정지 상태일 수 있습니다.'
      : queryError === 'env_missing' || !isSupabaseConfigured()
        ? 'Supabase 환경변수(.env.local)가 설정되지 않았거나 서버 연결에 실패했습니다.'
        : null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(preferences.keepSignedIn);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialErrorMsg);
  const [isPausedError, setIsPausedError] = useState(initialPaused);

  useEffect(() => {
    document.title = '로그인 : Web Note';
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsPausedError(false);

    if (!isSupabaseConfigured()) {
      setIsPausedError(true);
      setErrorMsg('서버가 일시 정지 상태일 수 있습니다.');
      return;
    }

    if (!email.trim() || !password) {
      setErrorMsg('이메일과 비밀번호를 입력해 주세요.');
      return;
    }

    setLoading(true);
    updatePreferences({ keepSignedIn });

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        if (isConnectionPauseError(error)) {
          setIsPausedError(true);
          setErrorMsg('서버가 일시 정지 상태일 수 있습니다.');
        } else if (
          error.message.toLowerCase().includes('invalid login credentials')
        ) {
          setErrorMsg('이메일 또는 비밀번호가 올바르지 않습니다.');
        } else {
          setErrorMsg(error.message);
        }
        return;
      }

      router.replace('/notes');
      router.refresh();
    } catch (err) {
      if (isConnectionPauseError(err)) {
        setIsPausedError(true);
        setErrorMsg('서버가 일시 정지 상태일 수 있습니다.');
      } else {
        setErrorMsg('로그인 처리 중 오류가 발생했습니다. 다시 시도해 주세요.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-100 dark:bg-slate-950 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-[420px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg shadow-slate-200/60 dark:shadow-black/30 p-7 sm:p-9">
        {/* 상단 로고 & 타이틀 */}
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-14 h-14 rounded-2xl bg-[#148F77] flex items-center justify-center shadow-sm mb-4">
            <StickyNote className="w-7 h-7 text-white" strokeWidth={2} />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Web Note
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5">
            개인용 비공개 워크스페이스
          </p>
        </div>

        {/* 연결 실패 / 일시 정지 안내 */}
        {errorMsg && (
          <div
            role="alert"
            className={`mb-5 rounded-xl border p-3.5 text-sm ${
              isPausedError
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1 space-y-2">
                <p className="font-medium leading-snug">{errorMsg}</p>
                {isPausedError && (
                  <>
                    <p className="text-xs opacity-90 leading-relaxed">
                      Supabase 무료 플랜은 7일 이상 미접속 시 프로젝트가 일시
                      정지(Pause)될 수 있습니다. 대시보드에서 프로젝트를
                      복구한 뒤 다시 로그인해 주세요.
                    </p>
                    <a
                      href="https://supabase.com/dashboard/projects"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition-colors"
                    >
                      Supabase 대시보드 바로가기
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 로그인 폼 */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="email"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              이메일
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="이메일을 입력하세요"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#148F77]/30 focus:border-[#148F77] transition"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              비밀번호
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호를 입력하세요"
                className="w-full pl-10 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#148F77]/30 focus:border-[#148F77] transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={keepSignedIn}
                onChange={(e) => setKeepSignedIn(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#148F77] focus:ring-[#148F77] accent-[#148F77]"
              />
              <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                로그인 상태 유지
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-[#148F77] hover:bg-[#0D9488] disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                로그인 중...
              </>
            ) : (
              '로그인'
            )}
          </button>
        </form>

        {/* 하단 1인 전용 보안 배지 */}
        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>Secured by Supabase Auth · 외부 회원가입 비활성화됨</span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950">
          <Loader2 className="w-6 h-6 animate-spin text-[#148F77]" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

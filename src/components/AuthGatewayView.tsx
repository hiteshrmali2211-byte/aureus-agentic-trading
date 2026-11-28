/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Shield,
  Zap,
  TrendingUp,
  Cpu,
  Key,
  Globe,
  Server,
  ArrowRight,
  Eye,
  EyeOff,
  CheckCircle2,
  Lock,
  UserCheck,
  Sparkles,
  Mail,
  RefreshCw,
  ArrowLeft,
  KeyRound,
  Copy,
  Clock,
  AlertTriangle,
  Link2,
  Info,
} from 'lucide-react';
import { MarketType, TradingSession, createSession, saveRememberedCredentials } from '../utils/sessionManager.ts';
import {
  createEmailVerificationDoc,
  verifyEmailPinWithFirestore,
  validateEmailFormat,
} from '../services/firebaseVerificationService.ts';
import { parseJsonResponse } from '../utils/safeFetchJson.ts';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';
import type { ThemeMode } from '../utils/themeManager.ts';

interface AuthGatewayViewProps {
  onCompleteAuth: (session: TradingSession, profile: { name: string; email: string }) => void;
  onGoogleLogin?: () => void;
  onOpenLegal?: (doc: 'privacy' | 'terms') => void;
  themeMode?: ThemeMode;
  onChangeTheme?: (mode: ThemeMode) => void;
}

export const AuthGatewayView: React.FC<AuthGatewayViewProps> = ({
  onCompleteAuth,
  onGoogleLogin,
  onOpenLegal,
  themeMode = 'current',
  onChangeTheme,
}) => {
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [marketChoice, setMarketChoice] = useState<MarketType>('indian');

  // Step 1: User credentials state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Step 2: Verification state machine: 'pending' | 'verified' | 'expired' | 'invalid' | 'already_used'
  const [authStep, setAuthStep] = useState<'credentials' | 'otp'>('credentials');
  const [verificationState, setVerificationState] = useState<'pending' | 'verified' | 'expired' | 'invalid' | 'already_used' | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCountdown, setResendCountdown] = useState(60);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dispatchStatus, setDispatchStatus] = useState<string | null>(null);
  const [showEmailInboxSimulator, setShowEmailInboxSimulator] = useState(false);
  const [codeCopiedToast, setCodeCopiedToast] = useState(false);
  const [capturedEmails, setCapturedEmails] = useState<any[]>([]);

  // Helper: Populate quick demo credentials for seamless local testing
  const handleQuickFillDemo = () => {
    setName('Arjun Mehta');
    setEmail('arjun.mehta@quanttrader.in');
    setPassword('AureusQuant#2026');
  };

  // Resilient fetch helper for Safari 'Load failed' / transient dev proxy drops
  const fetchAuthWithRetry = async (url: string, init?: RequestInit): Promise<Response> => {
    const isTransient = (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err || '');
      return /load failed|failed to fetch|networkerror|network request failed/i.test(msg);
    };
    try {
      return await fetch(url, init);
    } catch (firstErr) {
      if (!isTransient(firstErr)) throw firstErr;
      await new Promise((r) => setTimeout(r, 400));
      return await fetch(url, init);
    }
  };

  // Fetch recent captured emails from development / local-capture inbox
  const fetchDevInbox = async (targetEmail?: string | unknown) => {
    try {
      const clean = (typeof targetEmail === 'string' ? targetEmail : email).trim().toLowerCase();
      const url = clean
        ? `/api/auth/dev-inbox?email=${encodeURIComponent(clean)}`
        : '/api/auth/dev-inbox';
      const res = await fetchAuthWithRetry(url);
      const parsed = await parseJsonResponse(res);
      if (parsed.ok && parsed.data?.emails) {
        setCapturedEmails(parsed.data.emails);
      }
    } catch {}
  };

  // Launch workspace session and persist state
  const launchWorkspaceSession = (userProfile: { name: string; email: string }) => {
    let session: TradingSession;

    if (marketChoice === 'indian') {
      saveRememberedCredentials('indian', {
        broker: 'Zerodha Kite Connect',
        clientCode: 'ZR5921',
        tradingSegment: 'NSE_FNO',
        apiKey: '',
        apiSecret: '',
        mcpEndpoint: 'http://localhost:8080/mcp/zerodha',
      });

      session = createSession('indian', 'ZR5921', 'Zerodha Kite Connect', {
        displayName: `NSE/BSE • ZR5921 (Zerodha)`,
        metadata: {
          apiKey: '',
          mcpEndpoint: 'http://localhost:8080/mcp/zerodha',
          registeredName: userProfile.name,
          email: userProfile.email,
          isEmailVerified: true,
        },
      });
    } else {
      saveRememberedCredentials('forex', {
        brokerServer: 'MetaQuotes-Demo',
        loginId: '5092144',
        accountType: 'demo',
        leverage: '1:100',
      });

      session = createSession('forex', '5092144', 'MetaQuotes-Demo', {
        displayName: `MT5 • 5092144 [MetaQuotes]`,
        metadata: {
          registeredName: userProfile.name,
          email: userProfile.email,
          isEmailVerified: true,
        },
      });
    }

    onCompleteAuth(session, userProfile);
  };

  // Inspect URL query params on load for magic link callbacks or existing server session
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('verify_token') || params.get('token');
    const emailParam = params.get('email');
    const verifiedParam = params.get('verified');

    if (verifiedParam === 'true') {
      setAuthStep('otp');
      setVerificationState('verified');
      setDispatchStatus('Email address verified successfully via single-use link.');
    } else if (tokenParam) {
      setAuthStep('otp');
      setIsSubmitting(true);
      fetchAuthWithRetry('/api/auth/verify-email-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: emailParam || email, token: tokenParam }),
      })
        .then((r) => parseJsonResponse(r))
        .then((parsed) => {
          const data = parsed.data;
          if (parsed.ok && data?.success) {
            if (data.sessionId) {
              try {
                localStorage.setItem('aureus_session_id', data.sessionId);
              } catch {}
            }
            setVerificationState('verified');
            setDispatchStatus('Email verified via single-use cryptographic token.');
            setTimeout(() => {
              launchWorkspaceSession({
                name: data.user?.name || 'Trader',
                email: data.user?.email || emailParam || email,
              });
            }, 800);
          } else {
            const st = data?.state ? String(data.state).toLowerCase() : 'invalid';
            setVerificationState(st as any);
            setErrorMessage(parsed.errorMessage || data?.error || 'Token verification failed.');
          }
        })
        .catch((err) => {
          const msg = err?.message || '';
          const isNetworkDrop = /load failed|failed to fetch|networkerror/i.test(msg);
          setVerificationState('invalid');
          setErrorMessage(
            isNetworkDrop
              ? 'Authentication server is temporarily unreachable. Please retry in a moment.'
              : msg || 'Verification connection failed.'
          );
        })
        .finally(() => setIsSubmitting(false));
    } else {
      // Check if session is already active on the server
      const storedSessionId = localStorage.getItem('aureus_session_id');
      fetchAuthWithRetry('/api/auth/session?quiet=1', {
        credentials: 'include',
        headers: storedSessionId ? { 'x-session-id': storedSessionId } : {},
      })
        .then(async (res) => {
          if (res.status === 401 || !res.ok) {
            // Unauthenticated: clean state, stay on credentials step
            return null;
          }
          const parsed = await parseJsonResponse(res);
          return parsed.ok ? parsed.data : null;
        })
        .then((data) => {
          if (data && data.authenticated && data.user && data.user.emailVerified) {
            if (data.sessionId) {
              try {
                localStorage.setItem('aureus_session_id', data.sessionId);
              } catch {}
            }
            launchWorkspaceSession({
              name: data.user.name || 'Trader',
              email: data.user.email,
            });
          }
        })
        .catch(() => {});
    }
  }, []);

  // Form submission: Login or Registration
  const handleProceedToOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!validateEmailFormat(cleanEmail)) {
      setErrorMessage('Please enter a valid, deliverable email address (e.g. name@domain.com).');
      return;
    }
    if (!password.trim() || password.length < 6) {
      setErrorMessage('Please provide a secure account password (minimum 6 characters).');
      return;
    }

    setIsSubmitting(true);

    try {
      if (authMode === 'login') {
        const res = await fetchAuthWithRetry('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        const parsed = await parseJsonResponse(res);
        const data = parsed.data;

        if (!parsed.isJson) {
          setErrorMessage(parsed.errorMessage || 'Authentication service returned an unexpected response.');
          return;
        }

        if (res.ok && data?.success) {
          if (data.sessionId) {
            try {
              localStorage.setItem('aureus_session_id', data.sessionId);
            } catch {}
          }
          launchWorkspaceSession({
            name: data.user?.name || cleanEmail.split('@')[0],
            email: cleanEmail,
          });
          return;
        }

        if (res.status === 403 && data?.unverified) {
          setErrorMessage('Your account email is not yet verified. Please enter the verification code sent to your email.');
          setAuthStep('otp');
          setVerificationState('pending');
          setResendCountdown(60);
          setOtpCode('');
          await fetchDevInbox();
          return;
        }

        setErrorMessage(data?.message || data?.error || parsed.errorMessage || 'Invalid email or password.');
        return;
      }

      // authMode === 'register'
      if (!cleanName) {
        setErrorMessage('Please enter your full name or trader alias.');
        return;
      }

      const res = await fetchAuthWithRetry('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail, password, name: cleanName }),
      });
      const parsed = await parseJsonResponse(res);
      const data = parsed.data;

      if (!parsed.isJson) {
        setErrorMessage(parsed.errorMessage || 'Registration service returned an unexpected response.');
        return;
      }

      if (!res.ok || !data?.success) {
        if (res.status === 429 && data?.retryAfterSeconds) {
          setResendCountdown(data.retryAfterSeconds);
        }
        setErrorMessage(data?.message || data?.error || parsed.errorMessage || 'Failed to register account. Please try again.');
        return;
      }

      setDispatchStatus(`Single-use verification code and magic link dispatched to ${cleanEmail}`);
      setResendCountdown(60);
      setVerificationState('pending');
      setAuthStep('otp');
      setOtpCode('');
      setShowEmailInboxSimulator(false);
      await fetchDevInbox();
    } catch (err: any) {
      const msg = err?.message || '';
      const isNetworkDrop = /load failed|failed to fetch|networkerror/i.test(msg);
      console.warn('Authentication request warning:', msg || err);
      setErrorMessage(
        isNetworkDrop
          ? 'Could not reach the authentication server (connection interrupted). Please wait a moment and submit again.'
          : msg || 'Authentication connection failed. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Resend code countdown
  React.useEffect(() => {
    if (authStep !== 'otp' || resendCountdown <= 0) return;
    const timer = setInterval(() => {
      setResendCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [authStep, resendCountdown]);

  const handleResendCode = async () => {
    if (resendCountdown > 0) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    const cleanEmail = email.trim().toLowerCase();

    try {
      const res = await fetchAuthWithRetry('/api/auth/resend-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail }),
      });
      const parsed = await parseJsonResponse(res);
      const data = parsed.data;

      if (!parsed.isJson) {
        setErrorMessage(parsed.errorMessage || 'Could not resend verification PIN.');
        return;
      }

      if (!res.ok || !data?.success) {
        if (data?.retryAfterSeconds) {
          setResendCountdown(data.retryAfterSeconds);
        }
        setErrorMessage(data?.message || data?.error || parsed.errorMessage || 'Could not resend verification PIN.');
        return;
      }

      setDispatchStatus(`Fresh verification code sent to ${cleanEmail}`);
      setVerificationState('pending');
      setResendCountdown(60);
      setOtpCode('');
      await fetchDevInbox();
    } catch (err: any) {
      const msg = err?.message || '';
      const isNetworkDrop = /load failed|failed to fetch|networkerror/i.test(msg);
      console.warn('Resend verification code warning:', msg || err);
      setErrorMessage(
        isNetworkDrop
          ? 'Could not reach the authentication server (connection interrupted). Please wait a moment and try again.'
          : msg || 'Could not resend verification PIN. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Final verification and workspace launch
  const handleVerifyOtpAndLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanCode = otpCode.trim();
    if (!cleanCode || cleanCode.length < 6) {
      setErrorMessage('Please enter the complete 6-digit verification code received on your email.');
      return;
    }

    setIsSubmitting(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const res = await fetchAuthWithRetry('/api/auth/verify-email-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail, code: cleanCode }),
      });
      const parsed = await parseJsonResponse(res);
      const data = parsed.data;

      if (!parsed.isJson) {
        setErrorMessage(parsed.errorMessage || 'Verification service returned an unexpected response.');
        return;
      }

      if (!res.ok || !data?.success) {
        const stateKey = (data?.state ? String(data.state).toLowerCase() : 'invalid') as any;
        setVerificationState(stateKey);
        setErrorMessage(data?.message || data?.error || parsed.errorMessage || 'Verification failed. Please check the code.');
        return;
      }

      if (data.sessionId) {
        try {
          localStorage.setItem('aureus_session_id', data.sessionId);
        } catch {}
      }

      setVerificationState('verified');
      setDispatchStatus('Email address verified. Initializing secure terminal...');

      setTimeout(() => {
        launchWorkspaceSession({
          name: data.user?.name || name.trim() || 'Trader',
          email: data.user?.email || cleanEmail,
        });
      }, 500);
    } catch (err: any) {
      const msg = err?.message || '';
      const isNetworkDrop = /load failed|failed to fetch|networkerror/i.test(msg);
      console.warn('Verify OTP warning:', msg || err);
      setErrorMessage(
        isNetworkDrop
          ? 'Could not reach the authentication server (connection interrupted). Please wait a moment and try again.'
          : msg || 'Verification connection failed.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--app-canvas-deep)] text-slate-100 flex flex-col justify-between relative overflow-hidden py-8 px-4 sm:px-6">
      {/* Background Glows */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-orange-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 -right-40 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 left-1/3 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header Bar */}
      <header className="max-w-5xl mx-auto w-full flex items-center justify-between gap-3 pb-6 border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-orange-500 via-amber-400 to-yellow-200 p-[1px] shadow-lg shadow-orange-500/20 shrink-0">
            <div className="w-full h-full bg-[var(--app-canvas)] rounded-[11px] flex items-center justify-center">
              <Shield className="w-5 h-5 text-amber-400" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-extrabold tracking-wider text-xl text-transparent bg-clip-text bg-gradient-to-r from-orange-600 via-amber-600 to-amber-700 dark:from-orange-400 dark:via-amber-300 dark:to-yellow-200">
                AUREUS
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-300 border border-orange-500/30 font-bold whitespace-nowrap">
                QUANT GATEWAY
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono truncate">
              Condition-Based Option Scalping &amp; Strategy Testing Workspace
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-2 text-xs font-mono text-slate-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>NSE / BSE Derivatives Workspace Ready</span>
          </div>
          {onChangeTheme && (
            <ThemeSwitcher theme={themeMode} onChangeTheme={onChangeTheme} compactOnMobile />
          )}
        </div>
      </header>

      {/* Main Registration / Login Card */}
      <main className="max-w-3xl mx-auto w-full my-auto py-8">
        <div className="bg-slate-900/90 border border-slate-800 backdrop-blur-xl rounded-3xl p-6 sm:p-10 shadow-2xl space-y-6 relative overflow-hidden">
          {authStep === 'credentials' ? (
            /* STEP 1: CREDENTIALS & MARKET SELECTION */
            <>
              {/* Card Top Badge & Heading */}
              <div className="text-center space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono bg-orange-500/10 text-orange-300 border border-orange-500/20">
                  <Shield className="w-3.5 h-3.5 text-orange-400" />
                  <span>Step 1 of 2: Trader Account Access</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
                  {authMode === 'register' ? 'Create Your Trading Account' : 'Sign In to Your Workspace'}
                </h1>
                <p className="text-slate-400 text-xs sm:text-sm max-w-xl mx-auto">
                  Choose Indian NSE/BSE Derivatives or Global Forex (MT5), then enter your details. We send a 6-digit verification PIN to confirm your email address.
                </p>

                {/* Toggle Mode */}
                <div className="inline-flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-medium mt-3">
                  <button
                    type="button"
                    onClick={() => setAuthMode('register')}
                    className={`px-4 py-1.5 rounded-lg transition-all cursor-pointer font-bold ${
                      authMode === 'register'
                        ? 'bg-orange-500 text-slate-950 shadow-md'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Register New Account
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('login')}
                    className={`px-4 py-1.5 rounded-lg transition-all cursor-pointer font-bold ${
                      authMode === 'login'
                        ? 'bg-orange-500 text-slate-950 shadow-md'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Sign In to Existing Terminal
                  </button>
                </div>
              </div>

              <form onSubmit={handleProceedToOtp} className="space-y-6">
                {/* 1. Market Selection (Indian, Forex) */}
                <div className="space-y-3">
                  <label className="block text-xs font-mono font-bold text-slate-300 uppercase tracking-wider">
                    Select Your Market Domain (Required)
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* Option 1: Indian Market */}
                    <div
                      onClick={() => setMarketChoice('indian')}
                      className={`p-4 rounded-2xl border-2 transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                        marketChoice === 'indian'
                          ? 'bg-orange-500/10 border-orange-500 shadow-lg shadow-orange-500/10 ring-1 ring-orange-500/40'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30">
                            NSE / BSE
                          </span>
                          {marketChoice === 'indian' && (
                            <CheckCircle2 className="w-5 h-5 text-orange-400" />
                          )}
                        </div>
                        <h3 className="font-bold text-white text-sm">Indian Market (NSE / BSE)</h3>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          NIFTY, BANKNIFTY, SENSEX F&amp;O options, condition-based scalping rules, and Paper Mode replay in INR.
                        </p>
                      </div>
                      <div className="mt-3 pt-2 border-t border-slate-800/80 flex items-center gap-1.5 text-[10px] font-mono text-orange-300 font-semibold">
                        <Zap className="w-3 h-3 text-orange-400" />
                        <span>NSE F&amp;O &bull; Condition Builder</span>
                      </div>
                    </div>

                    {/* Option 2: Forex */}
                    <div
                      onClick={() => setMarketChoice('forex')}
                      className={`p-4 rounded-2xl border-2 transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                        marketChoice === 'forex'
                          ? 'bg-amber-500/10 border-amber-500 shadow-lg shadow-amber-500/10 ring-1 ring-amber-500/40'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1">
                            <Globe className="w-3 h-3" />
                            <span>FX / GOLD</span>
                          </span>
                          {marketChoice === 'forex' && (
                            <CheckCircle2 className="w-5 h-5 text-amber-400" />
                          )}
                        </div>
                        <h3 className="font-bold text-white text-sm">Forex & Commodities</h3>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          EURUSD, GBPUSD, MQL5 EA Studio, MT5 Bridge & Prop Firm (FTMO) testing.
                        </p>
                      </div>
                      <div className="mt-3 pt-2 border-t border-slate-800/80 flex items-center gap-1.5 text-[10px] font-mono text-amber-300 font-semibold">
                        <Globe className="w-3 h-3 text-amber-400" />
                        <span>MetaTrader 5 &bull; London/NY</span>
                      </div>
                    </div>

                  </div>
                </div>

                {/* 2. User Credentials Fields (Name, Email, Password) */}
                {authMode === 'register' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-mono text-slate-300">
                        Full Name / Trader Alias
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Arjun Mehta"
                        className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs text-white placeholder:text-slate-600 outline-none font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-mono text-slate-300">
                        Email Address (Receives 6-Digit PIN)
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="e.g. arjun.mehta@quanttrader.in"
                        className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs text-white placeholder:text-slate-600 outline-none font-mono"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-xs font-mono text-slate-300">
                      Registered Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. arjun.mehta@quanttrader.in"
                      className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs text-white placeholder:text-slate-600 outline-none font-mono"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-slate-300 flex items-center justify-between">
                    <span>Account Password</span>
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="text-slate-500 hover:text-slate-300 flex items-center gap-1 text-[11px] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showPassword ? 'Hide' : 'Show'}</span>
                    </button>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter minimum 6 characters"
                      className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs text-white placeholder:text-slate-600 outline-none font-mono"
                    />
                    <Lock className="w-3.5 h-3.5 text-slate-600 absolute right-3.5 top-3 pointer-events-none" />
                  </div>
                </div>

                {/* Error Message */}
                {errorMessage && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 font-mono">
                    {errorMessage}
                  </div>
                )}

                {/* Primary Action Button */}
                <div className="space-y-3 pt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-3.5 px-6 rounded-2xl font-extrabold text-sm bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-400 hover:from-orange-400 hover:to-yellow-300 text-slate-950 shadow-xl shadow-orange-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-4 h-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                        <span>{authMode === 'register' ? 'Dispatching Verification Code...' : 'Authenticating Credentials...'}</span>
                      </>
                    ) : (
                      <>
                        <Mail className="w-4 h-4 text-slate-950" />
                        <span>
                          {authMode === 'register' ? 'Create Account & Send Verification PIN' : 'Sign In to Terminal'}
                        </span>
                        <ArrowRight className="w-4 h-4 text-slate-950" />
                      </>
                    )}
                  </button>

                  {/* Auto-fill test credentials button */}
                  <button
                    type="button"
                    onClick={handleQuickFillDemo}
                    disabled={isSubmitting}
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-slate-800/80 hover:bg-slate-800 text-slate-300 border border-slate-700 hover:border-orange-500/40 flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span>Auto-Fill Sample Credentials (Arjun Mehta)</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            /* STEP 2: UNIQUE CODE & MAGIC LINK AUTHENTICATION (EMAIL VERIFICATION) */
            <div className="space-y-6 animate-fade-in">
              <div className="text-center space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono bg-amber-500/10 text-amber-300 border border-amber-500/30">
                  <Mail className="w-3.5 h-3.5 text-amber-400" />
                  <span>Step 2 of 2: Confirm Your Registered Email</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                  Check Your Email
                </h2>
                <p className="text-slate-400 text-xs sm:text-sm max-w-md mx-auto">
                  We've sent a single-use verification link and a 6-digit confirmation PIN to:
                </p>
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-slate-950 border border-slate-800 rounded-xl font-mono text-orange-300 text-xs font-bold shadow-inner">
                  <Mail className="w-3.5 h-3.5 text-orange-400" />
                  <span>{email}</span>
                </div>
                <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                  Please check your inbox as well as your <strong>spam or junk folder</strong> if the message does not appear in your primary tab within 30 seconds.
                </p>
              </div>

              {/* State Status Banner (pending, verified, expired, invalid, already_used) */}
              {verificationState === 'verified' && (
                <div className="p-4 bg-emerald-500/15 border border-emerald-500/40 rounded-2xl flex items-center gap-3 text-xs font-mono text-emerald-300">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-bold text-sm text-emerald-200">Email Verified Successfully</p>
                    <p className="text-emerald-400/90 text-[11px]">Single-use token consumed atomically. Launching workspace...</p>
                  </div>
                </div>
              )}

              {verificationState === 'expired' && (
                <div className="p-4 bg-amber-500/15 border border-amber-500/40 rounded-2xl flex items-center gap-3 text-xs font-mono text-amber-300">
                  <Clock className="w-5 h-5 text-amber-400 shrink-0" />
                  <div>
                    <p className="font-bold text-sm text-amber-200">Verification Token Expired</p>
                    <p className="text-amber-400/90 text-[11px]">Verification tokens expire after 30 minutes. Please click 'Resend Code Now' below.</p>
                  </div>
                </div>
              )}

              {verificationState === 'already_used' && (
                <div className="p-4 bg-orange-500/15 border border-orange-500/40 rounded-2xl flex items-center gap-3 text-xs font-mono text-orange-300">
                  <Lock className="w-5 h-5 text-orange-400 shrink-0" />
                  <div>
                    <p className="font-bold text-sm text-orange-200">Token Already Used</p>
                    <p className="text-orange-400/90 text-[11px]">This token was already consumed atomically. If needed, request a fresh code.</p>
                  </div>
                </div>
              )}

              {verificationState === 'invalid' && (
                <div className="p-4 bg-rose-500/15 border border-rose-500/40 rounded-2xl flex items-center gap-3 text-xs font-mono text-rose-300">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                  <div>
                    <p className="font-bold text-sm text-rose-200">Invalid Verification Code</p>
                    <p className="text-rose-400/90 text-[11px]">{errorMessage || 'The code entered does not match our records.'}</p>
                  </div>
                </div>
              )}

              {verificationState === 'pending' && !errorMessage && (
                <div className="p-3.5 bg-blue-500/10 border border-blue-500/30 rounded-2xl flex items-center justify-between text-xs font-mono">
                  <div className="flex items-center gap-2 text-blue-300">
                    <Mail className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>{dispatchStatus || `Verification code & link dispatched to ${email}`}</span>
                  </div>
                  <span className="text-[10px] text-blue-400/90 bg-blue-500/20 px-2 py-0.5 rounded font-bold">
                    30m Expiry
                  </span>
                </div>
              )}

              {/* Manual OTP Entry Form */}
              <form onSubmit={handleVerifyOtpAndLaunch} className="space-y-5">
                <div className="space-y-2">
                  <label className="text-xs font-mono text-slate-300 block text-center font-bold">
                    Enter the 6-digit code received in your email:
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    autoFocus
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="• • • • • •"
                    className="w-full text-center tracking-[0.5em] text-2xl font-mono py-3.5 px-4 bg-slate-950 border-2 border-slate-800 focus:border-orange-500 rounded-2xl text-white outline-none placeholder:text-slate-700 shadow-inner"
                  />
                  <p className="text-[11px] text-slate-500 font-mono text-center">
                    Check your inbox or click the one-time magic link sent to your email
                  </p>
                </div>

                {/* Developer / Local Sandbox Mailbox Inspector */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEmailInboxSimulator(!showEmailInboxSimulator);
                      fetchDevInbox();
                    }}
                    className="text-[11px] font-mono text-slate-500 hover:text-slate-300 flex items-center justify-center gap-1.5 mx-auto cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 text-slate-500" />
                    <span>{showEmailInboxSimulator ? 'Hide Local Mailbox' : 'Local Dev Inbox (Inspect dispatched email & PIN)'}</span>
                  </button>

                  {showEmailInboxSimulator && (
                    <div className="mt-2.5 p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3 shadow-xl animate-fade-in text-xs font-mono">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-[11px] text-slate-400">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          <span className="text-slate-300 font-bold">Local Email Capture Tool</span>
                        </div>
                        <button
                          type="button"
                          onClick={fetchDevInbox}
                          className="hover:text-white underline cursor-pointer"
                        >
                          Refresh Inbox
                        </button>
                      </div>

                      {capturedEmails.length > 0 ? (
                        <div className="space-y-3">
                          {capturedEmails.slice(0, 2).map((mail) => (
                            <div key={mail.id} className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-2">
                              <div className="flex items-center justify-between text-[11px] text-slate-400">
                                <span>To: <strong className="text-slate-200">{mail.recipientEmail}</strong></span>
                                <span>{new Date(mail.sentAt).toLocaleTimeString()}</span>
                              </div>
                              <p className="text-white text-xs font-bold">{mail.subject}</p>
                              <div className="flex items-center justify-between bg-slate-950 p-2 rounded-lg border border-slate-800">
                                <div>
                                  <span className="text-slate-400 text-[10px] block">6-DIGIT PIN:</span>
                                  <span className="text-orange-400 font-mono font-bold text-base tracking-widest">{mail.pin}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(mail.pin);
                                      setCodeCopiedToast(true);
                                      setTimeout(() => setCodeCopiedToast(false), 2000);
                                    }}
                                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] flex items-center gap-1 cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3 text-amber-400" />
                                    <span>{codeCopiedToast ? 'Copied' : 'Copy'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOtpCode(mail.pin);
                                      setShowEmailInboxSimulator(false);
                                    }}
                                    className="px-2.5 py-1 rounded bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                                  >
                                    Auto-fill
                                  </button>
                                </div>
                              </div>
                              <div className="pt-1">
                                <a
                                  href={mail.verificationLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[11px] text-cyan-400 hover:underline flex items-center gap-1"
                                >
                                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Test Magic Link: {mail.verificationLink}</span>
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-3 bg-slate-900 rounded-xl text-center text-slate-400 text-xs">
                          No captured emails yet. Click 'Resend Code Now' to dispatch one.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {errorMessage && verificationState !== 'invalid' && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 font-mono text-center">
                    {errorMessage}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthStep('credentials');
                      setErrorMessage(null);
                    }}
                    className="text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to credentials</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResendCode}
                    disabled={resendCountdown > 0}
                    className="text-orange-400 hover:text-orange-300 disabled:text-slate-600 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resendCountdown > 0 ? '' : 'text-orange-400'}`} />
                    <span>{resendCountdown > 0 ? `Resend Code in ${resendCountdown}s` : 'Resend Code Now'}</span>
                  </button>
                </div>

                <p className="text-[10px] text-slate-500 font-mono text-center px-2 flex items-center justify-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>
                    Note: Verification links generated in local development (localhost) must be opened on the machine running the server. Set <code className="text-amber-400">APP_BASE_URL</code> for your HTTPS domain.
                  </span>
                </p>

                <button
                  type="submit"
                  disabled={isSubmitting || otpCode.length < 6}
                  className="w-full py-3.5 px-6 rounded-2xl font-extrabold text-sm bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                      <span>Verifying &amp; Opening Workspace...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-slate-950" />
                      <span>Confirm Verification Code &amp; Enter Terminal</span>
                      <ArrowRight className="w-4 h-4 text-slate-950" />
                    </>
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      </main>

      {/* Footer with Legal Links */}
      <footer className="max-w-5xl mx-auto w-full pt-6 border-t border-slate-800/60 text-center text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-orange-400/80" />
          <span>Local-First Algorithmic Trading Workspace &bull; Paper Mode Default</span>
        </div>
        <nav aria-label="Gateway legal links" className="flex items-center gap-4 text-[11px] text-slate-400">
          <a
            href="/privacy"
            onClick={(e) => {
              if (onOpenLegal) {
                e.preventDefault();
                onOpenLegal('privacy');
              }
            }}
            className="hover:text-amber-300 underline-offset-4 hover:underline transition-colors duration-150"
          >
            Privacy Policy
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              if (onOpenLegal) {
                e.preventDefault();
                onOpenLegal('terms');
              }
            }}
            className="hover:text-amber-300 underline-offset-4 hover:underline transition-colors duration-150"
          >
            Terms &amp; Conditions
          </a>
          <span className="text-slate-500 hidden md:inline">Zero cloud key retention</span>
        </nav>
      </footer>
    </div>
  );
};

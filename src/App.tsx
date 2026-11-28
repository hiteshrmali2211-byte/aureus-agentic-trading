/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, loginWithGoogle, logoutUser, handleFirestoreError, OperationType } from './firebase.ts';
import { ActiveTab, Strategy, ResearchReport } from './types/index.ts';
import { Navbar } from './components/Navbar.tsx';
import { FlagshipReportView } from './components/FlagshipReportView.tsx';
import { AutonomousResearchView } from './components/AutonomousResearchView.tsx';
import { Mql5StudioView } from './components/Mql5StudioView.tsx';
import { BacktestSimulatorView } from './components/BacktestSimulatorView.tsx';
import { QuantChatbotView } from './components/QuantChatbotView.tsx';
import { SavedStrategiesModal } from './components/SavedStrategiesModal.tsx';
import { MT5AccountsView } from './components/MT5AccountsView.tsx';
import { LiveMarketsView } from './components/LiveMarketsView.tsx';
import { AgenticSwarmAutomationView } from './components/AgenticSwarmAutomationView.tsx';
import { IndianFnOScalperView } from './components/IndianFnOScalperView.tsx';
import { OrderFlowAndBlastRadarView } from './components/OrderFlowAndBlastRadarView.tsx';
import { StrategyPromptSynthesizerView } from './components/StrategyPromptSynthesizerView.tsx';
import { RlModelSimulatorView } from './components/RlModelSimulatorView.tsx';
import { AuthGatewayView } from './components/AuthGatewayView.tsx';
import { MarketLoginModal } from './components/MarketLoginModal.tsx';
import { BrokerConnectionExecutionModal } from './components/BrokerConnectionExecutionModal.tsx';
import { SessionAuditDrawer } from './components/SessionAuditDrawer.tsx';
import { UserProfileSettingsModal } from './components/UserProfileSettingsModal.tsx';
import { SystemOverviewModal } from './components/SystemOverviewModal.tsx';
import { LegalDocumentView, LegalDocType } from './components/LegalDocumentView.tsx';
import {
  TradingSession,
  getActiveSession,
  getAllSessionActivities,
  logSessionActivity,
  createSession,
  getSavedCredentials,
  ActivityAction,
  subscribeToActivities,
} from './utils/sessionManager.ts';
import { parseJsonResponse } from './utils/safeFetchJson.ts';
import { FLAGSHIP_MQL5_CODE, StrategyPreset, DEFAULT_PRESETS } from './data/flagshipReport.ts';
import { DEFAULT_INDIAN_PRESETS } from './data/indianStrategyPresets.ts';
import { Database, Shield } from 'lucide-react';
import {
  type ThemeMode,
  applyThemeToDocument,
  loadStoredThemeMode,
  saveStoredThemeMode,
} from './utils/themeManager.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('indian-fno');
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadStoredThemeMode());

  useEffect(() => {
    applyThemeToDocument(themeMode);
    saveStoredThemeMode(themeMode);
  }, [themeMode]);

  // Gateway session check state: verifies with backend /api/auth/session on mount
  const [isGatewayPassed, setIsGatewayPassed] = useState<boolean>(false);
  const [sessionChecking, setSessionChecking] = useState<boolean>(true);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = window.location.pathname.toLowerCase();
    if (p === '/privacy' || p === '/privacy-policy') return 'privacy';
    if (p === '/terms' || p === '/terms-and-conditions') return 'terms';
    return null;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const p = window.location.pathname.toLowerCase();
      if (p === '/privacy' || p === '/privacy-policy') setLegalDoc('privacy');
      else if (p === '/terms' || p === '/terms-and-conditions') setLegalDoc('terms');
      else setLegalDoc(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openLegalDoc = (doc: LegalDocType) => {
    setLegalDoc(doc);
    if (typeof window !== 'undefined') {
      const targetPath = doc === 'privacy' ? '/privacy' : '/terms';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const closeLegalDoc = () => {
    setLegalDoc(null);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/');
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  // Dynamic Strategy Registry (available in MQL5 EA Studio, Quant Simulator, and Indian F&O Cockpit)
  const [strategies, setStrategies] = useState<StrategyPreset[]>(() => {
    try {
      const stored = localStorage.getItem('aureus_strategies_registry');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_INDIAN_PRESETS;
  });

  const [selectedStrategyId, setSelectedStrategyId] = useState<string>(DEFAULT_INDIAN_PRESETS[0].id);

  // Sync strategies to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('aureus_strategies_registry', JSON.stringify(strategies));
    } catch {}
  }, [strategies]);

  const handleAddStrategy = (newStrategy: StrategyPreset) => {
    setStrategies((prev) => {
      const filtered = prev.filter((s) => s.id !== newStrategy.id);
      return [newStrategy, ...filtered];
    });
    setSelectedStrategyId(newStrategy.id);
    setCurrentMql5Code(newStrategy.mql5Code);
    setStrategyTitle(newStrategy.name);
    setSimParams({
      riskPercent: newStrategy.parameters.riskPercent,
      atrSlMultiplier: newStrategy.parameters.atrSlMultiplier,
      atrTpMultiplier: newStrategy.parameters.atrTpMultiplier,
    });
    logSessionActivity({
      action: 'STRATEGY_CREATED',
      title: `Created Strategy: ${newStrategy.name}`,
      description: `Registered algorithmic strategy preset with ${newStrategy.timeframe} timeframe and risk parameters.`,
      metadata: { id: newStrategy.id, timeframe: newStrategy.timeframe },
    });
    setActivityCount(getAllSessionActivities().length);
  };

  const handleDeleteStrategy = (stratId: string) => {
    setStrategies((prev) => {
      const updated = prev.filter((s) => s.id !== stratId);
      if (selectedStrategyId === stratId && updated.length > 0) {
        setSelectedStrategyId(updated[0].id);
        setCurrentMql5Code(updated[0].mql5Code);
        setStrategyTitle(updated[0].name);
        setSimParams({
          riskPercent: updated[0].parameters.riskPercent,
          atrSlMultiplier: updated[0].parameters.atrSlMultiplier,
          atrTpMultiplier: updated[0].parameters.atrTpMultiplier,
        });
      }
      return updated.length > 0 ? updated : DEFAULT_PRESETS;
    });
    logSessionActivity({
      action: 'STRATEGY_DELETED',
      title: 'Strategy Removed',
      description: `Deleted strategy ID ${stratId} from workstation registry.`,
      metadata: { id: stratId },
    });
    setActivityCount(getAllSessionActivities().length);
  };

  const handleSelectStrategy = (stratId: string) => {
    setSelectedStrategyId(stratId);
    const found = strategies.find((s) => s.id === stratId);
    if (found) {
      setCurrentMql5Code(found.mql5Code);
      setStrategyTitle(found.name);
      setSimParams({
        riskPercent: found.parameters.riskPercent,
        atrSlMultiplier: found.parameters.atrSlMultiplier,
        atrTpMultiplier: found.parameters.atrTpMultiplier,
      });
      logSessionActivity({
        action: 'STRATEGY_SELECTED',
        title: `Loaded: ${found.name}`,
        description: `Loaded ${found.name} into MQL5 Studio and Simulator.`,
        metadata: { id: stratId },
      });
      setActivityCount(getAllSessionActivities().length);
    }
  };

  // MQL5 Studio state
  const [currentMql5Code, setCurrentMql5Code] = useState(FLAGSHIP_MQL5_CODE);
  const [strategyTitle, setStrategyTitle] = useState('Aureus London/NY Overlap HFT Scalper');

  // Simulator params state
  const [simParams, setSimParams] = useState({
    riskPercent: 1.0,
    atrSlMultiplier: 1.5,
    atrTpMultiplier: 2.8,
  });

  // Modals state
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [marketLoginOpen, setMarketLoginOpen] = useState(false);
  const [sessionAuditOpen, setSessionAuditOpen] = useState(false);
  const [brokerSettingsOpen, setBrokerSettingsOpen] = useState(false);
  const [profileSettingsOpen, setProfileSettingsOpen] = useState(false);
  const [systemOverviewOpen, setSystemOverviewOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aureus_system_overview_seen') !== 'true';
    } catch {
      return false;
    }
  });
  const [deployedScalperStrategy, setDeployedScalperStrategy] = useState<StrategyPreset | null>(null);
  const [rebalancerStrategy, setRebalancerStrategy] = useState<StrategyPreset | null>(null);
  const [brokerGatewayStatus, setBrokerGatewayStatus] = useState<{
    broker: string;
    clientCode: string;
    connected: boolean;
    mode: 'PAPER' | 'LIVE';
    feedAuthenticated: boolean;
    hasApiKey: boolean;
    liveFeedReason?: string;
  }>({
    broker: 'FLATTRADE',
    clientCode: 'FT_PAPER',
    connected: false,
    mode: 'PAPER',
    feedAuthenticated: false,
    hasApiKey: false,
  });

  useEffect(() => {
    let active = true;
    const refreshBrokerStatus = () => {
      fetch('/api/broker/status')
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!active || !json?.data) return;
          const d = json.data;
          setBrokerGatewayStatus({
            broker: d.brokerType || 'FLATTRADE',
            clientCode: d.clientId || 'FT_PAPER',
            connected: d.sessionStatus === 'ACTIVE',
            mode: d.mode === 'LIVE' ? 'LIVE' : 'PAPER',
            feedAuthenticated: Boolean(d.feedAuthenticated),
            hasApiKey: Boolean(d.hasApiKey),
            liveFeedReason: d.liveFeedReason,
          });
        })
        .catch(() => {});
    };

    refreshBrokerStatus();

    if (typeof window !== 'undefined' && window.location.search.includes('broker_auth=success')) {
      setActiveTab('indian-fno');
      refreshBrokerStatus();
      window.history.replaceState({}, '', window.location.pathname || '/');
    }

    return () => {
      active = false;
    };
  }, []);

  // Institutional Trading Session & Audit Trail State
  const [activeSession, setActiveSession] = useState<TradingSession | null>(() => {
    const existing = getActiveSession();
    if (existing) return existing;
    const vault = getSavedCredentials();
    if (vault.indian && vault.indian.rememberMe) {
      return createSession('indian', vault.indian.clientCode || 'ZR5921', vault.indian.broker || 'Zerodha Kite Connect', {
        displayName: `NSE/BSE • ${vault.indian.clientCode || 'ZR5921'} (${(vault.indian.broker || 'Zerodha').split(' ')[0]})`,
      });
    }
    if (vault.forex && vault.forex.rememberMe) {
      return createSession('forex', vault.forex.loginId || '5092144', vault.forex.brokerServer || 'MetaQuotes-Demo', {
        displayName: `MT5 • ${vault.forex.loginId || '5092144'} [${(vault.forex.brokerServer || 'MetaQuotes').split('-')[0]}]`,
      });
    }
    // Default initial session is strictly Indian market (Zerodha Kite Connect)
    return createSession('indian', 'ZR5921', 'Zerodha Kite Connect', {
      displayName: 'NSE/BSE • ZR5921 (Zerodha)',
    });
  });

  const isIndianMode = activeSession ? activeSession.marketType === 'indian' : true;

  // Strict isolation: Enforce zero foreign / MT5 leakage when in Indian mode, and vice versa
  useEffect(() => {
    if (isIndianMode) {
      if (['flagship', 'mql5', 'mt5'].includes(activeTab)) {
        setActiveTab('indian-fno');
      }
    } else {
      if (activeTab === 'indian-fno') {
        setActiveTab('flagship');
      }
    }
  }, [isIndianMode, activeTab]);

  const [activityCount, setActivityCount] = useState<number>(() => getAllSessionActivities().length);

  const trackActivity = (
    action: ActivityAction,
    title: string,
    description: string,
    metadata?: Record<string, any>
  ) => {
    logSessionActivity({
      sessionId: activeSession?.sessionId,
      marketType: activeSession?.marketType,
      action,
      title,
      description,
      metadata,
    });
    setActivityCount(getAllSessionActivities().length);
  };

  // Keep activityCount reactive across all views
  useEffect(() => {
    const unsub = subscribeToActivities((count) => {
      setActivityCount(count);
    });
    return () => unsub();
  }, []);

  // Verify server session on load
  useEffect(() => {
    const storedSessionId = typeof window !== 'undefined' ? localStorage.getItem('aureus_session_id') : null;
    const headers: Record<string, string> = {};
    if (storedSessionId) {
      headers['x-session-id'] = storedSessionId;
    }

    fetch('/api/auth/session?quiet=1', {
      credentials: 'include',
      headers,
    })
      .then(async (res) => {
        if (res.status === 401) {
          // Explicit 401 Unauthorized: user is unauthenticated
          setIsGatewayPassed(false);
          setActiveSession(null);
          try {
            localStorage.removeItem('aureus_session_id');
            localStorage.removeItem('aureus_portal_gateway_authenticated');
          } catch {}
          return null;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const parsed = await parseJsonResponse(res);
        if (!parsed.isJson) {
          throw new Error(parsed.errorMessage || 'Unexpected non-JSON session response');
        }
        return parsed.data;
      })
      .then((data) => {
        if (data && data.authenticated && data.user && data.user.emailVerified) {
          if (data.sessionId) {
            try {
              localStorage.setItem('aureus_session_id', data.sessionId);
            } catch {}
          }
          setIsGatewayPassed(true);
          const saved = getActiveSession();
          if (!saved) {
            const newSession = createSession('indian', 'ZR5921', 'Zerodha Kite Connect', {
              displayName: `NSE/BSE • ${data.user.name || 'Trader'}`,
              metadata: {
                registeredName: data.user.name,
                email: data.user.email,
                isEmailVerified: true,
              },
            });
            setActiveSession(newSession);
          }
        } else if (data) {
          setIsGatewayPassed(false);
          setActiveSession(null);
          try {
            localStorage.removeItem('aureus_session_id');
            localStorage.removeItem('aureus_portal_gateway_authenticated');
          } catch {}
        }
      })
      .catch((err) => {
        console.warn('Session verification fallback:', err?.message || err);
        setIsGatewayPassed(false);
        setActiveSession(null);
      })
      .finally(() => {
        setSessionChecking(false);
      });
  }, []);

  // Track Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      await loginWithGoogle();
    } catch (e) {
      console.error(e);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch (e) {
      console.error(e);
    }
  };

  // Cloud Persistence Helpers (strictly aligned with firestore.rules bounds)
  const handleSaveStrategyToCloud = async (
    title: string,
    category: string,
    timeframe: string,
    mql5Snippet: string,
    meta?: {
      description?: string;
      winRate?: number;
      profitFactor?: number;
      sharpeRatio?: number;
      maxDrawdown?: number;
    }
  ) => {
    if (!user) throw new Error('Please sign in with Google in the top bar before saving strategies to Firestore.');
    const stratId = `strat-${Date.now()}`;
    const clampStr = (val: string | undefined, max: number, fallback: string) => {
      const clean = (val || '').trim();
      return (clean || fallback).slice(0, max);
    };
    const finiteNum = (n: unknown, fallback: number) =>
      typeof n === 'number' && Number.isFinite(n) ? Number(n.toFixed(2)) : fallback;

    const payload = {
      id: stratId,
      userId: user.uid,
      title: clampStr(title, 150, 'Untitled Strategy'),
      description: clampStr(meta?.description, 1000, 'Synthesized quantitative strategy in Aureus Studio'),
      category: clampStr(category, 64, 'NSE/BSE Multi-Regime Alpha'),
      timeframe: clampStr(timeframe, 32, 'M1'),
      mql5Snippet: clampStr(mql5Snippet, 30000, '# Empty strategy spec'),
      winRate: finiteNum(meta?.winRate, 0),
      profitFactor: finiteNum(meta?.profitFactor, 0),
      sharpeRatio: finiteNum(meta?.sharpeRatio, 0),
      maxDrawdown: finiteNum(meta?.maxDrawdown, 0),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'strategies', stratId), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `strategies/${stratId}`);
      throw error;
    }
  };

  const handleSaveReportToCloud = async (
    topic: string,
    summary: string,
    fullReport: string,
    meta?: { modelUsed?: string; sourcesScanned?: number }
  ) => {
    if (!user) throw new Error('Please sign in with Google in the top bar before saving research reports to Firestore.');
    const reportId = `rep-${Date.now()}`;
    const clampStr = (val: string | undefined, max: number, fallback: string) => {
      const clean = (val || '').trim();
      return (clean || fallback).slice(0, max);
    };
    const payload = {
      id: reportId,
      userId: user.uid,
      topic: clampStr(topic, 256, 'Quantitative Strategy Research'),
      modelUsed: clampStr(meta?.modelUsed, 64, 'gemini-4-hydrogen'),
      summary: clampStr(summary, 2000, 'Quantitative research monograph summary.'),
      fullReport: clampStr(fullReport, 50000, '# Research Report'),
      sourcesScanned: typeof meta?.sourcesScanned === 'number' && Number.isFinite(meta.sourcesScanned) ? meta.sourcesScanned : 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'research_reports', reportId), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `research_reports/${reportId}`);
      throw error;
    }
  };

  const handleSaveChatMessageToCloud = async (
    role: string,
    content: string,
    model: string
  ) => {
    if (!user) return;
    const msgId = `msg-${Date.now()}`;
    const payload = {
      id: msgId,
      userId: user.uid,
      role: role === 'user' ? 'user' : 'model',
      content,
      model,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'chat_messages', msgId), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chat_messages/${msgId}`);
    }
  };

  const handleSelectPreset = (preset: StrategyPreset) => {
    setCurrentMql5Code(preset.mql5Code);
    setStrategyTitle(preset.name);
    setSimParams({
      riskPercent: preset.parameters.riskPercent,
      atrSlMultiplier: preset.parameters.atrSlMultiplier,
      atrTpMultiplier: preset.parameters.atrTpMultiplier,
    });
    setActiveTab('simulator');
  };

  const handleOpenMql5WithCode = (code: string, title: string) => {
    setCurrentMql5Code(code);
    setStrategyTitle(title);
    setActiveTab('mql5');
  };

  const handleSendToSimulator = (params: any) => {
    setSimParams({
      riskPercent: params.riskPercent || 1.0,
      atrSlMultiplier: params.atrSlMultiplier || 1.5,
      atrTpMultiplier: params.atrTpMultiplier || 2.8,
    });
    setActiveTab('simulator');
  };

  // Dedicated Legal Pages (/privacy and /terms) accessible before and after authentication
  if (legalDoc) {
    return (
      <LegalDocumentView
        docType={legalDoc}
        onChangeDoc={openLegalDoc}
        onClose={closeLegalDoc}
      />
    );
  }

  // Check session loading state
  if (sessionChecking) {
    return (
      <div className="min-h-screen bg-[var(--app-canvas-deep)] flex flex-col items-center justify-center font-mono text-slate-300">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
          <span className="text-sm font-semibold tracking-wider text-amber-400">AUTHENTICATING SECURE SESSION...</span>
        </div>
      </div>
    );
  }

  // Requirement 5: Start app from dedicated Registration / Portal Gateway page
  if (!isGatewayPassed) {
    return (
      <AuthGatewayView
        onCompleteAuth={(newSession, _profile) => {
          setActiveSession(newSession);
          setIsGatewayPassed(true);
          try {
            localStorage.setItem('aureus_portal_gateway_authenticated', 'true');
          } catch {}
          setSystemOverviewOpen(true);
          if (newSession.marketType === 'indian') {
            setActiveTab('indian-fno');
          } else {
            setActiveTab('flagship');
          }
          trackActivity(
            'SESSION_LOGIN',
            `Gateway Auth: ${newSession.displayName}`,
            `Connected to ${newSession.marketType} exchange portal.`
          );
        }}
        onGoogleLogin={handleLogin}
        onOpenLegal={openLegalDoc}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--app-canvas)] text-slate-100 flex flex-col font-sans selection:bg-amber-500/30 selection:text-amber-200">
      <Navbar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          trackActivity('LIVE_TICKER_VIEWED', `Navigated to ${tab.toUpperCase()} Tab`, `Workspace tab switched to ${tab}`);
        }}
        user={user}
        onLogin={handleLogin}
        onLogout={handleLogout}
        authLoading={authLoading}
        activeSession={activeSession}
        onOpenMarketLogin={() => setMarketLoginOpen(true)}
        onOpenSessionAudit={() => setSessionAuditOpen(true)}
        onOpenBrokerSettings={() => setBrokerSettingsOpen(true)}
        onOpenSettingsModal={() => setProfileSettingsOpen(true)}
        activityCount={activityCount}
        feedAuthenticated={brokerGatewayStatus.feedAuthenticated}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
        onSignOutGateway={async () => {
          const storedSessionId = typeof window !== 'undefined' ? localStorage.getItem('aureus_session_id') : null;
          try {
            await fetch('/api/auth/logout', {
              method: 'POST',
              credentials: 'include',
              headers: storedSessionId ? { 'x-session-id': storedSessionId } : {},
            });
          } catch {}
          try {
            localStorage.removeItem('aureus_session_id');
            localStorage.removeItem('aureus_portal_gateway_authenticated');
          } catch {}
          setIsGatewayPassed(false);
          setActiveSession(null);
        }}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {/* Floating Cloud Library Shortcut */}
        {user && (
          <div className="flex justify-end mb-4">
            <button
              onClick={() => setSavedModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-amber-300 border border-slate-800 hover:border-amber-500/30 transition-all cursor-pointer shadow-md"
            >
              <Database className="w-3.5 h-3.5 text-amber-400" />
              <span>Saved Strategies & Reports</span>
            </button>
          </div>
        )}

        {/* FOREX / MT5 ONLY VIEWS - Completely omitted when in Indian Mode */}
        {!isIndianMode && (
          <>
            <div className={activeTab === 'flagship' ? 'block' : 'hidden'}>
              <FlagshipReportView
                onSelectPreset={handleSelectPreset}
                onOpenMql5WithCode={handleOpenMql5WithCode}
                user={user}
                onSaveReportToCloud={handleSaveReportToCloud}
              />
            </div>

            <div className={activeTab === 'mql5' ? 'block' : 'hidden'}>
              <Mql5StudioView
                currentCode={currentMql5Code}
                strategyTitle={strategyTitle}
                strategies={strategies}
                selectedStrategyId={selectedStrategyId}
                onSelectStrategy={handleSelectStrategy}
                onDeleteStrategy={handleDeleteStrategy}
                onAddStrategy={handleAddStrategy}
                onCodeChange={setCurrentMql5Code}
                onSendToSimulator={handleSendToSimulator}
                user={user}
                onSaveStrategyToCloud={handleSaveStrategyToCloud}
              />
            </div>

            <div className={activeTab === 'mt5' ? 'block' : 'hidden'}>
              <MT5AccountsView
                user={user}
                onLogin={handleLogin}
                activeStrategyTitle={strategyTitle}
                currentStrategyCode={currentMql5Code}
                onImportCodeToStudio={(code, title) => handleOpenMql5WithCode(code, title)}
                onSendToSimulator={(params) => {
                  setSimParams({
                    riskPercent: 1.0,
                    atrSlMultiplier: 1.5,
                    atrTpMultiplier: 2.8,
                  });
                  setActiveTab('simulator');
                }}
                onOpenMql5={() => setActiveTab('mql5')}
              />
            </div>
          </>
        )}

        {/* INDIAN F&O ONLY VIEW - Completely omitted when in Forex Mode */}
        {isIndianMode && (
          <div className={activeTab === 'indian-fno' ? 'block' : 'hidden'}>
            <IndianFnOScalperView
              deployedStrategy={deployedScalperStrategy}
              onClearDeployedStrategy={() => setDeployedScalperStrategy(null)}
              onNavigateToSynthesizer={() => setActiveTab('strategy-synthesizer')}
              onNavigateToSimulator={() => setActiveTab('simulator')}
              onNavigateToMql5={() => setActiveTab('simulator')}
              onOpenBrokerSettings={() => setBrokerSettingsOpen(true)}
              configuredBroker={brokerGatewayStatus.broker}
              configuredClientCode={brokerGatewayStatus.clientCode}
              brokerConnectedStatus={brokerGatewayStatus.connected}
              configuredBrokerMode={brokerGatewayStatus.mode}
              feedAuthenticated={brokerGatewayStatus.feedAuthenticated}
              hasBrokerApiKey={brokerGatewayStatus.hasApiKey}
              liveFeedReason={brokerGatewayStatus.liveFeedReason}
            />
          </div>
        )}

        {/* INDIAN F&O ONLY: ORDER FLOW FOOTPRINT & TOP 10 BLAST RADAR (REQUIREMENT 2) */}
        {isIndianMode && (
          <div className={activeTab === 'order-flow-blasts' ? 'block' : 'hidden'}>
            <OrderFlowAndBlastRadarView
              onOpenBrokerSettings={() => setBrokerSettingsOpen(true)}
              onSendToSimulator={(params) => {
                handleSendToSimulator(params);
              }}
              onDeployToScalper={(stock) => {
                setStrategyTitle(`${stock.ticker} ATH Record Breakout Scalper`);
                setActiveTab('indian-fno');
              }}
            />
          </div>
        )}

        {/* STRATEGY PROMPT SYNTHESIZER & CODE LAB (REQUIREMENTS 4 & 6) */}
        <div className={activeTab === 'strategy-synthesizer' ? 'block' : 'hidden'}>
          <StrategyPromptSynthesizerView
            isIndianMarket={isIndianMode}
            user={user}
            onSendToSimulator={(strategy) => {
              handleAddStrategy(strategy);
              setActiveTab('simulator');
            }}
            onDeployToScalper={(strategy) => {
              handleAddStrategy(strategy);
              setDeployedScalperStrategy(strategy);
              setActiveTab('indian-fno');
              if (typeof window !== 'undefined') {
                window.scrollTo({ top: 0, behavior: 'auto' });
              }
            }}
            onSendToRebalancer={(strategy) => {
              setRebalancerStrategy(strategy);
              setSimParams({
                riskPercent: strategy.parameters.riskPercent,
                atrSlMultiplier: strategy.parameters.atrSlMultiplier,
                atrTpMultiplier: strategy.parameters.atrTpMultiplier,
              });
              setActiveTab('swarm');
            }}
            onSaveToCloud={(strategy) =>
              handleSaveStrategyToCloud(
                strategy.name,
                strategy.category,
                strategy.timeframe,
                strategy.mql5Code,
                {
                  description: strategy.description,
                  winRate: strategy.winRate,
                  profitFactor: strategy.profitFactor,
                  sharpeRatio: strategy.sharpeRatio,
                  maxDrawdown: strategy.maxDrawdown,
                }
              )
            }
          />
        </div>

        {/* SHARED VIEWS (MARKET-AWARE BASED ON activeSession.marketType) */}
        <div className={activeTab === 'research' ? 'block' : 'hidden'}>
          <AutonomousResearchView
            isIndianMarket={isIndianMode}
            onOpenMql5WithCode={handleOpenMql5WithCode}
            onAddStrategy={handleAddStrategy}
            user={user}
            onSaveReportToCloud={handleSaveReportToCloud}
          />
        </div>

        <div className={activeTab === 'simulator' ? 'block' : 'hidden'}>
          <BacktestSimulatorView
            isIndianMarket={isIndianMode}
            initialRiskPercent={simParams.riskPercent}
            initialAtrSl={simParams.atrSlMultiplier}
            initialAtrTp={simParams.atrTpMultiplier}
            strategyTitle={strategyTitle}
            strategies={strategies}
            selectedStrategyId={selectedStrategyId}
            onSelectStrategy={handleSelectStrategy}
            onDeleteStrategy={handleDeleteStrategy}
            onAddStrategy={handleAddStrategy}
            onDeployToScalper={(strategy) => {
              handleAddStrategy(strategy);
              setDeployedScalperStrategy(strategy);
              setActiveTab('indian-fno');
            }}
            onOpenMql5WithCode={handleOpenMql5WithCode}
            onNavigateToAccounts={() => setActiveTab(isIndianMode ? 'indian-fno' : 'mt5')}
            onNavigateToSwarm={() => setActiveTab('swarm')}
          />
        </div>

        {activeTab === 'rl-simulator' && (
          <RlModelSimulatorView
            isIndianMarket={isIndianMode}
            onNavigateToStandardSimulator={() => setActiveTab('simulator')}
          />
        )}

        <div className={activeTab === 'markets' ? 'block' : 'hidden'}>
          <LiveMarketsView
            isIndianMarket={isIndianMode}
            onSelectAssetForAlgo={(asset) => {
              setStrategyTitle(`${asset.symbol} Quantitative Momentum Scalper`);
              setActiveTab(isIndianMode ? 'indian-fno' : 'mql5');
            }}
            onSendToSimulator={(params) => {
              setSimParams({
                riskPercent: params.riskPercent,
                atrSlMultiplier: params.atrSlMultiplier,
                atrTpMultiplier: params.atrTpMultiplier,
              });
              setActiveTab('simulator');
            }}
            onNavigateToIndianScalper={() => setActiveTab('indian-fno')}
          />
        </div>

        <div className={activeTab === 'chat' ? 'block' : 'hidden'}>
          <QuantChatbotView
            isIndianMarket={isIndianMode}
            user={user}
            onSaveMessageToCloud={handleSaveChatMessageToCloud}
            onSendCodeToStudio={(code) => handleOpenMql5WithCode(code, 'Custom Generated EA')}
          />
        </div>

        <div className={activeTab === 'swarm' ? 'block' : 'hidden'}>
          <AgenticSwarmAutomationView
            isIndianMarket={isIndianMode}
            incomingStrategy={rebalancerStrategy}
            currentSlMultiplier={simParams.atrSlMultiplier}
            currentTpMultiplier={simParams.atrTpMultiplier}
            onApplyStrategyParameters={(params) => {
              setSimParams({
                riskPercent: params.riskPercent,
                atrSlMultiplier: params.atrSlMultiplier,
                atrTpMultiplier: params.atrTpMultiplier,
              });
            }}
            onDeployToScalper={(strategy) => {
              handleAddStrategy(strategy);
              setDeployedScalperStrategy(strategy);
              setActiveTab('indian-fno');
            }}
            onNavigateToSimulator={() => setActiveTab('simulator')}
            onNavigateToMql5={() => setActiveTab(isIndianMode ? 'indian-fno' : 'mql5')}
          />
        </div>

      </main>

      {/* Saved Cloud Library Modal */}
      <SavedStrategiesModal
        isOpen={savedModalOpen}
        onClose={() => setSavedModalOpen(false)}
        user={user}
        onSelectStrategy={(strat) => {
          setCurrentMql5Code(strat.mql5Snippet);
          setStrategyTitle(strat.title);
          setActiveTab(isIndianMode ? 'strategy-synthesizer' : 'mql5');
        }}
        onSelectReport={(_rep) => {
          setActiveTab('research');
        }}
      />

      {/* Institutional Market Login Portal */}
      <MarketLoginModal
        isOpen={marketLoginOpen}
        onClose={() => setMarketLoginOpen(false)}
        onLoginSuccess={(newSession) => {
          setActiveSession(newSession);
          setActivityCount(getAllSessionActivities().length);
          if (newSession.marketType === 'indian') {
            setActiveTab('indian-fno');
          } else {
            setActiveTab('flagship');
          }
        }}
        defaultMarket={activeSession?.marketType || 'indian'}
      />

      {/* Session Audit & Activity Memory Drawer */}
      <SessionAuditDrawer
        isOpen={sessionAuditOpen}
        onClose={() => setSessionAuditOpen(false)}
        activeSession={activeSession}
        onSwitchMarketRequest={() => {
          setSessionAuditOpen(false);
          setMarketLoginOpen(true);
        }}
        onSessionUpdated={(updatedSession) => {
          setActiveSession(updatedSession);
          setActivityCount(getAllSessionActivities().length);
        }}
      />

      {/* Indian Broker API & MCP Model Context Protocol Settings Modal */}
      <BrokerConnectionExecutionModal
        isOpen={brokerSettingsOpen}
        onClose={() => setBrokerSettingsOpen(false)}
        onCredentialsUpdated={(creds: any) => {
          const nextBroker = creds?.broker || creds?.brokerType || 'FLATTRADE';
          const nextClient = creds?.clientCode || creds?.clientId || 'FT_PAPER';
          const isConnected = creds?.sessionStatus ? creds.sessionStatus === 'ACTIVE' : true;
          const nextMode: 'PAPER' | 'LIVE' = creds?.mode === 'LIVE' ? 'LIVE' : 'PAPER';
          setBrokerGatewayStatus({
            broker: nextBroker,
            clientCode: nextClient,
            connected: isConnected,
            mode: nextMode,
            feedAuthenticated: Boolean(creds?.feedAuthenticated),
            hasApiKey: Boolean(creds?.hasApiKey ?? brokerGatewayStatus.hasApiKey),
            liveFeedReason: creds?.liveFeedReason,
          });
          trackActivity(
            'SETTINGS_UPDATED',
            `Broker API ${isConnected ? 'Connected' : 'Updated'}: ${nextBroker}`,
            `Mode: ${nextMode} | Live Feed: ${creds?.feedAuthenticated ? 'ACTIVE' : 'PENDING'} | Active UCC: ${nextClient}`
          );
        }}
      />

      {/* User Profile & Trader Settings Modal (Circular Avatar Click) */}
      <UserProfileSettingsModal
        isOpen={profileSettingsOpen}
        onClose={() => setProfileSettingsOpen(false)}
        user={user}
        activeSession={activeSession}
        activityCount={activityCount}
        onOpenMarketLogin={() => {
          setProfileSettingsOpen(false);
          setMarketLoginOpen(true);
        }}
        onOpenSessionAudit={() => {
          setProfileSettingsOpen(false);
          setSessionAuditOpen(true);
        }}
        onOpenBrokerSettings={() => {
          setProfileSettingsOpen(false);
          setBrokerSettingsOpen(true);
        }}
        onSignOutGateway={() => {
          setProfileSettingsOpen(false);
          try {
            localStorage.removeItem('aureus_portal_gateway_authenticated');
          } catch {}
          setIsGatewayPassed(false);
        }}
        onLogout={() => {
          setProfileSettingsOpen(false);
          handleLogout();
        }}
        onOpenOverviewTour={() => {
          setProfileSettingsOpen(false);
          setSystemOverviewOpen(true);
        }}
        currentMarketMode={isIndianMode ? 'indian' : 'forex'}
        onSwitchMarketMode={(mode) => {
          setProfileSettingsOpen(false);
          if (mode === 'indian') {
            setActiveTab('indian-fno');
          } else {
            setActiveTab('flagship');
          }
        }}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
      />

      {/* First-Time User System Overview Tour Modal */}
      <SystemOverviewModal
        isOpen={systemOverviewOpen}
        onClose={() => {
          setSystemOverviewOpen(false);
          try {
            localStorage.setItem('aureus_system_overview_seen', 'true');
          } catch {}
        }}
        onStartTrading={() => {
          setSystemOverviewOpen(false);
          try {
            localStorage.setItem('aureus_system_overview_seen', 'true');
          } catch {}
          if (!isIndianMode) {
            const indianSession = createSession('indian', 'ZR5921', 'Zerodha Kite Connect', {
              displayName: 'NSE/BSE • ZR5921 (Zerodha)',
            });
            setActiveSession(indianSession);
          }
          setActiveTab('indian-fno');
        }}
        onNavigateToTab={(tab: ActiveTab) => {
          setActiveTab(tab);
          setSystemOverviewOpen(false);
          try {
            localStorage.setItem('aureus_system_overview_seen', 'true');
          } catch {}
        }}
        isIndianMarket={isIndianMode}
      />

      {/* Footer with Legal Links */}
      <footer className="border-t border-slate-900 bg-slate-950 py-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <Shield className="w-4 h-4 text-amber-500/70" />
            <span className="font-semibold text-slate-300">
              {isIndianMode ? 'Aureus Indian Derivatives Workbench' : 'Aureus Quant Workbench'}
            </span>
            <span>&bull;</span>
            <span>
              {isIndianMode
                ? 'NSE / BSE Index Option Condition Runner (Paper Default)'
                : 'Spot Gold (XAUUSD) Strategy Research & Testing'}
            </span>
          </div>
          <nav aria-label="Footer legal links" className="flex flex-wrap items-center justify-center gap-4 text-[11px] font-mono">
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                openLegalDoc('privacy');
              }}
              className="text-slate-400 hover:text-amber-300 underline-offset-4 hover:underline transition-colors duration-150"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                openLegalDoc('terms');
              }}
              className="text-slate-400 hover:text-amber-300 underline-offset-4 hover:underline transition-colors duration-150"
            >
              Terms &amp; Conditions
            </a>
            <span className="text-slate-600 hidden sm:inline">|</span>
            <span className="text-slate-500">
              Simulation &amp; Paper Execution Default
            </span>
          </nav>
        </div>
      </footer>
    </div>
  );
}

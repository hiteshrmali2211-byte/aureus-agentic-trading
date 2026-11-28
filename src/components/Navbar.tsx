import React from 'react';
import { User } from 'firebase/auth';
import {
  FileText,
  Search,
  Code2,
  LineChart,
  MessageSquare,
  LogIn,
  LogOut,
  Shield,
  Activity,
  Server,
  Globe,
  Users,
  Flame,
  Sparkles,
  DoorOpen,
  Cpu,
} from 'lucide-react';
import { ActiveTab } from '../types/index.ts';
import { TradingSession } from '../utils/sessionManager.ts';
import { getIndianMarketSession } from '../utils/indianMarketStatus.ts';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';
import type { ThemeMode } from '../utils/themeManager.ts';
import { useLiveSpotsData } from '../services/market/marketStreamClient.ts';

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  user: User | null;
  onLogin: () => void;
  onLogout: () => void;
  authLoading: boolean;
  activeSession: TradingSession | null;
  onOpenMarketLogin: () => void;
  onOpenSessionAudit: () => void;
  activityCount: number;
  onSignOutGateway?: () => void;
  onOpenBrokerSettings?: () => void;
  onOpenSettingsModal: () => void;
  feedAuthenticated?: boolean;
  themeMode?: ThemeMode;
  onChangeTheme?: (mode: ThemeMode) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  user,
  onLogin,
  onLogout,
  authLoading,
  activeSession,
  onOpenMarketLogin,
  onOpenSessionAudit,
  activityCount,
  onSignOutGateway,
  onOpenBrokerSettings,
  onOpenSettingsModal,
  feedAuthenticated = false,
  themeMode = 'current',
  onChangeTheme,
}) => {
  const [marketViewMode, setMarketViewMode] = React.useState<'indian' | 'forex'>(() => {
    return activeSession?.marketType === 'indian' || activeTab === 'indian-fno' ? 'indian' : 'indian';
  });

  const [indianSession, setIndianSession] = React.useState(getIndianMarketSession());
  const streamSpots = useLiveSpotsData();

  // Periodically refresh market session status
  React.useEffect(() => {
    const timer = setInterval(() => {
      setIndianSession(getIndianMarketSession());
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  const streamFeedActive = feedAuthenticated || streamSpots.feedAuthenticated;
  const niftyLivePrice =
    streamSpots.spots.NIFTY?.price && streamSpots.spots.NIFTY.price > 0
      ? streamSpots.spots.NIFTY.price
      : null;
  const bankNiftyLivePrice =
    streamSpots.spots.BANKNIFTY?.price && streamSpots.spots.BANKNIFTY.price > 0
      ? streamSpots.spots.BANKNIFTY.price
      : null;
  const isWsLive = streamFeedActive && streamSpots.wsStatus === 'CONNECTED';

  // Sync mode if activeTab or activeSession changes
  React.useEffect(() => {
    if (activeTab === 'indian-fno' || activeSession?.marketType === 'indian') {
      setMarketViewMode('indian');
    }
  }, [activeTab, activeSession?.marketType]);

  const isIndianMode = activeSession ? activeSession.marketType === 'indian' : marketViewMode === 'indian';

  return (
    <header className="sticky top-0 z-50 bg-[var(--app-header)] backdrop-blur-md border-b border-amber-500/20 shadow-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Brand */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 cursor-pointer" onClick={() => setActiveTab(isIndianMode ? 'indian-fno' : 'flagship')}>
            <div className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-lg bg-gradient-to-tr from-amber-600 via-amber-400 to-yellow-200 p-[1px] shadow-lg shadow-amber-500/20">
              <div className="w-full h-full bg-[var(--app-canvas)] rounded-[7px] flex items-center justify-center">
                <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="font-bold tracking-wider text-sm sm:text-lg whitespace-nowrap text-transparent bg-clip-text bg-gradient-to-r from-amber-700 via-amber-600 to-orange-600 dark:from-amber-300 dark:via-amber-400 dark:to-yellow-100">
                  AUREUS
                </span>
                <span className={`text-[10px] sm:text-xs px-1.5 py-0.5 rounded font-mono border flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  isIndianMode 
                    ? 'bg-orange-500/10 text-orange-400 border-orange-500/30' 
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                }`}>
                  {isIndianMode ? 'NSE / BSE' : 'XAU / USD'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 hidden xl:block tracking-wide whitespace-nowrap">
                {isIndianMode ? 'Indian Derivatives & Condition Scalper' : 'XAU/USD Strategy & Backtest Workbench'}
              </p>
            </div>
          </div>

          {/* Live Market Microstructure Strip */}
          <div className="hidden lg:flex items-center gap-3 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800 text-xs shadow-inner tabular-nums whitespace-nowrap">
            {isIndianMode ? (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="relative flex h-2 w-2">
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${
                        isWsLive
                          ? 'bg-emerald-500'
                          : streamFeedActive
                          ? 'bg-amber-400'
                          : indianSession.isMarketOpen
                          ? 'bg-amber-400'
                          : 'bg-red-500'
                      }`}
                    />
                  </span>
                  <span className="text-slate-400 font-mono text-[11px]">NIFTY 50:</span>
                  <span className="font-mono font-bold text-amber-300 min-w-[78px] inline-block text-right">
                    {niftyLivePrice !== null
                      ? `₹${niftyLivePrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : 'N/A'}
                  </span>
                </div>
                <div className="h-3 w-px bg-slate-700" />
                <div className="flex items-center gap-1.5 text-slate-400">
                  <Activity className="w-3.5 h-3.5 text-orange-400" />
                  <span className="font-mono text-[11px]">BANKNIFTY:</span>
                  <span className="font-mono text-orange-300 font-medium min-w-[78px] inline-block text-right">
                    {bankNiftyLivePrice !== null
                      ? `₹${bankNiftyLivePrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : 'N/A'}
                  </span>
                </div>
                <div className="h-3 w-px bg-slate-700" />
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                      isWsLive
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : streamFeedActive
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : indianSession.isMarketOpen
                        ? 'bg-slate-800 text-amber-300 border border-slate-700'
                        : 'bg-red-500/15 text-red-300 border border-red-500/30'
                    }`}
                  >
                    {isWsLive
                      ? 'Flattrade WS Live'
                      : streamFeedActive
                      ? `Feed ${streamSpots.wsStatus}`
                      : indianSession.isMarketOpen
                      ? 'Market Open (Standby)'
                      : 'Feed Offline'}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono hidden xl:inline">
                    {indianSession.istTimeShort.replace('IST', '').trim()} IST
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="relative flex h-2 w-2">
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span className="text-slate-400 font-mono">SPOT:</span>
                  <span className="font-mono font-bold text-slate-100">$2,654.85</span>
                </div>
                <div className="h-3 w-px bg-slate-700" />
                <div className="flex items-center gap-1 text-slate-400">
                  <Activity className="w-3.5 h-3.5 text-amber-400" />
                  <span>Spread:</span>
                  <span className="font-mono text-amber-300 font-medium">1.8 pips ($0.18)</span>
                </div>
                <div className="h-3 w-px bg-slate-700" />
                <div className="text-[11px] text-emerald-400 font-mono">
                  London/NY Overlap Active
                </div>
              </>
            )}

          </div>

          {/* Action buttons, Theme Switcher & Circular Profile Avatar */}
          <div className="flex items-center gap-2 sm:gap-3">
            {onChangeTheme && (
              <ThemeSwitcher theme={themeMode} onChangeTheme={onChangeTheme} compactOnMobile />
            )}

            {/* Circular Profile Avatar Button */}
            {authLoading ? (
              <div className="w-9 h-9 rounded-full border-2 border-amber-500/30 border-t-amber-400 animate-spin" />
            ) : (
              <button
                onClick={onOpenSettingsModal}
                className="group relative flex items-center p-0.5 rounded-full hover:scale-105 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                title="Trader Profile & Settings (Account, Market Portal Switcher, Broker API & MCP, Logs, Logout)"
                aria-label="Trader Profile & Settings"
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-amber-500 via-orange-400 to-amber-300 p-[1.5px] shadow-lg shadow-amber-500/20 group-hover:shadow-amber-500/40 transition-shadow">
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Trader'}
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center font-mono font-bold text-xs text-amber-300 group-hover:bg-slate-900 transition-colors">
                      {((activeSession?.metadata?.registeredName || user?.displayName || user?.email || 'Arjun')[0]).toUpperCase()}
                    </div>
                  )}
                </div>

                {/* Status Dot */}
                <span className="absolute bottom-0 right-0 block h-3 w-3 rounded-full ring-2 ring-slate-950 bg-emerald-400 shadow-sm" />
              </button>
            )}
          </div>
        </div>

        {/* Tab Navigation Row */}
        <div className="flex items-center gap-1 overflow-x-auto py-2 scrollbar-none border-t border-slate-800/80">
          {isIndianMode ? (
            /* 100% PURE INDIAN MARKET TABS (NO FOREX, NO CRYPTO, NO MT5) */
            <>
              <button
                onClick={() => setActiveTab('indian-fno')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'indian-fno'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Activity className="w-3.5 h-3.5 text-orange-400" />
                <span>NIFTY/BANKNIFTY Scalper & Option Matrix</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-orange-500/20 text-orange-300 font-mono">Top 5 Strikes</span>
              </button>

              {/* REQUIREMENT 2: ORDER FLOW & TOP 10 BLAST STOCKS (DIRECTLY IN BETWEEN SCALPER & DALAL STREET SWARM) */}
              <button
                onClick={() => setActiveTab('order-flow-blasts')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'order-flow-blasts'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Flame className="w-3.5 h-3.5 text-orange-400" />
                <span>Order Flow & 10 Blast Stocks</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-orange-500/20 text-orange-300 font-mono">Footprint & ATH Records</span>
              </button>

              <button
                onClick={() => setActiveTab('swarm')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'swarm'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-orange-400" />
                <span>Dalal Street Agentic Swarm (NSE/BSE)</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-orange-500/20 text-orange-300 font-mono">6 Agents</span>
              </button>

              {/* REQUIREMENT 6: STRATEGY SYNTHESIZER & CODE LAB WITH 1-CLICK BACKTEST */}
              <button
                onClick={() => setActiveTab('strategy-synthesizer')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'strategy-synthesizer'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Strategy Synthesizer & Code Lab</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono">1-Click Backtest</span>
              </button>

              <button
                onClick={() => setActiveTab('markets')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'markets'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <LineChart className="w-3.5 h-3.5 text-blue-400" />
                <span>NSE/BSE Indices & MCX Terminal</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-blue-500/20 text-blue-300 font-mono">₹ Indian F&O</span>
              </button>

              <button
                onClick={() => setActiveTab('simulator')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'simulator'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                <span>Indian Quant Backtest Simulator</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono">₹ Lots / Pts</span>
              </button>

              <button
                onClick={() => setActiveTab('rl-simulator')}
                data-testid="nav-tab-rl-simulator"
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === 'rl-simulator'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Cpu className="w-3.5 h-3.5 text-amber-400" />
                <span>RL Model Simulator</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono">PPO · DQN · SAC</span>
              </button>

              <button
                onClick={() => setActiveTab('research')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'research'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-indigo-400" />
                <span>Dalal Street AI Research (NSE/BSE)</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-300 font-mono">FII/DII & Gamma</span>
              </button>

              <button
                onClick={() => setActiveTab('chat')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'chat'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-500/10 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 text-purple-400" />
                <span>Gemini Indian Quant Advisor</span>
                <span className="inline-flex rounded-full h-2 w-2 bg-orange-500" />
              </button>
            </>
          ) : (
            /* GLOBAL FOREX & COMMODITY (MT5) TABS */
            <>
              <button
                onClick={() => setActiveTab('flagship')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'flagship'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-amber-400" />
                <span>XAU/USD Research &amp; Presets</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono">Reference</span>
              </button>

              <button
                onClick={() => setActiveTab('research')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'research'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-indigo-400" />
                <span>Autonomous AI Research</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-300 font-mono">Argon High Thinking</span>
              </button>

              <button
                onClick={() => setActiveTab('mql5')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'mql5'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Code2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>MQL5 EA Studio</span>
              </button>

              <button
                onClick={() => setActiveTab('simulator')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'simulator'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <LineChart className="w-3.5 h-3.5 text-emerald-400" />
                <span>Quant Backtest & Simulator</span>
              </button>

              <button
                onClick={() => setActiveTab('rl-simulator')}
                data-testid="nav-tab-rl-simulator"
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === 'rl-simulator'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Cpu className="w-3.5 h-3.5 text-amber-400" />
                <span>RL Model Simulator</span>
              </button>

              <button
                onClick={() => setActiveTab('markets')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'markets'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-blue-400" />
                <span>Live Forex & Gold</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-blue-500/20 text-blue-300 font-mono">14 Tickers</span>
              </button>

              <button
                onClick={() => setActiveTab('chat')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'chat'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 text-purple-400" />
                <span>Gemini Quant Chat</span>
                <span className="inline-flex rounded-full h-2 w-2 bg-purple-500" />
              </button>

              <button
                onClick={() => setActiveTab('swarm')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'swarm'
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 shadow-sm shadow-cyan-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-cyan-400" />
                <span>Strategy Ensemble Hub</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-mono">Multi-Node</span>
              </button>

              <button
                onClick={() => setActiveTab('mt5')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'mt5'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Server className="w-3.5 h-3.5 text-cyan-400" />
                <span>MT5 Bot Bridge</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-mono">Demo Auto-Sync</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};

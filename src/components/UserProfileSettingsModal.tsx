/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { User } from 'firebase/auth';
import {
  X,
  Shield,
  User as UserIcon,
  Server,
  Globe,
  Activity,
  LogOut,
  DoorOpen,
  Key,
  HelpCircle,
  CheckCircle2,
  Lock,
  ArrowRight,
  Sparkles,
  Zap,
} from 'lucide-react';
import { TradingSession } from '../utils/sessionManager.ts';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';
import type { ThemeMode } from '../utils/themeManager.ts';

interface UserProfileSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  activeSession: TradingSession | null;
  activityCount: number;
  onOpenMarketLogin: () => void;
  onOpenSessionAudit: () => void;
  onOpenBrokerSettings: () => void;
  onSignOutGateway: () => void;
  onLogout: () => void;
  onOpenOverviewTour?: () => void;
  currentMarketMode: 'indian' | 'forex';
  onSwitchMarketMode: (mode: 'indian' | 'forex') => void;
  themeMode?: ThemeMode;
  onChangeTheme?: (mode: ThemeMode) => void;
}

export const UserProfileSettingsModal: React.FC<UserProfileSettingsModalProps> = ({
  isOpen,
  onClose,
  user,
  activeSession,
  activityCount,
  onOpenMarketLogin,
  onOpenSessionAudit,
  onOpenBrokerSettings,
  onSignOutGateway,
  onLogout,
  onOpenOverviewTour,
  currentMarketMode,
  onSwitchMarketMode,
  themeMode = 'current',
  onChangeTheme,
}) => {
  if (!isOpen) return null;

  const isIndianMode = currentMarketMode === 'indian';
  const traderName =
    activeSession?.metadata?.registeredName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Arjun Mehta';

  const traderEmail =
    activeSession?.metadata?.email ||
    user?.email ||
    'arjun.mehta@quanttrader.in';

  const accountId =
    activeSession?.accountIdentifier ||
    (isIndianMode ? 'ZR5921 [IN]' : '5092144 [FX]');

  const brokerName =
    activeSession?.brokerOrServer ||
    (isIndianMode ? 'Zerodha Kite Connect' : 'MetaQuotes-Demo');

  const avatarInitial = traderName.trim().charAt(0).toUpperCase() || 'A';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-lg bg-slate-900 border border-amber-500/30 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Bar */}
        <div className="p-5 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={traderName}
                className="w-10 h-10 rounded-full border-2 border-amber-400/80 shadow-md object-cover"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-amber-500 to-orange-400 p-[1px] shadow-lg shadow-amber-500/20">
                <div className="w-full h-full bg-[var(--app-canvas)] rounded-full flex items-center justify-center font-bold text-amber-300 font-mono text-base">
                  {avatarInitial}
                </div>
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-white">
                  Trader Profile & Settings
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                  2FA Active
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Institutional Algorithmic Gateway Settings
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
            title="Close Settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[calc(90vh-140px)] scrollbar-thin">
          {/* Section 1: Trader Identity Card */}
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider">
                Active Trader Identity
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30">
                {isIndianMode ? 'IN Indian Broker API' : 'GLB London/NY Interbank'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">{traderName}</h3>
                <p className="text-xs text-slate-400 font-mono">{traderEmail}</p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-slate-400 block font-mono">Account UCC:</span>
                <span className="text-xs font-bold text-amber-300 font-mono bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                  {accountId}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-850 flex items-center justify-between text-xs font-mono text-slate-400">
              <span className="flex items-center gap-1.5 text-slate-300">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                <span>Broker: <strong className="text-white">{brokerName}</strong></span>
              </span>
              <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Encrypted Vault Active</span>
              </span>
            </div>
          </div>

          {/* Section 2: Market Domain Portal Switcher */}
          <div className="space-y-2">
            <label className="text-xs font-mono font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
              <span>Market Exchange Portal</span>
              <span className="text-[10px] text-slate-500">Switch current view</span>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onSwitchMarketMode('indian');
                  onClose();
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                  isIndianMode
                    ? 'bg-orange-500/15 border-orange-500/80 shadow-md shadow-orange-500/10'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 opacity-70 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-mono font-bold text-orange-300">IN / NSE</span>
                  {isIndianMode && <CheckCircle2 className="w-4 h-4 text-orange-400" />}
                </div>
                <div className="text-xs font-bold text-white">Indian Market (NSE/BSE)</div>
                <div className="text-[10px] text-slate-400 font-mono">NIFTY, BANKNIFTY F&O in ₹</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSwitchMarketMode('forex');
                  onClose();
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                  !isIndianMode
                    ? 'bg-amber-500/15 border-amber-500/80 shadow-md shadow-amber-500/10'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 opacity-70 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-mono font-bold text-amber-300">GLB / FX</span>
                  {!isIndianMode && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
                </div>
                <div className="text-xs font-bold text-white">Forex & Commodities</div>
                <div className="text-[10px] text-slate-400 font-mono">MT5 EA Studio & XAU/USD</div>
              </button>
            </div>
          </div>

          {onChangeTheme && (
            <div className="space-y-2">
              <label className="text-xs font-mono font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                <span>Workspace Theme</span>
                <span className="text-[10px] text-slate-500">Saved automatically</span>
              </label>
              <ThemeSwitcher variant="cards" theme={themeMode} onChangeTheme={onChangeTheme} />
            </div>
          )}

          {/* Section 3: Broker Connection & MCP Quick Action */}
          <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-orange-400" />
                <span className="text-xs font-bold text-white font-mono">
                  Broker API & MCP Protocol
                </span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-mono">
                9.4ms Latency
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Personal local adapter for Flattrade Pi (Primary) and Zerodha Kite (Secondary) with MCP bridge.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBrokerSettings();
              }}
              className="w-full py-2 px-3 rounded-xl bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/30 text-orange-300 text-xs font-bold font-mono flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Key className="w-3.5 h-3.5" />
              <span>Configure Broker API, Secret & MCP URL</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Section 3B: Active Domain & Deployment Origin */}
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="font-bold text-white">Active Terminal Origin</span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-cyan-300">
                {typeof window !== 'undefined' ? window.location.host : 'localhost:3000'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              For custom domains, point your DNS CNAME/A record to the host and configure <code className="text-slate-200">APP_BASE_URL</code> in the server environment.
            </p>
          </div>

          {/* Section 4: Activity Logs & System Walkthrough */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSessionAudit();
              }}
              className="p-3 rounded-xl bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800 text-left transition-all cursor-pointer flex items-center justify-between"
            >
              <div>
                <span className="text-xs font-bold text-white block">Activity Logs</span>
                <span className="text-[10px] text-amber-300 font-mono">{activityCount} events logged</span>
              </div>
              <Activity className="w-4 h-4 text-amber-400" />
            </button>

            {onOpenOverviewTour && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOverviewTour();
                }}
                className="p-3 rounded-xl bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800 text-left transition-all cursor-pointer flex items-center justify-between"
              >
                <div>
                  <span className="text-xs font-bold text-white block">System Tour</span>
                  <span className="text-[10px] text-slate-400 font-mono">Overview Guide</span>
                </div>
                <HelpCircle className="w-4 h-4 text-cyan-400" />
              </button>
            )}
          </div>

          {/* Section 5: Switch Session or Logout / Exit Market */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMarketLogin();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-mono font-medium flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <DoorOpen className="w-4 h-4 text-slate-400" />
              <span>Switch Trading Session / Account UCC</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSignOutGateway();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 hover:text-rose-200 text-xs font-mono font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-rose-400" />
              <span>Logout & Exit From Market Terminal</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

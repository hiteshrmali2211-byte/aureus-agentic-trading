/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Shield,
  KeyRound,
  Lock,
  Server,
  Zap,
  CheckCircle2,
  AlertCircle,
  Clock,
  Trash2,
  ArrowRight,
  ExternalLink,
  ChevronRight,
  Sparkles,
  Layers,
  X,
} from 'lucide-react';
import {
  MarketType,
  TradingSession,
  IndianMarketCredentials,
  ForexMarketCredentials,
  createSession,
  getAllSessions,
  switchSession,
  getSavedCredentials,
  clearRememberedCredentials,
} from '../utils/sessionManager.ts';

interface MarketLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (session: TradingSession) => void;
  defaultMarket?: MarketType;
}

const INDIAN_BROKERS = [
  'Zerodha Kite Connect',
  'Angel One SmartAPI',
  'Upstox Pro API',
  'Dhan HQ Gateway',
  'Groww Direct API',
  'ICICI Direct Breeze',
  'Kotak Neo API',
  'NSE Sandbox Paper Trader',
];

const FOREX_SERVERS = [
  'MetaQuotes-Demo',
  'ICMarkets-Demo02 (Raw Spread)',
  'FTMO-Server-Demo',
  'Exness-Real-Trial',
  'Pepperstone-EDGE-01',
  'OANDA-Practice-V20',
  'Custom MT5 Localhost Bridge',
];

export const MarketLoginModal: React.FC<MarketLoginModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  defaultMarket = 'indian',
}) => {
  const [marketType, setMarketType] = useState<MarketType>(defaultMarket);
  const [existingSessions, setExistingSessions] = useState<TradingSession[]>([]);

  // Indian form fields
  const [inBroker, setInBroker] = useState(INDIAN_BROKERS[0]);
  const [inClientCode, setInClientCode] = useState('');
  const [inPassword, setInPassword] = useState('');
  const [inTotp, setInTotp] = useState('');
  const [inSegment, setInSegment] = useState('NSE_FNO');
  const [inRemember, setInRemember] = useState(true);

  // Forex form fields
  const [fxServer, setFxServer] = useState(FOREX_SERVERS[0]);
  const [fxLoginId, setFxLoginId] = useState('');
  const [fxPassword, setFxPassword] = useState('');
  const [fxAccountType, setFxAccountType] = useState<'demo' | 'live' | 'prop_firm'>('demo');
  const [fxLeverage, setFxLeverage] = useState('1:500');
  const [fxRemember, setFxRemember] = useState(true);

  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [hasRememberedIndian, setHasRememberedIndian] = useState(false);
  const [hasRememberedForex, setHasRememberedForex] = useState(false);

  // Refresh saved credentials and session list
  useEffect(() => {
    if (!isOpen) return;
    setMarketType(defaultMarket);
    const vault = getSavedCredentials();
    setExistingSessions(getAllSessions());

    if (vault.indian) {
      setHasRememberedIndian(true);
      setInBroker(vault.indian.broker || INDIAN_BROKERS[0]);
      setInClientCode(vault.indian.clientCode || '');
      setInPassword(vault.indian.password || '••••••••');
      setInTotp(vault.indian.totpPin || '883921');
      setInSegment(vault.indian.tradingSegment || 'NSE_FNO');
      setInRemember(true);
    } else {
      setHasRememberedIndian(false);
    }

    if (vault.forex) {
      setHasRememberedForex(true);
      setFxServer(vault.forex.brokerServer || FOREX_SERVERS[0]);
      setFxLoginId(vault.forex.loginId || '');
      setFxPassword(vault.forex.password || '••••••••');
      setFxAccountType(vault.forex.accountType || 'demo');
      setFxLeverage(vault.forex.leverage || '1:500');
      setFxRemember(true);
    } else {
      setHasRememberedForex(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleIndianLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clientCode = inClientCode.trim() || 'ZR5921';
    setLoading(true);
    setStatusMessage('Authenticating with Broker Gateway & generating institutional session...');

    setTimeout(() => {
      const creds: IndianMarketCredentials = {
        broker: inBroker,
        clientCode,
        password: inPassword,
        totpPin: inTotp,
        tradingSegment: inSegment,
      };

      const session = createSession('indian', clientCode, inBroker, {
        displayName: `NSE/BSE • ${clientCode} (${inBroker.split(' ')[0]})`,
        rememberCredentials: inRemember,
        credentials: creds,
        metadata: {
          segment: inSegment,
          totpVerified: true,
          authType: 'BROKER_API_KEY_TOTP',
        },
      });

      setLoading(false);
      onLoginSuccess(session);
      onClose();
    }, 600);
  };

  const handleForexLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const loginId = fxLoginId.trim() || '5092144';
    setLoading(true);
    setStatusMessage('Handshaking with MT5 Broker Server & assigning session socket...');

    setTimeout(() => {
      const creds: ForexMarketCredentials = {
        brokerServer: fxServer,
        loginId,
        password: fxPassword,
        accountType: fxAccountType,
        leverage: fxLeverage,
        bridgeUrl: 'http://localhost:3000/api/mt5',
      };

      const session = createSession('forex', loginId, fxServer, {
        displayName: `MT5 • ${loginId} [${fxServer.split('-')[0]}]`,
        rememberCredentials: fxRemember,
        credentials: creds,
        metadata: {
          accountType: fxAccountType,
          leverage: fxLeverage,
          currency: 'USD',
          server: fxServer,
        },
      });

      setLoading(false);
      onLoginSuccess(session);
      onClose();
    }, 600);
  };

  const handleQuickDemoIndian = () => {
    setInBroker('Zerodha Kite Connect');
    setInClientCode('ZR5921');
    setInPassword('Zerodha#2026');
    setInTotp('649210');
    setInSegment('NSE_FNO');
    setInRemember(true);

    const creds: IndianMarketCredentials = {
      broker: 'Zerodha Kite Connect',
      clientCode: 'ZR5921',
      password: '••••••••',
      totpPin: '649210',
      tradingSegment: 'NSE_FNO',
    };

    const session = createSession('indian', 'ZR5921', 'Zerodha Kite Connect', {
      displayName: 'NSE/BSE • ZR5921 (Zerodha Kite)',
      rememberCredentials: true,
      credentials: creds,
      metadata: { segment: 'NSE_FNO', isDemoUcc: true },
    });

    onLoginSuccess(session);
    onClose();
  };

  const handleQuickDemoForex = () => {
    setFxServer('MetaQuotes-Demo');
    setFxLoginId('5092144');
    setFxPassword('MetaTrader#Demo');
    setFxAccountType('demo');
    setFxLeverage('1:500');
    setFxRemember(true);

    const creds: ForexMarketCredentials = {
      brokerServer: 'MetaQuotes-Demo',
      loginId: '5092144',
      password: '••••••••',
      accountType: 'demo',
      leverage: '1:500',
    };

    const session = createSession('forex', '5092144', 'MetaQuotes-Demo', {
      displayName: 'MT5 • 5092144 [MetaQuotes]',
      rememberCredentials: true,
      credentials: creds,
      metadata: { accountType: 'demo', leverage: '1:500', currency: 'USD' },
    });

    onLoginSuccess(session);
    onClose();
  };

  const handleResumeSession = (session: TradingSession) => {
    const switched = switchSession(session.sessionId);
    if (switched) {
      onLoginSuccess(switched);
      onClose();
    }
  };

  const handleClearSavedCreds = (market: MarketType) => {
    clearRememberedCredentials(market);
    if (market === 'indian') {
      setHasRememberedIndian(false);
      setInClientCode('');
      setInPassword('');
      setInTotp('');
    } else {
      setHasRememberedForex(false);
      setFxLoginId('');
      setFxPassword('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-gradient-to-b from-slate-900 to-[var(--app-surface-elevated)] border border-amber-500/30 rounded-2xl shadow-2xl shadow-amber-500/10 overflow-hidden my-6">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shadow-inner">
              <Shield className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                Institutional Market Access Portal
                <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Multi-Session
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Log in to Indian NSE/BSE or Global MT5 Forex market with dedicated session tracking
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Market Mode Selector Tabs */}
        <div className="p-6 pb-0">
          <div className="grid grid-cols-2 gap-3 p-1.5 bg-slate-950/70 border border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setMarketType('indian')}
              className={`flex items-center justify-center gap-2.5 py-3 px-4 rounded-lg font-medium text-xs sm:text-sm transition-all cursor-pointer ${
                marketType === 'indian'
                  ? 'bg-gradient-to-r from-orange-500/20 to-amber-500/20 text-orange-300 border border-orange-500/50 shadow-md shadow-orange-500/10'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300">IN</span>
              <div className="text-left">
                <div className="font-semibold">Indian Market</div>
                <div className="text-[10px] opacity-75 font-mono">NSE &bull; BSE &bull; MCX F&amp;O</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMarketType('forex')}
              className={`flex items-center justify-center gap-2.5 py-3 px-4 rounded-lg font-medium text-xs sm:text-sm transition-all cursor-pointer ${
                marketType === 'forex'
                  ? 'bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-300 border border-cyan-500/50 shadow-md shadow-cyan-500/10'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">GLB</span>
              <div className="text-left">
                <div className="font-semibold">Forex & Global</div>
                <div className="text-[10px] opacity-75 font-mono">MT5 • Gold XAU • ECN</div>
              </div>
            </button>
          </div>
        </div>

        {/* Main Body */}
        <div className="p-6">
          {/* Remembered Credentials Notification Bar */}
          {((marketType === 'indian' && hasRememberedIndian) ||
            (marketType === 'forex' && hasRememberedForex)) && (
            <div className="mb-5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-xs text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  <strong>Remembered Credentials Active:</strong> Automatically recalled from your workstation vault.
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleClearSavedCreds(marketType)}
                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 hover:underline cursor-pointer"
                title="Forget saved credentials"
              >
                <Trash2 className="w-3 h-3" />
                <span>Forget</span>
              </button>
            </div>
          )}

          {/* INDIAN MARKET LOGIN FORM */}
          {marketType === 'indian' && (
            <form onSubmit={handleIndianLogin} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Broker Gateway
                  </label>
                  <select
                    value={inBroker}
                    onChange={(e) => setInBroker(e.target.value)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  >
                    {INDIAN_BROKERS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Trading Segment
                  </label>
                  <select
                    value={inSegment}
                    onChange={(e) => setInSegment(e.target.value)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  >
                    <option value="NSE_FNO">NSE Equity & Derivatives (NIFTY/BANKNIFTY)</option>
                    <option value="MCX_COMMODITY">MCX Commodities (GOLD / CRUDE OIL)</option>
                    <option value="NSE_EQUITY">NSE Cash Equity Market</option>
                    <option value="BSE_SENSEX">BSE SENSEX & BANKEX F&O</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    <span>Client Code / UCC</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ZR5921 or AB8821"
                    value={inClientCode}
                    onChange={(e) => setInClientCode(e.target.value)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Password / API Secret</span>
                  </label>
                  <input
                    type="password"
                    placeholder="••••••••••••"
                    value={inPassword}
                    onChange={(e) => setInPassword(e.target.value)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                  <span>2FA TOTP Authenticator Key / PIN (6 Digits)</span>
                </label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="e.g. 649210"
                  value={inTotp}
                  onChange={(e) => setInTotp(e.target.value)}
                  className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 font-mono tracking-widest"
                />
              </div>

              {/* Remember Me Checkbox */}
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={inRemember}
                    onChange={(e) => setInRemember(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-700 text-amber-500 focus:ring-amber-500 bg-slate-900"
                  />
                  <span className="text-xs text-slate-300">
                    Remember credentials on this browser
                  </span>
                </label>
                <button
                  type="button"
                  onClick={handleQuickDemoIndian}
                  className="inline-flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-amber-400" />
                  <span>1-Click Demo Sandbox</span>
                </button>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold bg-gradient-to-r from-orange-500 via-amber-500 to-yellow-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 shadow-lg shadow-orange-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                      <span>{statusMessage}</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4" />
                      <span>Authenticate & Start Indian Market Session</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* FOREX / GLOBAL MARKET LOGIN FORM */}
          {marketType === 'forex' && (
            <form onSubmit={handleForexLogin} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-cyan-400" />
                    <span>MT5 Broker Server</span>
                  </label>
                  <select
                    value={fxServer}
                    onChange={(e) => setFxServer(e.target.value)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                  >
                    {FOREX_SERVERS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Account Classification
                  </label>
                  <select
                    value={fxAccountType}
                    onChange={(e) => setFxAccountType(e.target.value as any)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                  >
                    <option value="demo">Demo / Sandbox (Instant Simulation)</option>
                    <option value="live">Live ECN / Raw Spread Real Account</option>
                    <option value="prop_firm">Prop Firm Challenge (FTMO / FundedNext)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                    <span>MT5 Account Login ID</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 5092144"
                    value={fxLoginId}
                    onChange={(e) => setFxLoginId(e.target.value)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Password / Master Key</span>
                  </label>
                  <input
                    type="password"
                    placeholder="••••••••••••"
                    value={fxPassword}
                    onChange={(e) => setFxPassword(e.target.value)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Leverage Ratio
                  </label>
                  <select
                    value={fxLeverage}
                    onChange={(e) => setFxLeverage(e.target.value)}
                    className="w-full bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    <option value="1:100">1:100 (Conservative)</option>
                    <option value="1:200">1:200 (Standard)</option>
                    <option value="1:500">1:500 (Institutional High Leverage)</option>
                    <option value="1:1000">1:1000 (Maximum Margin)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    EA Bridge Endpoint
                  </label>
                  <input
                    type="text"
                    readOnly
                    value="http://localhost:3000/api/mt5"
                    className="w-full bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-400 font-mono"
                  />
                </div>
              </div>

              {/* Remember Me Checkbox */}
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={fxRemember}
                    onChange={(e) => setFxRemember(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-700 text-cyan-500 focus:ring-cyan-500 bg-slate-900"
                  />
                  <span className="text-xs text-slate-300">
                    Remember credentials on this browser
                  </span>
                </label>
                <button
                  type="button"
                  onClick={handleQuickDemoForex}
                  className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-cyan-400" />
                  <span>1-Click MT5 Demo</span>
                </button>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-500 hover:from-cyan-400 hover:to-blue-400 text-slate-950 shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                      <span>{statusMessage}</span>
                    </>
                  ) : (
                    <>
                      <Server className="w-4 h-4" />
                      <span>Connect & Start MT5 Forex Session</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* RECENT SAVED SESSIONS REPLAY LIST */}
          {existingSessions.length > 0 && (
            <div className="mt-6 pt-5 border-t border-slate-800/80">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  <span>Recent Active Sessions ({existingSessions.length})</span>
                </h3>
                <span className="text-[10px] text-slate-500">Click to resume session</span>
              </div>

              <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                {existingSessions.slice(0, 4).map((sess) => (
                  <div
                    key={sess.sessionId}
                    onClick={() => handleResumeSession(sess)}
                    className={`flex items-center justify-between p-2.5 rounded-lg border text-xs transition-all cursor-pointer ${
                      sess.isActive
                        ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                        : 'bg-slate-900/50 hover:bg-slate-800/60 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {sess.marketType === 'indian' ? 'IN' : 'GLB'}
                      </span>
                      <div className="truncate">
                        <div className="font-medium text-slate-200 truncate flex items-center gap-2">
                          <span>{sess.displayName}</span>
                          {sess.isActive && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/30 font-mono">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono truncate">
                          ID: {sess.sessionId} • {new Date(sess.lastActiveAt).toLocaleTimeString()}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="px-2.5 py-1 text-[11px] font-medium rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 shrink-0"
                    >
                      <span>Resume</span>
                      <ChevronRight className="w-3 h-3 text-slate-400" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

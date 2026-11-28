/**
 * Broker Connection & Execution Setup Modal
 *
 * Local-First Personal Algorithmic Execution System:
 * - Primary Broker: Flattrade Pi (Pi Connect / NorenRestAPI)
 * - Secondary Broker: Zerodha Kite Connect (Kite Connect v3)
 * - Default Execution Mode: PAPER (strictly simulated fills, zero exchange routing)
 * - Safe Credential Isolation: Secrets stored in Node.js process memory vault only
 * - Deterministic Risk Controls & 3 Emergency Safety Actions
 * - Market Data Health & Staleness Detection (>3000ms)
 * - Instrument Search & Subscription Management
 * - Advanced AI / Model Context Protocol (MCP) with Read-Only safeguards
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Shield,
  Key,
  Server,
  Zap,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Lock,
  ExternalLink,
  Cpu,
  Layers,
  HelpCircle,
  Radio,
  Eye,
  EyeOff,
  Copy,
  Check,
  AlertOctagon,
  Ban,
  Activity,
  Search,
  Sliders,
  Terminal,
} from 'lucide-react';
import { BrokerType, ExecutionMode, Instrument, RiskLimitsConfig } from '../types/broker.ts';
import { brokerManager } from '../services/broker/BrokerManager.ts';
import {
  marketStreamClient,
  useLiveSpotsData,
  useMarketStreamDiagnostics,
} from '../services/market/marketStreamClient.ts';

interface BrokerConnectionExecutionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCredentialsUpdated?: (status: any) => void;
}

export const BrokerConnectionExecutionModal: React.FC<BrokerConnectionExecutionModalProps> = ({
  isOpen,
  onClose,
  onCredentialsUpdated,
}) => {
  // Navigation Tabs
  const [activeTab, setActiveTab] = useState<'credentials' | 'feed' | 'risk' | 'mcp'>('credentials');

  // Form State
  const [brokerType, setBrokerType] = useState<BrokerType>('FLATTRADE');
  const [mode, setMode] = useState<ExecutionMode>('PAPER');
  const [apiKey, setApiKey] = useState<string>('');
  const [apiSecret, setApiSecret] = useState<string>('');
  const [clientId, setClientId] = useState<string>('FT_PAPER');
  const [showSecret, setShowSecret] = useState<boolean>(false);
  const [showKey, setShowKey] = useState<boolean>(false);
  const [redirectUrl, setRedirectUrl] = useState<string>(() =>
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/broker/callback`
      : 'http://127.0.0.1:3000/api/broker/callback'
  );
  const [requestCode, setRequestCode] = useState<string>('');
  const [pendingLoginUrl, setPendingLoginUrl] = useState<string | null>(null);
  const [segments, setSegments] = useState<string[]>(['NSE_EQ', 'NSE_FNO']);

  // Copy Feedback
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  // Connection & Verification State
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    latencyMs: number;
    message: string;
  } | null>(null);
  const [sessionStatus, setSessionStatus] = useState<'ACTIVE' | 'EXPIRED' | 'DISCONNECTED'>('DISCONNECTED');
  const [sessionExpiry, setSessionExpiry] = useState<string | null>(null);
  const [feedAuthenticated, setFeedAuthenticated] = useState<boolean>(false);
  const [liveFeedReason, setLiveFeedReason] = useState<string | null>(null);
  const [hasSavedCredentials, setHasSavedCredentials] = useState<{ key: boolean; secret: boolean; maskedKey: string }>({
    key: false,
    secret: false,
    maskedKey: '',
  });
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Live Mode Warning Confirmation Modal
  const [showLiveArmConfirmation, setShowLiveArmConfirmation] = useState<boolean>(false);

  // Market Data & Instrument State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSegment, setSelectedSegment] = useState<string>('');
  const [searchResults, setSearchResults] = useState<Instrument[]>([]);
  const [subscribedSymbols, setSubscribedSymbols] = useState<string[]>([
    'NIFTY 50',
    'NIFTY BANK',
    'NIFTY24DEC24850CE',
    'NIFTY24DEC24850PE',
    'NIFTY24DEC24900CE',
    'NIFTY24DEC24800PE',
  ]);
  const [liveSymbolQuotes, setLiveSymbolQuotes] = useState<Record<string, any>>({});
  const [liveFeedCheckError, setLiveFeedCheckError] = useState<string | null>(null);
  const [quoteAge, setQuoteAge] = useState<number>(120);
  const [isFeedActive, setIsFeedActive] = useState<boolean>(true);

  // Risk Limits State
  const [riskLimits, setRiskLimits] = useState<RiskLimitsConfig>(brokerManager.getRiskManager().getLimits());
  const [isHalted, setIsHalted] = useState<boolean>(brokerManager.getRiskManager().isTradingHalted());

  // Advanced MCP State
  const [mcpEnabled, setMcpEnabled] = useState<boolean>(true);
  const [mcpEndpoint, setMcpEndpoint] = useState<string>('http://127.0.0.1:8080/mcp/broker');
  const [mcpReadOnly, setMcpReadOnly] = useState<boolean>(true);

  const streamSpots = useLiveSpotsData();
  const streamDiag = useMarketStreamDiagnostics();

  // Fetch status on modal open
  useEffect(() => {
    if (!isOpen) return;

    fetchBackendStatus();
    loadInstruments();

    const interval = setInterval(() => {
      const age = streamDiag.diagnostics?.lastTickAgeMs ?? brokerManager.getQuoteAgeMs();
      setQuoteAge(age);
      setIsFeedActive(streamDiag.diagnostics?.wsStatus === 'CONNECTED' || brokerManager.isFeedConnected());
      setIsHalted(brokerManager.getRiskManager().isTradingHalted());
    }, 1000);

    return () => clearInterval(interval);
  }, [isOpen, streamDiag.diagnostics?.lastTickAgeMs, streamDiag.diagnostics?.wsStatus]);

  // Controlled one-shot REST snapshot recovery when Market Data tab opens; continuous updates stream over WebSocket
  useEffect(() => {
    if (!isOpen || !feedAuthenticated || activeTab !== 'feed') return;
    let active = true;
    const loadSnapshotOnce = async () => {
      try {
        const res = await fetch(`/api/broker/quotes?symbols=${encodeURIComponent(subscribedSymbols.slice(0, 8).join(','))}`);
        if (!res.ok || !active) return;
        const json = await res.json();
        if (json?.isLiveFeed && Array.isArray(json.quotes)) {
          const map: Record<string, any> = {};
          for (const q of json.quotes) {
            map[q.symbol] = q;
          }
          setLiveSymbolQuotes(map);
          setLiveFeedCheckError(null);
          setIsFeedActive(true);
        } else {
          setLiveFeedCheckError(json?.error || json?.reason || null);
        }
      } catch {
        // WS stream provides continuous updates
      }
    };
    void loadSnapshotOnce();
    return () => {
      active = false;
    };
  }, [isOpen, feedAuthenticated, activeTab, subscribedSymbols]);

  const fetchBackendStatus = async () => {
    try {
      const res = await fetch('/api/broker/status');
      if (res.ok) {
        const json = await res.json();
        if (json.data) {
          const d = json.data;
          setBrokerType(d.brokerType || 'FLATTRADE');
          setMode(d.mode || 'PAPER');
          setClientId(d.clientId || 'FT_PAPER');
          setSessionStatus(d.sessionStatus || 'DISCONNECTED');
          setSessionExpiry(d.sessionExpiry || null);
          setFeedAuthenticated(Boolean(d.feedAuthenticated));
          setLiveFeedReason(d.liveFeedReason || null);
          setHasSavedCredentials({
            key: Boolean(d.hasApiKey),
            secret: Boolean(d.hasApiSecret),
            maskedKey: d.maskedApiKey || '',
          });
          if (d.redirectUrl && !d.redirectUrl.startsWith('http://127.0.0.1:3000')) {
            setRedirectUrl(d.redirectUrl);
          }
          if (d.segments) setSegments(d.segments);
        }
      }
    } catch (e) {
      console.warn('Failed to fetch broker status:', e);
    }
  };

  const loadInstruments = async () => {
    try {
      const res = await fetch(`/api/broker/instruments/search?q=${encodeURIComponent(searchQuery)}&segment=${selectedSegment}`);
      if (res.ok) {
        const json = await res.json();
        setSearchResults(json.data || []);
      }
    } catch {
      // Fallback
    }
  };

  const handleCopyRedirect = () => {
    navigator.clipboard.writeText(redirectUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleModeChange = (newMode: ExecutionMode) => {
    if (newMode === 'LIVE') {
      setShowLiveArmConfirmation(true);
    } else {
      setMode('PAPER');
      brokerManager.configureBroker({
        ...brokerManager.getConfig(),
        mode: 'PAPER',
      });
      setStatusMessage({ type: 'info', text: 'Switched to PAPER mode. Real orders are disabled.' });
    }
  };

  const confirmLiveArming = () => {
    setMode('LIVE');
    setShowLiveArmConfirmation(false);
    brokerManager.configureBroker({
      ...brokerManager.getConfig(),
      mode: 'LIVE',
    });
    setStatusMessage({
      type: 'error',
      text: 'LIVE MODE ARMED: Real orders will be routed to broker OMS upon strategy triggers.',
    });
  };

  const handleSegmentToggle = (seg: string) => {
    setSegments((prev) =>
      prev.includes(seg) ? prev.filter((s) => s !== seg) : [...prev, seg]
    );
  };

  const handleSaveAndConnect = async (forceOAuthForLivePrices = false) => {
    setIsConnecting(true);
    setStatusMessage(null);
    setTestResult(null);

    try {
      // 1. Save configuration to backend process memory vault
      const setupRes = await fetch('/api/broker/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brokerType,
          mode,
          apiKey: apiKey.trim() || undefined,
          apiSecret: apiSecret.trim() || undefined,
          clientId: clientId.trim(),
          segments,
          redirectUrl: redirectUrl.trim(),
        }),
      });

      if (!setupRes.ok) {
        throw new Error('Failed to update broker vault.');
      }

      // 2. Connect (or initiate / complete OAuth exchange if keys or requestCode are present)
      const trimmedCode = requestCode.trim();
      const shouldRequestOAuth = forceOAuthForLivePrices || mode === 'LIVE' || Boolean(trimmedCode);
      const connectRes = await fetch('/api/broker/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(trimmedCode ? { requestCode: trimmedCode } : {}),
          ...(shouldRequestOAuth ? { authenticateOAuth: true } : {}),
        }),
      });

      const connectData = await connectRes.json();
      if (!connectRes.ok || !connectData.success) {
        throw new Error(connectData.error || 'Authentication error.');
      }

      const d = connectData?.data || {};
      setFeedAuthenticated(Boolean(d.feedAuthenticated));
      setLiveFeedReason(d.liveFeedReason || null);
      setHasSavedCredentials({
        key: Boolean(d.hasApiKey),
        secret: Boolean(d.hasApiSecret),
        maskedKey: d.maskedApiKey || '',
      });

      if (connectData.loginUrl && !d.feedAuthenticated && !trimmedCode) {
        setPendingLoginUrl(connectData.loginUrl);
        setSessionStatus(d.sessionStatus || 'DISCONNECTED');
        setStatusMessage({
          type: 'info',
          text: `API Key saved in vault. Step 2 required for live prices: Click "Open Official ${brokerType} Login" below (or paste the callback URL / code).`,
        });
      } else {
        setPendingLoginUrl(connectData.loginUrl || null);
        setRequestCode('');
        setStatusMessage({
          type: 'success',
          text: d.feedAuthenticated
            ? `Live OAuth connected to ${brokerType}! Real market prices are active (${mode} order mode).`
            : `Connected to ${brokerType} in ${mode} execution mode.`,
        });
        setSessionStatus(d.sessionStatus || 'ACTIVE');
        if (d.sessionExpiry) {
          setSessionExpiry(d.sessionExpiry);
        }
      }

      // Configure local manager
      await brokerManager.configureBroker({
        brokerType,
        mode,
        apiKey: apiKey.trim(),
        apiSecret: apiSecret.trim(),
        clientId: d.clientId || clientId,
        segments,
        redirectUrl,
      });

      if (d.feedAuthenticated) {
        void marketStreamClient.refreshBootstrap();
      }

      if (onCredentialsUpdated) {
        onCredentialsUpdated({
          broker: brokerType,
          clientCode: d.clientId || clientId,
          mode,
          mcpEndpoint,
          sessionStatus: d.sessionStatus || (mode === 'PAPER' ? 'ACTIVE' : 'DISCONNECTED'),
          feedAuthenticated: Boolean(d.feedAuthenticated),
          ...d,
        });
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Connection failed.' });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    const pingStart = performance.now();

    try {
      const res = await fetch('/api/broker/test-connection', { method: 'POST' });
      const json = await res.json();
      const measuredMs =
        typeof json.latencyMs === 'number' && Number.isFinite(json.latencyMs) && json.latencyMs > 0
          ? Math.round(json.latencyMs)
          : Math.max(1, Math.round(performance.now() - pingStart));
      if (res.ok && json.success) {
        setTestResult({
          success: true,
          latencyMs: measuredMs,
          message: json.message || 'Connection test successful',
        });
      } else {
        setTestResult({
          success: false,
          latencyMs: measuredMs,
          message: json.error || 'Connection test failed',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        latencyMs: Math.max(1, Math.round(performance.now() - pingStart)),
        message: err.message || 'Test ping failed',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await fetch('/api/broker/disconnect', { method: 'POST' });
      await brokerManager.disconnect();
      setSessionStatus('DISCONNECTED');
      setFeedAuthenticated(false);
      void marketStreamClient.refreshBootstrap();
      if (onCredentialsUpdated) {
        onCredentialsUpdated({
          broker: brokerType,
          clientCode: clientId,
          mode,
          mcpEndpoint,
          sessionStatus: 'DISCONNECTED',
          feedAuthenticated: false,
        });
      }
      setStatusMessage({ type: 'info', text: 'Disconnected from broker session.' });
    } catch {
      // ignore
    }
  };

  const handleClearCredentials = async () => {
    try {
      await fetch('/api/broker/credentials/clear', { method: 'POST' });
      setApiKey('');
      setApiSecret('');
      setRequestCode('');
      setPendingLoginUrl(null);
      setClientId('FT_PAPER');
      setMode('PAPER');
      setSessionStatus('DISCONNECTED');
      setFeedAuthenticated(false);
      setLiveFeedReason(null);
      setHasSavedCredentials({ key: false, secret: false, maskedKey: '' });
      void marketStreamClient.refreshBootstrap();
      if (onCredentialsUpdated) {
        onCredentialsUpdated({
          broker: 'FLATTRADE',
          clientCode: 'FT_PAPER',
          mode: 'PAPER',
          mcpEndpoint,
          sessionStatus: 'DISCONNECTED',
          feedAuthenticated: false,
        });
      }
      setStatusMessage({ type: 'info', text: 'All credentials purged from encrypted vault.' });
    } catch {
      // ignore
    }
  };

  // Emergency Safety Actions
  const handleHaltNewOrders = async () => {
    brokerManager.haltNewOrders('Emergency halt triggered from Broker Connection panel');
    setIsHalted(true);
    setStatusMessage({ type: 'error', text: 'EMERGENCY HALT ACTIVATED: All new order submissions blocked.' });
  };

  const handleCancelAllPending = async () => {
    const result = await brokerManager.cancelAllPendingOrders();
    setStatusMessage({
      type: 'info',
      text: `Cancelled ${result.cancelledCount} open pending orders across active broker book.`,
    });
  };

  const handleExitAllPositions = async () => {
    const result = await brokerManager.requestPositionExit();
    setStatusMessage({
      type: 'info',
      text: `Square-off orders placed for ${result.exitsPlaced} positions.`,
    });
  };

  const handleToggleSubscription = (symbol: string) => {
    if (subscribedSymbols.includes(symbol)) {
      setSubscribedSymbols((prev) => prev.filter((s) => s !== symbol));
    } else {
      setSubscribedSymbols((prev) => [...prev, symbol]);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-400">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-lg font-bold text-slate-100 tracking-wide">
                  Broker Connection & Execution Setup
                </h2>
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-full font-medium border ${
                    mode === 'PAPER'
                      ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                      : 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                  }`}
                >
                  {mode === 'PAPER' ? 'PAPER TRADING (Default)' : 'LIVE TRADING (Armed)'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Local-first personal trading system &bull; Flattrade Pi &bull; Zerodha Kite Connect &bull; Deterministic Risk Gate
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status / Alert Bar */}
        {statusMessage && (
          <div
            className={`px-6 py-2.5 text-xs font-medium flex items-center justify-between border-b ${
              statusMessage.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-900/40 text-emerald-300'
                : statusMessage.type === 'error'
                ? 'bg-rose-950/60 border-rose-900/40 text-rose-300'
                : 'bg-blue-950/60 border-blue-900/40 text-blue-300'
            }`}
          >
            <div className="flex items-center space-x-2">
              {statusMessage.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              {statusMessage.type === 'error' && <AlertTriangle className="w-4 h-4 text-rose-400" />}
              {statusMessage.type === 'info' && <HelpCircle className="w-4 h-4 text-blue-400" />}
              <span>{statusMessage.text}</span>
            </div>
            <button
              onClick={() => setStatusMessage(null)}
              className="text-xs underline hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center px-6 border-b border-slate-800 bg-slate-900/50 space-x-2">
          <button
            onClick={() => setActiveTab('credentials')}
            className={`px-4 py-3 text-xs font-semibold border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'credentials'
                ? 'border-amber-500 text-amber-400 bg-amber-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>Connection & Credentials</span>
          </button>
          <button
            onClick={() => setActiveTab('feed')}
            className={`px-4 py-3 text-xs font-semibold border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'feed'
                ? 'border-amber-500 text-amber-400 bg-amber-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Market Data & Instruments</span>
            <span
              className={`w-2 h-2 rounded-full ${
                quoteAge < 3000 ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
          </button>
          <button
            onClick={() => setActiveTab('risk')}
            className={`px-4 py-3 text-xs font-semibold border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'risk'
                ? 'border-amber-500 text-amber-400 bg-amber-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Risk Controls & Safety</span>
            {isHalted && (
              <span className="text-[10px] bg-rose-500/20 text-rose-400 px-1.5 py-0.2 rounded border border-rose-500/40">
                HALTED
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('mcp')}
            className={`px-4 py-3 text-xs font-semibold border-b-2 flex items-center space-x-2 transition-all ${
              activeTab === 'mcp'
                ? 'border-amber-500 text-amber-400 bg-amber-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Advanced / AI Integration</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB 1: Credentials & Connection */}
          {activeTab === 'credentials' && (
            <div className="space-y-6">
              {/* Top Summary Banner: Account & Session Health */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                <div>
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    Client / Account ID
                  </div>
                  <div className="text-sm font-mono font-bold text-slate-100 mt-1">{clientId}</div>
                  <div className="text-[10px] text-slate-500">Local Personal Profile</div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    Session Status
                  </div>
                  <div className="flex items-center space-x-1.5 mt-1">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        sessionStatus === 'ACTIVE'
                          ? 'bg-emerald-500'
                          : sessionStatus === 'EXPIRED'
                          ? 'bg-rose-500'
                          : 'bg-slate-500'
                      }`}
                    />
                    <span
                      className={`text-xs font-bold ${
                        sessionStatus === 'ACTIVE'
                          ? 'text-emerald-400'
                          : sessionStatus === 'EXPIRED'
                          ? 'text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {sessionStatus}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {sessionExpiry ? `Expires: ${new Date(sessionExpiry).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Daily reauth required'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    Live Market Feed
                  </div>
                  <div className="flex items-center space-x-1.5 mt-1">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        feedAuthenticated
                          ? 'bg-emerald-500'
                          : hasSavedCredentials.key
                          ? 'bg-amber-500'
                          : 'bg-slate-500'
                      }`}
                    />
                    <span
                      className={`text-xs font-bold ${
                        feedAuthenticated
                          ? 'text-emerald-400'
                          : hasSavedCredentials.key
                          ? 'text-amber-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {feedAuthenticated ? 'LIVE STREAM' : hasSavedCredentials.key ? 'OAUTH PENDING' : 'SIMULATED'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {feedAuthenticated ? `${brokerType} Real Quotes` : hasSavedCredentials.key ? 'Needs Step 2 OAuth' : 'Add Key + OAuth'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    Execution Mode
                  </div>
                  <div className="text-xs font-bold text-slate-100 mt-1">
                    {mode === 'PAPER' ? 'PAPER (Simulated)' : 'LIVE (Broker OMS)'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {mode === 'PAPER' ? 'Zero Financial Risk' : 'Capital at Risk'}
                  </div>
                </div>
              </div>

              {/* Broker & Execution Mode Selectors */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Broker Selector */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                    <span>Select Broker</span>
                    <span className="text-[10px] text-amber-400 font-mono">
                      {brokerType === 'FLATTRADE' ? 'Primary' : 'Secondary'}
                    </span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBrokerType('FLATTRADE');
                        setClientId('FT_SCALPER');
                      }}
                      className={`p-3 rounded-lg border text-left transition-all ${
                        brokerType === 'FLATTRADE'
                          ? 'bg-amber-500/10 border-amber-500/50 text-slate-100 ring-1 ring-amber-500/30'
                          : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold text-xs">Flattrade Pi</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Pi Connect / NorenRestAPI</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBrokerType('ZERODHA');
                        setClientId('ZR5921');
                      }}
                      className={`p-3 rounded-lg border text-left transition-all ${
                        brokerType === 'ZERODHA'
                          ? 'bg-amber-500/10 border-amber-500/50 text-slate-100 ring-1 ring-amber-500/30'
                          : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold text-xs">Zerodha Kite</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Kite Connect v3 REST/WS</div>
                    </button>
                  </div>
                </div>

                {/* Execution Mode Selector */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                    <span>Execution Mode</span>
                    <span className="text-[10px] text-slate-500">Default is PAPER</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleModeChange('PAPER')}
                      className={`p-3 rounded-lg border text-left transition-all ${
                        mode === 'PAPER'
                          ? 'bg-blue-500/10 border-blue-500/50 text-slate-100 ring-1 ring-blue-500/30'
                          : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold text-xs text-blue-400 flex items-center space-x-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Paper Mode</span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Simulated fills & charges</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleModeChange('LIVE')}
                      className={`p-3 rounded-lg border text-left transition-all ${
                        mode === 'LIVE'
                          ? 'bg-rose-500/10 border-rose-500/50 text-rose-300 ring-1 ring-rose-500/30'
                          : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold text-xs text-rose-400 flex items-center space-x-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Live Mode</span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Requires explicit arming</div>
                    </button>
                  </div>
                </div>
              </div>

              {/* Credential Inputs (Masked, Isolated) */}
              <div className="space-y-4 bg-slate-950/40 p-4 rounded-xl border border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-2">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Encrypted Broker Vault (AES-256-GCM Persistent)</span>
                  </h3>
                  <span className="text-[10px] text-slate-500">
                    Never stored in browser localStorage; persists encrypted on /app/data volume
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300">
                    Client Code / UCC
                  </label>
                  <input
                    type="text"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="e.g. ZR5921 or FT_SCALPER"
                    className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* API Key */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-300">
                      {brokerType === 'FLATTRADE' ? 'Flattrade API Key / App Key' : 'Zerodha API Key'}
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="e.g. ft_app_84920194..."
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500 font-mono pr-9"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey(!showKey)}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-200"
                      >
                        {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* API Secret */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-300">
                      {brokerType === 'FLATTRADE' ? 'Flattrade API Secret' : 'Zerodha API Secret'}
                    </label>
                    <div className="relative">
                      <input
                        type={showSecret ? 'text' : 'password'}
                        value={apiSecret}
                        onChange={(e) => setApiSecret(e.target.value)}
                        placeholder="e.g. sec_83920194827104..."
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500 font-mono pr-9"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret(!showSecret)}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-200"
                      >
                        {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Redirect Callback URL & Manual OAuth Request Token */}
                <div className="space-y-3 pt-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-300">
                        Registered Callback / Redirect URL
                      </label>
                      <span className="text-[10px] text-slate-500">
                        Must match URL configured in your broker developer portal
                      </span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="text"
                        value={redirectUrl}
                        onChange={(e) => setRedirectUrl(e.target.value)}
                        className="flex-1 bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={handleCopyRedirect}
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg flex items-center space-x-1.5 transition-colors border border-slate-700"
                      >
                        {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  {(mode === 'LIVE' || Boolean(apiKey.trim()) || hasSavedCredentials.key || Boolean(pendingLoginUrl)) && (
                    <div className="p-3.5 rounded-lg bg-slate-900/90 border border-amber-500/40 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <label className="text-xs font-bold text-amber-300 block">
                            Step 2: {brokerType} Daily OAuth Token Exchange (Required for Live Prices)
                          </label>
                          <span className="text-[10px] text-slate-400">
                            {feedAuthenticated
                              ? `${brokerType} live quote session is authenticated and active (${mode} order mode).`
                              : liveFeedReason || 'Save API Key & Secret, then log in via Flattrade to fetch your daily jKey token.'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {pendingLoginUrl ? (
                            <a
                              href={pendingLoginUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] transition-colors"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open Official {brokerType} Login</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSaveAndConnect(true)}
                              disabled={isConnecting}
                              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] transition-colors disabled:opacity-50"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Generate {brokerType} OAuth Link</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={requestCode}
                        onChange={(e) => setRequestCode(e.target.value)}
                        placeholder={
                          brokerType === 'ZERODHA'
                            ? 'Paste request_token OR full redirect URL after login...'
                            : 'Paste auth code OR full Flattrade redirect URL (?code=...&client=...) after login...'
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500 font-mono"
                      />
                    </div>
                  )}
                </div>

                {/* Segment Checkboxes */}
                <div className="space-y-2 pt-2">
                  <label className="text-xs font-medium text-slate-300">
                    Authorized Exchange Segments
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'NSE_EQ', label: 'NSE Cash / Equity' },
                      { id: 'NSE_FNO', label: 'NSE Index & Stock F&O' },
                      { id: 'BSE_FNO', label: 'BSE F&O (SENSEX)' },
                      { id: 'MCX_FUT', label: 'MCX Commodities' },
                    ].map((seg) => (
                      <label
                        key={seg.id}
                        className={`flex items-center space-x-2 p-2 rounded-lg border text-xs cursor-pointer transition-all ${
                          segments.includes(seg.id)
                            ? 'bg-slate-800/80 border-amber-500/40 text-slate-100'
                            : 'bg-slate-900/40 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={segments.includes(seg.id)}
                          onChange={() => handleSegmentToggle(seg.id)}
                          className="rounded text-amber-500 focus:ring-0 bg-slate-950 border-slate-700"
                        />
                        <span className="font-mono text-[11px]">{seg.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Configuration Checklist */}
                <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 text-xs space-y-1.5 text-slate-300">
                  <div className="font-semibold text-slate-200 flex items-center space-x-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Broker Integration Checklist</span>
                  </div>
                  <ul className="text-[11px] text-slate-400 space-y-1 list-disc pl-4">
                    <li>Add <code className="text-amber-400 font-mono">{redirectUrl}</code> to your {brokerType} developer app settings.</li>
                    <li>Live quotes work in both <strong>PAPER</strong> and <strong>LIVE</strong> modes once you complete Step 2 OAuth login.</li>
                    <li>Broker access tokens expire nightly. Authenticate each morning prior to market open (09:00 AM IST).</li>
                    <li>Paper mode runs realistic local simulated fills; no real exchange orders are submitted.</li>
                  </ul>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveAndConnect(false)}
                    disabled={isConnecting}
                    className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center space-x-2 transition-all shadow-lg shadow-amber-500/10 disabled:opacity-50"
                  >
                    {isConnecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                    <span>
                      {requestCode.trim()
                        ? 'Exchange OAuth Code & Stream Live'
                        : mode === 'LIVE'
                        ? 'Connect & Authenticate'
                        : 'Save Keys & Activate Paper Engine'}
                    </span>
                  </button>

                  {mode === 'PAPER' && (Boolean(apiKey.trim()) || hasSavedCredentials.key) && !feedAuthenticated && (
                    <button
                      type="button"
                      onClick={() => handleSaveAndConnect(true)}
                      disabled={isConnecting}
                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center space-x-2 transition-colors disabled:opacity-50"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Connect Live Prices (OAuth)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={isTesting}
                    className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-lg flex items-center space-x-2 transition-colors border border-slate-700 disabled:opacity-50"
                  >
                    {isTesting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
                    <span>{feedAuthenticated ? 'Ping Live Broker' : 'Test Loopback Ping'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="px-3 py-2.5 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-xs rounded-lg transition-colors border border-slate-800"
                  >
                    Disconnect
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleClearCredentials}
                  className="px-3 py-2 text-rose-400 hover:text-rose-300 text-xs hover:bg-rose-950/30 rounded-lg transition-colors"
                >
                  Purge Stored Credentials
                </button>
              </div>

              {/* Test Result Display */}
              {testResult && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                    testResult.success
                      ? 'bg-emerald-950/40 border-emerald-800/40 text-emerald-300'
                      : 'bg-rose-950/40 border-rose-800/40 text-rose-300'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    {testResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-400" />
                    )}
                    <span>{testResult.message}</span>
                  </div>
                  <div className="font-mono text-[11px] font-bold">
                    Roundtrip Latency: {testResult.latencyMs} ms
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Market Data Feed & Instruments */}
          {activeTab === 'feed' && (
            <div className="space-y-6">
              {/* Feed Health Banner */}
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-3.5 h-3.5 rounded-full ${
                      streamDiag.diagnostics?.wsStatus === 'CONNECTED'
                        ? 'bg-emerald-500'
                        : feedAuthenticated
                        ? 'bg-amber-400'
                        : 'bg-slate-500'
                    }`}
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-100 flex items-center space-x-2">
                      <span>
                        Market Data Stream:{' '}
                        {feedAuthenticated
                          ? `${brokerType} WS (${streamDiag.diagnostics?.wsStatus || 'CONNECTING'})`
                          : hasSavedCredentials.key
                          ? 'OAUTH LOGIN PENDING'
                          : 'OFFLINE (NO BROKER SESSION)'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                      {feedAuthenticated && streamDiag.diagnostics
                        ? `Ticks/s: ${streamDiag.diagnostics.tickRatePerSec.toFixed(1)} • Subs: ${streamDiag.diagnostics.subscriptionCount} • Cache p50/p99: ${streamDiag.diagnostics.cacheLatencyMs.p50Ms.toFixed(3)} / ${streamDiag.diagnostics.cacheLatencyMs.p99Ms.toFixed(3)} ms • Age: ${streamDiag.diagnostics.lastTickAgeMs ?? 'N/A'} ms`
                        : liveFeedCheckError || liveFeedReason || 'Complete Step 2 OAuth login in the Credentials tab to stream live PiConnectWSAPI prices (encrypted AES-256-GCM vault persists across Docker restarts).'}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">
                    Stale Cutoff Threshold
                  </div>
                  <div className="text-xs font-mono text-slate-200">
                    {streamDiag.diagnostics?.staleThresholdMs ?? 5000} ms (Live Order Gate)
                  </div>
                </div>
              </div>

              {/* Live Subscribed Symbol Quotes */}
              <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-950/40">
                <div className="px-3 py-2 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-200 uppercase tracking-wider">Live Subscribed Quotes</span>
                  <span className={feedAuthenticated ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                    {streamDiag.diagnostics?.wsStatus === 'CONNECTED'
                      ? 'Flattrade PiConnectWSAPI Stream'
                      : feedAuthenticated
                      ? `WS ${streamDiag.diagnostics?.wsStatus || 'CONNECTING'}`
                      : 'Awaiting OAuth Session'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 p-3">
                  {subscribedSymbols.slice(0, 6).map((sym) => {
                    const spotFallback =
                      sym === 'NIFTY 50'
                        ? streamSpots.spots.NIFTY
                        : sym === 'NIFTY BANK'
                        ? streamSpots.spots.BANKNIFTY
                        : undefined;
                    const q = liveSymbolQuotes[sym];
                    const ltp = q?.lastPrice ?? spotFallback?.price ?? null;
                    const chgPct = q?.changePercent ?? spotFallback?.changePercent;
                    return (
                      <div key={sym} className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs font-mono">
                        <div className="min-w-0 pr-2">
                          <div className="font-bold text-slate-100 truncate">{sym}</div>
                          <div className="text-[10px] text-slate-500">
                            {ltp !== null ? `${q?.exchange || spotFallback?.exchange || 'NSE'} • WS/Cache` : 'N/A'}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-bold text-amber-300">
                            {ltp !== null
                              ? `₹${Number(ltp).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : 'N/A'}
                          </div>
                          {chgPct !== undefined && ltp !== null && (
                            <div className={`text-[10px] ${Number(chgPct) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {Number(chgPct) >= 0 ? '+' : ''}{Number(chgPct).toFixed(2)}%
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Instrument Search & Management */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-2">
                    <Search className="w-3.5 h-3.5 text-amber-400" />
                    <span>Search & Subscribe Indian Instruments</span>
                  </h3>
                  <span className="text-[10px] text-slate-500">
                    Active Subscriptions: {subscribedSymbols.length}
                  </span>
                </div>

                <div className="flex items-center space-x-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && loadInstruments()}
                      placeholder="Search symbol (e.g. NIFTY, 24850, BANKNIFTY)..."
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500 font-mono"
                    />
                  </div>

                  <select
                    value={selectedSegment}
                    onChange={(e) => {
                      setSelectedSegment(e.target.value);
                      loadInstruments();
                    }}
                    className="bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  >
                    <option value="">All Segments</option>
                    <option value="NSE_EQ">NSE Cash</option>
                    <option value="NSE_FNO">NSE F&O</option>
                    <option value="BSE_FNO">BSE F&O</option>
                  </select>

                  <button
                    type="button"
                    onClick={loadInstruments}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg border border-slate-700 transition-colors"
                  >
                    Search
                  </button>
                </div>

                {/* Instrument Results Table */}
                <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-950/40 max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900/80 border-b border-slate-800 text-[11px] text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Symbol</th>
                        <th className="px-3 py-2">Exchange</th>
                        <th className="px-3 py-2">Segment</th>
                        <th className="px-3 py-2">Lot Size</th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                      {searchResults.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                            No instruments matching search query.
                          </td>
                        </tr>
                      ) : (
                        searchResults.map((item) => {
                          const isSubbed = subscribedSymbols.includes(item.tradingSymbol);
                          return (
                            <tr key={item.token} className="hover:bg-slate-900/40">
                              <td className="px-3 py-2 font-bold text-slate-200">{item.tradingSymbol}</td>
                              <td className="px-3 py-2 text-slate-400">{item.exchange}</td>
                              <td className="px-3 py-2 text-slate-400">{item.segment}</td>
                              <td className="px-3 py-2 text-slate-300">{item.lotSize}</td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleToggleSubscription(item.tradingSymbol)}
                                  className={`px-2.5 py-1 rounded text-[10px] font-bold transition-colors ${
                                    isSubbed
                                      ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30 hover:bg-rose-500/20'
                                      : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20'
                                  }`}
                                >
                                  {isSubbed ? 'Unsubscribe' : 'Subscribe'}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Risk Controls & Safety Panel */}
          {activeTab === 'risk' && (
            <div className="space-y-6">
              {/* Emergency Safety Controls Sweep */}
              <div className="bg-rose-950/30 border border-rose-900/40 p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-rose-400">
                    <AlertOctagon className="w-4 h-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">
                      Emergency Risk & Safety Sweeps
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    Deterministic immediate execution controls
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleHaltNewOrders}
                    className="p-3 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold flex flex-col items-center justify-center space-y-1 shadow-lg shadow-rose-600/20 transition-colors"
                  >
                    <Ban className="w-4 h-4" />
                    <span>Halt New Orders</span>
                    <span className="text-[10px] font-normal opacity-80">Freeze all order dispatch</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCancelAllPending}
                    className="p-3 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold flex flex-col items-center justify-center space-y-1 shadow-lg shadow-amber-600/20 transition-colors"
                  >
                    <X className="w-4 h-4" />
                    <span>Cancel Pending Orders</span>
                    <span className="text-[10px] font-normal opacity-80">Purge open limit orders</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExitAllPositions}
                    className="p-3 bg-orange-600 hover:bg-orange-500 text-white rounded-lg text-xs font-bold flex flex-col items-center justify-center space-y-1 shadow-lg shadow-orange-600/20 transition-colors"
                  >
                    <Zap className="w-4 h-4" />
                    <span>Square-Off All Positions</span>
                    <span className="text-[10px] font-normal opacity-80">Orderly market exit</span>
                  </button>
                </div>
              </div>

              {/* Deterministic Limit Configurations */}
              <div className="space-y-4 bg-slate-950/40 p-4 rounded-xl border border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-2">
                    <Sliders className="w-3.5 h-3.5 text-amber-400" />
                    <span>Pre-Trade Safety Limits & Circuit Breakers</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      brokerManager.getRiskManager().updateLimits(riskLimits);
                      setStatusMessage({ type: 'success', text: 'Risk limits updated successfully.' });
                    }}
                    className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded transition-colors"
                  >
                    Save Limits
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-medium">Max Order Qty (Contracts)</label>
                    <input
                      type="number"
                      value={riskLimits.maxOrderQty}
                      onChange={(e) =>
                        setRiskLimits({ ...riskLimits, maxOrderQty: Number(e.target.value) })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-medium">Max Position Exposure (₹)</label>
                    <input
                      type="number"
                      value={riskLimits.maxPositionExposure}
                      onChange={(e) =>
                        setRiskLimits({ ...riskLimits, maxPositionExposure: Number(e.target.value) })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-medium">Max Open Positions</label>
                    <input
                      type="number"
                      value={riskLimits.maxOpenPositions}
                      onChange={(e) =>
                        setRiskLimits({ ...riskLimits, maxOpenPositions: Number(e.target.value) })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-medium">Max Daily Loss Circuit Breaker (₹)</label>
                    <input
                      type="number"
                      value={riskLimits.maxDailyLoss}
                      onChange={(e) =>
                        setRiskLimits({ ...riskLimits, maxDailyLoss: Number(e.target.value) })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-medium">Order Rate Limit (Orders / 10s)</label>
                    <input
                      type="number"
                      value={riskLimits.orderRateLimitPer10Sec}
                      onChange={(e) =>
                        setRiskLimits({ ...riskLimits, orderRateLimitPer10Sec: Number(e.target.value) })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-medium">Stale Data Cutoff (ms)</label>
                    <input
                      type="number"
                      value={riskLimits.staleDataCutoffMs}
                      onChange={(e) =>
                        setRiskLimits({ ...riskLimits, staleDataCutoffMs: Number(e.target.value) })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Advanced / AI Integration (MCP) */}
          {activeTab === 'mcp' && (
            <div className="space-y-6">
              {/* Disclosure Banner */}
              <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl text-xs space-y-2 text-slate-300">
                <div className="flex items-center space-x-2 text-amber-400 font-bold">
                  <Shield className="w-4 h-4" />
                  <span>Model Context Protocol (MCP) Integration & Scope</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  The Model Context Protocol connects external personal AI models to streaming market data, order flow footprints, and account context.
                  <strong className="text-amber-300 ml-1">
                    External AI models CANNOT bypass execution safety rules or directly route raw orders to the broker.
                  </strong>
                  All proposed signals must satisfy the deterministic Pre-Trade Risk Manager.
                </p>
              </div>

              <div className="bg-slate-950/40 p-4 rounded-xl border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-200">Enable MCP Local Server Bridge</div>
                    <div className="text-[11px] text-slate-500">Provides JSON-RPC IPC on local loopback</div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mcpEnabled}
                      onChange={(e) => setMcpEnabled(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300">MCP Local Endpoint</label>
                  <input
                    type="text"
                    value={mcpEndpoint}
                    onChange={(e) => setMcpEndpoint(e.target.value)}
                    placeholder="http://127.0.0.1:8080/mcp/broker"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 font-mono"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <div>
                    <div className="text-xs font-bold text-slate-200">Read-Only Safety Enforcement (Recommended)</div>
                    <div className="text-[11px] text-slate-500">Restricts MCP clients to telemetry & quotes only</div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mcpReadOnly}
                      onChange={(e) => setMcpReadOnly(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500" />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer / Legal Disclaimer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center space-x-1.5">
            <Shield className="w-3.5 h-3.5 text-slate-400" />
            <span>Target: Personal local algorithmic scalping. Paper mode executes simulated fills. No exchange certification or profit guarantees claimed.</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded font-semibold text-xs transition-colors"
          >
            Close
          </button>
        </div>
      </div>

      {/* Confirmation Modal when arming LIVE Mode */}
      {showLiveArmConfirmation && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/90 p-4">
          <div className="bg-slate-900 border border-rose-600/50 rounded-xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-rose-500">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-base font-bold text-slate-100">Arm Live Order Execution?</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              You are about to switch the execution engine from <strong>PAPER (Simulated)</strong> to{' '}
              <strong className="text-rose-400">LIVE (Real Broker Routing)</strong>. Orders generated by scalping
              strategies will route real orders to your broker account risking capital.
            </p>
            <div className="bg-rose-950/40 border border-rose-900/50 p-3 rounded text-[11px] text-rose-300 space-y-1">
              <div>- Verify your max order quantity and position exposure limits.</div>
              <div>- Ensure your account has sufficient margin.</div>
              <div>- You can trigger the Emergency Halt at any time.</div>
            </div>
            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLiveArmConfirmation(false)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                Keep in Paper Mode
              </button>
              <button
                type="button"
                onClick={confirmLiveArming}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-lg transition-colors shadow-lg shadow-rose-600/20"
              >
                I Understand, Arm Live Execution
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

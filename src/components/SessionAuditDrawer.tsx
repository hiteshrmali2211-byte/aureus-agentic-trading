/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Clock,
  Download,
  Trash2,
  Filter,
  CheckCircle2,
  Activity,
  Layers,
  ArrowRightLeft,
  ChevronDown,
  Sparkles,
  Zap,
  FileCode,
  LineChart,
  Bot,
  Copy,
  Check,
} from 'lucide-react';
import {
  TradingSession,
  SessionActivityLog,
  getAllSessionActivities,
  getActivitiesForSession,
  clearSessionActivities,
  exportActivitiesToCsv,
  getAllSessions,
  switchSession,
  logoutSession,
} from '../utils/sessionManager.ts';

interface SessionAuditDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeSession: TradingSession | null;
  onSwitchMarketRequest: () => void;
  onSessionUpdated: (session: TradingSession | null) => void;
}

export const SessionAuditDrawer: React.FC<SessionAuditDrawerProps> = ({
  isOpen,
  onClose,
  activeSession,
  onSwitchMarketRequest,
  onSessionUpdated,
}) => {
  const [activities, setActivities] = useState<SessionActivityLog[]>([]);
  const [allSessions, setAllSessions] = useState<TradingSession[]>([]);
  const [filterMode, setFilterMode] = useState<'current' | 'all'>('current');
  const [actionCategory, setActionCategory] = useState<string>('ALL');
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    refreshData();
  }, [isOpen, activeSession, filterMode]);

  const refreshData = () => {
    setAllSessions(getAllSessions());
    if (filterMode === 'current' && activeSession) {
      setActivities(getActivitiesForSession(activeSession.sessionId));
    } else {
      setActivities(getAllSessionActivities());
    }
  };

  if (!isOpen) return null;

  const handleCopySessionId = () => {
    if (!activeSession) return;
    navigator.clipboard.writeText(activeSession.sessionId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleDownloadCsv = () => {
    const csvData = exportActivitiesToCsv(filteredActivities);
    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    const sTag = activeSession ? activeSession.sessionId.slice(0, 15) : 'all_sessions';
    link.setAttribute('download', `aureus_session_audit_${sTag}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleClearHistory = () => {
    if (confirm('Clear audit activities for this view?')) {
      if (filterMode === 'current' && activeSession) {
        clearSessionActivities(activeSession.sessionId);
      } else {
        clearSessionActivities();
      }
      refreshData();
    }
  };

  const handleSwitchToSession = (sessionId: string) => {
    const switched = switchSession(sessionId);
    if (switched) {
      onSessionUpdated(switched);
      refreshData();
    }
  };

  const handleLogoutCurrentSession = () => {
    if (!activeSession) return;
    logoutSession(activeSession.sessionId);
    const nextSessions = getAllSessions();
    onSessionUpdated(nextSessions.length > 0 ? nextSessions[0] : null);
    refreshData();
  };

  // Filter activities by action category
  const filteredActivities = activities.filter((act) => {
    if (actionCategory === 'ALL') return true;
    if (actionCategory === 'AUTH') {
      return ['SESSION_LOGIN', 'SESSION_SWITCH', 'SESSION_LOGOUT'].includes(act.action);
    }
    if (actionCategory === 'TRADING') {
      return ['BACKTEST_EXECUTED', 'MT5_BRIDGE_DISPATCH', 'RISK_PARAMS_UPDATED'].includes(act.action);
    }
    if (actionCategory === 'STRATEGIES') {
      return ['STRATEGY_CREATED', 'STRATEGY_DELETED', 'STRATEGY_SELECTED'].includes(act.action);
    }
    if (actionCategory === 'RESEARCH') {
      return ['AI_RESEARCH_STARTED', 'AI_RESEARCH_COMPLETED', 'QUICK_CHECK_EXECUTED'].includes(act.action);
    }
    return true;
  });

  const getActionBadgeColor = (action: string) => {
    if (action.includes('LOGIN') || action.includes('SWITCH')) {
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
    }
    if (action.includes('BACKTEST') || action.includes('DISPATCH')) {
      return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
    }
    if (action.includes('STRATEGY')) {
      return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30';
    }
    if (action.includes('RESEARCH') || action.includes('CHECK')) {
      return 'bg-purple-500/20 text-purple-300 border-purple-500/30';
    }
    return 'bg-slate-700/50 text-slate-300 border-slate-600';
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-sm">
      <div className="w-full max-w-xl h-full bg-[var(--app-surface)] border-l border-amber-500/30 flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
              <Activity className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                Session Audit Trail & Activity Memory
              </h2>
              <p className="text-[11px] text-slate-400">
                Institutional activity log for regulatory compliance and session replay
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current Active Session Card */}
        {activeSession ? (
          <div className="p-4 bg-slate-900/60 border-b border-slate-800">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                    {activeSession.marketType === 'indian' ? 'IN' : 'GLB'}
                  </span>
                  <span className="font-semibold text-slate-100 text-sm">
                    {activeSession.displayName}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">
                    LIVE SESSION
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs font-mono text-slate-400">
                  <span>ID: {activeSession.sessionId}</span>
                  <button
                    onClick={handleCopySessionId}
                    className="p-1 text-slate-400 hover:text-amber-300 transition-colors"
                    title="Copy Session ID"
                  >
                    {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
                <div className="mt-1 flex items-center gap-4 text-[11px] text-slate-400">
                  <span>
                    Started: {new Date(activeSession.createdAt).toLocaleTimeString()}
                  </span>
                  <span>
                    Venue: <strong className="text-slate-200">{activeSession.brokerOrServer}</strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <button
                  onClick={onSwitchMarketRequest}
                  className="px-2.5 py-1 text-xs font-medium rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1 transition-all"
                >
                  <ArrowRightLeft className="w-3 h-3" />
                  <span>Switch Market</span>
                </button>
                <button
                  onClick={handleLogoutCurrentSession}
                  className="px-2.5 py-1 text-xs font-medium rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 flex items-center gap-1 transition-all"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Close Session</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 bg-slate-900/60 border-b border-slate-800 flex items-center justify-between">
            <div className="text-xs text-slate-400">
              No active session selected. Using guest workstation memory.
            </div>
            <button
              onClick={onSwitchMarketRequest}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Login to Market</span>
            </button>
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="p-3 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          {/* View Mode Toggle */}
          <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-xs">
            <button
              onClick={() => setFilterMode('current')}
              className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                filterMode === 'current'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Active Session ({getActivitiesForSession(activeSession?.sessionId || '').length})
            </button>
            <button
              onClick={() => setFilterMode('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                filterMode === 'all'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All History ({getAllSessionActivities().length})
            </button>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <select
              value={actionCategory}
              onChange={(e) => setActionCategory(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-300 focus:outline-none"
            >
              <option value="ALL">All Event Types</option>
              <option value="TRADING">Backtests & Dispatches</option>
              <option value="STRATEGIES">Strategy Operations</option>
              <option value="RESEARCH">Autonomous AI Research</option>
              <option value="AUTH">Logins & Switches</option>
            </select>

            <button
              onClick={handleDownloadCsv}
              disabled={filteredActivities.length === 0}
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-amber-300 transition-colors disabled:opacity-40"
              title="Download Activities as CSV"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={handleClearHistory}
              disabled={filteredActivities.length === 0}
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-red-400 transition-colors disabled:opacity-40"
              title="Clear visible activities"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Activity Timeline List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredActivities.length === 0 ? (
            <div className="text-center py-16 text-slate-500">
              <Clock className="w-10 h-10 mx-auto mb-2 text-slate-600 opacity-60" />
              <p className="text-sm">No activity records logged for this session filter.</p>
              <p className="text-xs text-slate-600 mt-1">
                Any backtest, strategy tweak, research run or MT5 trade will be recorded here in real time.
              </p>
            </div>
          ) : (
            filteredActivities.map((act) => (
              <div
                key={act.id}
                className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 hover:border-slate-700 transition-all text-xs"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono font-bold px-1 py-0.5 rounded bg-slate-800 text-slate-300">
                      {act.marketType === 'indian' ? 'IN' : 'GLB'}
                    </span>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${getActionBadgeColor(
                        act.action
                      )}`}
                    >
                      {act.action}
                    </span>
                    <span className="font-semibold text-slate-200">{act.title}</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {new Date(act.timestamp).toLocaleTimeString()}
                  </span>
                </div>

                <p className="text-slate-300 text-[11px] leading-relaxed mb-1">
                  {act.description}
                </p>

                <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono pt-1 border-t border-slate-800/50">
                  <span>Session: {act.sessionId.slice(0, 16)}...</span>
                  {act.metadata && (
                    <span className="text-amber-400/80">
                      {Object.keys(act.metadata).length} param(s)
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer info */}
        <div className="p-3 border-t border-slate-800 bg-slate-900/60 text-[11px] text-slate-400 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>Local Vault & Firestore Audit Active</span>
          </div>
          <span className="font-mono text-slate-500">
            {filteredActivities.length} event(s) recorded
          </span>
        </div>
      </div>
    </div>
  );
};

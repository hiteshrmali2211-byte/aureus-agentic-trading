/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { ArrowLeft, Shield, FileText, Scale } from 'lucide-react';

export type LegalDocType = 'privacy' | 'terms';

interface LegalDocumentViewProps {
  docType: LegalDocType;
  onChangeDoc: (doc: LegalDocType) => void;
  onClose: () => void;
}

export const LegalDocumentView: React.FC<LegalDocumentViewProps> = ({
  docType,
  onChangeDoc,
  onClose,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="min-h-screen bg-[var(--app-canvas-deep)] text-slate-200 px-4 py-8 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top bar */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 border border-amber-500/40 flex items-center justify-center">
              <Shield className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <span className="font-bold tracking-wider text-base text-white block">AUREUS</span>
              <span className="text-xs font-mono text-slate-400">
                Legal &amp; Regulatory Disclosures
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Legal documents" className="inline-flex bg-slate-900 p-1 rounded-lg border border-slate-800 text-xs font-mono">
              <button
                type="button"
                onClick={() => onChangeDoc('privacy')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                  docType === 'privacy'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Privacy Policy</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeDoc('terms')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                  docType === 'terms'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
                <span>Terms &amp; Conditions</span>
              </button>
            </nav>

            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Application</span>
            </button>
          </div>
        </header>

        {/* Main Document Body */}
        <main className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl space-y-6">
          {docType === 'privacy' ? (
            <article aria-labelledby="privacy-heading" className="space-y-5 text-sm leading-relaxed text-slate-300">
              <div className="space-y-1 border-b border-slate-800 pb-4">
                <p className="text-xs font-mono text-amber-400 uppercase tracking-wider">
                  Effective Date: November 2026
                </p>
                <h1 id="privacy-heading" className="text-2xl font-bold text-white">
                  Privacy Policy
                </h1>
                <p className="text-xs text-slate-400">
                  How Aureus handles account authentication, broker configuration data, strategy rules, and session logs.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">1. Information We Process</h2>
                <p>
                  When you register or sign in, we collect only the name, email address, and salted password hash needed to authenticate your account and issue single-use email verification codes. Saved strategy configurations, trade journals, and market portal selections are stored under your workspace session.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">2. Broker Credentials and API Keys</h2>
                <p>
                  Broker credentials, client IDs, and MCP endpoint URLs entered into Workspace Settings stay scoped to your local runtime environment or server-side proxy configuration. We do not sell, rent, or broadcast broker credentials to third-party marketing or analytics services.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">3. Cookies and Session Security</h2>
                <p>
                  Authentication uses HTTP-only, signed session cookies to verify requests to protected API endpoints. No cross-site advertising trackers or third-party ad pixels are embedded in this application.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">4. AI Strategy Synthesis Requests</h2>
                <p>
                  If you explicitly choose an LLM-assisted synthesis engine, your natural-language prompt and target asset symbol are sent through the backend proxy to generate candidate rules. The Condition Builder (No AI) and Code Lab modes run locally without calling external language models.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">5. Data Retention and Deletion</h2>
                <p>
                  You can clear saved browser credentials, saved strategies, and session activity logs directly from Trader Profile Settings or by signing out. For hosted environment deletion requests, contact your workspace administrator.
                </p>
              </section>
            </article>
          ) : (
            <article aria-labelledby="terms-heading" className="space-y-5 text-sm leading-relaxed text-slate-300">
              <div className="space-y-1 border-b border-slate-800 pb-4">
                <p className="text-xs font-mono text-amber-400 uppercase tracking-wider">
                  Effective Date: November 2026
                </p>
                <h1 id="terms-heading" className="text-2xl font-bold text-white">
                  Terms &amp; Conditions
                </h1>
                <p className="text-xs text-slate-400">
                  Software usage terms, Paper Mode defaults, market risk disclosures, and execution responsibilities.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">1. Software Tool Only (Not Financial Advice)</h2>
                <p>
                  Aureus is a quantitative research, strategy compilation, and order-routing interface. Nothing displayed in reports, backtests, signal indicators, or condition templates constitutes investment advice, a fiduciary recommendation, or a solicitation to buy or sell securities or derivatives. Aureus is not a SEBI-registered investment advisor or broker-dealer.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">2. Backtest and Paper Mode Disclaimer</h2>
                <p>
                  Simulated performance metrics, tick replay summaries, win rates, and net P&amp;L estimates shown in this application reflect historical, synthetic, or Paper Mode assumptions only. Past simulated results do not guarantee future real-market performance. Live fills differ due to liquidity, slippage, latency, bid-ask spreads, and statutory charges.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">3. Derivatives Trading Risk</h2>
                <p>
                  Trading index options, futures, and leveraged FX carries substantial risk of capital loss. Automated execution rules execute strictly based on your configured conditions, thresholds, and risk parameters. Always test strategies in Paper Mode before enabling any live broker flag.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">4. User Responsibilities and Statutory Charges</h2>
                <p>
                  You are solely responsible for verifying lot sizes, margin availability, marketable limit buffers, brokerage tariffs, STT, exchange transaction fees, GST, and stamp duty with your broker prior to submitting orders.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">5. Availability and Limitation of Liability</h2>
                <p>
                  The software is provided on an "as is" basis without warranties of uninterrupted market feed uptime or order execution. Operators and contributors are not liable for trading losses, connectivity interruptions, API rate limits, or third-party broker outages.
                </p>
              </section>
            </article>
          )}
        </main>
      </div>
    </div>
  );
};

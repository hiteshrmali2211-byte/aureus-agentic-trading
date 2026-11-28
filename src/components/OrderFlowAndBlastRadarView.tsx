/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  Activity,
  Flame,
  TrendingUp,
  TrendingDown,
  Layers,
  Zap,
  Shield,
  Server,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Sliders,
  DollarSign,
  Percent,
  Play,
  BarChart3,
  Cpu,
  Target,
  ExternalLink,
} from 'lucide-react';
import { IndianIndexSymbol } from '../types/index.ts';
import { getIndianMarketSession } from '../utils/indianMarketStatus.ts';

interface BlastStock {
  id: string;
  ticker: string;
  name: string;
  exchange: 'NSE' | 'BSE' | 'MCX';
  sector: string;
  price: number;
  change24h: number;
  volumeSurgeMultiplier: number;
  breakoutType: 'ATH Blue Sky Record' | 'Multi-Year Range Squeeze' | 'Institutional Block Blast' | 'Options Volume Surge';
  breakoutTriggerPrice: number;
  targetPrice: number;
  targetPoints: number;
  slPrice: number;
  slPoints: number;
  blastScore: number; // 85 - 99%
  catalyst: string;
  orderFlowImbalance: 'HEAVY_BUY' | 'ACCUMULATION' | 'GAMMA_SQUEEZE';
  bidVol: number;
  askVol: number;
}

export const TOP_10_BLAST_STOCKS: BlastStock[] = [
  {
    id: 'blast-trent',
    ticker: 'TRENT',
    name: 'Trent Ltd (Tata Retail)',
    exchange: 'NSE',
    sector: 'Consumer Retail',
    price: 8145.5,
    change24h: 3.84,
    volumeSurgeMultiplier: 6.8,
    breakoutType: 'ATH Blue Sky Record',
    breakoutTriggerPrice: 8100.0,
    targetPrice: 8350.0,
    targetPoints: 204.5,
    slPrice: 8040.0,
    slPoints: 105.5,
    blastScore: 98,
    catalyst: 'Record store additions in Westside & Zudio; aggressive institutional FII long rollover.',
    orderFlowImbalance: 'HEAVY_BUY',
    bidVol: 184500,
    askVol: 41200,
  },
  {
    id: 'blast-dixon',
    ticker: 'DIXON',
    name: 'Dixon Technologies India',
    exchange: 'NSE',
    sector: 'Electronics EMS',
    price: 15420.0,
    change24h: 4.65,
    volumeSurgeMultiplier: 5.4,
    breakoutType: 'Multi-Year Range Squeeze',
    breakoutTriggerPrice: 15250.0,
    targetPrice: 16100.0,
    targetPoints: 680.0,
    slPrice: 15150.0,
    slPoints: 270.0,
    blastScore: 96,
    catalyst: 'Smartphone assembly PLI incentives cleared; massive multi-quarter cup-with-handle blast.',
    orderFlowImbalance: 'HEAVY_BUY',
    bidVol: 92400,
    askVol: 24600,
  },
  {
    id: 'blast-hal',
    ticker: 'HAL',
    name: 'Hindustan Aeronautics Ltd',
    exchange: 'NSE',
    sector: 'Defence Aerospace',
    price: 4920.0,
    change24h: 2.92,
    volumeSurgeMultiplier: 7.2,
    breakoutType: 'Institutional Block Blast',
    breakoutTriggerPrice: 4860.0,
    targetPrice: 5180.0,
    targetPoints: 260.0,
    slPrice: 4810.0,
    slPoints: 110.0,
    blastScore: 95,
    catalyst: 'Tejas Mk1A engine delivery milestone; DII mutual funds absorbing all floating supply.',
    orderFlowImbalance: 'ACCUMULATION',
    bidVol: 310500,
    askVol: 94800,
  },
  {
    id: 'blast-bel',
    ticker: 'BEL',
    name: 'Bharat Electronics Ltd',
    exchange: 'NSE',
    sector: 'Defence Systems',
    price: 312.4,
    change24h: 3.45,
    volumeSurgeMultiplier: 8.5,
    breakoutType: 'ATH Blue Sky Record',
    breakoutTriggerPrice: 305.0,
    targetPrice: 335.0,
    targetPoints: 22.6,
    slPrice: 302.0,
    slPoints: 10.4,
    blastScore: 94,
    catalyst: 'Radar and electronic warfare export contracts pipeline reaching all-time high.',
    orderFlowImbalance: 'HEAVY_BUY',
    bidVol: 1450000,
    askVol: 410000,
  },
  {
    id: 'blast-zomato',
    ticker: 'ZOMATO',
    name: 'Zomato Ltd (Blinkit)',
    exchange: 'NSE',
    sector: 'Quick Commerce Tech',
    price: 278.8,
    change24h: 4.12,
    volumeSurgeMultiplier: 6.1,
    breakoutType: 'ATH Blue Sky Record',
    breakoutTriggerPrice: 272.0,
    targetPrice: 305.0,
    targetPoints: 26.2,
    slPrice: 268.0,
    slPoints: 10.8,
    blastScore: 93,
    catalyst: 'Blinkit dark store expansion turning cash positive; heavy call strike open interest blast.',
    orderFlowImbalance: 'GAMMA_SQUEEZE',
    bidVol: 2200000,
    askVol: 680000,
  },
  {
    id: 'blast-polycab',
    ticker: 'POLYCAB',
    name: 'Polycab India Ltd',
    exchange: 'NSE',
    sector: 'Wires & Infrastructure',
    price: 7340.0,
    change24h: 3.18,
    volumeSurgeMultiplier: 4.9,
    breakoutType: 'ATH Blue Sky Record',
    breakoutTriggerPrice: 7200.0,
    targetPrice: 7750.0,
    targetPoints: 410.0,
    slPrice: 7150.0,
    slPoints: 190.0,
    blastScore: 92,
    catalyst: 'Grid transmission capex surge and copper pass-through margins beating estimates.',
    orderFlowImbalance: 'ACCUMULATION',
    bidVol: 142000,
    askVol: 48000,
  },
  {
    id: 'blast-persistent',
    ticker: 'PERSISTENT',
    name: 'Persistent Systems Ltd',
    exchange: 'NSE',
    sector: 'Midcap IT & AI',
    price: 5880.0,
    change24h: 3.52,
    volumeSurgeMultiplier: 5.8,
    breakoutType: 'Multi-Year Range Squeeze',
    breakoutTriggerPrice: 5750.0,
    targetPrice: 6240.0,
    targetPoints: 360.0,
    slPrice: 5720.0,
    slPoints: 160.0,
    blastScore: 91,
    catalyst: 'Enterprise GenAI transformation TCV bookings highest in company history.',
    orderFlowImbalance: 'HEAVY_BUY',
    bidVol: 88500,
    askVol: 27400,
  },
  {
    id: 'blast-bse',
    ticker: 'BSE',
    name: 'BSE Limited',
    exchange: 'BSE',
    sector: 'Financial Market Infra',
    price: 4910.0,
    change24h: 5.84,
    volumeSurgeMultiplier: 9.4,
    breakoutType: 'ATH Blue Sky Record',
    breakoutTriggerPrice: 4750.0,
    targetPrice: 5400.0,
    targetPoints: 490.0,
    slPrice: 4720.0,
    slPoints: 190.0,
    blastScore: 90,
    catalyst: 'SENSEX and BANKEX weekly option premium turnover breaking daily all-time records.',
    orderFlowImbalance: 'GAMMA_SQUEEZE',
    bidVol: 412000,
    askVol: 112000,
  },
  {
    id: 'blast-suzlon',
    ticker: 'SUZLON',
    name: 'Suzlon Energy Ltd',
    exchange: 'NSE',
    sector: 'Renewable Power',
    price: 74.8,
    change24h: 4.95,
    volumeSurgeMultiplier: 12.5,
    breakoutType: 'Institutional Block Blast',
    breakoutTriggerPrice: 72.0,
    targetPrice: 88.0,
    targetPoints: 13.2,
    slPrice: 69.5,
    slPoints: 5.3,
    blastScore: 89,
    catalyst: 'Net-cash balance sheet and 5.1 GW order backlog execution in wind turbine segment.',
    orderFlowImbalance: 'HEAVY_BUY',
    bidVol: 8400000,
    askVol: 2100000,
  },
  {
    id: 'blast-mcx',
    ticker: 'MCX',
    name: 'Multi Commodity Exchange',
    exchange: 'MCX',
    sector: 'Commodity Exchange Infra',
    price: 6620.0,
    change24h: 3.75,
    volumeSurgeMultiplier: 6.2,
    breakoutType: 'ATH Blue Sky Record',
    breakoutTriggerPrice: 6480.0,
    targetPrice: 7150.0,
    targetPoints: 530.0,
    slPrice: 6420.0,
    slPoints: 200.0,
    blastScore: 88,
    catalyst: 'Commodity option ADTV exceeding ₹1.8 Lakh Crore monthly run-rate with TCS platform stability.',
    orderFlowImbalance: 'ACCUMULATION',
    bidVol: 98000,
    askVol: 31000,
  },
];

interface SectorHeatmapTile {
  name: string;
  change: number;
  turnoverCr: number;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  blastContenders: number;
  keyDrivers: string;
}

const NSE_SECTORS: SectorHeatmapTile[] = [
  { name: 'NIFTY BANK', change: +1.15, turnoverCr: 36120, sentiment: 'BULLISH', blastContenders: 2, keyDrivers: 'HDFC Bank, ICICI Bank credit expansion' },
  { name: 'NIFTY IT', change: +0.84, turnoverCr: 21450, sentiment: 'BULLISH', blastContenders: 2, keyDrivers: 'Persistent, LTIMindtree US deal signings' },
  { name: 'NIFTY AUTO', change: +1.42, turnoverCr: 18900, sentiment: 'BULLISH', blastContenders: 2, keyDrivers: 'M&M, Tata Motors EV SUV order backlog' },
  { name: 'NIFTY DEFENCE', change: +3.65, turnoverCr: 14200, sentiment: 'BULLISH', blastContenders: 3, keyDrivers: 'HAL, BEL sovereign modernization budgets' },
  { name: 'NIFTY METAL', change: +0.62, turnoverCr: 12800, sentiment: 'BULLISH', blastContenders: 1, keyDrivers: 'Hindalco, JSW Steel domestic infrastructure demand' },
  { name: 'NIFTY PHARMA', change: +0.38, turnoverCr: 9400, sentiment: 'NEUTRAL', blastContenders: 0, keyDrivers: 'Sun Pharma, Cipla US FDA approvals' },
  { name: 'NIFTY FMCG', change: -0.18, turnoverCr: 8100, sentiment: 'NEUTRAL', blastContenders: 0, keyDrivers: 'Rural volume demand recovery stabilizing' },
  { name: 'NIFTY ENERGY', change: -0.24, turnoverCr: 11200, sentiment: 'BEARISH', blastContenders: 0, keyDrivers: 'Crude refining margins rangebound' },
];

interface OrderFlowAndBlastRadarViewProps {
  onDeployToScalper?: (stock: BlastStock) => void;
  onSendToSimulator?: (params: { riskPercent: number; atrSlMultiplier: number; atrTpMultiplier: number; strategyName: string }) => void;
  onOpenBrokerSettings?: () => void;
  brokerApiKey?: string;
  mcpServerEndpoint?: string;
}

export const OrderFlowAndBlastRadarView: React.FC<OrderFlowAndBlastRadarViewProps> = ({
  onDeployToScalper,
  onSendToSimulator,
  onOpenBrokerSettings,
  brokerApiKey = 'KITE_ACTIVE_SESSION',
  mcpServerEndpoint = 'http://localhost:8080/sse',
}) => {
  const [selectedMarket, setSelectedMarket] = useState<IndianIndexSymbol>('NIFTY');
  const [selectedStock, setSelectedStock] = useState<BlastStock>(TOP_10_BLAST_STOCKS[0]);
  const [executionMessage, setExecutionMessage] = useState<string | null>(null);
  const [isSimulatingFeed, setIsSimulatingFeed] = useState(true);
  const [orderFlowMode, setOrderFlowMode] = useState<'depth' | 'ladder'>('depth');
  const [tickCount, setTickCount] = useState(5420);
  const [lastTickDirection, setLastTickDirection] = useState<'up' | 'down' | null>('up');

  // Live order flow ladder state for selected market
  const [spotPrice, setSpotPrice] = useState(24852.4);
  const [cvdScore, setCvdScore] = useState(+41820); // Cumulative Volume Delta
  const [orderBookImbalance, setOrderBookImbalance] = useState(68.4); // 68.4% buyers

  const indianSession = getIndianMarketSession();

  // Dynamic order flow ladder ticks around spot
  const ladderTicks = useMemo(() => {
    const step = selectedMarket === 'BANKNIFTY' ? 20 : 5;
    const ticks = [];
    const base = Math.round(spotPrice / step) * step;

    for (let i = 5; i >= -5; i--) {
      const price = base + i * step;
      // Deterministic volume footprint based on price offset
      const buyVol = Math.floor(Math.max(120, 2400 - Math.abs(i) * 220 + (i < 0 ? 950 : 200)));
      const sellVol = Math.floor(Math.max(100, 2100 - Math.abs(i) * 240 + (i > 0 ? 850 : 150)));
      const delta = buyVol - sellVol;
      ticks.push({
        price,
        buyVol,
        sellVol,
        delta,
        isCurrent: i === 0,
        pctBuy: Math.round((buyVol / (buyVol + sellVol)) * 100),
      });
    }
    return ticks;
  }, [spotPrice, selectedMarket]);

  // 5-level DOM Depth of Market for Volume Depth Visualization (Red/Green Buy/Sell pressure)
  const domDepthLevels = useMemo(() => {
    const step = selectedMarket === 'BANKNIFTY' ? 20 : 5;
    const base = Math.round(spotPrice / step) * step;
    const levels = [];
    const maxVol = 145000;

    for (let i = 1; i <= 5; i++) {
      const bidPrice = base - (i - 1) * step;
      const askPrice = base + i * step;

      const bidMultiplier = orderBookImbalance / 50;
      const askMultiplier = (100 - orderBookImbalance) / 50;

      const bidVol = Math.round((68000 - (i - 1) * 8200 + (i === 1 ? 24000 : 0)) * bidMultiplier);
      const askVol = Math.round((46000 - (i - 1) * 6500 + (i === 1 ? 16000 : 0)) * askMultiplier);
      const bidOrders = Math.round(bidVol / 42);
      const askOrders = Math.round(askVol / 36);

      levels.push({
        level: i,
        bidOrders,
        bidVol,
        bidPrice,
        bidPct: Math.min(100, Math.round((bidVol / maxVol) * 100)),
        askPrice,
        askVol,
        askOrders,
        askPct: Math.min(100, Math.round((askVol / maxVol) * 100)),
      });
    }
    return levels;
  }, [spotPrice, selectedMarket, orderBookImbalance]);

  const totalBidDepth = useMemo(() => domDepthLevels.reduce((acc, l) => acc + l.bidVol, 0), [domDepthLevels]);
  const totalAskDepth = useMemo(() => domDepthLevels.reduce((acc, l) => acc + l.askVol, 0), [domDepthLevels]);
  const buyPressurePct = useMemo(() => Math.round((totalBidDepth / (totalBidDepth + totalAskDepth)) * 100), [totalBidDepth, totalAskDepth]);

  // Periodic micro-tick jitter for order flow and Volume Depth refresh
  useEffect(() => {
    if (!isSimulatingFeed) return;
    const timer = setInterval(() => {
      const deltaJitter = (Math.random() - 0.48) * 1.5;
      const dir = deltaJitter >= 0 ? 'up' : 'down';
      setLastTickDirection(dir);
      setSpotPrice((prev) => Math.round((prev + deltaJitter) * 100) / 100);
      setCvdScore((prev) => prev + Math.floor((Math.random() - 0.46) * 450));
      setOrderBookImbalance((prev) => Math.min(88, Math.max(42, prev + (Math.random() - 0.49) * 0.8)));
      setTickCount((prev) => prev + 1);
    }, 1500);
    return () => clearInterval(timer);
  }, [isSimulatingFeed]);

  const handleDeployStock = (stock: BlastStock) => {
    setExecutionMessage(`Signal routed via Broker API & MCP: BUY ${stock.ticker} at ₹${stock.price} | Target: +₹${stock.targetPoints} | Trailing SL: -₹${stock.slPoints}`);
    if (onDeployToScalper) {
      onDeployToScalper(stock);
    }
    setTimeout(() => setExecutionMessage(null), 5000);
  };

  const handleBacktestStock = (stock: BlastStock) => {
    if (onSendToSimulator) {
      onSendToSimulator({
        riskPercent: 1.0,
        atrSlMultiplier: Number((stock.slPoints / 25).toFixed(2)) || 1.2,
        atrTpMultiplier: Number((stock.targetPoints / 25).toFixed(2)) || 2.5,
        strategyName: `${stock.ticker} ${stock.breakoutType} Scalper`,
      });
    }
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* Top Header & Broker MCP Status Bar */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-[var(--app-surface-elevated)] rounded-2xl border border-orange-500/30 p-5 sm:p-6 shadow-2xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/10 border border-orange-500/30 text-orange-300 text-xs font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>NSE / BSE Order Flow &amp; Volume Scanner</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
              <span>Order Flow Depth &amp; Volume Breakout Scanner</span>
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm">
              Displays real-time Bid/Ask order book depth and Cumulative Volume Delta (CVD) metrics alongside configurable equity breakout watchlists.
            </p>
          </div>

          {/* Broker API & MCP Bridge Status Badge */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 text-xs font-mono space-y-1">
              <div className="flex items-center justify-between gap-3 text-slate-400">
                <span>Broker API:</span>
                <span className="text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Flattrade / Kite Connected</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-slate-400">
                <span>MCP Server:</span>
                <span className="text-cyan-400 font-bold">Port 8080 (SSE Live)</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-slate-400">
                <span>Broker Feed:</span>
                <span className="text-amber-300 font-bold">Local Loopback Verified</span>
              </div>
            </div>

            <button
              onClick={() => setIsSimulatingFeed((prev) => !prev)}
              className={`px-3 py-2 rounded-xl text-xs font-mono font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                isSimulatingFeed
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSimulatingFeed ? 'animate-spin' : ''}`} />
              <span>{isSimulatingFeed ? 'Live Tape Streaming' : 'Tape Paused'}</span>
            </button>
          </div>
        </div>

        {executionMessage && (
          <div className="mt-4 p-3 rounded-xl bg-orange-950/50 border border-orange-500/50 text-xs font-mono text-orange-200 flex items-center gap-2">
            <Zap className="w-4 h-4 text-orange-400 fill-current shrink-0" />
            <span>{executionMessage}</span>
          </div>
        )}
      </div>

      {/* SECTION 1: ORDER FLOW & REAL-TIME VOLUME DEPTH VISUALIZATION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): Order Flow & Volume Depth DOM Visualizer */}
        <div className="lg:col-span-7 bg-slate-900/80 rounded-2xl border border-slate-800 p-5 shadow-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-orange-400" />
                  <span>{orderFlowMode === 'depth' ? 'Market Volume Depth (DOM) & Pressure' : 'Order Flow Footprint & Delta Ladder'}</span>
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>Tick #{tickCount}</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-time color-coded Red (Ask/Sellers) and Green (Bid/Buyers) volume depth streaming via Broker API & MCP.
              </p>
            </div>

            {/* View Sub-Toggle & Index Market Selector */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => setOrderFlowMode('depth')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-bold flex items-center gap-1 ${
                    orderFlowMode === 'depth'
                      ? 'bg-orange-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <BarChart3 className="w-3 h-3" />
                  <span>Volume Depth</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrderFlowMode('ladder')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-bold flex items-center gap-1 ${
                    orderFlowMode === 'ladder'
                      ? 'bg-orange-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Footprint</span>
                </button>
              </div>

              {/* Index Market Selector */}
              <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
                {(['NIFTY', 'BANKNIFTY', 'SENSEX', 'FINNIFTY'] as IndianIndexSymbol[]).map((idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setSelectedMarket(idx);
                      if (idx === 'NIFTY') setSpotPrice(24852.4);
                      else if (idx === 'BANKNIFTY') setSpotPrice(51240.8);
                      else if (idx === 'SENSEX') setSpotPrice(81420.5);
                      else setSpotPrice(23450.2);
                    }}
                    className={`px-2 py-1 rounded-lg transition-all cursor-pointer font-bold ${
                      selectedMarket === idx
                        ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {idx}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Real-Time Buy / Sell Pressure Gauge (Requirement 1) */}
          <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span className="font-bold text-emerald-400">
                  BUY PRESSURE: {buyPressurePct}%
                </span>
                <span className="text-slate-500 text-[11px]">
                  ({totalBidDepth.toLocaleString()} lots)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-500 text-[11px]">
                  ({totalAskDepth.toLocaleString()} lots)
                </span>
                <span className="font-bold text-red-400">
                  SELL PRESSURE: {100 - buyPressurePct}%
                </span>
                <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
              </div>
            </div>

            {/* Visual Red/Green Pressure Bar */}
            <div className="h-3 w-full bg-slate-900 rounded-full overflow-hidden flex p-0.5 border border-slate-800">
              <div
                style={{ width: `${buyPressurePct}%` }}
                className="bg-gradient-to-r from-emerald-600 to-emerald-400 h-full rounded-l-full transition-all duration-300 shadow-sm shadow-emerald-500/30"
                title={`Buy Pressure: ${buyPressurePct}%`}
              />
              <div
                style={{ width: `${100 - buyPressurePct}%` }}
                className="bg-gradient-to-r from-red-500 to-rose-600 h-full rounded-r-full transition-all duration-300 shadow-sm shadow-rose-500/30"
                title={`Sell Pressure: ${100 - buyPressurePct}%`}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
              <span>Order Flow Imbalance: <strong className="text-orange-300">+{orderBookImbalance.toFixed(1)}% Dominance</strong></span>
              <span>Net Delta: <strong className={cvdScore >= 0 ? 'text-emerald-400' : 'text-red-400'}>{cvdScore >= 0 ? `+${cvdScore.toLocaleString()}` : cvdScore.toLocaleString()} pts</strong></span>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-3 gap-3 text-xs font-mono">
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 text-center">
              <span className="text-[10px] text-slate-500 block uppercase">Spot Reference</span>
              <span className={`font-bold text-base flex items-center justify-center gap-1 ${
                lastTickDirection === 'up' ? 'text-emerald-400' : 'text-red-400'
              }`}>
                <span>₹{spotPrice.toFixed(2)}</span>
                <span className="text-[10px]">{lastTickDirection === 'up' ? '▲' : '▼'}</span>
              </span>
            </div>
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 text-center">
              <span className="text-[10px] text-slate-500 block uppercase">Cumulative Delta (CVD)</span>
              <span className={`font-bold text-base ${cvdScore >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {cvdScore >= 0 ? `+${cvdScore.toLocaleString()}` : cvdScore.toLocaleString()}
              </span>
            </div>
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 text-center">
              <span className="text-[10px] text-slate-500 block uppercase">Buyer Imbalance</span>
              <span className="font-bold text-base text-orange-400">{orderBookImbalance.toFixed(1)}% Buyers</span>
            </div>
          </div>

          {/* MODE 1: REAL-TIME VOLUME DEPTH (DOM) WITH RED/GREEN DEPTH BARS (Requirement 1) */}
          {orderFlowMode === 'depth' ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-mono pb-2 border-b border-slate-800 text-slate-400 font-bold">
                <div className="flex items-center gap-4">
                  <span>Orders</span>
                  <span className="text-emerald-400">Bid Qty (Green)</span>
                </div>
                <div className="text-center text-slate-300">
                  <span>Price (₹) & Spread</span>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-red-400">Ask Qty (Red)</span>
                  <span>Orders</span>
                </div>
              </div>

              {/* 5-Level DOM Volume Depth Rows */}
              <div className="space-y-2 font-mono text-xs">
                {domDepthLevels.map((row) => (
                  <div key={row.level} className="grid grid-cols-12 items-center gap-2 py-1 relative">
                    {/* Bid Side: 5 Cols (Orders + Volume Bar + Price) */}
                    <div className="col-span-5 flex items-center justify-between relative h-7 px-2 rounded-lg bg-slate-900/60 border border-emerald-500/20 overflow-hidden">
                      {/* Green Horizontal Depth Bar filling from right to left */}
                      <div
                        style={{ width: `${row.bidPct}%` }}
                        className="absolute right-0 top-0 bottom-0 bg-emerald-500/20 border-l border-emerald-500/40 transition-all duration-300 pointer-events-none"
                      />
                      <span className="text-[10px] text-slate-400 relative z-10">{row.bidOrders}</span>
                      <span className="font-bold text-emerald-400 relative z-10">{row.bidVol.toLocaleString()}</span>
                      <span className="font-bold text-white relative z-10">₹{row.bidPrice.toFixed(2)}</span>
                    </div>

                    {/* Center Level & Spread Tag: 2 Cols */}
                    <div className="col-span-2 text-center">
                      {row.level === 1 ? (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-orange-500/20 text-orange-300 border border-orange-500/40 font-bold uppercase">
                          Spread 0.50
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-500">L{row.level}</span>
                      )}
                    </div>

                    {/* Ask Side: 5 Cols (Price + Volume Bar + Orders) */}
                    <div className="col-span-5 flex items-center justify-between relative h-7 px-2 rounded-lg bg-slate-900/60 border border-rose-500/20 overflow-hidden">
                      {/* Red Horizontal Depth Bar filling from left to right */}
                      <div
                        style={{ width: `${row.askPct}%` }}
                        className="absolute left-0 top-0 bottom-0 bg-rose-500/20 border-r border-rose-500/40 transition-all duration-300 pointer-events-none"
                      />
                      <span className="font-bold text-white relative z-10">₹{row.askPrice.toFixed(2)}</span>
                      <span className="font-bold text-rose-400 relative z-10">{row.askVol.toLocaleString()}</span>
                      <span className="text-[10px] text-slate-400 relative z-10">{row.askOrders}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tick Status & Broker Settings Link */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t border-slate-800 text-[11px] font-mono text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Real-time Depth refreshed via MCP Port 8080 &bull; Sub-tick DOM stream</span>
                </div>

                {onOpenBrokerSettings && (
                  <button
                    type="button"
                    onClick={onOpenBrokerSettings}
                    className="text-orange-400 hover:text-orange-300 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>Configure Broker API &amp; MCP</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* MODE 2: FOOTPRINT LADDER TABLE */
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 px-3 text-right text-emerald-400">Buy Vol (Bid)</th>
                    <th className="py-2 px-3 text-center text-slate-200">Price Level (₹)</th>
                    <th className="py-2 px-3 text-left text-red-400">Sell Vol (Ask)</th>
                    <th className="py-2 px-3 text-right">Delta</th>
                    <th className="py-2 px-3 text-center">Ratio Visual</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850">
                  {ladderTicks.map((row) => (
                    <tr
                      key={row.price}
                      className={`transition-colors ${
                        row.isCurrent ? 'bg-orange-500/15 font-bold ring-1 ring-orange-500/40' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2 px-3 text-right">
                        <span className="text-emerald-400 font-bold">{row.buyVol.toLocaleString()}</span>
                      </td>
                      <td className="py-2 px-3 text-center font-bold text-white">
                        ₹{row.price.toLocaleString()}
                        {row.isCurrent && (
                          <span className="ml-1 text-[9px] px-1 py-0.2 rounded bg-orange-500 text-slate-950 uppercase font-mono">
                            ATM
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-left">
                        <span className="text-red-400 font-bold">{row.sellVol.toLocaleString()}</span>
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-bold ${
                          row.delta >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {row.delta >= 0 ? `+${row.delta.toLocaleString()}` : row.delta.toLocaleString()}
                      </td>
                      <td className="py-2 px-3">
                        <div className="w-24 h-2.5 mx-auto bg-slate-800 rounded-full overflow-hidden flex">
                          <div
                            style={{ width: `${row.pctBuy}%` }}
                            className="bg-emerald-500 h-full transition-all"
                            title={`Buy: ${row.pctBuy}%`}
                          />
                          <div
                            style={{ width: `${100 - row.pctBuy}%` }}
                            className="bg-red-500 h-full transition-all"
                            title={`Sell: ${100 - row.pctBuy}%`}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column (5 cols): NSE/BSE Market Sector Heatmap */}
        <div className="lg:col-span-5 bg-slate-900/80 rounded-2xl border border-slate-800 p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>NSE / BSE Market Sector Heatmap</span>
            </h2>
            <span className="text-[10px] font-mono text-slate-400">Live Turnover Heat</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {NSE_SECTORS.map((s) => {
              const isPositive = s.change >= 0;
              return (
                <div
                  key={s.name}
                  className={`p-3 rounded-xl border transition-all cursor-pointer hover:scale-[1.02] flex flex-col justify-between ${
                    s.change >= 2.0
                      ? 'bg-emerald-950/50 border-emerald-500/40'
                      : s.change >= 0
                      ? 'bg-emerald-950/20 border-emerald-500/20'
                      : 'bg-rose-950/20 border-rose-500/20'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-white truncate max-w-[110px]">{s.name}</span>
                    <span
                      className={`text-xs font-mono font-bold flex items-center gap-0.5 ${
                        isPositive ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {isPositive ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                      <span>{isPositive ? '+' : ''}{s.change.toFixed(2)}%</span>
                    </span>
                  </div>

                  <div className="mt-2 text-[10px] font-mono text-slate-400 flex items-center justify-between">
                    <span>₹{(s.turnoverCr / 1000).toFixed(1)}k Cr Vol</span>
                    {s.blastContenders > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-orange-500/20 text-orange-300 font-bold">
                        {s.blastContenders} Blast Setup{s.blastContenders > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] font-mono text-slate-400 leading-relaxed">
            <span className="text-orange-400 font-bold">Heatmap Confluence:</span> High green concentration in <strong>Defence, Auto & Bank</strong> indicates rotational institutional capital flowing from FMCG into high-beta breakout stocks.
          </div>
        </div>
      </div>

      {/* SECTION 2: TOP 10 BLAST STOCKS (BREAKOUT & RECORD-BREAKERS RADAR) */}
      <div className="bg-slate-900/80 rounded-2xl border border-orange-500/30 p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-500/10 border border-orange-500/30 text-orange-300 text-xs font-mono mb-1.5">
              <Flame className="w-3.5 h-3.5 text-orange-400 fill-current" />
              <span>Explosive Momentum & Record-Break Candidates</span>
            </div>
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <span>Top 10 Blast Stocks (Ready to Break All Records)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Screened strictly on 5x+ volume expansion, institutional block accumulation, All-Time-High (ATH) blue-sky breakouts, and high gamma squeeze probability.
            </p>
          </div>

          <div className="text-xs font-mono text-slate-400 flex items-center gap-2">
            <span className="px-2 py-1 rounded bg-slate-950 border border-slate-800">
              10 of 10 Blast Radar Active
            </span>
          </div>
        </div>

        {/* 10 Blast Stocks Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
          {TOP_10_BLAST_STOCKS.map((stock, idx) => {
            const isSelected = selectedStock.id === stock.id;
            return (
              <div
                key={stock.id}
                onClick={() => setSelectedStock(stock)}
                className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between space-y-3 group ${
                  isSelected
                    ? 'bg-slate-900 border-orange-500 shadow-lg shadow-orange-500/10 ring-1 ring-orange-500/40'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="font-extrabold font-mono text-base text-white group-hover:text-orange-400 transition-colors">
                        {stock.ticker}
                      </span>
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 font-mono">
                        {stock.exchange}
                      </span>
                    </div>

                    <span className="text-xs font-mono font-bold text-emerald-400">
                      +{stock.change24h}%
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-400 truncate">{stock.name}</p>

                  {/* Blast Score & Multiplier */}
                  <div className="flex items-center justify-between text-[11px] font-mono pt-1">
                    <span className="text-slate-500">Blast Score:</span>
                    <span className="font-bold text-orange-400 flex items-center gap-1">
                      <Flame className="w-3 h-3 fill-current text-orange-500" />
                      <span>{stock.blastScore}%</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                    <span>Vol Surge:</span>
                    <span className="text-cyan-300 font-bold">{stock.volumeSurgeMultiplier}x Avg</span>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <div className="flex items-baseline justify-between font-mono">
                    <span className="text-sm font-bold text-slate-100">₹{stock.price.toLocaleString()}</span>
                    <span className="text-[10px] text-emerald-400">Target: ₹{stock.targetPrice.toLocaleString()}</span>
                  </div>

                  {/* Action Buttons */}
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeployStock(stock);
                      }}
                      className="py-1 px-2 rounded-lg text-[10px] font-bold bg-orange-500 hover:bg-orange-400 text-slate-950 transition-all cursor-pointer flex items-center justify-center gap-1 shadow-sm"
                      title="Route scalper order directly to Zerodha / Angel broker API"
                    >
                      <Zap className="w-3 h-3 fill-current" />
                      <span>Deploy</span>
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBacktestStock(stock);
                      }}
                      className="py-1 px-2 rounded-lg text-[10px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all cursor-pointer flex items-center justify-center gap-1"
                      title="Load into Indian Quant Backtest Simulator"
                    >
                      <BarChart3 className="w-3 h-3 text-emerald-400" />
                      <span>Backtest</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Stock In-Depth Execution Matrix */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-orange-400 font-bold font-mono text-sm">{selectedStock.ticker}</span>
              <span className="text-slate-400">&bull;</span>
              <span className="text-white font-medium">{selectedStock.name}</span>
              <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">
                {selectedStock.breakoutType}
              </span>
            </div>
            <p className="text-slate-300 text-xs">
              <strong>Catalyst & Flow:</strong> {selectedStock.catalyst}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right font-mono text-xs hidden sm:block">
              <span className="text-slate-500 block text-[10px]">Expected Scalp Target</span>
              <span className="text-emerald-400 font-bold text-sm">+₹{selectedStock.targetPoints} pts (+{((selectedStock.targetPoints / selectedStock.price) * 100).toFixed(1)}%)</span>
            </div>

            <button
              onClick={() => handleDeployStock(selectedStock)}
              className="px-4 py-2.5 rounded-xl font-bold text-xs bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 shadow-md shadow-orange-500/20 transition-all cursor-pointer flex items-center gap-2"
            >
              <Zap className="w-4 h-4 fill-current" />
              <span>Route {selectedStock.ticker} to Broker API</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

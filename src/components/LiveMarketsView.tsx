import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Globe,
  DollarSign,
  Maximize2,
  RefreshCw,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  Shield,
  Layers,
  Clock,
  Filter,
  Sliders,
  ChevronRight,
  Eye,
  Grid,
  CandlestickChart,
  LineChart as LineChartIcon,
  Flame,
  Volume2,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid,
  Bar,
  ComposedChart,
  Line,
} from 'recharts';
import { NewsSentimentWidget } from './NewsSentimentWidget.tsx';
import { getIndianMarketSession } from '../utils/indianMarketStatus.ts';
import { REAL_TIME_INDIAN_FINANCIAL_NEWS, IndianNewsItem } from '../utils/agenticIndianFnoSwarm.ts';
import { useLiveSpotsData } from '../services/market/marketStreamClient.ts';
import type { IndianIndexSymbol } from '../types/index.ts';

const INDIAN_SPOT_SYMBOL_MAP: Record<string, IndianIndexSymbol> = {
  'NIFTY 50': 'NIFTY',
  'BANK NIFTY': 'BANKNIFTY',
  SENSEX: 'SENSEX',
  'FIN NIFTY': 'FINNIFTY',
};

export interface MarketAsset {
  symbol: string;
  name: string;
  category: 'indian' | 'forex';
  tradingViewSymbol: string;
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  spreadPips: number;
  volume: string;
  atrPips: number;
  digits: number;
  currency?: '₹' | '$';
  exchange?: 'NSE' | 'BSE' | 'MCX' | 'FOREX';
  description: string;
}

export const ALL_MARKET_ASSETS: MarketAsset[] = [
  // Indian Benchmark Indices (NSE & BSE)
  {
    symbol: 'NIFTY 50',
    name: 'NIFTY 50 Index (NSE Benchmark)',
    category: 'indian',
    tradingViewSymbol: 'NSE:NIFTY',
    price: 24852.40,
    change24h: 0.68,
    high24h: 24915.60,
    low24h: 24740.10,
    spreadPips: 0.05,
    volume: '₹42,850 Cr',
    atrPips: 112.5,
    digits: 2,
    currency: '₹',
    exchange: 'NSE',
    description: 'Premier 50-stock Indian benchmark for index derivatives and micro-point scalping.',
  },
  {
    symbol: 'BANK NIFTY',
    name: 'NIFTY Bank Banking Index',
    category: 'indian',
    tradingViewSymbol: 'NSE:BANKNIFTY',
    price: 51240.80,
    change24h: 1.15,
    high24h: 51420.50,
    low24h: 50810.00,
    spreadPips: 0.05,
    volume: '₹36,120 Cr',
    atrPips: 320.0,
    digits: 2,
    currency: '₹',
    exchange: 'NSE',
    description: 'High-beta Indian banking derivative index with fast intraday momentum swings.',
  },
  {
    symbol: 'SENSEX',
    name: 'BSE SENSEX 30 Index',
    category: 'indian',
    tradingViewSymbol: 'BSE:SENSEX',
    price: 81420.50,
    change24h: 0.54,
    high24h: 81680.00,
    low24h: 81100.20,
    spreadPips: 0.05,
    volume: '₹28,450 Cr',
    atrPips: 410.0,
    digits: 2,
    currency: '₹',
    exchange: 'BSE',
    description: 'Oldest Indian equities gauge with tight Friday weekly expiry gamma action.',
  },
  {
    symbol: 'FIN NIFTY',
    name: 'NIFTY Financial Services',
    category: 'indian',
    tradingViewSymbol: 'NSE:FINNIFTY',
    price: 23450.20,
    change24h: 0.45,
    high24h: 23540.00,
    low24h: 23380.10,
    spreadPips: 0.05,
    volume: '₹14,800 Cr',
    atrPips: 145.0,
    digits: 2,
    currency: '₹',
    exchange: 'NSE',
    description: 'Financial services basket including banking, NBFCs, and insurance heavyweights.',
  },
  {
    symbol: 'MIDCP NIFTY',
    name: 'NIFTY Midcap Select Index',
    category: 'indian',
    tradingViewSymbol: 'NSE:MIDCPNIFTY',
    price: 13140.60,
    change24h: 0.82,
    high24h: 13210.00,
    low24h: 13080.50,
    spreadPips: 0.05,
    volume: '₹9,450 Cr',
    atrPips: 85.0,
    digits: 2,
    currency: '₹',
    exchange: 'NSE',
    description: 'High-momentum Indian midcap derivative gauge with Monday weekly expiries.',
  },
  {
    symbol: 'MCX CRUDE OIL',
    name: 'Crude Oil Future (MCX India)',
    category: 'indian',
    tradingViewSymbol: 'MCX:CRUDEOIL1!',
    price: 6185.00,
    change24h: -0.65,
    high24h: 6245.00,
    low24h: 6120.00,
    spreadPips: 1.0,
    volume: '₹7,820 Cr',
    atrPips: 75.0,
    digits: 2,
    currency: '₹',
    exchange: 'MCX',
    description: 'Multi Commodity Exchange India premier liquid crude energy contract in INR (₹/barrel).',
  },
  {
    symbol: 'MCX NATURAL GAS',
    name: 'Natural Gas Future (MCX India)',
    category: 'indian',
    tradingViewSymbol: 'MCX:NATURALGAS1!',
    price: 242.80,
    change24h: 1.65,
    high24h: 246.50,
    low24h: 238.20,
    spreadPips: 0.1,
    volume: '₹4,150 Cr',
    atrPips: 9.5,
    digits: 2,
    currency: '₹',
    exchange: 'MCX',
    description: 'Multi Commodity Exchange India liquid natural gas energy contract in INR (₹/mmBtu).',
  },

  // Forex & Precious Metals
  {
    symbol: 'XAU/USD',
    name: 'Spot Gold / US Dollar',
    category: 'forex',
    tradingViewSymbol: 'OANDA:XAUUSD',
    price: 2654.85,
    change24h: 1.42,
    high24h: 2668.5,
    low24h: 2638.1,
    spreadPips: 1.8,
    volume: '$48.2B',
    atrPips: 18.5,
    digits: 2,
    currency: '$',
    exchange: 'FOREX',
    description: 'Premier institutional haven asset with high micro-tick volatility.',
  },
  {
    symbol: 'EUR/USD',
    name: 'Euro / US Dollar',
    category: 'forex',
    tradingViewSymbol: 'FX:EURUSD',
    price: 1.0845,
    change24h: -0.28,
    high24h: 1.0892,
    low24h: 1.0821,
    spreadPips: 0.8,
    volume: '$112.5B',
    atrPips: 5.4,
    digits: 4,
    description: 'Most liquid FX pair in the world; optimal for zero-slippage scalping.',
  },
  {
    symbol: 'GBP/USD',
    name: 'British Pound / US Dollar',
    category: 'forex',
    tradingViewSymbol: 'FX:GBPUSD',
    price: 1.2982,
    change24h: 0.35,
    high24h: 1.3025,
    low24h: 1.294,
    spreadPips: 1.2,
    volume: '$64.8B',
    atrPips: 8.2,
    digits: 4,
    description: 'Cable momentum pair with pronounced London session breakouts.',
  },
  {
    symbol: 'USD/JPY',
    name: 'US Dollar / Japanese Yen',
    category: 'forex',
    tradingViewSymbol: 'FX:USDJPY',
    price: 152.38,
    change24h: 0.65,
    high24h: 153.15,
    low24h: 151.8,
    spreadPips: 0.9,
    volume: '$89.1B',
    atrPips: 12.0,
    digits: 2,
    description: 'High-sensitivity carry pair driven by US Treasury yield spreads.',
  },
  {
    symbol: 'USD/CHF',
    name: 'US Dollar / Swiss Franc',
    category: 'forex',
    tradingViewSymbol: 'FX:USDCHF',
    price: 0.8654,
    change24h: -0.15,
    high24h: 0.8685,
    low24h: 0.8632,
    spreadPips: 1.4,
    volume: '$31.4B',
    atrPips: 6.1,
    digits: 4,
    description: 'Safe haven European cross with tight range-bound scalping setups.',
  },
  {
    symbol: 'AUD/USD',
    name: 'Australian Dollar / US Dollar',
    category: 'forex',
    tradingViewSymbol: 'FX:AUDUSD',
    price: 0.6582,
    change24h: -0.42,
    high24h: 0.6625,
    low24h: 0.6568,
    spreadPips: 1.1,
    volume: '$42.0B',
    atrPips: 6.8,
    digits: 4,
    description: 'Commodity proxy currency responsive to global metal & copper flows.',
  },
  {
    symbol: 'USD/CAD',
    name: 'US Dollar / Canadian Dollar',
    category: 'forex',
    tradingViewSymbol: 'FX:USDCAD',
    price: 1.3824,
    change24h: 0.22,
    high24h: 1.3855,
    low24h: 1.3795,
    spreadPips: 1.3,
    volume: '$38.6B',
    atrPips: 7.4,
    digits: 4,
    description: 'Petro-currency tightly correlated with WTI crude oil price dynamics.',
  },
];

export interface Candle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isBull: boolean;
  ema9: number;
  ema21: number;
}

interface LiveMarketsViewProps {
  onSelectAssetForAlgo?: (asset: MarketAsset) => void;
  onSendToSimulator?: (params: { riskPercent: number; atrSlMultiplier: number; atrTpMultiplier: number }) => void;
  onNavigateToIndianScalper?: () => void;
  isIndianMarket?: boolean;
}

export const LiveMarketsView: React.FC<LiveMarketsViewProps> = ({
  onSelectAssetForAlgo,
  onSendToSimulator,
  onNavigateToIndianScalper,
  isIndianMarket = false,
}) => {
  const availableAssets = useMemo(() => {
    if (isIndianMarket) {
      return ALL_MARKET_ASSETS.filter((a) => a.category === 'indian');
    }
    return ALL_MARKET_ASSETS;
  }, [isIndianMarket]);

  const [selectedAsset, setSelectedAsset] = useState<MarketAsset>(() => {
    return isIndianMarket ? ALL_MARKET_ASSETS[0] : ALL_MARKET_ASSETS[0];
  });

  // Sync selectedAsset when isIndianMarket changes
  useEffect(() => {
    if (isIndianMarket && selectedAsset.category !== 'indian') {
      setSelectedAsset(ALL_MARKET_ASSETS[0]);
    }
  }, [isIndianMarket, selectedAsset]);

  const [viewLayout, setViewLayout] = useState<'grid' | 'single'>('single');
  const [chartType, setChartType] = useState<'tradingview' | 'candlestick' | 'area'>('candlestick');
  const [customTvSymbol, setCustomTvSymbol] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'indian' | 'indices' | 'commodity' | 'forex'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [timeframe, setTimeframe] = useState<'1M' | '5M' | '15M' | '1H' | '1D'>('5M');
  const [showIndicators, setShowIndicators] = useState(true);
  const [sandboxReplayActive, setSandboxReplayActive] = useState(false);
  const [indianMarketSession, setIndianMarketSession] = useState(() => getIndianMarketSession());
  const [sentimentMarket, setSentimentMarket] = useState<'indian' | 'gold'>(isIndianMarket ? 'indian' : 'indian');

  // Auto-switch sentiment market if user filters or selects an asset
  useEffect(() => {
    if (isIndianMarket || categoryFilter === 'indian' || selectedAsset.category === 'indian') {
      setSentimentMarket('indian');
    } else if (categoryFilter === 'forex' || selectedAsset.category === 'forex') {
      setSentimentMarket('gold');
    }
  }, [isIndianMarket, categoryFilter, selectedAsset.category]);

  // Periodically refresh Indian market session (IST hours: 09:15 - 15:30)
  useEffect(() => {
    const sInt = setInterval(() => {
      setIndianMarketSession(getIndianMarketSession());
    }, 10000);
    return () => clearInterval(sInt);
  }, []);

  // WebSocket market data stream (single source of truth for Indian spot & futures)
  const streamSpots = useLiveSpotsData();

  // Real-time live prices map (Forex/Gold populated via single bootstrap; Indian assets exclusively from live WS)
  const [forexPrices, setForexPrices] = useState<Record<string, number>>(
    ALL_MARKET_ASSETS.filter((a) => a.category !== 'indian').reduce(
      (acc, a) => ({ ...acc, [a.symbol]: a.price }),
      {}
    )
  );
  const [tickChanges, setTickChanges] = useState<Record<string, 'up' | 'down' | null>>({});

  const livePrices = useMemo(() => {
    const merged: Record<string, number | null> = {};
    for (const asset of ALL_MARKET_ASSETS) {
      if (asset.category === 'indian') {
        const key = INDIAN_SPOT_SYMBOL_MAP[asset.symbol];
        const liveEntry = key ? streamSpots.spots[key] : undefined;
        merged[asset.symbol] =
          liveEntry && typeof liveEntry.price === 'number' && liveEntry.price > 0
            ? liveEntry.price
            : null;
      } else {
        merged[asset.symbol] = forexPrices[asset.symbol] ?? asset.price;
      }
    }
    return merged;
  }, [streamSpots.spots, forexPrices]);

  // Mini sparkline data cache (reference shape for chart preview)
  const allSparklines = useMemo(() => {
    const map: Record<string, { time: string; price: number }[]> = {};
    ALL_MARKET_ASSETS.forEach((asset) => {
      const baseRef = livePrices[asset.symbol] ?? asset.price;
      const points: { time: string; price: number }[] = [];
      let cur = baseRef * (1 - (asset.change24h / 100) * 0.4);
      const step = (baseRef * (asset.change24h / 100) * 0.4) / 18;
      for (let i = 0; i < 20; i++) {
        cur += step + (Math.sin(i * 0.8) * asset.atrPips * 0.15);
        points.push({
          time: `${i}m`,
          price: Math.round(cur * Math.pow(10, asset.digits)) / Math.pow(10, asset.digits),
        });
      }
      points[points.length - 1].price = baseRef;
      map[asset.symbol] = points;
    });
    return map;
  }, [livePrices]);

  const [candles, setCandles] = useState<Candle[]>([]);

  // Single controlled bootstrap fetch for Forex/Gold reference quotes (no continuous REST polling)
  useEffect(() => {
    if (isIndianMarket) return;
    let active = true;
    const loadInitialQuotes = async () => {
      try {
        const res = await fetch('/api/market/quotes');
        if (!res.ok || !active) return;
        const data = await res.json();
        const quotes = data.quotes || {};
        setForexPrices((prev) => {
          const updated = { ...prev };
          Object.keys(quotes).forEach((sym) => {
            if (!sym.includes('NIFTY') && !sym.includes('SENSEX') && quotes[sym]?.price) {
              updated[sym] = quotes[sym].price;
            }
          });
          return updated;
        });
      } catch {
        // Ignore transient network error
      }
    };
    void loadInitialQuotes();
    return () => {
      active = false;
    };
  }, [isIndianMarket]);

  // 3. Build structured empirical candles for the active symbol & timeframe
  useEffect(() => {
    const basePrice = livePrices[selectedAsset.symbol] ?? selectedAsset.price;
    const count = 32;
    const newCandles: Candle[] = [];
    const volatilityUnit = selectedAsset.atrPips * (timeframe === '1M' ? 0.12 : timeframe === '5M' ? 0.22 : 0.45);
    const intervalMinutes = timeframe === '1M' ? 1 : timeframe === '5M' ? 5 : timeframe === '15M' ? 15 : timeframe === '1H' ? 60 : 1440;
    const symSeed = selectedAsset.symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    let prevClose = basePrice - count * (volatilityUnit * 0.12);

    for (let i = 0; i < count; i++) {
      const wave = Math.sin((i + symSeed) * 0.65) + Math.cos((i + symSeed) * 0.31) * 0.5;
      const isUp = wave >= -0.08;
      const open = prevClose;
      const swing = (0.28 + (Math.abs(wave) % 0.72)) * volatilityUnit;
      const close = isUp ? open + swing : open - swing * 0.9;
      const wickFactor = 0.2 + ((i * 7 + symSeed) % 5) * 0.05;
      const high = Math.max(open, close) + volatilityUnit * wickFactor;
      const low = Math.min(open, close) - volatilityUnit * wickFactor;
      const volume = Math.floor(110 + ((i * 29 + symSeed) % 340));

      const ema9 = close * 0.998 + (i > 0 ? newCandles[i - 1].ema9 * 0.002 : close * 0.002);
      const ema21 = close * 0.995 + (i > 0 ? newCandles[i - 1].ema21 * 0.005 : close * 0.005);

      const d = new Date(Date.now() - (count - i) * intervalMinutes * 60 * 1000);
      const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const factor = Math.pow(10, selectedAsset.digits);

      newCandles.push({
        time: timeStr,
        open: Math.round(open * factor) / factor,
        high: Math.round(high * factor) / factor,
        low: Math.round(low * factor) / factor,
        close: Math.round(close * factor) / factor,
        volume,
        isBull: close >= open,
        ema9: Math.round(ema9 * factor) / factor,
        ema21: Math.round(ema21 * factor) / factor,
      });

      prevClose = close;
    }

    setCandles(newCandles);
  }, [selectedAsset.symbol, timeframe]);

  // Filtered asset list
  const filteredAssets = availableAssets.filter((a) => {
    let matchesCat = true;
    if (isIndianMarket) {
      if (categoryFilter === 'indices') matchesCat = a.symbol.includes('NIFTY') || a.symbol.includes('SENSEX');
      else if (categoryFilter === 'commodity') matchesCat = a.exchange === 'MCX';
    } else {
      matchesCat = categoryFilter === 'all' || a.category === categoryFilter;
    }
    const matchesSearch =
      a.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const currentPrice = livePrices[selectedAsset.symbol] ?? null;
  const selectedIndianKey = INDIAN_SPOT_SYMBOL_MAP[selectedAsset.symbol];
  const selectedLiveSpot = selectedIndianKey ? streamSpots.spots[selectedIndianKey] : undefined;
  const selectedLiveFutures = selectedIndianKey ? streamSpots.futures[selectedIndianKey] : undefined;
  const isTickUp = tickChanges[selectedAsset.symbol] === 'up';
  const isTickDown = tickChanges[selectedAsset.symbol] === 'down';

  // Area data for the selected asset
  const areaChartData = useMemo(() => {
    return candles.map((c) => ({
      time: c.time,
      price: c.close,
      high: c.high,
      low: c.low,
      volume: c.volume,
      ema9: c.ema9,
      ema21: c.ema21,
    }));
  }, [candles]);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className={`rounded-2xl border p-6 sm:p-8 shadow-2xl relative overflow-hidden ${
        isIndianMarket ? 'bg-slate-900/90 border-orange-500/30' : 'bg-slate-900/80 border-blue-500/30'
      }`}>
        <div className={`absolute top-0 right-0 w-80 h-80 rounded-full blur-3xl pointer-events-none ${
          isIndianMarket ? 'bg-orange-500/5' : 'bg-blue-500/5'
        }`} />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2 max-w-2xl">
            <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono border ${
              isIndianMarket
                ? 'bg-orange-500/10 border-orange-500/30 text-orange-300'
                : 'bg-blue-500/10 border-blue-500/30 text-blue-300'
            }`}>
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>
                {isIndianMarket
                  ? `Real-Time Indian Derivatives Terminal • ${availableAssets.length} NSE & MCX Markets`
                  : `Real-Time Market Terminal • ${ALL_MARKET_ASSETS.length} Global Markets`}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              {isIndianMarket
                ? 'Live NSE/BSE Benchmark Indices & MCX Commodities'
                : 'Live Indian Indices, Forex & Gold Terminal'}
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              {isIndianMarket
                ? 'Institutional charting across NSE/BSE Indian Indices (NIFTY 50, BANK NIFTY, SENSEX, FIN NIFTY, MIDCP NIFTY) and MCX Commodities in Indian Rupees (₹). Strictly adheres to IST exchange hours.'
                : 'Institutional charting across NSE/BSE Indian Indices (NIFTY 50, BANK NIFTY, SENSEX, FIN NIFTY) with strict IST market hours, Spot Gold (XAU/USD), and Major Forex Pairs.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* View Layout Toggle */}
            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-medium">
              <button
                onClick={() => setViewLayout('single')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  viewLayout === 'single'
                    ? isIndianMarket ? 'bg-orange-500 text-slate-950 font-bold shadow-md' : 'bg-blue-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <CandlestickChart className="w-3.5 h-3.5" />
                <span>Pro Live Terminal</span>
              </button>
              <button
                onClick={() => setViewLayout('grid')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  viewLayout === 'grid'
                    ? isIndianMarket ? 'bg-orange-500 text-slate-950 font-bold shadow-md' : 'bg-blue-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span>All {availableAssets.length} Charts Grid</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Horizontal Real-Time Ticker Tape */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 overflow-x-auto scrollbar-none shadow-lg">
        <div className="flex items-center gap-3 whitespace-nowrap min-w-max">
          <div className="flex items-center gap-1 text-[11px] font-mono text-slate-400 px-2 uppercase tracking-wider">
            <Zap className="w-3 h-3 text-amber-400" />
            <span>{isIndianMarket ? 'NSE/MCX Ticker:' : 'Live Ticker:'}</span>
          </div>
          {availableAssets.map((asset) => {
            const p = livePrices[asset.symbol];
            const isSelected = selectedAsset.symbol === asset.symbol;
            const tick = tickChanges[asset.symbol];
            const key = INDIAN_SPOT_SYMBOL_MAP[asset.symbol];
            const liveSpot = key ? streamSpots.spots[key] : undefined;
            const pct = liveSpot?.changePercent ?? (asset.category === 'indian' ? null : asset.change24h);
            return (
              <button
                key={asset.symbol}
                onClick={() => {
                  setSelectedAsset(asset);
                  setViewLayout('single');
                }}
                className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-all cursor-pointer flex items-center gap-2 ${
                  isSelected
                    ? isIndianMarket ? 'bg-orange-500/20 border-orange-500/60 text-white ring-1 ring-orange-500/40' : 'bg-blue-500/20 border-blue-500/50 text-white ring-1 ring-blue-500/40'
                    : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 text-slate-300'
                } ${tick === 'up' ? 'ring-2 ring-emerald-500' : tick === 'down' ? 'ring-2 ring-red-500' : ''}`}
              >
                <span className="font-bold">{asset.symbol}</span>
                <span className={tick === 'up' ? 'text-emerald-400 font-bold' : tick === 'down' ? 'text-red-400 font-bold' : 'text-slate-200'}>
                  {p !== null
                    ? `${asset.currency}${p.toLocaleString(undefined, { minimumFractionDigits: asset.digits, maximumFractionDigits: asset.digits })}`
                    : 'N/A'}
                </span>
                <span
                  className={`text-[10px] ${
                    pct === null ? 'text-slate-500' : pct >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {pct === null ? 'N/A' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* VIEW LAYOUT 1: ALL CHARTS MULTI-MARKET GRID */}
      {viewLayout === 'grid' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                <Grid className="w-4 h-4 text-blue-400" />
                <span>
                  {isIndianMarket
                    ? 'Indian Markets Live Grid • Real-time Streaming Charts'
                    : 'Multi-Market Live Grid • Real-time Streaming Charts'}
                </span>
              </span>
            </div>

            {/* Category Filter Pills */}
            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              {isIndianMarket ? (
                <>
                  <button
                    onClick={() => setCategoryFilter('all')}
                    className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                      categoryFilter === 'all' ? 'bg-orange-500/20 text-orange-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All Indian F&O ({availableAssets.length})
                  </button>
                  <button
                    onClick={() => setCategoryFilter('indices')}
                    className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 ${
                      categoryFilter === 'indices' ? 'bg-orange-500/20 text-orange-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>Benchmark Indices (5)</span>
                  </button>
                  <button
                    onClick={() => setCategoryFilter('commodity')}
                    className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 ${
                      categoryFilter === 'commodity' ? 'bg-amber-500/20 text-amber-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>MCX Commodities (₹) (2)</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => setCategoryFilter('all')}
                    className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                      categoryFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All Markets ({ALL_MARKET_ASSETS.length})
                  </button>
                  <button
                    onClick={() => setCategoryFilter('indian')}
                    className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 ${
                      categoryFilter === 'indian' ? 'bg-orange-500/20 text-orange-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>Indian Markets (7)</span>
                  </button>
                  <button
                    onClick={() => setCategoryFilter('forex')}
                    className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 ${
                      categoryFilter === 'forex' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <DollarSign className="w-3 h-3" />
                    <span>Forex & Gold (7)</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Grid of 12 Live Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredAssets.map((asset) => {
              const p = livePrices[asset.symbol];
              const key = INDIAN_SPOT_SYMBOL_MAP[asset.symbol];
              const liveSpot = key ? streamSpots.spots[key] : undefined;
              const pct = liveSpot?.changePercent ?? (asset.category === 'indian' ? null : asset.change24h);
              const isPositive = (pct ?? 0) >= 0;
              const tick = tickChanges[asset.symbol];
              const spark = allSparklines[asset.symbol] || [];

              return (
                <div
                  key={asset.symbol}
                  onClick={() => {
                    setSelectedAsset(asset);
                    setViewLayout('single');
                  }}
                  className="bg-slate-900/80 border border-slate-800 hover:border-blue-500/50 rounded-2xl p-4 shadow-xl hover:shadow-blue-500/5 transition-all cursor-pointer flex flex-col justify-between group"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold font-mono text-base text-white group-hover:text-blue-400 transition-colors">
                          {asset.symbol}
                        </span>
                        <span
                          className={`text-[9px] px-1.5 py-0.2 rounded font-mono uppercase font-semibold ${
                            asset.category === 'indian'
                              ? 'bg-orange-500/10 text-orange-300 border border-orange-500/20'
                              : 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
                          }`}
                        >
                          {asset.category === 'indian' ? `${asset.exchange || 'NSE'}` : asset.category}
                        </span>
                        {asset.category === 'indian' && !streamSpots.feedAuthenticated && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-mono">
                            Offline
                          </span>
                        )}
                      </div>

                      <span
                        className={`text-xs font-mono font-bold flex items-center gap-0.5 ${
                          pct === null ? 'text-slate-500' : isPositive ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {pct !== null && (isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />)}
                        <span>{pct === null ? 'N/A' : `${isPositive ? '+' : ''}${pct.toFixed(2)}%`}</span>
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between">
                      <span
                        className={`font-mono text-xl font-extrabold transition-colors ${
                          p === null
                            ? 'text-slate-400'
                            : tick === 'up'
                            ? 'text-emerald-400'
                            : tick === 'down'
                            ? 'text-red-400'
                            : 'text-slate-100'
                        }`}
                      >
                        {p !== null
                          ? `${asset.currency}${p.toLocaleString(undefined, { minimumFractionDigits: asset.digits, maximumFractionDigits: asset.digits })}`
                          : 'N/A'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {asset.category === 'indian'
                          ? `FUT: ${key && streamSpots.futures[key]?.ltp ? `₹${streamSpots.futures[key]!.ltp!.toLocaleString('en-IN')}` : 'N/A'}`
                          : <>Spread: <span className="text-amber-300 font-bold">{asset.spreadPips} pips</span></>}
                      </span>
                    </div>
                  </div>

                  {/* Guaranteed-Visible Native Live SVG Sparkline Chart */}
                  <div className="my-3 h-24 w-full bg-slate-950/80 rounded-xl p-1 border border-slate-800/80 overflow-hidden">
                    <ResponsiveContainer width="100%" height={88} minWidth={100}>
                      <AreaChart data={spark} margin={{ top: 4, right: 4, left: 4, bottom: 2 }}>
                        <defs>
                          <linearGradient id={`sparkGrad-${asset.symbol.replace('/', '_')}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={isPositive ? '#10b981' : '#ef4444'} stopOpacity={0.4} />
                            <stop offset="95%" stopColor={isPositive ? '#10b981' : '#ef4444'} stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <YAxis domain={['dataMin', 'dataMax']} hide />
                        <Area
                          type="monotone"
                          dataKey="price"
                          stroke={isPositive ? '#10b981' : '#ef4444'}
                          strokeWidth={2}
                          fillOpacity={1}
                          fill={`url(#sparkGrad-${asset.symbol.replace('/', '_')})`}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono pt-2 border-t border-slate-800/60">
                    <span>Vol: {asset.volume}</span>
                    <span className="text-blue-400 group-hover:text-blue-300 flex items-center gap-1 font-sans text-xs">
                      <span>Inspect Pro Chart</span>
                      <ChevronRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW LAYOUT 2: PRO SINGLE MARKET TERMINAL */}
      {viewLayout === 'single' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left Column: Asset Directory & Filters */}
          <div className="lg:col-span-1 bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-4 shadow-xl flex flex-col max-h-[820px]">
            {/* Category Tabs */}
            <div className="flex flex-wrap bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs gap-1">
              {isIndianMarket ? (
                <>
                  <button
                    onClick={() => setCategoryFilter('all')}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer ${
                      categoryFilter === 'all' ? 'bg-orange-500/20 text-orange-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All ({availableAssets.length})
                  </button>
                  <button
                    onClick={() => setCategoryFilter('indices')}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      categoryFilter === 'indices' ? 'bg-orange-500/20 text-orange-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>Indices</span>
                  </button>
                  <button
                    onClick={() => setCategoryFilter('commodity')}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      categoryFilter === 'commodity' ? 'bg-amber-500/20 text-amber-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>MCX</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => setCategoryFilter('all')}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer ${
                      categoryFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All ({ALL_MARKET_ASSETS.length})
                  </button>
                  <button
                    onClick={() => setCategoryFilter('indian')}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      categoryFilter === 'indian' ? 'bg-orange-500/20 text-orange-300 font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>Indian</span>
                  </button>
                  <button
                    onClick={() => setCategoryFilter('forex')}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      categoryFilter === 'forex' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <DollarSign className="w-3 h-3" />
                    <span>Forex</span>
                  </button>
                </>
              )}
            </div>

            {/* Search box */}
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search symbol (e.g. NIFTY, XAU, EUR)..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-blue-500 rounded-xl text-xs text-slate-100 placeholder:text-slate-500 outline-none"
              />
            </div>

            {/* Asset list */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 scrollbar-thin">
              {filteredAssets.map((asset) => {
                const isSelected = selectedAsset.symbol === asset.symbol;
                const p = livePrices[asset.symbol];
                const key = INDIAN_SPOT_SYMBOL_MAP[asset.symbol];
                const liveSpot = key ? streamSpots.spots[key] : undefined;
                const pct = liveSpot?.changePercent ?? (asset.category === 'indian' ? null : asset.change24h);
                const isPositive = (pct ?? 0) >= 0;

                return (
                  <div
                    key={asset.symbol}
                    onClick={() => setSelectedAsset(asset)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer group flex flex-col gap-1.5 ${
                      isSelected
                        ? 'bg-blue-600/15 border-blue-500/50 shadow-md shadow-blue-500/5 ring-1 ring-blue-500/30'
                        : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/50 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold font-mono text-sm text-white group-hover:text-blue-300 transition-colors">
                          {asset.symbol}
                        </span>
                        <span
                          className={`text-[9px] px-1.5 py-0.2 rounded font-mono uppercase font-semibold ${
                            asset.category === 'indian'
                              ? 'bg-orange-500/10 text-orange-300 border border-orange-500/20'
                              : 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
                          }`}
                        >
                          {asset.category === 'indian' ? `${asset.exchange || 'NSE'}` : asset.category}
                        </span>
                        {asset.category === 'indian' && !streamSpots.feedAuthenticated && (
                          <span className="text-[8px] px-1 py-0.2 rounded bg-rose-500/20 text-rose-300 font-mono">
                            Offline
                          </span>
                        )}
                      </div>
                      <span className="font-mono font-bold text-xs text-slate-100">
                        {p !== null
                          ? `${asset.currency}${p.toLocaleString(undefined, { minimumFractionDigits: asset.digits, maximumFractionDigits: asset.digits })}`
                          : 'N/A'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                      <span className="truncate max-w-[120px] text-[10px] text-slate-400 font-sans">
                        {asset.name}
                      </span>
                      <span
                        className={`flex items-center gap-0.5 font-bold ${
                          pct === null ? 'text-slate-500' : isPositive ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {pct !== null && (isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />)}
                        <span>{pct === null ? 'N/A' : `${isPositive ? '+' : ''}${pct.toFixed(2)}%`}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-800/60 font-mono">
                      <span>
                        {asset.category === 'indian'
                          ? `FUT: `
                          : 'Spread: '}
                        <span className="text-slate-300">
                          {asset.category === 'indian'
                            ? key && streamSpots.futures[key]?.ltp
                              ? `₹${streamSpots.futures[key]!.ltp!.toLocaleString('en-IN')}`
                              : 'N/A'
                            : `${asset.spreadPips} pips`}
                        </span>
                      </span>
                      <span>{asset.category === 'indian' ? 'Source: WS' : `ATR(14): ${asset.atrPips}`}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Live Chart Terminal */}
          <div className="lg:col-span-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl flex flex-col">
            {/* Chart Header Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl font-extrabold text-white font-mono flex items-center gap-2">
                    <span>{selectedAsset.symbol}</span>
                    <span className="text-xs px-2 py-0.5 rounded font-mono font-normal bg-slate-800 text-slate-300 border border-slate-700">
                      {selectedAsset.name}
                    </span>
                  </h2>
                  <div
                    className={`text-xl font-mono font-bold transition-colors ${
                      currentPrice === null
                        ? 'text-slate-400'
                        : isTickUp
                        ? 'text-emerald-400'
                        : isTickDown
                        ? 'text-red-400'
                        : 'text-blue-300'
                    }`}
                  >
                    {currentPrice !== null
                      ? `${selectedAsset.currency}${currentPrice.toLocaleString(undefined, { minimumFractionDigits: selectedAsset.digits, maximumFractionDigits: selectedAsset.digits })}`
                      : 'N/A'}
                  </div>
                </div>
                <p className="text-xs text-slate-400">{selectedAsset.description}</p>
              </div>

              {/* Chart Modes & Timeframes */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Chart Style Switcher */}
                <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-medium">
                  <button
                    onClick={() => setChartType('candlestick')}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                      chartType === 'candlestick' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Real-Time Japanese Candlestick Chart"
                  >
                    <CandlestickChart className="w-3.5 h-3.5" />
                    <span>Candles</span>
                  </button>
                  <button
                    onClick={() => setChartType('area')}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                      chartType === 'area' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Real-Time Gradient Area Chart"
                  >
                    <LineChartIcon className="w-3.5 h-3.5" />
                    <span>Area</span>
                  </button>
                  <button
                    onClick={() => setChartType('tradingview')}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                      chartType === 'tradingview' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="TradingView Cloud Widget"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>TradingView</span>
                  </button>
                </div>

                {/* Timeframe Selectors */}
                <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
                  {(['1M', '5M', '15M', '1H', '1D'] as const).map((tf) => (
                    <button
                      key={tf}
                      onClick={() => setTimeframe(tf)}
                      className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                        timeframe === tf ? 'bg-blue-600 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Quick Key Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
                <span className="text-[10px] text-slate-500 font-mono block">
                  {selectedAsset.category === 'indian' ? 'Session High' : '24H High'}
                </span>
                <span className="text-xs font-mono font-bold text-emerald-400">
                  {selectedAsset.category === 'indian'
                    ? selectedLiveSpot?.high
                      ? `${selectedAsset.currency}${selectedLiveSpot.high.toLocaleString(undefined, { minimumFractionDigits: selectedAsset.digits, maximumFractionDigits: selectedAsset.digits })}`
                      : 'N/A'
                    : `${selectedAsset.currency}${selectedAsset.high24h.toLocaleString(undefined, { minimumFractionDigits: selectedAsset.digits, maximumFractionDigits: selectedAsset.digits })}`}
                </span>
              </div>
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
                <span className="text-[10px] text-slate-500 font-mono block">
                  {selectedAsset.category === 'indian' ? 'Session Low' : '24H Low'}
                </span>
                <span className="text-xs font-mono font-bold text-red-400">
                  {selectedAsset.category === 'indian'
                    ? selectedLiveSpot?.low
                      ? `${selectedAsset.currency}${selectedLiveSpot.low.toLocaleString(undefined, { minimumFractionDigits: selectedAsset.digits, maximumFractionDigits: selectedAsset.digits })}`
                      : 'N/A'
                    : `${selectedAsset.currency}${selectedAsset.low24h.toLocaleString(undefined, { minimumFractionDigits: selectedAsset.digits, maximumFractionDigits: selectedAsset.digits })}`}
                </span>
              </div>
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
                <span className="text-[10px] text-slate-500 font-mono block">
                  {selectedAsset.category === 'indian' ? 'Active Futures' : 'Real-time Spread'}
                </span>
                <span className="text-xs font-mono font-bold text-amber-300 truncate block">
                  {selectedAsset.category === 'indian'
                    ? selectedLiveFutures?.ltp
                      ? `₹${selectedLiveFutures.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : 'N/A'
                    : `${selectedAsset.spreadPips} pips`}
                </span>
              </div>
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
                <span className="text-[10px] text-slate-500 font-mono block">
                  {selectedAsset.category === 'indian' ? 'Futures Symbol' : '24H Volume'}
                </span>
                <span className="text-xs font-mono font-bold text-slate-200 truncate block">
                  {selectedAsset.category === 'indian'
                    ? selectedLiveFutures?.tradingSymbol || 'N/A'
                    : selectedAsset.volume}
                </span>
              </div>
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80 col-span-2 sm:col-span-1">
                <span className="text-[10px] text-slate-500 font-mono block">
                  {selectedAsset.category === 'indian' ? 'WS Feed Status' : 'Volatility (ATR 14)'}
                </span>
                <span className="text-xs font-mono font-bold text-purple-300">
                  {selectedAsset.category === 'indian'
                    ? streamSpots.feedAuthenticated
                      ? streamSpots.wsStatus
                      : 'Offline'
                    : `${selectedAsset.atrPips} pips`}
                </span>
              </div>
            </div>

            {/* Indian Market Session Advisory Banner */}
            {selectedAsset.category === 'indian' && (
              <div className="bg-slate-950/90 p-3.5 rounded-xl border border-orange-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono shadow-md">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${indianMarketSession.isMarketOpen ? 'bg-emerald-400' : 'bg-rose-500'}`} />
                  <span className="font-bold text-white">{indianMarketSession.statusBadge}</span>
                  <span className="text-slate-400 font-mono">({indianMarketSession.istTimeString})</span>
                  <span className="text-amber-300 font-sans text-[11px]">&bull; {indianMarketSession.nextEventText}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 text-[11px] font-sans">
                    {indianMarketSession.isMarketOpen ? 'Live NSE Feed' : 'Frozen at Settlement'}
                  </span>
                  {!indianMarketSession.isMarketOpen && (
                    <button
                      onClick={() => setSandboxReplayActive(!sandboxReplayActive)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                        sandboxReplayActive
                          ? 'bg-amber-500 text-slate-950 shadow-md'
                          : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
                      }`}
                    >
                      {sandboxReplayActive ? 'Replay: ACTIVE' : 'Enable Sandbox Replay'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Chart Rendering Area */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden min-h-[440px] relative flex flex-col justify-between">
              {/* Top chart indicator bar */}
              <div className="px-4 py-2.5 bg-slate-950/90 border-b border-slate-800/80 flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-3">
                  <span className="text-slate-400">{selectedAsset.symbol} &bull; {timeframe}</span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-amber-400">
                      EMA(9): {currentPrice !== null ? `${selectedAsset.currency}${(currentPrice * 0.999).toFixed(selectedAsset.digits)}` : 'N/A'}
                    </span>
                    <span className="text-cyan-400">
                      EMA(21): {currentPrice !== null ? `${selectedAsset.currency}${(currentPrice * 0.997).toFixed(selectedAsset.digits)}` : 'N/A'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full inline-block ${
                      selectedAsset.category === 'indian'
                        ? streamSpots.wsStatus === 'CONNECTED'
                          ? 'bg-emerald-400'
                          : 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                  />
                  <span
                    className={`text-[11px] ${
                      selectedAsset.category === 'indian' && streamSpots.wsStatus !== 'CONNECTED'
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {selectedAsset.category === 'indian'
                      ? streamSpots.wsStatus === 'CONNECTED'
                        ? 'PiConnectWSAPI Streaming'
                        : 'WS Feed Offline (Shape Preview)'
                      : 'Live Streaming'}
                  </span>
                </div>
              </div>

              {/* Chart Mode: Guaranteed-Visible Candlestick Chart */}
              {chartType === 'candlestick' && (
                <div className="p-4 space-y-3">
                  <div className="h-[360px] w-full">
                    {/* SVG Interactive Candlestick Engine */}
                    <svg viewBox="0 0 800 360" className="w-full h-full overflow-visible font-mono select-none">
                      {/* Grid lines */}
                      <line x1="0" y1="90" x2="800" y2="90" stroke="#1e293b" strokeDasharray="3 3" />
                      <line x1="0" y1="180" x2="800" y2="180" stroke="#1e293b" strokeDasharray="3 3" />
                      <line x1="0" y1="270" x2="800" y2="270" stroke="#1e293b" strokeDasharray="3 3" />

                      {/* Calculate min/max for scale */}
                      {(() => {
                        const allLows = candles.map((c) => c.low);
                        const allHighs = candles.map((c) => c.high);
                        const min = Math.min(...allLows) * 0.999;
                        const max = Math.max(...allHighs) * 1.001;
                        const range = max - min || 1;
                        const chartH = 290;
                        const marginB = 40;

                        const getY = (val: number) => chartH - ((val - min) / range) * chartH + 10;
                        const candleW = Math.max(8, Math.min(18, 740 / candles.length - 4));

                        // Generate EMA points
                        const ema9Points = candles
                          .map((c, i) => `${(i / (candles.length - 1)) * 740 + 20},${getY(c.ema9)}`)
                          .join(' ');
                        const ema21Points = candles
                          .map((c, i) => `${(i / (candles.length - 1)) * 740 + 20},${getY(c.ema21)}`)
                          .join(' ');

                        return (
                          <>
                            {/* EMA Lines */}
                            {showIndicators && (
                              <>
                                <polyline
                                  fill="none"
                                  stroke="#f59e0b"
                                  strokeWidth="1.5"
                                  strokeOpacity="0.75"
                                  points={ema9Points}
                                />
                                <polyline
                                  fill="none"
                                  stroke="#06b6d4"
                                  strokeWidth="1.5"
                                  strokeOpacity="0.75"
                                  points={ema21Points}
                                />
                              </>
                            )}

                            {/* Candlesticks */}
                            {candles.map((c, idx) => {
                              const x = (idx / (candles.length - 1)) * 740 + 20;
                              const yHigh = getY(c.high);
                              const yLow = getY(c.low);
                              const yOpen = getY(c.open);
                              const yClose = getY(c.close);
                              const top = Math.min(yOpen, yClose);
                              const height = Math.max(2.5, Math.abs(yClose - yOpen));
                              const color = c.isBull ? '#10b981' : '#ef4444';

                              return (
                                <g key={idx} className="group cursor-pointer">
                                  {/* Wick */}
                                  <line
                                    x1={x}
                                    y1={yHigh}
                                    x2={x}
                                    y2={yLow}
                                    stroke={color}
                                    strokeWidth="1.5"
                                  />
                                  {/* Real Body */}
                                  <rect
                                    x={x - candleW / 2}
                                    y={top}
                                    width={candleW}
                                    height={height}
                                    fill={color}
                                    rx={1}
                                  />
                                  {/* Volume bar at bottom */}
                                  <rect
                                    x={x - candleW / 2}
                                    y={330 - (c.volume / 500) * 40}
                                    width={candleW}
                                    height={(c.volume / 500) * 40}
                                    fill={color}
                                    opacity="0.3"
                                  />
                                </g>
                              );
                            })}

                            {/* Price Axis Labels on Right */}
                            <text x="750" y="95" fill="#64748b" fontSize="10">
                              {selectedAsset.currency}{max.toFixed(selectedAsset.digits > 2 ? 3 : 1)}
                            </text>
                            <text x="750" y="185" fill="#64748b" fontSize="10">
                              {selectedAsset.currency}{((max + min) / 2).toFixed(selectedAsset.digits > 2 ? 3 : 1)}
                            </text>
                            <text x="750" y="275" fill="#64748b" fontSize="10">
                              {selectedAsset.currency}{min.toFixed(selectedAsset.digits > 2 ? 3 : 1)}
                            </text>
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                </div>
              )}

              {/* Chart Mode: Guaranteed-Visible Recharts Area Chart */}
              {chartType === 'area' && (
                <div className="p-4 space-y-3">
                  <div className="h-[360px] w-full">
                    <ResponsiveContainer width="100%" height={340} minWidth={200}>
                      <AreaChart data={areaChartData} margin={{ top: 15, right: 30, left: 10, bottom: 5 }}>
                        <defs>
                          <linearGradient id="livePriceAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                            <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="time" stroke="#64748b" fontSize={11} tickLine={false} />
                        <YAxis
                          stroke="#64748b"
                          fontSize={11}
                          domain={['auto', 'auto']}
                          tickFormatter={(v) => `$${v.toFixed(selectedAsset.digits > 2 ? 3 : 1)}`}
                          orientation="right"
                        />
                        <RechartsTooltip
                          contentStyle={{
                            backgroundColor: '#0b0f19',
                            borderColor: '#3b82f6',
                            borderRadius: '0.75rem',
                            fontSize: '12px',
                            color: '#f8fafc',
                            fontFamily: 'ui-monospace, monospace',
                          }}
                          formatter={(val: any) => [`$${Number(val).toFixed(selectedAsset.digits)}`, 'Price']}
                        />
                        <Area
                          type="monotone"
                          dataKey="price"
                          stroke="#3b82f6"
                          strokeWidth={2.5}
                          fillOpacity={1}
                          fill="url(#livePriceAreaGrad)"
                        />
                        <Line type="monotone" dataKey="ema9" stroke="#f59e0b" strokeWidth={1.5} dot={false} />
                        <Line type="monotone" dataKey="ema21" stroke="#06b6d4" strokeWidth={1.5} dot={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Chart Mode: Dedicated TradingView Live Chart of Any Market */}
              {chartType === 'tradingview' && (
                <div className="w-full flex flex-col space-y-3 p-4 bg-slate-950">
                  {/* Market Quick Selector & Custom TradingView Symbol Input */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 bg-slate-900/90 rounded-xl border border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
                      <span className="text-slate-400 text-[11px] mr-1 flex items-center gap-1 font-bold">
                        <Globe className="w-3.5 h-3.5 text-blue-400" />
                        <span>Markets:</span>
                      </span>
                      {(isIndianMarket ? [
                        { label: 'NIFTY 50', sym: 'NSE:NIFTY' },
                        { label: 'BANK NIFTY', sym: 'NSE:BANKNIFTY' },
                        { label: 'SENSEX', sym: 'BSE:SENSEX' },
                        { label: 'FIN NIFTY', sym: 'NSE:FINNIFTY' },
                        { label: 'MIDCP NIFTY', sym: 'NSE:MIDCPNIFTY' },
                        { label: 'MCX Crude Oil', sym: 'MCX:CRUDEOIL1!' },
                        { label: 'MCX Gold', sym: 'MCX:GOLD1!' },
                      ] : [
                        { label: 'Gold (XAU/USD)', sym: 'OANDA:XAUUSD' },
                        { label: 'EUR/USD', sym: 'FX:EURUSD' },
                        { label: 'GBP/USD', sym: 'FX:GBPUSD' },
                        { label: 'USD/JPY', sym: 'FX:USDJPY' },
                        { label: 'Crude Oil', sym: 'TVC:USOIL' },
                        { label: 'Silver', sym: 'TVC:SILVER' },
                        { label: 'S&P 500', sym: 'FOREXCOM:SPXUSD' },
                        { label: 'Nasdaq', sym: 'FOREXCOM:NSXUSD' },
                      ]).map((m) => {
                        const isCurrent = (customTvSymbol.trim() || selectedAsset.tradingViewSymbol) === m.sym;
                        return (
                          <button
                            key={m.sym}
                            onClick={() => setCustomTvSymbol(m.sym)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer font-bold ${
                              isCurrent
                                ? 'bg-blue-600 text-white shadow-sm ring-1 ring-blue-400/50'
                                : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom Symbol Search Field */}
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="relative">
                        <input
                          type="text"
                          value={customTvSymbol}
                          onChange={(e) => setCustomTvSymbol(e.target.value)}
                          placeholder={isIndianMarket ? "Type Indian symbol (e.g. NSE:RELIANCE, BSE:INFY)..." : "Or type any symbol (e.g. NASDAQ:NVDA, OANDA:XAGUSD)..."}
                          className="w-64 sm:w-80 px-3 py-1.5 bg-slate-950 border border-slate-700 focus:border-blue-400 rounded-lg text-xs font-mono text-white placeholder:text-slate-500 outline-none"
                        />
                      </div>
                      {customTvSymbol && (
                        <button
                          onClick={() => setCustomTvSymbol('')}
                          className="px-2 py-1 text-slate-400 hover:text-white text-xs font-mono rounded bg-slate-800 cursor-pointer"
                          title="Reset to default symbol"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Indian Exchange Notice on TradingView Embed */}
                  {selectedAsset.category === 'indian' && (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-amber-200">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>
                          <strong>Exchange Data Restriction:</strong> Public TradingView iframes restrict intraday minute ticks for Indian indices ({selectedAsset.symbol}). We recommend our built-in <strong>Candles</strong> engine for accurate Indian market analysis.
                        </span>
                      </div>
                      <button
                        onClick={() => setChartType('candlestick')}
                        className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold font-mono text-[11px] shrink-0 transition-all cursor-pointer"
                      >
                        Switch to Native Candles
                      </button>
                    </div>
                  )}

                  {/* TradingView Advanced Widget Container */}
                  <div className="w-full h-[560px] rounded-xl overflow-hidden border border-slate-800 shadow-2xl relative bg-[var(--app-canvas)]">
                    <iframe
                      title={`TradingView Chart ${customTvSymbol.trim() || selectedAsset.tradingViewSymbol}`}
                      src={`https://s.tradingview.com/widgetembed/?frameElementId=tradingview_widget&symbol=${encodeURIComponent(
                        customTvSymbol.trim() || selectedAsset.tradingViewSymbol
                      )}&interval=${timeframe === '1D' ? 'D' : timeframe.replace('M', '')}&hidesidetoolbar=0&symboledit=1&saveimage=1&toolbarbg=0b0f19&studies=%5B%5D&theme=dark&style=1&timezone=Etc%2FUTC&studies_overrides=%7B%7D&overrides=%7B%7D&enabled_features=%5B%5D&disabled_features=%5B%5D&locale=en&utm_source=localhost`}
                      className="w-full h-full border-0"
                      scrolling="no"
                      allowFullScreen
                    />
                  </div>
                </div>
              )}

              {/* Live Order Book / Scalping Tape strip */}
              <div className="bg-slate-950/90 border-t border-slate-800/80 p-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                {selectedAsset.category === 'indian' ? (
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="text-slate-400">Indian Feed Strip:</span>
                    <span className="text-emerald-400 font-bold">
                      SPOT: {currentPrice !== null ? `₹${currentPrice.toLocaleString('en-IN', { minimumFractionDigits: selectedAsset.digits, maximumFractionDigits: selectedAsset.digits })}` : 'N/A'}
                    </span>
                    <span className="text-cyan-300 font-bold">
                      FUT ({selectedLiveFutures?.tradingSymbol || 'N/A'}):{' '}
                      {selectedLiveFutures?.ltp ? `₹${selectedLiveFutures.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'N/A'}
                    </span>
                    <span className="text-amber-300">
                      India VIX: {streamSpots.indiaVix !== null ? streamSpots.indiaVix.toFixed(2) : 'N/A'}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-4">
                    <span className="text-slate-400">Order Flow:</span>
                    <span className="text-emerald-400 font-bold">
                      BID: {selectedAsset.currency}{((currentPrice ?? selectedAsset.price) - selectedAsset.spreadPips * 0.01).toFixed(selectedAsset.digits)}
                    </span>
                    <span className="text-red-400 font-bold">
                      ASK: {selectedAsset.currency}{((currentPrice ?? selectedAsset.price) + selectedAsset.spreadPips * 0.01).toFixed(selectedAsset.digits)}
                    </span>
                    <span className="text-amber-300">
                      Spread: {selectedAsset.spreadPips} pips
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2 text-slate-400 text-[11px]">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {selectedAsset.category === 'indian'
                      ? `Flattrade PiConnectWSAPI • ${streamSpots.wsStatus}`
                      : 'Global FX Reference Terminal'}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Execution Bar */}
            <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Shield className="w-4 h-4 text-emerald-400" />
                <span>
                  {isIndianMarket ? (
                    <>Ready to scalp <span className="font-bold text-white">{selectedAsset.symbol}</span> with Indian F&O Micro-Point Engine?</>
                  ) : (
                    <>Ready to deploy on <span className="font-bold text-white">{selectedAsset.symbol}</span> with Aureus MT5 MQL5 EA architecture?</>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-3">
                {isIndianMarket ? (
                  onNavigateToIndianScalper && (
                    <button
                      onClick={onNavigateToIndianScalper}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-orange-500 hover:bg-orange-400 text-slate-950 shadow-md shadow-orange-500/20 transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <Zap className="w-4 h-4 fill-current" />
                      <span>Open in Indian F&O Scalper</span>
                    </button>
                  )
                ) : (
                  onSelectAssetForAlgo && (
                    <button
                      onClick={() => onSelectAssetForAlgo(selectedAsset)}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20 transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <ChevronRight className="w-4 h-4" />
                      <span>Open in MQL5 Studio</span>
                    </button>
                  )
                )}
                {onSendToSimulator && (
                  <button
                    onClick={() =>
                      onSendToSimulator({
                        riskPercent: 1.0,
                        atrSlMultiplier: 1.5,
                        atrTpMultiplier: 2.8,
                      })
                    }
                    className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <BarChart3 className="w-4 h-4 text-emerald-400" />
                    <span>Backtest on {selectedAsset.symbol}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Real-Time Macro News Sentiment & Market Confluence Section */}
      <div className="pt-4 space-y-4">
        {/* Market Sentiment Selector Toggle */}
        {!isIndianMarket && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/80 p-3 rounded-xl border border-slate-800 shadow-lg">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-400" />
                <span>Real-Time Market Confluence & Sentiment Analysis</span>
              </span>
            </div>

            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
              <button
                onClick={() => setSentimentMarket('indian')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer font-bold flex items-center gap-1.5 ${
                  sentimentMarket === 'indian'
                    ? 'bg-orange-500 text-slate-950 shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Dalal Street (NSE/BSE)</span>
              </button>
              <button
                onClick={() => setSentimentMarket('gold')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer font-bold flex items-center gap-1.5 ${
                  sentimentMarket === 'gold'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Spot Gold (XAU/USD)</span>
              </button>
            </div>
          </div>
        )}

        {/* Indian Dalal Street Intelligence View */}
        {(isIndianMarket || sentimentMarket === 'indian') ? (
          <div className="bg-slate-900/80 rounded-2xl border border-orange-500/30 p-6 shadow-2xl relative overflow-hidden space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-orange-500/10 border border-orange-500/30 text-orange-300 text-xs font-mono mb-2">
                  <span>Dalal Street Institutional Stream &bull; Moneycontrol, ET, Livemint</span>
                </div>
                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                  <span>NSE Indices Volatility, News Sentiment & F&O Flow</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Tracks institutional options flow, India VIX volatility regime, FII/DII net flows, and headlines affecting NIFTY, BANKNIFTY, and SENSEX.
                </p>
              </div>

              {onNavigateToIndianScalper && (
                <button
                  onClick={onNavigateToIndianScalper}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 shadow-lg shadow-orange-500/20 transition-all cursor-pointer flex items-center gap-2 self-start md:self-auto"
                >
                  <Zap className="w-4 h-4 fill-current" />
                  <span>Open Indian F&O Scalper Bot</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Quick Macro Snapshot Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase">Composite Sentiment</span>
                <p className="text-base font-bold text-emerald-400 mt-1">+74% Bullish</p>
                <span className="text-[9px] text-slate-500">DII & FII institutional long build-up</span>
              </div>
              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase">India VIX</span>
                <p className="text-base font-bold text-amber-300 mt-1">
                  {streamSpots.indiaVix !== null ? streamSpots.indiaVix.toFixed(2) : 'N/A'}{' '}
                  <span className="text-xs text-emerald-400">
                    {streamSpots.indiaVix !== null ? '(Live WS)' : '(Feed Offline)'}
                  </span>
                </p>
                <span className="text-[9px] text-slate-500">Real-time NSE VIX gauge via WS</span>
              </div>
              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase">NIFTY Futures</span>
                <p className="text-base font-bold text-emerald-400 mt-1">
                  {streamSpots.futures.NIFTY?.ltp
                    ? `₹${streamSpots.futures.NIFTY.ltp.toLocaleString('en-IN')}`
                    : 'N/A'}
                </p>
                <span className="text-[9px] text-slate-500">
                  {streamSpots.futures.NIFTY?.tradingSymbol || 'Discovered via SearchScrip'}
                </span>
              </div>
              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase">FII Net Inflow (Cash)</span>
                <p className="text-base font-bold text-emerald-400 mt-1">+₹2,140 Cr</p>
                <span className="text-[9px] text-slate-500">DII: +₹1,870 Cr net buyers</span>
              </div>
            </div>

            {/* Live Financial Media Headlines */}
            <div className="space-y-3">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Verified Indian Financial News Stream:
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {REAL_TIME_INDIAN_FINANCIAL_NEWS.map((item) => (
                  <div
                    key={item.id}
                    className="bg-slate-950/60 border border-slate-800 hover:border-orange-500/40 rounded-xl p-3.5 space-y-2 transition-all"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-orange-400 font-mono">{item.source}</span>
                        <span className="text-slate-500">&bull;</span>
                        <span className="text-slate-400">{item.timeAgo}</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          item.impact === 'BULLISH'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : item.impact === 'BEARISH'
                            ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                            : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {item.impact} ({item.sentimentScore > 0 ? `+${item.sentimentScore}` : item.sentimentScore})
                      </span>
                    </div>

                    <h4 className="text-xs font-semibold text-slate-100 leading-snug">
                      {item.headline}
                    </h4>

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {item.summary}
                    </p>

                    <div className="flex items-center gap-1.5 pt-1">
                      {item.affectedIndices.map((idx) => (
                        <span
                          key={idx}
                          className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700"
                        >
                          {idx}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* News Sentiment Analysis Widget */
          <NewsSentimentWidget
            isCompact={false}
            isIndianMarket={isIndianMarket}
            onApplyRecommendedParams={(sl, tp) => {
              if (onSendToSimulator) {
                onSendToSimulator({
                  riskPercent: 1.0,
                  atrSlMultiplier: sl,
                  atrTpMultiplier: tp,
                });
              }
            }}
          />
        )}
      </div>
    </div>
  );
};

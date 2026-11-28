/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface IndianMarketSessionInfo {
  isMarketOpen: boolean;
  marketPhase: 'PRE_MARKET' | 'NORMAL_HOURS' | 'POST_MARKET' | 'CLOSED_NIGHT' | 'WEEKEND_CLOSED';
  statusText: string;
  statusBadge: string;
  istTimeString: string;
  istTimeShort: string;
  nextEventText: string;
  isTradingDay: boolean;
  currentDayName: string;
}

export interface IndianIndexSettlementQuote {
  symbol: 'NIFTY' | 'BANKNIFTY' | 'SENSEX' | 'FINNIFTY';
  displayName: string;
  exchange: 'NSE' | 'BSE';
  settlementPrice: number;
  previousClose: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  lotSize: number;
  strikeInterval: number;
  volumeCr: string;
  formattedPrice: string;
}

export const INDIAN_SETTLEMENT_QUOTES: Record<string, IndianIndexSettlementQuote> = {
  NIFTY: {
    symbol: 'NIFTY',
    displayName: 'NIFTY 50',
    exchange: 'NSE',
    settlementPrice: 23960.60,
    previousClose: 23811.40,
    change: 149.20,
    changePercent: 0.63,
    dayHigh: 24025.50,
    dayLow: 23790.20,
    lotSize: 65,
    strikeInterval: 50,
    volumeCr: '₹42,850 Cr',
    formattedPrice: '₹23,960.60',
  },
  BANKNIFTY: {
    symbol: 'BANKNIFTY',
    displayName: 'BANK NIFTY',
    exchange: 'NSE',
    settlementPrice: 51240.80,
    previousClose: 50658.00,
    change: 582.80,
    changePercent: 1.15,
    dayHigh: 51420.50,
    dayLow: 50810.00,
    lotSize: 30,
    strikeInterval: 100,
    volumeCr: '₹36,120 Cr',
    formattedPrice: '₹51,240.80',
  },
  SENSEX: {
    symbol: 'SENSEX',
    displayName: 'BSE SENSEX',
    exchange: 'BSE',
    settlementPrice: 79486.30,
    previousClose: 79050.00,
    change: 436.30,
    changePercent: 0.55,
    dayHigh: 79750.00,
    dayLow: 78920.00,
    lotSize: 20,
    strikeInterval: 100,
    volumeCr: '₹28,450 Cr',
    formattedPrice: '₹79,486.30',
  },
  FINNIFTY: {
    symbol: 'FINNIFTY',
    displayName: 'FIN NIFTY',
    exchange: 'NSE',
    settlementPrice: 23450.20,
    previousClose: 23345.00,
    change: 105.20,
    changePercent: 0.45,
    dayHigh: 23540.00,
    dayLow: 23380.10,
    lotSize: 60,
    strikeInterval: 50,
    volumeCr: '₹14,800 Cr',
    formattedPrice: '₹23,450.20',
  },
};

// In-memory broker live price cache synchronized from Broker API / MCP WebSocket
const customBrokerQuotes: Record<string, { price: number; change: number; changePercent: number; timestamp: number }> = {};

export function setCustomBrokerPrice(symbol: string, price: number, change = 0, changePercent = 0) {
  customBrokerQuotes[symbol.toUpperCase()] = {
    price,
    change,
    changePercent,
    timestamp: Date.now(),
  };
  const quote = INDIAN_SETTLEMENT_QUOTES[symbol.toUpperCase()];
  if (quote) {
    quote.settlementPrice = price;
    quote.change = change;
    quote.changePercent = changePercent;
    quote.formattedPrice = `₹${price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}

export function getLiveOrSettlementPrice(symbol: string): number {
  const custom = customBrokerQuotes[symbol.toUpperCase()];
  if (custom && custom.price > 0) {
    return custom.price;
  }
  const quote = INDIAN_SETTLEMENT_QUOTES[symbol.toUpperCase()];
  return quote ? quote.settlementPrice : 23960.60;
}

/**
 * Calculates current Indian Standard Time (UTC+5:30) and returns precise NSE/BSE market status.
 * Standard NSE/BSE Hours:
 * - Pre-Market: 09:00 - 09:08 AM IST
 * - Normal Trading: 09:15 AM - 03:30 PM IST (Mon - Fri)
 * - Post-Market: 03:40 PM - 04:00 PM IST
 * - Closed: 03:30 PM - 09:00 AM IST & Weekends
 */
export function getIndianMarketSession(overrideDate?: Date): IndianMarketSessionInfo {
  const now = overrideDate || new Date();
  
  // Convert current UTC time to IST (UTC + 5:30)
  const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
  const istOffsetMillis = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(utcMillis + istOffsetMillis);

  const dayOfWeek = istDate.getDay(); // 0 = Sun, 6 = Sat
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const currentDayName = days[dayOfWeek];

  const hours = istDate.getHours();
  const minutes = istDate.getMinutes();
  const totalMinutes = hours * 60 + minutes;

  const istTimeString = istDate.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const istTimeShort = istDate.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  if (isWeekend) {
    return {
      isMarketOpen: false,
      marketPhase: 'WEEKEND_CLOSED',
      statusText: 'Weekend Closed',
      statusBadge: 'NSE/BSE CLOSED (Weekend)',
      istTimeString: `${istTimeString} IST`,
      istTimeShort: `${istTimeShort} IST`,
      nextEventText: 'Opens Monday 09:15 AM IST',
      isTradingDay: false,
      currentDayName,
    };
  }

  // Pre-market: 09:00 - 09:08 (540 to 548 mins)
  if (totalMinutes >= 540 && totalMinutes < 548) {
    return {
      isMarketOpen: false,
      marketPhase: 'PRE_MARKET',
      statusText: 'Pre-Market Session',
      statusBadge: 'NSE PRE-OPEN (09:00 - 09:08)',
      istTimeString: `${istTimeString} IST`,
      istTimeShort: `${istTimeShort} IST`,
      nextEventText: 'Normal Trading Opens in ' + (555 - totalMinutes) + 'm',
      isTradingDay: true,
      currentDayName,
    };
  }

  // Normal Trading Hours: 09:15 - 15:30 (555 to 930 mins)
  if (totalMinutes >= 555 && totalMinutes < 930) {
    const minsLeft = 930 - totalMinutes;
    const hLeft = Math.floor(minsLeft / 60);
    const mLeft = minsLeft % 60;
    return {
      isMarketOpen: true,
      marketPhase: 'NORMAL_HOURS',
      statusText: 'Market Open (Live)',
      statusBadge: 'NSE/BSE LIVE (09:15 - 15:30)',
      istTimeString: `${istTimeString} IST`,
      istTimeShort: `${istTimeShort} IST`,
      nextEventText: `Closes in ${hLeft}h ${mLeft}m`,
      isTradingDay: true,
      currentDayName,
    };
  }

  // Post-Market: 15:40 - 16:00 (940 to 960 mins)
  if (totalMinutes >= 940 && totalMinutes < 960) {
    return {
      isMarketOpen: false,
      marketPhase: 'POST_MARKET',
      statusText: 'Post-Market Settlement',
      statusBadge: 'NSE POST-MARKET (Settling)',
      istTimeString: `${istTimeString} IST`,
      istTimeShort: `${istTimeShort} IST`,
      nextEventText: 'Next Open Tomorrow 09:15 AM IST',
      isTradingDay: true,
      currentDayName,
    };
  }

  // Night / Closed
  let nextOpenText = 'Opens Tomorrow 09:15 AM IST';
  if (dayOfWeek === 5 && totalMinutes >= 930) {
    nextOpenText = 'Opens Monday 09:15 AM IST';
  } else if (totalMinutes < 540) {
    const minsUntil = 555 - totalMinutes;
    const h = Math.floor(minsUntil / 60);
    const m = minsUntil % 60;
    nextOpenText = `Opens in ${h}h ${m}m (09:15 AM IST)`;
  }

  return {
    isMarketOpen: false,
    marketPhase: 'CLOSED_NIGHT',
    statusText: 'Market Closed (Settled)',
    statusBadge: 'NSE/BSE CLOSED (Post-Session)',
    istTimeString: `${istTimeString} IST`,
    istTimeShort: `${istTimeShort} IST`,
    nextEventText: nextOpenText,
    isTradingDay: true,
    currentDayName,
  };
}

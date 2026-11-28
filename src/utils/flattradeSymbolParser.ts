/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IndianIndexSymbol, IndianOptionType } from '../types/index.ts';

export interface ParsedFlattradeContract {
  exchange: string;
  token: string;
  tradingSymbol: string;
  underlying: IndianIndexSymbol | string;
  instrumentClass: 'SPOT' | 'FUTIDX' | 'OPTIDX' | 'OTHER';
  optionType: IndianOptionType | null;
  strikePrice: number | null;
  expiryIso: string | null; // YYYY-MM-DD
  expiryDisplay: string | null; // e.g. 26 NOV 2026
  lotSize: number | null;
}

const MONTH_ABBR_TO_NUM: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
};

const NUM_TO_MONTH_ABBR = [
  '',
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

// NSE/BSE weekly option single-character month encoding:
// 1..9 -> Jan..Sep, O -> Oct, N -> Nov, D -> Dec
const WEEKLY_MONTH_CODE_TO_NUM: Record<string, number> = {
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  O: 10,
  N: 11,
  D: 12,
};

const INDEX_ALIASES: Record<string, IndianIndexSymbol> = {
  NIFTY: 'NIFTY',
  'NIFTY 50': 'NIFTY',
  NIFTY50: 'NIFTY',
  BANKNIFTY: 'BANKNIFTY',
  'NIFTY BANK': 'BANKNIFTY',
  SENSEX: 'SENSEX',
  BSESENSEX: 'SENSEX',
  'S&P BSE SENSEX': 'SENSEX',
  FINNIFTY: 'FINNIFTY',
  'NIFTY FIN SERVICE': 'FINNIFTY',
  'NIFTYFINSERVICE': 'FINNIFTY',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoExpiryDisplay(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const monthIdx = Number(match[2]);
  const abbr = NUM_TO_MONTH_ABBR[monthIdx];
  if (!abbr) return isoDate;
  return `${match[3]} ${abbr} ${match[1]}`;
}

/**
 * Parse various broker expiry strings into YYYY-MM-DD:
 *  - "26-NOV-2026"
 *  - "26NOV2026"
 *  - "26NOV26"
 *  - "2026-11-26"
 */
export function normalizeExpiryDateString(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  const ddMmmYyyy = /^(\d{1,2})[-\s/]?([A-Z]{3})[-\s/]?(\d{4})$/.exec(cleaned);
  if (ddMmmYyyy) {
    const day = Number(ddMmmYyyy[1]);
    const month = MONTH_ABBR_TO_NUM[ddMmmYyyy[2]];
    const year = Number(ddMmmYyyy[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  const ddMmmYy = /^(\d{1,2})[-\s/]?([A-Z]{3})[-\s/]?(\d{2})$/.exec(cleaned);
  if (ddMmmYy) {
    const day = Number(ddMmmYy[1]);
    const month = MONTH_ABBR_TO_NUM[ddMmmYy[2]];
    const year = 2000 + Number(ddMmmYy[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  return null;
}

/**
 * Resolve canonical index root without accidentally matching NIFTY inside BANKNIFTY / FINNIFTY / MIDCPNIFTY.
 */
export function normalizeUnderlyingSymbol(raw: unknown): IndianIndexSymbol | string {
  if (typeof raw !== 'string') return '';
  const upper = raw.trim().toUpperCase();
  if (!upper) return '';
  if (INDEX_ALIASES[upper]) return INDEX_ALIASES[upper];
  // Check exact prefix match order (longer names first)
  if (upper.startsWith('BANKNIFTY')) return 'BANKNIFTY';
  if (upper.startsWith('FINNIFTY')) return 'FINNIFTY';
  if (upper.startsWith('SENSEX')) return 'SENSEX';
  if (upper.startsWith('MIDCPNIFTY')) return 'MIDCPNIFTY';
  if (upper.startsWith('NIFTYNXT50')) return 'NIFTYNXT50';
  if (/^NIFTYFPI(?:\d|$)/.test(upper)) return 'NIFTYFPI';
  if (/^NIFTY(?:\d|$)/.test(upper)) return 'NIFTY';
  return upper;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Robust Flattrade/Noren & NSE/BSE scrip parser.
 * Does NOT assume undocumented `optt` or `exp` fields are always populated by SearchScrip.
 */
export function parseFlattradeContract(raw: Record<string, any>): ParsedFlattradeContract {
  const tsym = String(raw.tsym || raw.tradingsymbol || raw.symbol || '').trim().toUpperCase();
  const dname = String(raw.dname || '').trim().toUpperCase();
  const exchange = String(raw.exch || raw.exchange || '').trim().toUpperCase();
  const token = String(raw.token || raw.instrument_token || '').trim();
  const instname = String(raw.instname || raw.instrument_type || '').trim().toUpperCase();
  const rawSymName = String(raw.symname || raw.name || '').trim().toUpperCase();

  let underlying: IndianIndexSymbol | string =
    INDEX_ALIASES[rawSymName] || normalizeUnderlyingSymbol(rawSymName) || normalizeUnderlyingSymbol(tsym);

  // If rawSymName was generic like "NIFTY 50" or missing, tighten from tsym prefix
  if (!underlying || (underlying === 'NIFTY' && tsym && normalizeUnderlyingSymbol(tsym) !== 'NIFTY')) {
    underlying = normalizeUnderlyingSymbol(tsym);
  }

  let optionType: IndianOptionType | null = null;
  let strikePrice: number | null = null;
  let expiryIso: string | null = normalizeExpiryDateString(raw.exp || raw.expiry);

  // Explicit optional fields if present
  const explicitOptt = String(raw.optt || raw.option_type || '').trim().toUpperCase();
  if (explicitOptt === 'CE' || explicitOptt === 'C' || explicitOptt === 'CALL') {
    optionType = 'CE';
  } else if (explicitOptt === 'PE' || explicitOptt === 'P' || explicitOptt === 'PUT') {
    optionType = 'PE';
  }

  const explicitStrike = Number(raw.strprc ?? raw.strike ?? raw.strike_price);
  if (Number.isFinite(explicitStrike) && explicitStrike > 0) {
    strikePrice = explicitStrike;
  }

  let instrumentClass: ParsedFlattradeContract['instrumentClass'] = 'OTHER';

  // Pattern 1: Monthly/Dated Flattrade NFO style: NIFTY28NOV26C24100 or NIFTY26NOV26P24100
  const ftMonthlyOpt = /^([A-Z]+?)(\d{2})([A-Z]{3})(\d{2})([CP])(\d+(?:\.\d+)?)$/.exec(tsym);
  if (ftMonthlyOpt) {
    const [, root, ddStr, mmmStr, yyStr, cp, strikeStr] = ftMonthlyOpt;
    underlying = INDEX_ALIASES[root] || normalizeUnderlyingSymbol(root);
    instrumentClass = 'OPTIDX';
    optionType = optionType || (cp === 'C' ? 'CE' : 'PE');
    if (strikePrice === null) strikePrice = Number(strikeStr);
    if (!expiryIso) {
      const m = MONTH_ABBR_TO_NUM[mmmStr];
      if (m) expiryIso = `${2000 + Number(yyStr)}-${pad2(m)}-${ddStr}`;
    }
  }

  // Pattern 2: NSE/BSE standard monthly option: NIFTY26NOV24100CE / BANKNIFTY26DEC51000PE
  if (instrumentClass === 'OTHER') {
    const stdMonthlyOpt = /^([A-Z]+?)(\d{2})([A-Z]{3})(\d+(?:\.\d+)?)(CE|PE)$/.exec(tsym);
    if (stdMonthlyOpt) {
      const [, root, yyStr, mmmStr, strikeStr, cepe] = stdMonthlyOpt;
      underlying = INDEX_ALIASES[root] || normalizeUnderlyingSymbol(root);
      instrumentClass = 'OPTIDX';
      optionType = optionType || (cepe as IndianOptionType);
      if (strikePrice === null) strikePrice = Number(strikeStr);
      if (!expiryIso) {
        const m = MONTH_ABBR_TO_NUM[mmmStr];
        const y = 2000 + Number(yyStr);
        if (m) {
          // Use dname date if available, else approximate month-end Thursday/Tuesday
          const dnameDate = parseExpiryFromDname(dname);
          expiryIso = dnameDate || `${y}-${pad2(m)}-${pad2(lastDayOfMonth(y, m))}`;
        }
      }
    }
  }

  // Pattern 3: Weekly NSE/BSE single-char month code: NIFTY26N1224100CE / SENSEX26D0481500PE / NIFTY2610824100CE
  if (instrumentClass === 'OTHER') {
    const weeklyOpt = /^([A-Z]+?)(\d{2})([1-9OND])(\d{2})(\d+(?:\.\d+)?)(CE|PE)$/.exec(tsym);
    if (weeklyOpt) {
      const [, root, yyStr, mCode, ddStr, strikeStr, cepe] = weeklyOpt;
      underlying = INDEX_ALIASES[root] || normalizeUnderlyingSymbol(root);
      instrumentClass = 'OPTIDX';
      optionType = optionType || (cepe as IndianOptionType);
      if (strikePrice === null) strikePrice = Number(strikeStr);
      if (!expiryIso) {
        const m = WEEKLY_MONTH_CODE_TO_NUM[mCode];
        if (m) expiryIso = `${2000 + Number(yyStr)}-${pad2(m)}-${ddStr}`;
      }
    }
  }

  // Pattern 4: Explicit DDMMMYY without C/P infix (e.g., NIFTY26NOV2624100CE)
  if (instrumentClass === 'OTHER') {
    const datedOpt = /^([A-Z]+?)(\d{2})([A-Z]{3})(\d{2})(\d+(?:\.\d+)?)(CE|PE)$/.exec(tsym);
    if (datedOpt) {
      const [, root, ddStr, mmmStr, yyStr, strikeStr, cepe] = datedOpt;
      underlying = INDEX_ALIASES[root] || normalizeUnderlyingSymbol(root);
      instrumentClass = 'OPTIDX';
      optionType = optionType || (cepe as IndianOptionType);
      if (strikePrice === null) strikePrice = Number(strikeStr);
      if (!expiryIso) {
        const m = MONTH_ABBR_TO_NUM[mmmStr];
        if (m) expiryIso = `${2000 + Number(yyStr)}-${pad2(m)}-${ddStr}`;
      }
    }
  }

  // Pattern 5: Futures contracts: NIFTY28NOV26F, NIFTY26NOVFUT, BANKNIFTY26DECFUT, SENSEX26NOVFUT
  if (instrumentClass === 'OTHER') {
    const ftFutDated = /^([A-Z]+?)(\d{2})([A-Z]{3})(\d{2})F$/.exec(tsym);
    const stdFut = /^([A-Z]+?)(\d{2})([A-Z]{3})FUT$/.exec(tsym);
    if (ftFutDated) {
      const [, root, ddStr, mmmStr, yyStr] = ftFutDated;
      underlying = INDEX_ALIASES[root] || normalizeUnderlyingSymbol(root);
      instrumentClass = 'FUTIDX';
      if (!expiryIso) {
        const m = MONTH_ABBR_TO_NUM[mmmStr];
        if (m) expiryIso = `${2000 + Number(yyStr)}-${pad2(m)}-${ddStr}`;
      }
    } else if (stdFut) {
      const [, root, yyStr, mmmStr] = stdFut;
      underlying = INDEX_ALIASES[root] || normalizeUnderlyingSymbol(root);
      instrumentClass = 'FUTIDX';
      if (!expiryIso) {
        const m = MONTH_ABBR_TO_NUM[mmmStr];
        const y = 2000 + Number(yyStr);
        if (m) {
          const dnameDate = parseExpiryFromDname(dname);
          expiryIso = dnameDate || `${y}-${pad2(m)}-${pad2(lastDayOfMonth(y, m))}`;
        }
      }
    }
  }

  // Fallback inference from instname or dname if regex missed exotic formats
  if (!expiryIso && dname) {
    expiryIso = parseExpiryFromDname(dname);
  }
  if (instrumentClass === 'OTHER') {
    if (instname.includes('OPT') || optionType !== null || /\d+(CE|PE)$/.test(tsym)) {
      instrumentClass = 'OPTIDX';
    } else if (instname.includes('FUT') || tsym.endsWith('FUT')) {
      instrumentClass = 'FUTIDX';
    } else if (instname === 'INDEX' || instname === 'UNDIND' || exchange === 'NSE' || exchange === 'BSE') {
      instrumentClass = 'SPOT';
    }
  }

  if (!optionType && instrumentClass === 'OPTIDX') {
    if (tsym.endsWith('CE') || dname.includes(' CE')) optionType = 'CE';
    else if (tsym.endsWith('PE') || dname.includes(' PE')) optionType = 'PE';
  }

  if (strikePrice === null && dname) {
    const dStrike = /\b(\d{4,6}(?:\.\d+)?)\s*(CE|PE)\b/.exec(dname);
    if (dStrike) strikePrice = Number(dStrike[1]);
  }

  const lsNum = Number(raw.ls ?? raw.lot_size ?? raw.lotsize);
  const lotSize = Number.isFinite(lsNum) && lsNum > 0 ? lsNum : null;

  return {
    exchange,
    token,
    tradingSymbol: tsym,
    underlying,
    instrumentClass,
    optionType,
    strikePrice,
    expiryIso,
    expiryDisplay: formatIsoExpiryDisplay(expiryIso),
    lotSize,
  };
}

function parseExpiryFromDname(dname: string): string | null {
  if (!dname) return null;
  // Match "26NOV26" or "26 NOV 2026" or "26NOV2026"
  const mFull = /\b(\d{1,2})\s*([A-Z]{3})\s*(\d{4})\b/.exec(dname);
  if (mFull) {
    return normalizeExpiryDateString(`${mFull[1]}-${mFull[2]}-${mFull[3]}`);
  }
  const mShort = /\b(\d{1,2})\s*([A-Z]{3})\s*(\d{2})\b/.exec(dname);
  if (mShort) {
    return normalizeExpiryDateString(`${mShort[1]}-${mShort[2]}-${mShort[3]}`);
  }
  return null;
}

/**
 * Filter SearchScrip rows strictly to exact underlying & class without failing when `optt`/`exp` are omitted.
 */
export function filterSearchScripContracts(
  rows: Record<string, any>[],
  options: {
    underlying: IndianIndexSymbol;
    instrumentClass?: 'OPTIDX' | 'FUTIDX';
    expectedExchange?: string;
    todayIso?: string;
  }
): ParsedFlattradeContract[] {
  const todayIso = options.todayIso || getTodayIstIso();
  const results: ParsedFlattradeContract[] = [];

  for (const row of rows) {
    const parsed = parseFlattradeContract(row);
    if (!parsed.token || !parsed.tradingSymbol) continue;
    if (parsed.underlying !== options.underlying) continue;
    if (options.expectedExchange && parsed.exchange && parsed.exchange !== options.expectedExchange) {
      continue;
    }
    if (options.instrumentClass && parsed.instrumentClass !== options.instrumentClass) {
      continue;
    }
    if (options.instrumentClass === 'OPTIDX' && (!parsed.optionType || !parsed.strikePrice)) {
      continue;
    }
    // Skip already expired contracts if we resolved an expiry
    if (parsed.expiryIso && parsed.expiryIso < todayIso) {
      continue;
    }
    results.push(parsed);
  }

  return results;
}

/**
 * Pick the nearest non-expired contract from a list of futures or option contracts.
 */
export function pickNearestExpiryContracts(
  contracts: ParsedFlattradeContract[],
  todayIso: string = getTodayIstIso()
): { expiryIso: string | null; contracts: ParsedFlattradeContract[] } {
  const validWithExpiry = contracts
    .filter((c) => c.expiryIso && c.expiryIso >= todayIso)
    .sort((a, b) => (a.expiryIso! < b.expiryIso! ? -1 : a.expiryIso! > b.expiryIso! ? 1 : 0));

  if (validWithExpiry.length === 0) {
    return { expiryIso: null, contracts };
  }

  const nearestExpiry = validWithExpiry[0].expiryIso!;
  return {
    expiryIso: nearestExpiry,
    contracts: validWithExpiry.filter((c) => c.expiryIso === nearestExpiry),
  };
}

export function getTodayIstIso(nowMs: number = Date.now()): string {
  // Shift UTC ms by +05:30 (19800 seconds)
  const ist = new Date(nowMs + 5.5 * 3600 * 1000);
  const y = ist.getUTCFullYear();
  const m = pad2(ist.getUTCMonth() + 1);
  const d = pad2(ist.getUTCDate());
  return `${y}-${m}-${d}`;
}

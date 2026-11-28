/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  evalComparison,
  getIndicatorNumericValue,
  STRATEGY_CONDITION_CATALOG,
  STRATEGY_CONDITION_METADATA_MAP,
  type ConditionCategory,
  type ConditionCheckStatus,
  type ConditionIndicator,
  type ConditionOperator,
  type MarketTelemetrySnapshot,
  type StrategyConditionMetadata,
  type StrategyConditionRule,
} from './userStrategyEngine.ts';

export interface ConditionBuilderRow {
  id: string;
  enabled: boolean;
  applyAs: 'CE' | 'PE' | 'BOTH';
  indicator: ConditionIndicator;
  ceOperator: ConditionOperator;
  ceValue: number;
  ceValueMax?: number;
  peOperator: ConditionOperator;
  peValue: number;
  peValueMax?: number;
  sourceRuleMode?: 'SHARED_BOTH' | 'PAIRED_CE_PE';
  ceRuleId?: string;
  peRuleId?: string;
}

export interface BuilderRowLiveEvaluation {
  overallStatus: ConditionCheckStatus;
  ceStatus: ConditionCheckStatus;
  peStatus: ConditionCheckStatus;
  ceActual: string;
  peActual: string;
  cePassed: boolean;
  pePassed: boolean;
}

export const CONDITION_CATEGORY_ORDER: ConditionCategory[] = [
  'Burst & Z-Score',
  'EMA Stretch & Trend',
  'Reversal & Micro-Ticks',
  'Volatility & ATR',
  'Momentum & VWAP',
  'Option Microstructure',
  'Greeks & Cost Gate',
  'Order Flow & Regime',
  'Session & Feed Health',
];

export const STANDARD_CONDITION_OPERATORS: { value: ConditionOperator; label: string }[] = [
  { value: '>', label: '>' },
  { value: '>=', label: '>=' },
  { value: '<', label: '<' },
  { value: '<=', label: '<=' },
  { value: '==', label: '==' },
  { value: '!=', label: '!=' },
  { value: 'BETWEEN', label: 'BETWEEN' },
];

export function formatRuleExpressionLabel(
  indicator: ConditionIndicator,
  operator: ConditionOperator,
  value: number,
  valueMax?: number
): string {
  const meta = STRATEGY_CONDITION_METADATA_MAP.get(indicator);
  const name = meta ? meta.label : indicator;
  if (operator === 'BETWEEN') {
    return `${name} BETWEEN ${value}..${valueMax ?? value}`;
  }
  return `${name} ${operator} ${value}`;
}

function mirrorOperator(op: ConditionOperator): ConditionOperator {
  switch (op) {
    case '>':
      return '<';
    case '>=':
      return '<=';
    case '<':
      return '>';
    case '<=':
      return '>=';
    default:
      return op;
  }
}

export function buildDefaultConditionRow(
  indicator: ConditionIndicator = 'PCR',
  idSuffix?: string
): ConditionBuilderRow {
  const meta = STRATEGY_CONDITION_METADATA_MAP.get(indicator) ?? STRATEGY_CONDITION_CATALOG[0];
  const uid = idSuffix || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: `cb-${uid}`,
    enabled: true,
    applyAs: 'BOTH',
    indicator: meta.value,
    ceOperator: meta.defaultOperator,
    ceValue: meta.defaultValue,
    ceValueMax: meta.defaultValueMax,
    peOperator: meta.defaultOperator,
    peValue: meta.defaultValue,
    peValueMax: meta.defaultValueMax,
    sourceRuleMode: 'SHARED_BOTH',
  };
}

export function applyIndicatorMetadataToRow(
  row: ConditionBuilderRow,
  nextIndicator: ConditionIndicator
): ConditionBuilderRow {
  const meta = STRATEGY_CONDITION_METADATA_MAP.get(nextIndicator);
  if (!meta) {
    return { ...row, indicator: nextIndicator };
  }
  return {
    ...row,
    indicator: nextIndicator,
    ceOperator: meta.defaultOperator,
    ceValue: meta.defaultValue,
    ceValueMax: meta.defaultValueMax,
    peOperator: meta.defaultOperator,
    peValue: meta.defaultValue,
    peValueMax: meta.defaultValueMax,
  };
}

/**
 * Losslessly converts flat CE / PE / BOTH StrategyConditionRule[] into unified 9-column
 * ConditionBuilderRow[] items so symmetric or asymmetric CE/PE thresholds sit side-by-side.
 */
export function rulesToConditionBuilderRows(rules: StrategyConditionRule[]): ConditionBuilderRow[] {
  const consumed = new Set<number>();
  const rows: ConditionBuilderRow[] = [];

  for (let i = 0; i < rules.length; i++) {
    if (consumed.has(i)) continue;
    const r = rules[i];
    const isEnabled = r.enabled !== false;

    if (r.side === 'BOTH') {
      consumed.add(i);
      rows.push({
        id: r.id || `cb-${i + 1}`,
        enabled: isEnabled,
        applyAs: 'BOTH',
        indicator: r.indicator,
        ceOperator: r.operator,
        ceValue: r.value,
        ceValueMax: r.valueMax,
        peOperator: r.operator,
        peValue: r.value,
        peValueMax: r.valueMax,
        sourceRuleMode: 'SHARED_BOTH',
      });
      continue;
    }

    const oppositeSide: 'CE' | 'PE' = r.side === 'CE' ? 'PE' : 'CE';
    // Prefer deterministic ID pair match first (e.g. ex-ce-1 <-> ex-pe-1, zeta-ce-2 <-> zeta-pe-2)
    let partnerIdx = -1;
    const expectedPartnerId =
      r.side === 'CE' ? r.id.replace('-ce-', '-pe-') : r.id.replace('-pe-', '-ce-');
    if (expectedPartnerId !== r.id) {
      partnerIdx = rules.findIndex(
        (cand, idx) =>
          idx !== i &&
          !consumed.has(idx) &&
          cand.id === expectedPartnerId &&
          cand.side === oppositeSide &&
          cand.indicator === r.indicator &&
          (cand.enabled !== false) === isEnabled
      );
    }
    if (partnerIdx === -1) {
      partnerIdx = rules.findIndex(
        (cand, idx) =>
          idx > i &&
          !consumed.has(idx) &&
          cand.side === oppositeSide &&
          cand.indicator === r.indicator &&
          (cand.enabled !== false) === isEnabled
      );
    }

    if (partnerIdx !== -1) {
      consumed.add(i);
      consumed.add(partnerIdx);
      const partner = rules[partnerIdx];
      const ceRule = r.side === 'CE' ? r : partner;
      const peRule = r.side === 'PE' ? r : partner;
      rows.push({
        id: `${ceRule.id}__${peRule.id}`,
        enabled: isEnabled,
        applyAs: 'BOTH',
        indicator: ceRule.indicator,
        ceOperator: ceRule.operator,
        ceValue: ceRule.value,
        ceValueMax: ceRule.valueMax,
        peOperator: peRule.operator,
        peValue: peRule.value,
        peValueMax: peRule.valueMax,
        sourceRuleMode: 'PAIRED_CE_PE',
        ceRuleId: ceRule.id,
        peRuleId: peRule.id,
      });
    } else {
      consumed.add(i);
      const isCe = r.side === 'CE';
      rows.push({
        id: r.id || `cb-${i + 1}`,
        enabled: isEnabled,
        applyAs: r.side,
        indicator: r.indicator,
        ceOperator: isCe ? r.operator : mirrorOperator(r.operator),
        ceValue: r.value,
        ceValueMax: r.valueMax,
        peOperator: !isCe ? r.operator : mirrorOperator(r.operator),
        peValue: r.value,
        peValueMax: r.valueMax,
        ceRuleId: isCe ? r.id : undefined,
        peRuleId: !isCe ? r.id : undefined,
      });
    }
  }

  return rows;
}

/**
 * Serializes ConditionBuilderRow[] back to deterministic StrategyConditionRule[] for compiler & bot.
 */
export function conditionBuilderRowsToRules(rows: ConditionBuilderRow[]): StrategyConditionRule[] {
  const out: StrategyConditionRule[] = [];
  for (const row of rows) {
    if (row.applyAs === 'CE') {
      out.push({
        id: row.ceRuleId || `${row.id}-ce`,
        side: 'CE',
        indicator: row.indicator,
        operator: row.ceOperator,
        value: row.ceValue,
        valueMax: row.ceOperator === 'BETWEEN' ? (row.ceValueMax ?? row.ceValue) : undefined,
        label: formatRuleExpressionLabel(row.indicator, row.ceOperator, row.ceValue, row.ceValueMax),
        enabled: row.enabled,
      });
    } else if (row.applyAs === 'PE') {
      out.push({
        id: row.peRuleId || `${row.id}-pe`,
        side: 'PE',
        indicator: row.indicator,
        operator: row.peOperator,
        value: row.peValue,
        valueMax: row.peOperator === 'BETWEEN' ? (row.peValueMax ?? row.peValue) : undefined,
        label: formatRuleExpressionLabel(row.indicator, row.peOperator, row.peValue, row.peValueMax),
        enabled: row.enabled,
      });
    } else {
      const sameCeAndPe =
        row.ceOperator === row.peOperator &&
        Math.abs(row.ceValue - row.peValue) < 1e-9 &&
        Math.abs((row.ceValueMax ?? row.ceValue) - (row.peValueMax ?? row.peValue)) < 1e-9;

      if (sameCeAndPe && row.sourceRuleMode !== 'PAIRED_CE_PE') {
        out.push({
          id: row.id,
          side: 'BOTH',
          indicator: row.indicator,
          operator: row.ceOperator,
          value: row.ceValue,
          valueMax: row.ceOperator === 'BETWEEN' ? (row.ceValueMax ?? row.ceValue) : undefined,
          label: formatRuleExpressionLabel(row.indicator, row.ceOperator, row.ceValue, row.ceValueMax),
          enabled: row.enabled,
        });
      } else {
        out.push({
          id: row.ceRuleId || `${row.id}-ce`,
          side: 'CE',
          indicator: row.indicator,
          operator: row.ceOperator,
          value: row.ceValue,
          valueMax: row.ceOperator === 'BETWEEN' ? (row.ceValueMax ?? row.ceValue) : undefined,
          label: formatRuleExpressionLabel(row.indicator, row.ceOperator, row.ceValue, row.ceValueMax),
          enabled: row.enabled,
        });
        out.push({
          id: row.peRuleId || `${row.id}-pe`,
          side: 'PE',
          indicator: row.indicator,
          operator: row.peOperator,
          value: row.peValue,
          valueMax: row.peOperator === 'BETWEEN' ? (row.peValueMax ?? row.peValue) : undefined,
          label: formatRuleExpressionLabel(row.indicator, row.peOperator, row.peValue, row.peValueMax),
          enabled: row.enabled,
        });
      }
    }
  }
  return out;
}

export function groupConditionCatalogByCategory(
  searchQuery: string
): { category: ConditionCategory; items: StrategyConditionMetadata[] }[] {
  const q = searchQuery.trim().toLowerCase();
  const grouped: { category: ConditionCategory; items: StrategyConditionMetadata[] }[] = [];

  for (const category of CONDITION_CATEGORY_ORDER) {
    const items = STRATEGY_CONDITION_CATALOG.filter((item) => {
      if (item.category !== category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.value.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.formula.toLowerCase().includes(q)
      );
    });
    if (items.length > 0) {
      grouped.push({ category, items });
    }
  }
  return grouped;
}

export function evaluateBuilderRowLive(
  row: ConditionBuilderRow,
  telemetry: MarketTelemetrySnapshot | null,
  streamStale: boolean = false
): BuilderRowLiveEvaluation {
  if (!row.enabled) {
    return {
      overallStatus: 'DISABLED',
      ceStatus: 'DISABLED',
      peStatus: 'DISABLED',
      ceActual: 'Disabled',
      peActual: 'Disabled',
      cePassed: false,
      pePassed: false,
    };
  }

  if (!telemetry || !Number.isFinite(telemetry.spotPrice) || telemetry.spotPrice <= 0) {
    return {
      overallStatus: 'UNAVAILABLE',
      ceStatus: row.applyAs === 'PE' ? 'DISABLED' : 'UNAVAILABLE',
      peStatus: row.applyAs === 'CE' ? 'DISABLED' : 'UNAVAILABLE',
      ceActual: row.applyAs === 'PE' ? '—' : 'N/A (Offline)',
      peActual: row.applyAs === 'CE' ? '—' : 'N/A (Offline)',
      cePassed: false,
      pePassed: false,
    };
  }

  const evalOneSide = (
    active: boolean,
    side: 'CE' | 'PE',
    op: ConditionOperator,
    val: number,
    valMax?: number
  ): { status: ConditionCheckStatus; actual: string; passed: boolean } => {
    if (!active) {
      return { status: 'DISABLED', actual: '—', passed: false };
    }
    const metric = getIndicatorNumericValue(row.indicator, telemetry, side);
    if (streamStale && (row.indicator === 'TICK_AGE_MS' || row.indicator === 'SPOT_OPTION_LAG_MS')) {
      return { status: 'STALE', actual: metric.formatted, passed: false };
    }
    const passed = evalComparison(metric.value, op, val, valMax);
    const status: ConditionCheckStatus = passed
      ? 'PASS'
      : metric.statusHint
      ? metric.statusHint
      : 'FAIL';
    return { status, actual: metric.formatted, passed };
  };

  const ceRes = evalOneSide(row.applyAs !== 'PE', 'CE', row.ceOperator, row.ceValue, row.ceValueMax);
  const peRes = evalOneSide(row.applyAs !== 'CE', 'PE', row.peOperator, row.peValue, row.peValueMax);

  let overallStatus: ConditionCheckStatus = 'FAIL';
  const activeStatuses = [
    ...(row.applyAs !== 'PE' ? [ceRes.status] : []),
    ...(row.applyAs !== 'CE' ? [peRes.status] : []),
  ];
  if (activeStatuses.includes('PASS')) overallStatus = 'PASS';
  else if (activeStatuses.includes('STALE')) overallStatus = 'STALE';
  else if (activeStatuses.includes('WARMING_UP')) overallStatus = 'WARMING_UP';
  else if (activeStatuses.every((s) => s === 'UNAVAILABLE')) overallStatus = 'UNAVAILABLE';
  else overallStatus = 'FAIL';

  return {
    overallStatus,
    ceStatus: ceRes.status,
    peStatus: peRes.status,
    ceActual: ceRes.actual,
    peActual: peRes.actual,
    cePassed: ceRes.passed,
    pePassed: peRes.passed,
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceOrderFlowPulseState,
  computeStrikeOrderFlowHeatmap,
} from './strikeOrderFlowHeatmap.ts';
import type { OptionStrikeData } from '../types/index.ts';

function makeStrike(overrides: Partial<OptionStrikeData> & { strikePrice: number }): OptionStrikeData {
  return {
    ceLtp: 120,
    ceChange: 4.5,
    ceOi: 120000,
    ceOiChange: 5000,
    ceVolume: 35000,
    ceIv: 14.2,
    ceDelta: 0.52,
    peLtp: 115,
    peChange: -3.1,
    peOi: 118000,
    peOiChange: 4200,
    peVolume: 32000,
    peIv: 14.6,
    peDelta: -0.48,
    isAtm: false,
    isItmCe: false,
    isItmPe: false,
    ...overrides,
  };
}

test('computeStrikeOrderFlowHeatmap returns empty snapshot safely for empty strikes', () => {
  const res = computeStrikeOrderFlowHeatmap({ strikes: [], lotSize: 65 });
  assert.deepEqual(res.rows, []);
  assert.equal(res.blastCount, 0);
  assert.equal(res.strongestBlast, null);
  assert.equal(res.netMarketBias, 'NEUTRAL');
});

test('computeStrikeOrderFlowHeatmap normalizes intensities and detects concentrated liquidity blasts', () => {
  const strikes: OptionStrikeData[] = [
    makeStrike({ strikePrice: 23900, ceOiChange: 2000, ceVolume: 12000, peOiChange: 3000, peVolume: 14000 }),
    makeStrike({
      strikePrice: 23950,
      isAtm: true,
      ceOiChange: 48000,
      ceVolume: 185000,
      ceDelta: 0.55,
      peOiChange: 4000,
      peVolume: 18000,
    }),
    makeStrike({ strikePrice: 24000, ceOiChange: 3500, ceVolume: 15000, peOiChange: 2500, peVolume: 11000 }),
  ];

  const pulseMap = {
    23950: { ceImpulse: 88, peImpulse: 12, lastUpdatedMs: 1000 },
  };

  const snapshot = computeStrikeOrderFlowHeatmap({
    strikes,
    pulseMap,
    lotSize: 65,
  });

  assert.equal(snapshot.rows.length, 3);
  const atmRow = snapshot.rows.find((r) => r.strikePrice === 23950);
  assert.ok(atmRow);
  assert.equal(atmRow.ce.isBlast, true);
  assert.equal(atmRow.ce.blastTier, 'BLAST');
  assert.equal(atmRow.pe.isBlast, false);
  assert.equal(atmRow.dominantSide, 'CE');
  assert.ok(snapshot.blastCount >= 1);
  assert.ok(snapshot.strongestBlast);
  assert.equal(snapshot.strongestBlast.strikePrice, 23950);
  assert.equal(snapshot.strongestBlast.side, 'CE');

  for (const r of snapshot.rows) {
    assert.ok(r.ce.intensity >= 0 && r.ce.intensity <= 100);
    assert.ok(r.pe.intensity >= 0 && r.pe.intensity <= 100);
    assert.ok(r.ce.estimatedDepthLots >= 3);
    assert.ok(r.pe.estimatedDepthLots >= 3);
  }
});

test('advanceOrderFlowPulseState boosts CE impulses on upward spot moves and PE impulses on drops', () => {
  const strikes: OptionStrikeData[] = [
    makeStrike({ strikePrice: 23900, peOiChange: 12000, ceOiChange: 2000 }),
    makeStrike({ strikePrice: 23950, isAtm: true, ceOiChange: 18000, peOiChange: 3000 }),
    makeStrike({ strikePrice: 24000, ceOiChange: 9000, peOiChange: 2500 }),
  ];

  const upState = advanceOrderFlowPulseState(
    {},
    strikes,
    +6.5,
    23950,
    50,
    1000,
    () => 0.5
  );
  assert.ok(upState[23950].ceImpulse > upState[23950].peImpulse);

  const downState = advanceOrderFlowPulseState(
    {},
    strikes,
    -6.5,
    23950,
    50,
    2000,
    () => 0.5
  );
  assert.ok(downState[23900].peImpulse > downState[23900].ceImpulse);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCompositeSentiment,
  crossReferenceWithBacktest,
  REAL_TIME_XAUUSD_NEWS,
} from './newsSentimentCalculations.ts';
import type { XauusdNewsItem } from './newsSentimentCalculations.ts';

test('newsSentimentCalculations: calculateCompositeSentiment computes valid score and distributions', () => {
  const result = calculateCompositeSentiment(REAL_TIME_XAUUSD_NEWS);
  assert.ok(result.compositeScore >= -100 && result.compositeScore <= 100);
  assert.ok(result.bullishCount > 0);
  assert.ok(result.bullishPercent > 0);
  assert.ok(['STRONGLY_BULLISH', 'MODERATELY_BULLISH', 'NEUTRAL', 'MODERATELY_BEARISH', 'STRONGLY_BEARISH'].includes(result.verdict));
  assert.ok(result.topCatalysts.length > 0);
});

test('newsSentimentCalculations: handles custom news items correctly', () => {
  const customItems: XauusdNewsItem[] = [
    {
      id: 'c-1',
      headline: 'Fed cuts rates 50bps',
      source: 'Fed',
      timeAgo: '1m',
      publishedAt: new Date().toISOString(),
      sentiment: 'BULLISH',
      sentimentScore: 90,
      impact: 'HIGH',
      primaryDriver: 'Rates Cut',
      tradingImplication: 'Massive Gold Surge',
    },
    {
      id: 'c-2',
      headline: 'Inflation heats up',
      source: 'CPI',
      timeAgo: '5m',
      publishedAt: new Date().toISOString(),
      sentiment: 'BULLISH',
      sentimentScore: 70,
      impact: 'HIGH',
      primaryDriver: 'Inflation Hedge',
      tradingImplication: 'Gold bid',
    },
  ];

  const result = calculateCompositeSentiment(customItems);
  assert.equal(result.bullishCount, 2);
  assert.equal(result.bearishCount, 0);
  assert.equal(result.bullishPercent, 100);
  assert.equal(result.verdict, 'STRONGLY_BULLISH');
  assert.ok(result.compositeScore >= 70);
});

test('newsSentimentCalculations: crossReferenceWithBacktest correlates directional alignment', () => {
  const sentiment = calculateCompositeSentiment(REAL_TIME_XAUUSD_NEWS);
  const backtest = {
    winRate: 68.5,
    profitFactor: 2.1,
    totalTrades: 36,
    buyTradesCount: 24, // 66% Long
    sellTradesCount: 12,
  };

  const crossRef = crossReferenceWithBacktest(sentiment, backtest);
  assert.ok(crossRef.alignmentScorePercent > 0);
  assert.ok(['HIGH_CONVERGENCE', 'MODERATE_ALIGNMENT', 'DIVERGENT_RISK'].includes(crossRef.alignmentRating));
  assert.ok(crossRef.macroConfluenceNote.length > 10);
  assert.ok(crossRef.recommendedAdjustment.slAdjustment.length > 0);
  assert.ok(crossRef.recommendedAdjustment.tpAdjustment.length > 0);
});

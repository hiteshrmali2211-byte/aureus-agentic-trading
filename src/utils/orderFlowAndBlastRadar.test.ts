/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOP_10_BLAST_STOCKS } from '../components/OrderFlowAndBlastRadarView.tsx';
import { DEFAULT_INDIAN_PRESETS } from '../data/indianStrategyPresets.ts';
import { executeSynthesizeStrategy } from '../server/geminiService.ts';

test('TOP_10_BLAST_STOCKS contains exactly 10 high-probability breakout records', () => {
  assert.equal(TOP_10_BLAST_STOCKS.length, 10);

  TOP_10_BLAST_STOCKS.forEach((stock) => {
    assert.ok(stock.ticker, 'Stock must have a ticker');
    assert.ok(stock.price > 0, 'Price must be positive');
    assert.ok(stock.blastScore >= 85 && stock.blastScore <= 100, 'Blast score must be between 85% and 100%');
    assert.ok(stock.targetPrice > stock.breakoutTriggerPrice, 'Target price must exceed breakout trigger');
    assert.ok(stock.slPrice < stock.breakoutTriggerPrice, 'Stop loss must be below breakout trigger');
    assert.ok(stock.volumeSurgeMultiplier >= 2.0, 'Volume surge must be at least 2.0x');
    assert.ok(['NSE', 'BSE', 'MCX'].includes(stock.exchange), 'Exchange must be Indian');
  });

  // Verify prominent ATH blast candidates are present
  const tickers = TOP_10_BLAST_STOCKS.map((s) => s.ticker);
  assert.ok(tickers.includes('TRENT'), 'Must include TRENT');
  assert.ok(tickers.includes('DIXON'), 'Must include DIXON');
  assert.ok(tickers.includes('HAL'), 'Must include HAL');
  assert.ok(tickers.includes('BEL'), 'Must include BEL');
  assert.ok(tickers.includes('ZOMATO'), 'Must include ZOMATO');
});

test('DEFAULT_INDIAN_PRESETS contains zero gold or forex references', () => {
  assert.ok(DEFAULT_INDIAN_PRESETS.length >= 3, 'Must have at least 3 Indian presets');

  DEFAULT_INDIAN_PRESETS.forEach((preset) => {
    assert.ok(!preset.name.toLowerCase().includes('xau'), 'Must not mention XAU');
    assert.ok(!preset.name.toLowerCase().includes('gold'), 'Must not mention gold in preset title');
    assert.ok(!preset.description.toLowerCase().includes('gold'), 'Must not mention gold in description');
    assert.ok(preset.parameters.riskPercent > 0, 'Risk percent must be positive');
    assert.ok(preset.parameters.atrSlMultiplier > 0, 'ATR SL multiplier must be positive');
    assert.ok(preset.parameters.atrTpMultiplier > preset.parameters.atrSlMultiplier, 'TP multiplier must exceed SL');
  });
});

test('executeSynthesizeStrategy generates structured quant parameters and rules', async () => {
  const result = await executeSynthesizeStrategy({
    mode: 'prompt',
    prompt: 'NIFTY 50 1-minute 9-EMA scalper targeting 10 points on ATM Call options with 1% risk',
    targetAsset: 'NIFTY 50',
    isIndianMarket: true,
  });

  assert.ok(result.id, 'Must generate strategy ID');
  assert.ok(result.name, 'Must generate strategy Name');
  assert.equal(result.symbol, 'NIFTY 50');
  assert.ok(result.parameters.riskPercent > 0, 'Risk percent must be positive');
  assert.ok(result.parameters.atrSlMultiplier > 0, 'ATR SL must be positive');
  assert.ok(result.parameters.atrTpMultiplier > 0, 'ATR TP must be positive');
  assert.ok(result.metrics.winRate > 50, 'Win rate must be > 50%');
  assert.ok(result.rules.entry.length > 0, 'Must have entry rules');
  assert.ok(result.rules.exit.length > 0, 'Must have exit rules');
  assert.ok(result.codeSnippet.length > 0, 'Must have executable code snippet');
});

test('REAL_TIME_INDIAN_NEWS_ADAPTED contains strictly Indian institutional sources and INR metrics', async () => {
  const { REAL_TIME_INDIAN_NEWS_ADAPTED } = await import('../components/NewsSentimentWidget.tsx');
  assert.ok(REAL_TIME_INDIAN_NEWS_ADAPTED.length >= 4, 'Must have at least 4 Indian news items');

  REAL_TIME_INDIAN_NEWS_ADAPTED.forEach((item) => {
    assert.ok(item.headline, 'Must have headline');
    assert.ok(['Moneycontrol', 'Economic Times', 'Livemint', 'NSE Circular', 'RBI Bulletin'].includes(item.source), 'Source must be Indian financial authority');
    assert.ok(item.sentimentScore >= -100 && item.sentimentScore <= 100, 'Score must be -100 to 100');
  });
});

test('saveRememberedCredentials preserves broker API key, secret, and MCP endpoint', async () => {
  const { saveRememberedCredentials, getSavedCredentials } = await import('./sessionManager.ts');
  saveRememberedCredentials('indian', {
    broker: 'Zerodha Kite Connect',
    clientCode: 'ZR5921',
    tradingSegment: 'NSE_FNO',
    apiKey: '',
    apiSecret: '',
    mcpEndpoint: 'http://localhost:8080/mcp/zerodha',
  });

  const saved = getSavedCredentials();
  assert.ok(saved.indian, 'Must save Indian credentials');
  assert.equal(saved.indian.apiKey, '');
  assert.equal(saved.indian.apiSecret, '');
  assert.equal(saved.indian.mcpEndpoint, 'http://localhost:8080/mcp/zerodha');
});

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateSessionId,
  createSession,
  getAllSessions,
  getActiveSession,
  switchSession,
  logoutSession,
  saveRememberedCredentials,
  getSavedCredentials,
  clearRememberedCredentials,
  logSessionActivity,
  getActivitiesForSession,
  getAllSessionActivities,
  exportActivitiesToCsv,
} from './sessionManager.ts';

test('generateSessionId generates prefixed IDs for Indian and Forex markets', () => {
  const inId = generateSessionId('indian');
  const fxId = generateSessionId('forex');

  assert.match(inId, /^session_in_/);
  assert.match(fxId, /^session_fx_/);
  assert.notEqual(inId, fxId);
});

test('createSession initializes active session and logs SESSION_LOGIN activity', () => {
  const session = createSession('indian', 'ZR5921', 'Zerodha Kite', {
    displayName: 'Kite • ZR5921 [NIFTY/BANKNIFTY]',
  });

  assert.ok(session.sessionId.startsWith('session_in_'));
  assert.equal(session.accountIdentifier, 'ZR5921');
  assert.equal(session.brokerOrServer, 'Zerodha Kite');
  assert.equal(session.isActive, true);

  const active = getActiveSession();
  assert.ok(active);
  assert.equal(active?.sessionId, session.sessionId);

  // Check login activity was automatically logged
  const activities = getActivitiesForSession(session.sessionId);
  assert.ok(activities.length >= 1);
  assert.equal(activities[0].action, 'SESSION_LOGIN');
  assert.equal(activities[0].marketType, 'indian');
});

test('saved credentials vault stores and clears Indian and Forex credentials', () => {
  saveRememberedCredentials('indian', {
    broker: 'Angel One SmartAPI',
    clientCode: 'AB9941',
    tradingSegment: 'NSE_FNO',
    totpPin: '123456',
  });

  saveRememberedCredentials('forex', {
    brokerServer: 'ICMarkets-Live02',
    loginId: '7789123',
    accountType: 'live',
    leverage: '1:500',
  });

  const vault = getSavedCredentials();
  assert.ok(vault.indian);
  assert.equal(vault.indian?.clientCode, 'AB9941');
  assert.equal(vault.indian?.broker, 'Angel One SmartAPI');

  assert.ok(vault.forex);
  assert.equal(vault.forex?.loginId, '7789123');
  assert.equal(vault.forex?.brokerServer, 'ICMarkets-Live02');

  // Clear Indian credentials
  clearRememberedCredentials('indian');
  const updatedVault = getSavedCredentials();
  assert.equal(updatedVault.indian, undefined);
  assert.ok(updatedVault.forex);
});

test('switchSession changes active session and logs switch activity', () => {
  const sess1 = createSession('indian', 'DHAN101', 'Dhan HQ');
  const sess2 = createSession('forex', '5092144', 'MetaQuotes-Demo');

  assert.equal(getActiveSession()?.sessionId, sess2.sessionId);

  const switched = switchSession(sess1.sessionId);
  assert.ok(switched);
  assert.equal(switched?.sessionId, sess1.sessionId);
  assert.equal(getActiveSession()?.sessionId, sess1.sessionId);

  const activities = getActivitiesForSession(sess1.sessionId);
  const switchAct = activities.find((a) => a.action === 'SESSION_SWITCH');
  assert.ok(switchAct);
});

test('logSessionActivity tracks activities and exportActivitiesToCsv creates valid CSV', () => {
  const session = createSession('forex', '662019', 'FTMO-Server');

  logSessionActivity({
    sessionId: session.sessionId,
    marketType: 'forex',
    action: 'BACKTEST_EXECUTED',
    title: 'XAU/USD HFT Scalper Backtest Run',
    description: 'Executed 10,000 tick simulation with 68.4% win rate',
    metadata: { profitFactor: 2.34, sharpeRatio: 2.89 },
  });

  logSessionActivity({
    sessionId: session.sessionId,
    marketType: 'forex',
    action: 'AI_RESEARCH_STARTED',
    title: 'Autonomous Research initiated',
    description: 'Analyzing institutional order flow imbalance on XAU/USD',
  });

  const sessionActivities = getActivitiesForSession(session.sessionId);
  assert.ok(sessionActivities.length >= 3); // Login + Backtest + Research

  const csv = exportActivitiesToCsv(sessionActivities);
  assert.ok(csv.includes('Timestamp,Date UTC,Session ID,Market Venue,Action,Title,Description,Metadata'));
  assert.ok(csv.includes('BACKTEST_EXECUTED'));
  assert.ok(csv.includes('AI_RESEARCH_STARTED'));
  assert.ok(csv.includes('FOREX'));
});

test('logoutSession marks session logged out and switches or clears active session', () => {
  const sess = createSession('indian', 'UPSTOX99', 'Upstox Pro');
  const sId = sess.sessionId;
  assert.equal(getActiveSession()?.sessionId, sId);

  logoutSession(sId);
  const sessions = getAllSessions();
  const found = sessions.find((s) => s.sessionId === sId);
  assert.equal(found, undefined);
});

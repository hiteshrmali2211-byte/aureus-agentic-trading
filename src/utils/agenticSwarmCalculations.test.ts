import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSwarmConsensus,
  calculateAccountAllocatedLots,
  dispatchSimultaneousSwarmTrade,
  generateAutonomousStrategyImprovement,
  generateSwarmAutomationFeed,
  INITIAL_SWARM_ACCOUNTS,
  getEnrichedSwarmAgentHealthProfiles,
  calculateSwarmFleetHealthSummary,
  calculateSyncedAccountLotSize,
  broadcastSignalAcrossAccounts,
  DEFAULT_VALIDATED_STRATEGY_SIGNALS,
  calculateSwarmRebalancerAudit,
  applySwarmRebalanceAdjustments,
  detectNetworkBottlenecks,
  simulateNetworkBottleneckSpike,
  rerouteBottleneckedAgents,
} from './agenticSwarmCalculations.ts';
import type { AccountBroadcastConfig } from './agenticSwarmCalculations.ts';
import { HUNDRED_PLUS_AI_MODELS } from '../data/aiModelsEnsemble.ts';

test('calculateSwarmConsensus: evaluates 200+ agents with valid consensus score and pillars', () => {
  const consensus = calculateSwarmConsensus(HUNDRED_PLUS_AI_MODELS);
  assert.ok(consensus.totalAgents >= 200, `Expected at least 200 agents, got ${consensus.totalAgents}`);
  assert.ok(consensus.consensusScore >= 80 && consensus.consensusScore <= 100);
  assert.equal(consensus.consensusDirection, 'BUY');
  assert.ok(consensus.approvalCount > 150);
  assert.ok(consensus.pillarBreakdown.length >= 4);
  assert.ok(consensus.keyTriggers.length >= 3);
});

test('calculateAccountAllocatedLots: scales lot size proportionally to account equity and safeguards prop firm limits', () => {
  const metaquotes10k = INITIAL_SWARM_ACCOUNTS[0]; // $10k standard
  const icmarkets50k = INITIAL_SWARM_ACCOUNTS[1];  // $50k raw ecn
  const ftmo100k = INITIAL_SWARM_ACCOUNTS[2];      // $100k prop firm

  const alloc10k = calculateAccountAllocatedLots(metaquotes10k, 1.0, 21.0);
  const alloc50k = calculateAccountAllocatedLots(icmarkets50k, 1.0, 21.0);
  const alloc100k = calculateAccountAllocatedLots(ftmo100k, 1.0, 21.0);

  assert.ok(alloc10k.lots > 0, '10k account should have positive lot size');
  assert.ok(alloc50k.lots > alloc10k.lots, '50k account should allocate larger lots than 10k');
  assert.ok(alloc100k.lots > alloc50k.lots, '100k account should allocate larger lots than 50k');

  // Verify prop firm cap: effective risk must be capped at 0.75%
  assert.ok(alloc100k.effectiveRiskPercent <= 0.75, 'Prop firm risk must be capped at 0.75%');
  assert.equal(alloc10k.isBlocked, false);
});

test('calculateAccountAllocatedLots: blocks trade when daily drawdown limit is reached', () => {
  const breachedAccount = {
    ...INITIAL_SWARM_ACCOUNTS[0],
    currentDailyDrawdownPercent: 2.8,
    dailyLossLimitPercent: 2.5,
  };

  const alloc = calculateAccountAllocatedLots(breachedAccount, 1.0, 20.0);
  assert.equal(alloc.isBlocked, true);
  assert.equal(alloc.lots, 0);
  assert.ok(alloc.blockReason?.includes('Daily loss limit reached'));
});

test('dispatchSimultaneousSwarmTrade: dispatches atomic orders across all active accounts', () => {
  const result = dispatchSimultaneousSwarmTrade(INITIAL_SWARM_ACCOUNTS, 1.0, 1.45, 3.25, 2654.85, 'BUY', 96.8);

  assert.ok(result.dispatchId.startsWith('DISPATCH-'));
  assert.equal(result.symbol, 'XAU/USD');
  assert.equal(result.direction, 'BUY');
  assert.ok(result.slPrice < result.entryPrice, 'BUY stop loss must be below entry');
  assert.ok(result.tpPrice > result.entryPrice, 'BUY take profit must be above entry');
  assert.equal(result.participatingAccountsCount, INITIAL_SWARM_ACCOUNTS.length);
  assert.ok(result.totalLotsDispatched > 0);
  assert.equal(result.executions.length, INITIAL_SWARM_ACCOUNTS.length);

  for (const exec of result.executions) {
    assert.equal(exec.status, 'SUCCESS_ATOMIC');
    assert.ok(exec.ticketNumber > 0);
    assert.ok(exec.allocatedLots > 0);
  }
});

test('generateAutonomousStrategyImprovement: generates valid parameter adaptations with positive Sharpe delta', () => {
  const improvement = generateAutonomousStrategyImprovement(1.5, 2.8, 1.0, 68.4);

  assert.ok(improvement.proposalId.startsWith('PROP-'));
  assert.ok(improvement.proposedAtrSl > 0);
  assert.ok(improvement.proposedAtrTp > improvement.proposedAtrSl, 'TP must be greater than SL');
  assert.ok(improvement.expectedWinRateDelta > 0, 'Expected win rate delta should be positive');
  assert.ok(improvement.expectedSharpeDelta > 0, 'Expected Sharpe delta should be positive');
  assert.ok(improvement.improvementRationale.length > 20);
});

test('generateSwarmAutomationFeed: produces rich automated task events', () => {
  const feed = generateSwarmAutomationFeed();
  assert.ok(feed.length >= 4);
  assert.ok(feed.some((e) => e.category === 'MULTI_ACCOUNT_DISPATCH'));
  assert.ok(feed.some((e) => e.category === 'STRATEGY_IMPROVEMENT'));
  assert.ok(feed.some((e) => e.category === 'RISK_GUARDRAIL'));
});

test('getEnrichedSwarmAgentHealthProfiles: returns 200+ agents with valid win-rate, drawdown, and health telemetry', () => {
  const profiles = getEnrichedSwarmAgentHealthProfiles(HUNDRED_PLUS_AI_MODELS);
  assert.equal(profiles.length, HUNDRED_PLUS_AI_MODELS.length);
  assert.ok(profiles.length >= 200, 'Should have at least 200 agent profiles');

  for (const agent of profiles) {
    assert.ok(agent.winRate >= 50 && agent.winRate <= 90, `Win rate out of bounds: ${agent.winRate}`);
    assert.ok(agent.maxDrawdown >= 0.5 && agent.maxDrawdown <= 5.0, `Drawdown out of bounds: ${agent.maxDrawdown}`);
    assert.ok(agent.profitFactor >= 1.0 && agent.profitFactor <= 4.0);
    assert.ok(agent.healthScore >= 90 && agent.healthScore <= 100);
    assert.ok(agent.heartbeatPingMs > 0 && agent.heartbeatPingMs < 25);
    assert.ok(['HEALTHY', 'OPTIMAL', 'CALIBRATING', 'STANDBY'].includes(agent.healthStatus));
    assert.ok(['Elite Alpha (>75%)', 'High Performance (65-75%)', 'Steady Scalper (55-65%)', 'Support Sentinel (<55%)'].includes(agent.winRateTier));
    assert.ok(['Ultra-Low (<1.5% DD)', 'Controlled (1.5-3.0% DD)', 'Tactical (>3.0% DD)'].includes(agent.drawdownTier));
  }
});

test('calculateSwarmFleetHealthSummary: computes valid fleet aggregates and tier distributions', () => {
  const profiles = getEnrichedSwarmAgentHealthProfiles(HUNDRED_PLUS_AI_MODELS);
  const summary = calculateSwarmFleetHealthSummary(profiles);

  assert.equal(summary.totalAgents, profiles.length);
  assert.ok(summary.avgWinRate >= 60 && summary.avgWinRate <= 75);
  assert.ok(summary.avgDrawdown >= 1.0 && summary.avgDrawdown <= 2.5);
  assert.ok(summary.overallFleetHealthIndex >= 95);
  assert.ok(summary.total24hScalps > 1000);

  const totalWinTiers = summary.winRateTierCounts.elite + summary.winRateTierCounts.high + summary.winRateTierCounts.steady + summary.winRateTierCounts.support;
  assert.equal(totalWinTiers, profiles.length, 'Win rate tier counts must sum to total agents');

  const totalDDTiers = summary.drawdownTierCounts.ultraLow + summary.drawdownTierCounts.controlled + summary.drawdownTierCounts.tactical;
  assert.equal(totalDDTiers, profiles.length, 'Drawdown tier counts must sum to total agents');
});

test('calculateSyncedAccountLotSize: calculates lot size with custom risk modifier and enforces prop firm caps', () => {
  const standardAccount = { balance: 10000, equity: 10000, leverage: '1:100', maxDailyLossPercent: 5.0 };
  const propFirmAccount = { balance: 100000, equity: 100000, leverage: '1:100', maxDailyLossPercent: 2.5, currentDailyDrawdownPercent: 0.5 };

  // 1.0x baseline on standard account with 18 pips SL ($180 risk per lot)
  // At 1.0% risk on $10k = $100 risk => 100 / 180 = 0.555 -> 0.56 lots
  const baseline = calculateSyncedAccountLotSize(standardAccount, 1.0, 1.0, 18.0);
  assert.ok(baseline.isCompliant);
  assert.equal(baseline.lots, 0.56);

  // 1.5x risk modifier -> 1.5% risk on $10k = $150 risk => 150 / 180 = 0.83 lots
  const boosted = calculateSyncedAccountLotSize(standardAccount, 1.5, 1.0, 18.0);
  assert.ok(boosted.isCompliant);
  assert.equal(boosted.lots, 0.83);
  assert.ok(boosted.lots > baseline.lots);

  // Prop firm capped account
  const propAlloc = calculateSyncedAccountLotSize(propFirmAccount, 1.0, 1.0, 18.0);
  assert.ok(propAlloc.isCompliant);
  assert.ok(propAlloc.lots <= 4.2); // Prop firm risk clamp ensures safe limits

  // Drawdown blocked account
  const blockedAccount = { balance: 10000, equity: 9700, maxDailyLossPercent: 2.5, currentDailyDrawdownPercent: 2.8 };
  const blockedAlloc = calculateSyncedAccountLotSize(blockedAccount, 1.0, 1.0, 18.0);
  assert.equal(blockedAlloc.isCompliant, false);
  assert.equal(blockedAlloc.lots, 0);
});

test('broadcastSignalAcrossAccounts: broadcasts validated signal across selected accounts with custom modifiers', () => {
  const accounts: AccountBroadcastConfig[] = [
    {
      accountId: 'acct-1',
      accountName: 'MetaQuotes MT5 Demo',
      accountNumber: '5092144',
      brokerServer: 'MetaQuotes-Demo',
      accountType: 'Demo',
      balance: 10000,
      equity: 10000,
      leverage: '1:100',
      selectedForBroadcast: true,
      riskModifier: 1.0,
      customRiskPercent: 1.0,
      maxDailyLossPercent: 2.5,
      currentDailyDrawdownPercent: 0.35,
    },
    {
      accountId: 'acct-2',
      accountName: 'IC Markets Raw ECN',
      accountNumber: '8820391',
      brokerServer: 'ICMarketsSC-Demo',
      accountType: 'Demo',
      balance: 50000,
      equity: 50000,
      leverage: '1:500',
      selectedForBroadcast: true,
      riskModifier: 1.5, // Aggressive 1.5x modifier
      customRiskPercent: 1.5,
      maxDailyLossPercent: 3.0,
      currentDailyDrawdownPercent: 0.62,
    },
    {
      accountId: 'acct-3',
      accountName: 'Unselected Account',
      accountNumber: '9999999',
      brokerServer: 'Exness-MT5Demo',
      accountType: 'Demo',
      balance: 20000,
      equity: 20000,
      leverage: '1:100',
      selectedForBroadcast: false, // Excluded
      riskModifier: 1.0,
      customRiskPercent: 1.0,
      maxDailyLossPercent: 2.5,
      currentDailyDrawdownPercent: 0.1,
    },
  ];

  const signal = DEFAULT_VALIDATED_STRATEGY_SIGNALS[0];
  const broadcastResult = broadcastSignalAcrossAccounts(accounts, signal);

  assert.ok(broadcastResult.broadcastId.startsWith('bcast-'));
  assert.equal(broadcastResult.executedAccountsCount, 2);
  assert.ok(broadcastResult.totalLotsBroadcast > 0);
  assert.equal(broadcastResult.executions.length, 3);

  // Executed accounts
  assert.equal(broadcastResult.executions[0].status, 'EXECUTED_SUCCESS');
  assert.ok(broadcastResult.executions[0].allocatedLots > 0);
  assert.ok(broadcastResult.executions[0].ticketNumber > 0);

  assert.equal(broadcastResult.executions[1].status, 'EXECUTED_SUCCESS');
  assert.ok(broadcastResult.executions[1].allocatedLots > broadcastResult.executions[0].allocatedLots);

  // Unselected account
  assert.equal(broadcastResult.executions[2].status, 'SKIPPED_UNCHECKED');
  assert.equal(broadcastResult.executions[2].allocatedLots, 0);
});

test('calculateSwarmRebalancerAudit: isolates underperforming agents relative to cohort mean and suggests parameter adjustments', () => {
  const profiles = getEnrichedSwarmAgentHealthProfiles(HUNDRED_PLUS_AI_MODELS);
  const audit = calculateSwarmRebalancerAudit(profiles, 0);

  assert.equal(audit.totalAgentsAudited, profiles.length);
  assert.ok(audit.cohortAvgWinRate >= 65 && audit.cohortAvgWinRate <= 75, `Invalid cohort mean: ${audit.cohortAvgWinRate}`);
  assert.ok(audit.underperformingCount > 0, 'Should identify underperforming agents below mean');
  assert.equal(audit.underperformingCount + audit.atOrAboveMeanCount, profiles.length);
  assert.ok(audit.projectedFleetWinRateLift > 0, 'Projected win rate lift should be positive');
  assert.ok(audit.projectedFleetSharpeLift > 0, 'Projected Sharpe lift should be positive');

  for (const rec of audit.recommendations) {
    assert.ok(rec.winRateDelta < 0, 'Underperforming agent must have negative delta');
    assert.ok(['CRITICAL_LAG', 'MODERATE_LAG', 'MILD_DRIFT'].includes(rec.severity));
    assert.ok(rec.diagnosedCause.length > 10, 'Diagnosed cause must be detailed');
    assert.ok(rec.suggestedAtrSl > 0);
    assert.ok(rec.suggestedAtrTp > rec.suggestedAtrSl, 'TP must exceed SL');
    assert.ok(rec.expectedWinRateReversion > rec.winRate, 'Expected reverted win rate must be higher than current');
    assert.ok(rec.expectedSharpeLift > 0);
  }
});

test('applySwarmRebalanceAdjustments: successfully applies mean-reversion parameter adjustments and lifts fleet win rate', () => {
  const profiles = getEnrichedSwarmAgentHealthProfiles(HUNDRED_PLUS_AI_MODELS);
  const initialSummary = calculateSwarmFleetHealthSummary(profiles);

  // Apply rebalance adjustments to all underperforming agents
  const { updatedProfiles, rebalancedCount, newFleetAvgWinRate } = applySwarmRebalanceAdjustments(profiles);

  assert.ok(rebalancedCount > 0, 'Should rebalance lagging agents');
  assert.ok(newFleetAvgWinRate >= initialSummary.avgWinRate, 'Fleet average win rate should improve after rebalancing');

  const rebalancedAgents = updatedProfiles.filter((a) => a.rebalanced);
  assert.equal(rebalancedAgents.length, rebalancedCount);

  for (const agent of rebalancedAgents) {
    assert.equal(agent.healthStatus, 'OPTIMAL');
    assert.ok(agent.healthScore >= 98.0);
    assert.ok(agent.currentAtrSl >= 1.35);
    assert.ok(agent.currentAtrTp >= 2.20);
  }
});

test('Treemap Telemetry: all 200+ agents have positive totalPnL for sizing and valid real-time latency for color-coding', () => {
  const profiles = getEnrichedSwarmAgentHealthProfiles(HUNDRED_PLUS_AI_MODELS);
  assert.ok(profiles.length >= 200);

  for (const agent of profiles) {
    assert.ok(typeof agent.totalPnL === 'number' && agent.totalPnL > 0, `Agent ${agent.name} missing positive totalPnL: ${agent.totalPnL}`);
    assert.ok(typeof agent.heartbeatPingMs === 'number' && agent.heartbeatPingMs > 0 && agent.heartbeatPingMs < 30, `Invalid latency: ${agent.heartbeatPingMs}`);
    assert.ok(agent.category.length > 0);
  }
});

test('Network Bottleneck Detection (>50ms): correctly detects latency spikes and supports automatic rerouting', () => {
  const profiles = getEnrichedSwarmAgentHealthProfiles(HUNDRED_PLUS_AI_MODELS);
  
  // Initially, all agents should be sub-30ms
  const initialBottlenecks = detectNetworkBottlenecks(profiles, 50.0);
  assert.equal(initialBottlenecks.length, 0, 'Nominal fleet should have 0 bottlenecks exceeding 50ms');

  // Simulate latency spike on 3 nodes
  const spikedProfiles = simulateNetworkBottleneckSpike(profiles, 3);
  const detectedBottlenecks = detectNetworkBottlenecks(spikedProfiles, 50.0);
  assert.equal(detectedBottlenecks.length, 3, 'Should detect exactly 3 agents exceeding 50ms');

  for (const alert of detectedBottlenecks) {
    assert.ok(alert.heartbeatPingMs > 50.0, `Ping must exceed 50ms: ${alert.heartbeatPingMs}`);
    assert.ok(['CRITICAL_LATENCY', 'ELEVATED_LAG'].includes(alert.severity));
    assert.ok(alert.agentName.length > 0);
    assert.ok(alert.detectedAt.length > 0);
  }

  // Reroute bottlenecked nodes back to nominal latency
  const { updatedAgents, reroutedCount } = rerouteBottleneckedAgents(spikedProfiles);
  assert.equal(reroutedCount, 3, 'Should reroute 3 bottlenecked nodes');

  const postRerouteBottlenecks = detectNetworkBottlenecks(updatedAgents, 50.0);
  assert.equal(postRerouteBottlenecks.length, 0, 'Zero nodes should exceed 50ms after rerouting');
});




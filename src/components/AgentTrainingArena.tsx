import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Play,
  Pause,
  FastForward,
  RotateCcw,
  SlidersHorizontal,
  Cpu,
  Database,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
} from 'lucide-react';
import {
  RlAlgorithmType,
  TrainedRlModel,
  ArenaHyperparameters,
  ArenaTrainingResult,
  DEFAULT_ARENA_HYPERPARAMS,
  getXauUsdTrainingDatasets,
  validateArenaHyperparameters,
  buildArenaDiagnostics,
  simulateArenaTrainingRun,
} from '../utils/rlModelSimulator.ts';

interface AgentTrainingArenaProps {
  onPromoteTrainedModel: (model: TrainedRlModel, switchToBacktest?: boolean) => void;
  promotedModelIds: string[];
}

const ALGORITHMS: RlAlgorithmType[] = ['PPO', 'Double-DQN', 'SAC', 'LinUCB Bandit'];
const BATCH_SIZES = [32, 64, 128, 256, 512];
const LR_PRESETS = [0.0001, 0.0003, 0.0005, 0.001, 0.003];

export const AgentTrainingArena: React.FC<AgentTrainingArenaProps> = ({
  onPromoteTrainedModel,
  promotedModelIds,
}) => {
  const xauDatasets = useMemo(() => getXauUsdTrainingDatasets(), []);

  const [params, setParams] = useState<ArenaHyperparameters>(DEFAULT_ARENA_HYPERPARAMS);
  const [status, setStatus] = useState<'idle' | 'running' | 'paused' | 'completed'>('idle');
  const [trainingRun, setTrainingRun] = useState<ArenaTrainingResult | null>(null);
  const [visibleSteps, setVisibleSteps] = useState<number>(0);
  const [validationErrors, setValidationErrors] = useState<
    Partial<Record<keyof ArenaHyperparameters, string>>
  >({});

  const selectedDataset = useMemo(
    () => xauDatasets.find((d) => d.id === params.datasetId) || xauDatasets[0],
    [xauDatasets, params.datasetId]
  );

  const liveDiagnostics = useMemo(() => buildArenaDiagnostics(params), [params]);

  // Progressive checkpoint playback while training is running
  useEffect(() => {
    if (status !== 'running' || !trainingRun) return;

    const totalSteps = trainingRun.snapshots.length;
    if (visibleSteps >= totalSteps) {
      setStatus('completed');
      return;
    }

    const timer = window.setInterval(() => {
      setVisibleSteps((prev) => {
        const next = Math.min(totalSteps, prev + 2);
        if (next >= totalSteps) {
          window.clearInterval(timer);
          setStatus('completed');
        }
        return next;
      });
    }, 85);

    return () => window.clearInterval(timer);
  }, [status, trainingRun, visibleSteps]);

  const updateParam = <K extends keyof ArenaHyperparameters>(
    key: K,
    value: ArenaHyperparameters[K]
  ) => {
    setParams((prev) => ({ ...prev, [key]: value }));
    if (validationErrors[key]) {
      setValidationErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  };

  const handleTriggerTraining = () => {
    const check = validateArenaHyperparameters(params);
    if (!check.valid) {
      setValidationErrors(check.errors);
      return;
    }
    setValidationErrors({});
    const result = simulateArenaTrainingRun(params);
    setTrainingRun(result);
    setVisibleSteps(2);
    setStatus('running');
  };

  const handleCompleteImmediately = () => {
    if (!trainingRun) return;
    setVisibleSteps(trainingRun.snapshots.length);
    setStatus('completed');
  };

  const handleResetArena = () => {
    setParams(DEFAULT_ARENA_HYPERPARAMS);
    setValidationErrors({});
    setTrainingRun(null);
    setVisibleSteps(0);
    setStatus('idle');
  };

  const activeSnapshots = useMemo(() => {
    if (!trainingRun) return [];
    return trainingRun.snapshots.slice(0, Math.max(1, visibleSteps));
  }, [trainingRun, visibleSteps]);

  const latestSnapshot =
    activeSnapshots.length > 0 ? activeSnapshots[activeSnapshots.length - 1] : null;

  const progressPct = trainingRun
    ? Math.round((activeSnapshots.length / trainingRun.snapshots.length) * 100)
    : 0;

  const isPromoted =
    trainingRun !== null && promotedModelIds.includes(trainingRun.trainedModel.id);

  return (
    <div className="space-y-6" data-testid="agent-training-arena">
      {/* Main 2-Column Training Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Rail: Hyperparameter Configurator */}
        <aside className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Agent Training Arena
              </h2>
              <p className="text-xs text-slate-400">
                Custom RL hyperparameters over historical XAU/USD bars
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetArena}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-300 bg-slate-950/70 border border-slate-700 hover:border-slate-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          {/* Agent Name & Algorithm */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="arena-agent-name"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Trained Agent Checkpoint Name
              </label>
              <input
                id="arena-agent-name"
                type="text"
                value={params.agentName}
                onChange={(e) => updateParam('agentName', e.target.value)}
                data-testid="arena-agent-name-input"
                placeholder="e.g. XAUUSD PPO Breakout v2"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              />
              {validationErrors.agentName && (
                <p
                  data-testid="arena-error-agentName"
                  className="mt-1 text-[11px] text-rose-400"
                >
                  {validationErrors.agentName}
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                RL Policy Architecture
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {ALGORITHMS.map((algo) => (
                  <button
                    key={algo}
                    type="button"
                    onClick={() => {
                      updateParam('algorithm', algo);
                      if (algo === 'LinUCB Bandit') {
                        updateParam('gamma', 0.0);
                      } else if (params.gamma === 0) {
                        updateParam('gamma', 0.97);
                      }
                    }}
                    data-testid={`arena-algo-${algo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    className={`py-1.5 px-2 rounded-md text-xs font-medium border cursor-pointer transition-colors whitespace-nowrap ${
                      params.algorithm === algo
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {algo === 'LinUCB Bandit' ? 'LinUCB' : algo}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Historical XAU/USD Training Corpus */}
          <div className="border-t border-slate-800 pt-3.5 space-y-2">
            <label
              htmlFor="arena-xauusd-dataset"
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200"
            >
              <Database className="w-4 h-4 text-amber-400" />
              <span>Historical XAU/USD Training Corpus</span>
            </label>
            <select
              id="arena-xauusd-dataset"
              value={selectedDataset.id}
              onChange={(e) => updateParam('datasetId', e.target.value)}
              data-testid="arena-xauusd-dataset-select"
              className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
            >
              {xauDatasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name} ({ds.timeframe} · {ds.barsCount.toLocaleString()} bars)
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span>{selectedDataset.symbol}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedDataset.regime}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {selectedDataset.barsCount.toLocaleString()} bars
              </span>
              <span aria-hidden="true">·</span>
              <span>{selectedDataset.periodLabel}</span>
            </div>
          </div>

          {/* Core Hyperparameters: Discount Factor, Batch Size, Learning Rate */}
          <div className="border-t border-slate-800 pt-3.5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <SlidersHorizontal className="w-4 h-4 text-sky-400" />
              <span>Training Hyperparameters</span>
            </div>

            {/* Discount Factor (Gamma) */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="arena-gamma-input" className="text-slate-300">
                  Discount Factor (γ)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="arena-gamma-input"
                    type="number"
                    min={0}
                    max={0.999}
                    step={0.005}
                    value={params.gamma}
                    onChange={(e) => updateParam('gamma', Number(e.target.value))}
                    data-testid="arena-gamma-input"
                    className="w-20 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-amber-300 text-right focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
              <input
                aria-label="Discount Factor Slider"
                type="range"
                min={0.5}
                max={0.999}
                step={0.005}
                value={Math.max(0.5, params.gamma)}
                onChange={(e) => updateParam('gamma', parseFloat(e.target.value))}
                className="w-full accent-amber-400 cursor-pointer"
              />
              {validationErrors.gamma && (
                <p className="mt-1 text-[11px] text-rose-400">{validationErrors.gamma}</p>
              )}
            </div>

            {/* Batch Size */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="arena-batch-input" className="text-slate-300">
                  Mini-Batch Size
                </label>
                <input
                  id="arena-batch-input"
                  type="number"
                  min={16}
                  max={2048}
                  step={16}
                  value={params.batchSize}
                  onChange={(e) => updateParam('batchSize', Number(e.target.value))}
                  data-testid="arena-batch-size-input"
                  className="w-20 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-sky-300 text-right focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {BATCH_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => updateParam('batchSize', sz)}
                    data-testid={`arena-batch-${sz}`}
                    className={`py-1 rounded-md text-xs font-mono tabular-nums border cursor-pointer transition-colors ${
                      params.batchSize === sz
                        ? 'bg-sky-400/20 border-sky-400 text-sky-200 font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
              {validationErrors.batchSize && (
                <p className="mt-1 text-[11px] text-rose-400">{validationErrors.batchSize}</p>
              )}
            </div>

            {/* Learning Rate (Alpha) */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="arena-lr-input" className="text-slate-300">
                  Learning Rate (α)
                </label>
                <input
                  id="arena-lr-input"
                  type="number"
                  min={0.00001}
                  max={0.02}
                  step={0.00005}
                  value={params.learningRate}
                  onChange={(e) => updateParam('learningRate', Number(e.target.value))}
                  data-testid="arena-lr-input"
                  className="w-24 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-emerald-300 text-right focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                {LR_PRESETS.map((lr) => (
                  <button
                    key={lr}
                    type="button"
                    onClick={() => updateParam('learningRate', lr)}
                    className={`py-1 rounded-md text-[11px] font-mono tabular-nums border cursor-pointer transition-colors ${
                      params.learningRate === lr
                        ? 'bg-emerald-400/20 border-emerald-400 text-emerald-200 font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lr}
                  </button>
                ))}
              </div>
              {validationErrors.learningRate && (
                <p className="mt-1 text-[11px] text-rose-400">{validationErrors.learningRate}</p>
              )}
            </div>

            {/* Episodes, Epsilon Floor, Decay Rate & Reward Clip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              <div>
                <label
                  htmlFor="arena-episodes-input"
                  className="block text-[11px] text-slate-400 mb-1"
                >
                  Episodes
                </label>
                <input
                  id="arena-episodes-input"
                  type="number"
                  min={100}
                  max={4000}
                  step={100}
                  value={params.totalEpisodes}
                  onChange={(e) => updateParam('totalEpisodes', Number(e.target.value))}
                  data-testid="arena-episodes-input"
                  className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label
                  htmlFor="arena-eps-floor-input"
                  className="block text-[11px] text-slate-400 mb-1"
                >
                  ε Floor
                </label>
                <input
                  id="arena-eps-floor-input"
                  type="number"
                  min={0.01}
                  max={0.4}
                  step={0.01}
                  value={params.epsilonFloor}
                  onChange={(e) => updateParam('epsilonFloor', Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label
                  htmlFor="arena-decay-input"
                  className="block text-[11px] text-slate-400 mb-1"
                >
                  ε Decay
                </label>
                <input
                  id="arena-decay-input"
                  type="number"
                  min={0.001}
                  max={0.05}
                  step={0.0005}
                  value={params.epsilonDecayRate}
                  onChange={(e) => updateParam('epsilonDecayRate', Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label
                  htmlFor="arena-clip-input"
                  className="block text-[11px] text-slate-400 mb-1"
                >
                  Reward Clip
                </label>
                <input
                  id="arena-clip-input"
                  type="number"
                  min={0.5}
                  max={10}
                  step={0.5}
                  value={params.rewardClip}
                  onChange={(e) => updateParam('rewardClip', Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
          </div>

          {/* Launch Controls */}
          <div className="border-t border-slate-800 pt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleTriggerTraining}
              data-testid="arena-start-training-btn"
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {status === 'running' ? 'Restart Training Run' : 'Trigger XAU/USD Training Run'}
              </span>
            </button>

            {status === 'running' && (
              <>
                <button
                  type="button"
                  onClick={() => setStatus('paused')}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </button>
                <button
                  type="button"
                  onClick={handleCompleteImmediately}
                  data-testid="arena-instant-complete-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-medium text-amber-300 bg-slate-950 border border-slate-700 hover:border-amber-400 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>Finish Now</span>
                </button>
              </>
            )}

            {status === 'paused' && (
              <button
                type="button"
                onClick={() => setStatus('running')}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-medium text-emerald-300 bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume</span>
              </button>
            )}
          </div>
        </aside>

        {/* Right Panel: Training Progress, Live Convergence Curves & Hyperparameter Diagnostics */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-5">
            {/* Status Header & Progress */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  {trainingRun ? trainingRun.trainedModel.name : 'Historical XAU/USD Training Monitor'}
                </h3>
                <p className="text-xs text-slate-400">
                  {trainingRun
                    ? `${trainingRun.params.algorithm} · γ=${trainingRun.params.gamma} · batch=${trainingRun.params.batchSize} · α=${trainingRun.params.learningRate} · ${trainingRun.dataset.name}`
                    : 'Configure hyperparameters on the left and trigger a simulated training pass over XAU/USD history.'}
                </p>
              </div>

              {trainingRun && status === 'completed' && (
                <button
                  type="button"
                  onClick={() => onPromoteTrainedModel(trainingRun.trainedModel, true)}
                  data-testid="arena-promote-model-btn"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isPromoted ? 'Evaluate in Backtest' : 'Save & Backtest Agent'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Training Progress Bar & Live Episode Counters */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">
                  {status === 'idle' && 'Awaiting training launch'}
                  {status === 'running' &&
                    `Training Episode ${latestSnapshot?.episode ?? 0} of ${params.totalEpisodes}`}
                  {status === 'paused' &&
                    `Paused at Episode ${latestSnapshot?.episode ?? 0} of ${params.totalEpisodes}`}
                  {status === 'completed' &&
                    `Completed ${params.totalEpisodes.toLocaleString()} episodes (${trainingRun?.replayTransitions.toLocaleString()} XAU/USD transitions)`}
                </span>
                <span
                  data-testid="arena-progress-pct"
                  className="font-mono tabular-nums text-amber-300 font-semibold"
                >
                  {progressPct}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                <div
                  className={`h-full transition-all duration-150 ${
                    status === 'completed' ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* 5-Metric Training Telemetry Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-1">
              <div>
                <div className="text-[11px] text-slate-400">Moving Avg Reward</div>
                <div
                  data-testid="arena-live-reward"
                  className={`text-lg font-mono font-semibold tabular-nums ${
                    (latestSnapshot?.movingAvgReward ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {latestSnapshot
                    ? `${latestSnapshot.movingAvgReward >= 0 ? '+' : ''}$${latestSnapshot.movingAvgReward}`
                    : '-'}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Ep Raw: {latestSnapshot ? `${latestSnapshot.episodeReward}` : '-'}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Policy Loss</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-rose-400">
                  {latestSnapshot ? latestSnapshot.policyLoss.toFixed(3) : '-'}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Grad Norm: {latestSnapshot ? latestSnapshot.gradientNorm.toFixed(2) : '-'}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Exploration (ε)</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-amber-300">
                  {latestSnapshot ? latestSnapshot.epsilon.toFixed(3) : params.epsilonStart.toFixed(3)}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Floor: {params.epsilonFloor.toFixed(2)}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Est. Sharpe / Win</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-sky-300">
                  {latestSnapshot ? latestSnapshot.sharpeEstimate.toFixed(2) : '-'}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Win: {latestSnapshot ? `${latestSnapshot.evalWinRatePct}%` : '-'}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">XAU/USD Spot Ref</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-slate-100">
                  {latestSnapshot
                    ? `$${latestSnapshot.xauusdRefPrice.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : `$${selectedDataset.basePrice.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Conv: {latestSnapshot ? `${latestSnapshot.convergencePct}%` : '0%'}
                </div>
              </div>
            </div>

            {/* Training Charts or Empty Prompt State */}
            {activeSnapshots.length === 0 ? (
              <div className="border-t border-slate-800 pt-8 pb-6 text-center space-y-3">
                <Cpu className="w-8 h-8 text-amber-400/80 mx-auto" />
                <div className="space-y-1 max-w-md mx-auto">
                  <div className="text-sm font-medium text-slate-200">
                    Ready to Train Over Historical XAU/USD Bars
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Tune Discount Factor (γ), Mini-Batch Size, and Learning Rate (α), then click
                    &ldquo;Trigger XAU/USD Training Run&rdquo; to watch reward convergence, TD/policy
                    loss, and gradient norm stabilize checkpoint-by-checkpoint.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                {/* Arena Chart 1: Reward Learning Curve */}
                <div className="space-y-2" data-testid="arena-reward-chart">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      XAU/USD Episodic Reward ($)
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      <span className="text-slate-400">[Raw]</span> &bull;{' '}
                      <span className="text-emerald-400">[5-Ep Avg]</span>
                    </span>
                  </div>
                  <div className="h-56 w-full min-w-[220px] bg-slate-950/60 border border-slate-800/80 rounded-lg p-2.5">
                    <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={180}>
                      <ComposedChart
                        data={activeSnapshots}
                        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="arenaRewardFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          dataKey="episode"
                          stroke="#64748b"
                          tick={{ fill: '#94a3b8', fontSize: 10 }}
                          tickFormatter={(v) => `E${v}`}
                        />
                        <YAxis stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: '#334155',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#e2e8f0',
                          }}
                          labelFormatter={(ep) => `Episode ${ep}`}
                        />
                        <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                        <Line
                          type="monotone"
                          dataKey="episodeReward"
                          name="Episode Reward ($)"
                          stroke="#64748b"
                          strokeWidth={1.3}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Area
                          type="monotone"
                          dataKey="movingAvgReward"
                          name="Moving Avg ($)"
                          stroke="#10b981"
                          strokeWidth={2.2}
                          fill="url(#arenaRewardFill)"
                          dot={false}
                          isAnimationActive={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Arena Chart 2: Policy Loss & Gradient Norm */}
                <div className="space-y-2" data-testid="arena-loss-chart">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      Policy Loss &amp; Gradient Norm
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      <span className="text-rose-400">[Loss]</span> &bull;{' '}
                      <span className="text-sky-400">[||∇θ||]</span>
                    </span>
                  </div>
                  <div className="h-56 w-full min-w-[220px] bg-slate-950/60 border border-slate-800/80 rounded-lg p-2.5">
                    <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={180}>
                      <LineChart
                        data={activeSnapshots}
                        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          dataKey="episode"
                          stroke="#64748b"
                          tick={{ fill: '#94a3b8', fontSize: 10 }}
                          tickFormatter={(v) => `E${v}`}
                        />
                        <YAxis stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: '#334155',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#e2e8f0',
                          }}
                          labelFormatter={(ep) => `Episode ${ep}`}
                        />
                        <Line
                          type="monotone"
                          dataKey="policyLoss"
                          name="Policy Loss"
                          stroke="#f43f5e"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="gradientNorm"
                          name="Gradient Norm"
                          stroke="#38bdf8"
                          strokeWidth={1.8}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live Hyperparameter Sensitivity Diagnostics */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-100">
                Hyperparameter Stability Diagnostics
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                Pre-flight &amp; gradient conditioning
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              {liveDiagnostics.map((item) => {
                const statusColor =
                  item.status === 'Optimal'
                    ? 'text-emerald-400'
                    : item.status === 'Caution'
                    ? 'text-amber-300'
                    : 'text-rose-400';
                return (
                  <div key={item.parameter} className="space-y-0.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-200">{item.parameter}</span>
                      <span className={`inline-flex items-center gap-1 font-mono ${statusColor}`}>
                        {item.status !== 'Optimal' && <AlertTriangle className="w-3 h-3" />}
                        <span>{item.status}</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{item.note}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Checkpoint Telemetry Log Table (populated once training starts) */}
      {activeSnapshots.length > 0 && (
        <section className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                XAU/USD Episodic Training Checkpoints ({activeSnapshots.length} logged)
              </h3>
              <p className="text-xs text-slate-400">
                Per-checkpoint rolling reward, exploration decay, gradient norm, and estimated Sharpe
                ratio
              </p>
            </div>
            {trainingRun && status === 'completed' && (
              <div className="text-xs font-mono text-slate-300 tabular-nums">
                Overfit Risk:{' '}
                <span
                  className={
                    trainingRun.metrics.summary.overfitRisk === 'Low'
                      ? 'text-emerald-400'
                      : trainingRun.metrics.summary.overfitRisk === 'Medium'
                      ? 'text-amber-300'
                      : 'text-rose-400'
                  }
                >
                  {trainingRun.metrics.summary.overfitRisk} (
                  {trainingRun.metrics.summary.generalizationGapPct}% gap)
                </span>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">Episode</th>
                  <th className="py-2 pr-4 font-medium text-right">Raw Reward</th>
                  <th className="py-2 pr-4 font-medium text-right">5-Pt Avg</th>
                  <th className="py-2 pr-4 font-medium text-right">Epsilon (ε)</th>
                  <th className="py-2 pr-4 font-medium text-right">Policy Loss</th>
                  <th className="py-2 pr-4 font-medium text-right">Grad Norm</th>
                  <th className="py-2 pr-4 font-medium text-right">Convergence</th>
                  <th className="py-2 pr-4 font-medium text-right">Win %</th>
                  <th className="py-2 font-medium text-right">XAU/USD Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {[...activeSnapshots]
                  .reverse()
                  .slice(0, 10)
                  .map((snap) => (
                    <tr key={snap.checkpoint} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-2 pr-4 font-mono tabular-nums text-slate-200">
                        Ep {snap.episode}
                      </td>
                      <td
                        className={`py-2 pr-4 font-mono tabular-nums text-right ${
                          snap.episodeReward >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {snap.episodeReward >= 0 ? '+' : ''}${snap.episodeReward}
                      </td>
                      <td
                        className={`py-2 pr-4 font-mono tabular-nums text-right font-semibold ${
                          snap.movingAvgReward >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {snap.movingAvgReward >= 0 ? '+' : ''}${snap.movingAvgReward}
                      </td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-right text-amber-300">
                        {snap.epsilon.toFixed(3)}
                      </td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-right text-rose-400">
                        {snap.policyLoss.toFixed(3)}
                      </td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-right text-sky-300">
                        {snap.gradientNorm.toFixed(3)}
                      </td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-right text-slate-200">
                        {snap.convergencePct}%
                      </td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-right text-slate-300">
                        {snap.evalWinRatePct}%
                      </td>
                      <td className="py-2 font-mono tabular-nums text-right text-slate-300">
                        ${snap.xauusdRefPrice.toFixed(2)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

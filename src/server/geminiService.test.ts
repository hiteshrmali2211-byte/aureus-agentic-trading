import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  executeQuantChat,
  executeQuantResearch,
  GEMINI_FAST_MODEL,
  GEMINI_PRIMARY_SEARCH_MODEL,
  GeminiServiceError,
  generateWithResilience,
} from './geminiService.ts';

const noopSleep = async () => {};

test('generateWithResilience retries transient 429 on primary model and succeeds without model downgrade', async () => {
  const calls: Array<{ model: string; hasTools: boolean }> = [];
  let count = 0;

  const res = await generateWithResilience(
    {
      targetModel: GEMINI_PRIMARY_SEARCH_MODEL,
      contents: 'NIFTY momentum research',
      baseSystemInstruction: 'Quant architect',
      useThinkingHigh: true,
      useSearchGrounding: true,
      timeoutLabel: 'Test timeout',
    },
    {
      sleepFn: noopSleep,
      baseBackoffMs: 1,
      generateFn: async ({ model, config }) => {
        count++;
        calls.push({ model, hasTools: Array.isArray(config.tools) });
        if (count === 1) {
          throw new Error('429 RESOURCE_EXHAUSTED temporary burst');
        }
        return { text: 'Verified NIFTY research output', candidates: [] };
      },
    }
  );

  assert.equal(calls.length, 2);
  assert.equal(res.modelUsed, GEMINI_PRIMARY_SEARCH_MODEL);
  assert.equal(res.groundingStatus, 'LIVE_GOOGLE_SEARCH');
  assert.equal(res.fallbackNotice, undefined);
});

test('executeQuantResearch steps down from Google Search grounding when search quota is exhausted', async () => {
  const calls: Array<{ model: string; hasTools: boolean }> = [];

  const result = await executeQuantResearch(
    {
      topic: 'NIFTY 50 VWAP exhaustion scalp',
      modelMode: 'high-thinking',
      useSearchGrounding: true,
      isIndianMarket: true,
    },
    {
      sleepFn: noopSleep,
      baseBackoffMs: 1,
      generateFn: async ({ model, config }) => {
        const hasTools = Array.isArray(config.tools);
        calls.push({ model, hasTools });
        if (hasTools) {
          throw new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded"}}');
        }
        return { text: 'Quantitative monograph body without search grounding.', candidates: [] };
      },
    }
  );

  assert.equal(calls.length, 3); // 2 attempts with search (initial + 1 retry), then 1 without search
  assert.equal(result.modelUsed, GEMINI_PRIMARY_SEARCH_MODEL);
  assert.equal(result.groundingStatus, 'UNAVAILABLE');
  assert.match(result.fallbackNotice || '', /Google Search grounding quota reached/);
});

test('executeQuantChat falls back to gemini-3.1-flash-lite when gemini-4-hydrogen quota is exhausted', async () => {
  const visitedModels: string[] = [];

  const result = await executeQuantChat(
    [{ role: 'user', content: 'Explain NIFTY lot scaling.' }],
    GEMINI_PRIMARY_SEARCH_MODEL,
    { isIndianMarket: true, useSearchGrounding: true },
    {
      sleepFn: noopSleep,
      baseBackoffMs: 1,
      generateFn: async ({ model }) => {
        visitedModels.push(model);
        if (model === GEMINI_PRIMARY_SEARCH_MODEL) {
          throw new Error('429 RESOURCE_EXHAUSTED');
        }
        return { text: 'NIFTY 50 uses 65 qty per lot.', candidates: [] };
      },
    }
  );

  assert.equal(visitedModels.includes(GEMINI_PRIMARY_SEARCH_MODEL), true);
  assert.equal(result.modelUsed, GEMINI_FAST_MODEL);
  assert.equal(result.groundingStatus, 'UNAVAILABLE');
  assert.match(result.reply, /65 qty per lot/);
  assert.match(result.fallbackNotice || '', /gemini-3\.1-flash-lite/);
});

test('executeQuantResearch throws clean 429 GeminiServiceError with Settings > Secrets guidance when all Gemini models fail', async () => {
  await assert.rejects(
    async () => {
      await executeQuantResearch(
        {
          topic: 'BANKNIFTY gamma scalp',
          modelMode: 'high-thinking',
          useSearchGrounding: true,
          isIndianMarket: true,
        },
        {
          sleepFn: noopSleep,
          baseBackoffMs: 1,
          generateFn: async () => {
            throw new Error(
              JSON.stringify({
                error: {
                  code: 429,
                  status: 'RESOURCE_EXHAUSTED',
                  message: 'Quota exceeded for this key.',
                },
              })
            );
          },
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiServiceError);
      assert.equal(err.statusCode, 429);
      assert.equal(err.code, 'UPSTREAM_GEMINI_ERROR');
      assert.match(err.message, /429 RESOURCE_EXHAUSTED/);
      assert.match(err.message, /Settings > Secrets/);
      return true;
    }
  );
});

test('executeQuantChat skips duplicate slow retry on timeout and immediately steps down to Flash Lite', async () => {
  const callSequence: Array<{ model: string; hasTools: boolean }> = [];

  const result = await executeQuantChat(
    [{ role: 'user', content: 'Check India VIX impact on NIFTY scalping.' }],
    GEMINI_PRIMARY_SEARCH_MODEL,
    { isIndianMarket: true, useSearchGrounding: true },
    {
      sleepFn: noopSleep,
      baseBackoffMs: 1,
      generateFn: async ({ model, config }) => {
        const hasTools = Array.isArray(config.tools);
        callSequence.push({ model, hasTools });
        if (model === GEMINI_PRIMARY_SEARCH_MODEL) {
          throw new Error('Chat model response delayed (gemini-4-hydrogen) timed out');
        }
        return { text: 'Lower India VIX tightens ATM option decay.', candidates: [] };
      },
    }
  );

  // Should NOT repeat the same primary+search attempt twice on timeout (exactly 1 search, 1 no-search, then Flash Lite)
  assert.equal(callSequence.length, 3);
  assert.deepEqual(callSequence[0], { model: GEMINI_PRIMARY_SEARCH_MODEL, hasTools: true });
  assert.deepEqual(callSequence[1], { model: GEMINI_PRIMARY_SEARCH_MODEL, hasTools: false });
  assert.deepEqual(callSequence[2], { model: GEMINI_FAST_MODEL, hasTools: false });
  assert.equal(result.modelUsed, GEMINI_FAST_MODEL);
  assert.match(result.fallbackNotice || '', /timed out/);
});

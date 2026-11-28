/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService } from './database.ts';

test('DatabaseService persists and retrieves user scalper workspace JSON safely in SQLite', () => {
  const db = DatabaseService.createInMemory();
  const user = db.createUser({
    email: 'persist.tester@quanttrader.in',
    name: 'Tester',
    password: 'StrongPassword123!',
  });

  assert.equal(db.getScalperWorkspace(user.id), null);

  const payload = {
    version: 1,
    selectedSymbol: 'BANKNIFTY',
    initialMargin: 5000,
    targetPoints: 12,
    slPoints: 6,
    profitLockActivationPct: 15,
  };
  const saved = db.saveScalperWorkspace(user.id, payload);
  assert.ok(saved.updatedAt > 0);

  const loaded = db.getScalperWorkspace(user.id);
  assert.ok(loaded);
  assert.equal(loaded?.workspace.selectedSymbol, 'BANKNIFTY');
  assert.equal(loaded?.workspace.initialMargin, 5000);
  assert.equal(loaded?.workspace.profitLockActivationPct, 15);

  // Upsert overwrite works cleanly
  db.saveScalperWorkspace(user.id, { ...payload, targetPoints: 18 });
  const updated = db.getScalperWorkspace(user.id);
  assert.equal(updated?.workspace.targetPoints, 18);
});

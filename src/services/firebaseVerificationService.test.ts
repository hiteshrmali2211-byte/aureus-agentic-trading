/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEmailFormat,
  getVerificationDocId,
} from './firebaseVerificationService.ts';

test('validateEmailFormat correctly validates legitimate email addresses', () => {
  assert.equal(validateEmailFormat('arjun.mehta@quanttrader.in'), true);
  assert.equal(validateEmailFormat('hiteshrmali2211@gmail.com'), true);
  assert.equal(validateEmailFormat('trader_101@dalal-street.co.in'), true);
  assert.equal(validateEmailFormat('algo.scalper+test@sub.domain.org'), true);
});

test('validateEmailFormat rejects invalid email strings', () => {
  assert.equal(validateEmailFormat(''), false);
  assert.equal(validateEmailFormat('plainaddress'), false);
  assert.equal(validateEmailFormat('missingatsign.com'), false);
  assert.equal(validateEmailFormat('two@@signs.com'), false);
  assert.equal(validateEmailFormat('@missingusername.com'), false);
  assert.equal(validateEmailFormat('missingdot@domain'), false);
});

test('getVerificationDocId generates valid Firestore document IDs (<= 128 chars, matches [a-zA-Z0-9_-]+)', () => {
  const id1 = getVerificationDocId('arjun.mehta@quanttrader.in');
  assert.equal(id1.startsWith('verify_'), true);
  assert.match(id1, /^[a-zA-Z0-9_-]+$/);
  assert.ok(id1.length <= 128);

  const id2 = getVerificationDocId('hiteshrmali2211@gmail.com');
  assert.equal(id2, 'verify_hiteshrmali2211_gmail_com');
  assert.match(id2, /^[a-zA-Z0-9_-]+$/);

  // Very long email handles truncation cleanly
  const longEmail = 'a'.repeat(150) + '@domain.com';
  const idLong = getVerificationDocId(longEmail);
  assert.ok(idLong.length <= 128);
  assert.match(idLong, /^[a-zA-Z0-9_-]+$/);
});

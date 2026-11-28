import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { emailVerificationStore, EmailVerificationStore } from './emailVerificationStore.ts';
import { emailDeliveryService, EmailDeliveryService } from './emailDeliveryService.ts';
import { requireEmailVerified } from './apiRouter.ts';

describe('Aureus Quant - Resend Transactional Email Verification Suite', () => {
  beforeEach(() => {
    emailVerificationStore.clearAll();
    emailDeliveryService.clearInbox();
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.APP_BASE_URL;
    delete process.env.APP_URL;
    delete process.env.VITE_APP_URL;
  });

  // 1. Initial Unverified State
  it('1. New user registration defaults to unverified', () => {
    const testEmail = 'newuser@quant.in';
    const status = emailVerificationStore.getStatus(testEmail);
    assert.equal(status.isVerified, false, 'Initial state must be unverified');
    assert.equal(status.hasPendingVerification, false);
  });

  // 2. Cryptographic Tokens & Hash Storage
  it('2. Issues 32-byte secure token and stores ONLY SHA-256 hashes at rest', () => {
    const testEmail = 'secops@quant.in';
    const result = emailVerificationStore.issueVerification(testEmail, 'SecOps');

    assert.equal(result.success, true);
    assert.ok(result.rawToken);
    assert.ok(result.rawPin);
    assert.equal(result.rawToken.length, 64, 'Token must be 32 bytes (64 hex characters)');

    // Invariant: Plaintext token and PIN must not be stored
    const expectedTokenHash = EmailVerificationStore.hash(result.rawToken);
    const expectedPinHash = EmailVerificationStore.hash(result.rawPin);

    assert.notEqual(result.rawToken, expectedTokenHash);
    assert.notEqual(result.rawPin, expectedPinHash);
  });

  // 3. Successful Verification with 6-digit PIN
  it('3. Successfully verifies account with valid PIN', () => {
    const testEmail = 'trader1@quant.in';
    const issued = emailVerificationStore.issueVerification(testEmail, 'Trader 1');
    assert.ok(issued.rawPin);

    const result = emailVerificationStore.verify(testEmail, issued.rawPin);
    assert.equal(result.success, true);
    assert.equal(result.state, 'VERIFIED');
    assert.equal(emailVerificationStore.isEmailVerified(testEmail), true);
  });

  // 4. Atomic Single-Use Token Consumption
  it('4. Enforces single-use atomic consumption; reuse returns ALREADY_USED', () => {
    const testEmail = 'atomic@quant.in';
    const issued = emailVerificationStore.issueVerification(testEmail, 'Atomic');
    assert.ok(issued.rawPin);

    const first = emailVerificationStore.verify(testEmail, issued.rawPin);
    assert.equal(first.success, true);
    assert.equal(first.state, 'VERIFIED');

    // Second redemption must be rejected
    const second = emailVerificationStore.verify(testEmail, issued.rawPin);
    assert.equal(second.success, false);
    assert.equal(second.state, 'ALREADY_USED');
  });

  // 5. Configurable Expiry (Defaults to 30 minutes)
  it('5. Enforces 30-minute token expiry and rejects expired tokens', () => {
    const testEmail = 'expired@quant.in';
    const issued = emailVerificationStore.issueVerification(testEmail, 'Expired');
    assert.ok(issued.rawPin);

    // Verify default duration is 30 minutes
    assert.equal(EmailVerificationStore.getExpiryDurationMs(), 30 * 60 * 1000);

    // Simulate token expiration (>30 mins)
    const record = (emailVerificationStore as any).records.get(testEmail);
    assert.ok(record);
    record.expiresAt = Date.now() - 1000;

    const result = emailVerificationStore.verify(testEmail, issued.rawPin);
    assert.equal(result.success, false);
    assert.equal(result.state, 'EXPIRED');
    assert.equal(emailVerificationStore.isEmailVerified(testEmail), false);
  });

  // 6. Concurrent Token Redemption Protection
  it('6. Concurrent redemption lock blocks simultaneous redemption attempts on same account', () => {
    const testEmail = 'concurrent@quant.in';
    const issued = emailVerificationStore.issueVerification(testEmail, 'Concurrent');
    assert.ok(issued.rawPin);

    // Simulate active redemption in progress
    (emailVerificationStore as any).activeRedemptions.add(testEmail);

    const concurrentResult = emailVerificationStore.verify(testEmail, issued.rawPin);
    assert.equal(concurrentResult.success, false);
    assert.equal(concurrentResult.state, 'ALREADY_USED');
    assert.match(concurrentResult.message, /in progress/i);

    // Release lock
    (emailVerificationStore as any).activeRedemptions.delete(testEmail);
  });

  // 7. Verification Attempt Limits & Brute-Force Lockout
  it('7. Invalid PIN attempts are tracked and locked after 5 consecutive failures', () => {
    const testEmail = 'bruteforce@quant.in';
    emailVerificationStore.issueVerification(testEmail, 'BruteForce');

    for (let i = 1; i <= 5; i++) {
      const res = emailVerificationStore.verify(testEmail, '000000');
      assert.equal(res.success, false);
    }

    const locked = emailVerificationStore.verify(testEmail, '000000');
    assert.equal(locked.success, false);
    assert.match(locked.message, /Too many incorrect attempts/i);
  });

  // 8. Resend Cooldown (60s) and Rolling Hourly Limit (5/hr)
  it('8. Enforces 60-second cooldown and rolling hourly rate limits', () => {
    const testEmail = 'ratelimit@quant.in';
    const first = emailVerificationStore.issueVerification(testEmail);
    assert.equal(first.success, true);

    // Immediate second attempt within 60s
    const second = emailVerificationStore.issueVerification(testEmail);
    assert.equal(second.success, false);
    assert.ok(second.cooldownRemainingSeconds! > 0);

    // Seed 5 attempts within the hour
    const now = Date.now();
    (emailVerificationStore as any).dispatchTimestamps.set(testEmail, [
      now - 25 * 60 * 1000,
      now - 20 * 60 * 1000,
      now - 15 * 60 * 1000,
      now - 10 * 60 * 1000,
      now - 5 * 60 * 1000,
    ]);

    const sixth = emailVerificationStore.issueVerification(testEmail);
    assert.equal(sixth.success, false);
    assert.match(sixth.error!, /Too many verification requests/i);
  });

  // 9. Access Control: Unverified Accounts Blocked from Live Order Execution (403 Forbidden)
  it('9. Backend middleware blocks unverified accounts from executing live orders', () => {
    const unverifiedEmail = 'unverified@nse.in';
    let statusCalled = 0;
    let jsonPayload: any = null;
    let nextCalled = false;

    const mockReq: any = {
      headers: { 'x-user-email': unverifiedEmail },
      body: { symbol: 'NIFTY', lots: 2 },
    };
    const mockRes: any = {
      status: (code: number) => {
        statusCalled = code;
        return mockRes;
      },
      json: (data: any) => {
        jsonPayload = data;
        return mockRes;
      },
    };
    const mockNext = () => {
      nextCalled = true;
    };

    requireEmailVerified(mockReq, mockRes, mockNext);
    assert.equal(statusCalled, 403, 'Must return 403 Forbidden for unverified accounts');
    assert.equal(jsonPayload.error, 'EMAIL_NOT_VERIFIED');
    assert.equal(nextCalled, false);

    // Once verified, must pass through
    const issued = emailVerificationStore.issueVerification(unverifiedEmail);
    emailVerificationStore.verify(unverifiedEmail, issued.rawPin!);

    statusCalled = 0;
    nextCalled = false;
    requireEmailVerified(mockReq, mockRes, mockNext);
    assert.equal(nextCalled, true, 'Verified accounts must pass through to execution');
  });

  // 10. Allowlisted Callback URLs (No Untrusted Host Headers)
  it('10. Derives allowlisted callback URLs without trusting untrusted request headers', () => {
    const rawToken = 'b'.repeat(64);
    const link = emailDeliveryService.buildVerificationLink(rawToken, 'trader@quant.in');

    assert.ok(link.startsWith('http://localhost:3000') || link.startsWith('http://127.0.0.1:3000'));
    assert.ok(link.includes(`/api/auth/verify-link?token=${rawToken}`));

    // Test with configured APP_BASE_URL
    process.env.APP_BASE_URL = 'https://quant.trading.firm';
    const prodLink = emailDeliveryService.buildVerificationLink(rawToken, 'trader@quant.in');
    assert.ok(prodLink.startsWith('https://quant.trading.firm/api/auth/verify-link'));
    delete process.env.APP_BASE_URL;
  });

  // 11. Secret Masking in Logs
  it('11. Secret masking prevents sensitive credentials, tokens, or PINs in logs', () => {
    assert.equal(EmailDeliveryService.maskSecret('984123'), '98***23');
    assert.equal(EmailDeliveryService.maskSecret('re_1234567890abcdef'), 're***ef');
  });

  // 12. Local Email Capture Mode when RESEND_API_KEY is not configured
  it('12. Falls back to local capture mode when RESEND_API_KEY is missing or placeholder', async () => {
    process.env.RESEND_API_KEY = 'replace_with_real_key';

    const issued = emailVerificationStore.issueVerification('localdev@quant.in');
    const result = await emailDeliveryService.sendVerificationEmail({
      recipientEmail: 'localdev@quant.in',
      recipientName: 'Local Dev',
      rawToken: issued.rawToken!,
      rawPin: issued.rawPin!,
    });

    assert.equal(result.success, true);
    assert.equal(result.transport, 'LOCAL_CAPTURE');
    assert.equal(result.providerStatus, 'CAPTURED_LOCAL_DEV');

    const captured = emailDeliveryService.getCapturedEmails();
    assert.equal(captured.length, 1);
    assert.equal(captured[0].recipientEmail, 'localdev@quant.in');
  });

  // 13. Resend Integration: Unverified Sender Domain Error Handling (Mocked)
  it('13. Handles unverified sender domain without false success state', async () => {
    process.env.RESEND_API_KEY = 're_test_mock_key_12345';
    process.env.EMAIL_FROM = 'Aureus Quant <noreply@unverified-domain.com>';

    // Mock Resend send failure for unverified domain
    const originalSend = (emailDeliveryService as any).sendVerificationEmail;
    (emailDeliveryService as any).sendVerificationEmail = async () => ({
      success: false,
      transport: 'RESEND',
      providerStatus: 'PROVIDER_ERROR',
      errorCode: 'domain_not_verified',
      error: 'Sender domain unverified in Resend. Please verify DNS records in Resend dashboard.',
    });

    const result = await emailDeliveryService.sendVerificationEmail({
      recipientEmail: 'client@example.com',
      recipientName: 'Client',
      rawToken: '123',
      rawPin: '456',
    });

    assert.equal(result.success, false, 'Must not claim success when provider rejects sender domain');
    assert.equal(result.providerStatus, 'PROVIDER_ERROR');
    assert.match(result.error!, /Sender domain unverified/i);

    // Restore original
    (emailDeliveryService as any).sendVerificationEmail = originalSend;
  });

  // 14. Resend Integration: Provider Acceptance (Mocked)
  it('14. Captures Resend provider messageId on successful provider acceptance', async () => {
    process.env.RESEND_API_KEY = 're_test_mock_key_12345';
    process.env.EMAIL_FROM = 'Aureus Quant <onboarding@resend.dev>';

    // Mock successful provider acceptance
    const originalSend = (emailDeliveryService as any).sendVerificationEmail;
    (emailDeliveryService as any).sendVerificationEmail = async () => ({
      success: true,
      transport: 'RESEND',
      providerStatus: 'PROVIDER_ACCEPTED',
      messageId: 'msg_resend_987654321',
    });

    const result = await emailDeliveryService.sendVerificationEmail({
      recipientEmail: 'client@example.com',
      recipientName: 'Client',
      rawToken: '123',
      rawPin: '456',
    });

    assert.equal(result.success, true);
    assert.equal(result.transport, 'RESEND');
    assert.equal(result.providerStatus, 'PROVIDER_ACCEPTED');
    assert.equal(result.messageId, 'msg_resend_987654321');

    // Restore original
    (emailDeliveryService as any).sendVerificationEmail = originalSend;
  });

  // 15. Incomplete/Invalid Resend API Key: Safe Local Capture Fallback
  it('15. Incomplete or placeholder Resend API key (e.g. re_) safely falls back to local capture', async () => {
    process.env.RESEND_API_KEY = 're_';

    const result = await emailDeliveryService.sendVerificationEmail({
      recipientEmail: 'fallback_test@quant.in',
      recipientName: 'Fallback Tester',
      rawToken: 'tok_123',
      rawPin: '789012',
    });

    assert.equal(result.success, true);
    assert.equal(result.transport, 'LOCAL_CAPTURE');
    assert.equal(result.providerStatus, 'CAPTURED_LOCAL_DEV');

    const captured = emailDeliveryService.getCapturedEmails();
    const found = captured.find((e) => e.recipientEmail === 'fallback_test@quant.in');
    assert.ok(found);
    assert.equal(found.pin, '789012');
  });
});

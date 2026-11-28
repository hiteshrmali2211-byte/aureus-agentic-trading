/**
 * Transactional Email Delivery Service with Resend Integration & Local Capture Mode.
 *
 * Implements:
 * 1. Resend API backend integration for real inbox delivery with verified sender domain.
 * 2. Distinction between "accepted by provider" (PROVIDER_ACCEPTED) and "delivered to inbox".
 * 3. Sanitized error handling for unverified domains, missing credentials, quota limits, etc.
 * 4. Local Email Capture Mode for development when RESEND_API_KEY is not configured or in test mode.
 * 5. Allowlisted callback URLs (APP_BASE_URL or localhost allowlist), avoiding untrusted Host headers.
 * 6. Zero secret leakage: API keys, tokens, and passwords are never logged or exposed to the client.
 */

import { Resend } from 'resend';

export type EmailTransportMode = 'RESEND' | 'LOCAL_CAPTURE';

export interface EmailDispatchResult {
  success: boolean;
  transport: EmailTransportMode;
  providerStatus: 'PROVIDER_ACCEPTED' | 'CAPTURED_LOCAL_DEV' | 'PROVIDER_ERROR';
  messageId?: string;
  error?: string;
  errorCode?: string;
  details?: string;
}

export interface CapturedEmail {
  id: string;
  recipientEmail: string;
  recipientName: string;
  pin: string;
  token: string;
  verificationLink: string;
  sentAt: number;
  subject: string;
  transport: EmailTransportMode;
  providerStatus: string;
  providerMessageId?: string;
}

export class EmailDeliveryService {
  private static instance: EmailDeliveryService | null = null;
  private capturedEmails: CapturedEmail[] = [];
  private readonly maxCapturedEmails = 30;

  private constructor() {}

  public static getInstance(): EmailDeliveryService {
    if (!EmailDeliveryService.instance) {
      EmailDeliveryService.instance = new EmailDeliveryService();
    }
    return EmailDeliveryService.instance;
  }

  /**
   * Derives allowlisted base URL without ever trusting arbitrary request Host headers.
   */
  public getAllowlistedBaseUrl(): string {
    const configuredBase = process.env.APP_BASE_URL || process.env.VITE_APP_URL || process.env.APP_URL;
    if (configuredBase) {
      try {
        const parsed = new URL(configuredBase);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          // Normalize to origin (e.g., https://example.com or http://localhost:3000)
          return `${parsed.protocol}//${parsed.host}`;
        }
      } catch {
        // Invalid URL in env var, fallback to safe default
      }
    }
    return 'http://localhost:3000';
  }

  /**
   * Constructs an allowlisted, cryptographically bound verification link.
   */
  public buildVerificationLink(rawToken: string, email: string): string {
    const baseUrl = this.getAllowlistedBaseUrl();
    const url = new URL('/api/auth/verify-link', baseUrl);
    url.searchParams.set('token', rawToken);
    url.searchParams.set('email', email);
    return url.toString();
  }

  /**
   * Mask sensitive tokens or credentials for safe logging.
   */
  public static maskSecret(secret: string): string {
    if (!secret || secret.length < 6) return '***';
    return `${secret.substring(0, 2)}***${secret.substring(secret.length - 2)}`;
  }

  /**
   * Check if Resend API key is configured with a real key (not empty, not placeholder, not truncated).
   * Real Resend keys start with 're_' and are at least 20+ characters long.
   */
  public isResendConfigured(): boolean {
    const key = process.env.RESEND_API_KEY?.trim();
    if (!key) return false;
    if (
      key === 're_' ||
      key.length < 20 ||
      key === 'replace_with_real_key' ||
      key === 'your_resend_api_key' ||
      key.startsWith('placeholder') ||
      key.includes('replace')
    ) {
      return false;
    }
    return true;
  }

  /**
   * Gets the active sender address from environment or fallback default.
   * Public freemail domains (like @gmail.com) are automatically routed to onboarding@resend.dev
   * because transactional email providers require a custom domain or test domain.
   */
  public getSenderAddress(): string {
    const configured = process.env.EMAIL_FROM?.trim();
    if (!configured) {
      return 'Aureus Quant <onboarding@resend.dev>';
    }

    const emailMatch = configured.match(/<([^>]+)>|([^\s<]+@[^\s>]+)/);
    const email = (emailMatch ? (emailMatch[1] || emailMatch[2]) : configured).toLowerCase();
    const freemailDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com'];
    const isFreemail = freemailDomains.some((d) => email.endsWith('@' + d));

    if (isFreemail) {
      console.warn(
        `[EmailService] Configured EMAIL_FROM (${configured}) uses a public webmail domain (${email.split('@')[1]}). Transactional email providers require a custom verified domain or the test domain 'onboarding@resend.dev'. Using 'Aureus Quant <onboarding@resend.dev>' for provider dispatch.`
      );
      return 'Aureus Quant <onboarding@resend.dev>';
    }

    return configured;
  }

  /**
   * Generates accessible, dark-themed HTML verification email template.
   */
  public generateEmailHtml(params: {
    recipientName: string;
    recipientEmail: string;
    pin: string;
    verificationLink: string;
  }): { html: string; text: string } {
    const { recipientName, recipientEmail, pin, verificationLink } = params;

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Verify Your Email - Aureus Quant</title>
</head>
<body style="margin: 0; padding: 0; background-color: #070b14; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f8fafc;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #070b14; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="540px" border="0" cellspacing="0" cellpadding="0" style="max-width: 540px; background-color: #0f172a; border: 1px solid #1e293b; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.5);">
          <!-- Header -->
          <tr>
            <td style="padding: 28px 32px; background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); border-bottom: 1px solid #334155;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="font-size: 20px; font-weight: 800; letter-spacing: 0.05em; color: #f59e0b;">AUREUS</span>
                    <span style="font-size: 11px; font-weight: 700; color: #0284c7; background: rgba(2,132,199,0.15); border: 1px solid rgba(2,132,199,0.3); padding: 2px 6px; border-radius: 4px; margin-left: 6px;">QUANT GATEWAY</span>
                    <p style="margin: 4px 0 0; font-size: 12px; color: #94a3b8;">Institutional Algorithmic Trading Terminal</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding: 32px;">
              <h1 style="margin: 0 0 16px; font-size: 20px; font-weight: 700; color: #f8fafc;">Confirm Your Trading Account Email</h1>
              <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #cbd5e1;">
                Hello <strong>${recipientName || 'Trader'}</strong>,<br>
                Please verify your registered email address (<strong>${recipientEmail}</strong>) to activate live execution on your Aureus Quant Scalping terminal.
              </p>

              <!-- One-Click Button -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin: 24px 0;">
                <tr>
                  <td align="center">
                    <a href="${verificationLink}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 14px 32px; background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%); color: #070b14; text-decoration: none; font-size: 14px; font-weight: 800; border-radius: 10px; letter-spacing: 0.02em; box-shadow: 0 4px 14px rgba(245,158,11,0.35);">
                      Verify Email &amp; Open Terminal
                    </a>
                  </td>
                </tr>
              </table>

              <!-- 6-Digit PIN Box -->
              <div style="background-color: #070b14; border: 1px solid #334155; border-radius: 12px; padding: 16px; margin: 24px 0; text-align: center;">
                <p style="margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #94a3b8; font-weight: 600;">Or Enter This 6-Digit Verification PIN:</p>
                <span style="font-family: monospace, Courier; font-size: 28px; font-weight: 800; letter-spacing: 0.3em; color: #38bdf8;">${pin}</span>
              </div>

              <p style="margin: 0 0 8px; font-size: 12px; color: #94a3b8; line-height: 1.5;">
                <strong>Validity:</strong> This verification code and link are valid for <strong>30 minutes</strong> and will expire automatically after single use.
              </p>
              <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.5;">
                If you did not sign up for Aureus Quant, you can safely ignore this email. No action will be taken.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 32px; background-color: #070b14; border-top: 1px solid #1e293b; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #64748b; line-height: 1.5;">
                Aureus Quant Engine &bull; Local-First Algorithmic Trading Architecture<br>
                Verification links are generated using cryptographic single-use signatures.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

    const text = `
AUREUS QUANT GATEWAY - Email Verification

Hello ${recipientName || 'Trader'},

Please confirm your registered email address (${recipientEmail}) to activate live execution on your Aureus Quant Scalping terminal.

Verify via one-click link:
${verificationLink}

Or enter your 6-digit verification PIN in the terminal:
PIN: ${pin}

Validity: This code and link expire in 30 minutes and are strictly single-use.
If you did not initiate this request, you can safely ignore this message.
`;

    return { html, text };
  }

  /**
   * Dispatches email via Resend if credentials are configured, or captures locally.
   */
  public async sendVerificationEmail(params: {
    recipientEmail: string;
    recipientName: string;
    rawToken: string;
    rawPin: string;
  }): Promise<EmailDispatchResult> {
    const { recipientEmail, recipientName, rawToken, rawPin } = params;
    const verificationLink = this.buildVerificationLink(rawToken, recipientEmail);
    const subject = 'Aureus Quant: Confirm Your Scalping Terminal Verification Code';

    const isResend = this.isResendConfigured();
    const fromAddress = this.getSenderAddress();

    // 1. REAL TRANSACTIONAL EMAIL VIA RESEND
    if (isResend) {
      try {
        const resendApiKey = process.env.RESEND_API_KEY!.trim();
        const resend = new Resend(resendApiKey);
        const { html, text } = this.generateEmailHtml({
          recipientName,
          recipientEmail,
          pin: rawPin,
          verificationLink,
        });

        console.info(
          `[EmailService] Dispatching verification email via Resend to ${recipientEmail} from ${fromAddress} [PIN: ${EmailDeliveryService.maskSecret(rawPin)}]`
        );

        const response = await resend.emails.send({
          from: fromAddress,
          to: [recipientEmail],
          subject,
          html,
          text,
        });

        if (response.error) {
          const errCode = response.error.name || 'RESEND_ERROR';
          const errMsg = response.error.message || 'Resend rejected the dispatch request.';

          // If the API key was invalid, expired, or rejected, gracefully fall back to local capture
          const isApiKeyInvalid =
            errMsg.toLowerCase().includes('api key') ||
            errCode === 'missing_api_key' ||
            (errCode === 'validation_error' && errMsg.toLowerCase().includes('api key'));

          if (isApiKeyInvalid) {
            console.warn(
              `[EmailService] Resend API key is invalid or rejected (${errCode}: ${errMsg}). Automatically falling back to local capture mailbox for ${recipientEmail}.`
            );

            const emailRecord = this.recordCapturedEmail({
              recipientEmail,
              recipientName,
              pin: rawPin,
              token: rawToken,
              verificationLink,
              subject,
              transport: 'LOCAL_CAPTURE',
              providerStatus: 'CAPTURED_LOCAL_DEV',
            });

            return {
              success: true,
              transport: 'LOCAL_CAPTURE',
              providerStatus: 'CAPTURED_LOCAL_DEV',
              messageId: emailRecord.id,
              details:
                'Configured RESEND_API_KEY was invalid. Verification email has been captured in the local development mailbox so you can proceed.',
            };
          }

          console.error(`[EmailService] Resend API error: ${errCode} - ${errMsg}`);

          // Sanitize domain verification errors to provide clear guidance
          let friendlyError = errMsg;
          if (errMsg.toLowerCase().includes('domain') || errMsg.toLowerCase().includes('not verified')) {
            friendlyError = `Sender domain unverified in Resend. Please verify DNS records for ${fromAddress} in Resend dashboard, or use onboarding@resend.dev during testing.`;
          }

          // Record failure in captured emails for developer debugging
          this.recordCapturedEmail({
            recipientEmail,
            recipientName,
            pin: rawPin,
            token: rawToken,
            verificationLink,
            subject,
            transport: 'RESEND',
            providerStatus: 'PROVIDER_ERROR',
          });

          return {
            success: false,
            transport: 'RESEND',
            providerStatus: 'PROVIDER_ERROR',
            errorCode: errCode,
            error: friendlyError,
          };
        }

        const messageId = response.data?.id || `resend_${Date.now()}`;
        console.info(`[EmailService] Resend accepted message for delivery: id=${messageId}`);

        this.recordCapturedEmail({
          recipientEmail,
          recipientName,
          pin: rawPin,
          token: rawToken,
          verificationLink,
          subject,
          transport: 'RESEND',
          providerStatus: 'PROVIDER_ACCEPTED',
          providerMessageId: messageId,
        });

        return {
          success: true,
          transport: 'RESEND',
          providerStatus: 'PROVIDER_ACCEPTED',
          messageId,
        };
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : 'Unexpected Resend dispatch failure';
        if (errorMsg.toLowerCase().includes('api key')) {
          console.warn(
            `[EmailService] Resend API key exception (${errorMsg}). Falling back to local capture mailbox for ${recipientEmail}.`
          );
          const emailRecord = this.recordCapturedEmail({
            recipientEmail,
            recipientName,
            pin: rawPin,
            token: rawToken,
            verificationLink,
            subject,
            transport: 'LOCAL_CAPTURE',
            providerStatus: 'CAPTURED_LOCAL_DEV',
          });
          return {
            success: true,
            transport: 'LOCAL_CAPTURE',
            providerStatus: 'CAPTURED_LOCAL_DEV',
            messageId: emailRecord.id,
          };
        }
        console.error(`[EmailService] Resend exception: ${errorMsg}`);

        return {
          success: false,
          transport: 'RESEND',
          providerStatus: 'PROVIDER_ERROR',
          error: errorMsg,
        };
      }
    }

    // 2. LOCAL CAPTURE MODE (DEV & TEST)
    // When RESEND_API_KEY is missing or placeholder, capture email in local memory
    console.info(
      `[EmailService] RESEND_API_KEY not configured or using placeholder. Dispatching to local development mailbox for ${recipientEmail} [PIN: ${EmailDeliveryService.maskSecret(rawPin)}]`
    );

    const emailRecord = this.recordCapturedEmail({
      recipientEmail,
      recipientName,
      pin: rawPin,
      token: rawToken,
      verificationLink,
      subject,
      transport: 'LOCAL_CAPTURE',
      providerStatus: 'CAPTURED_LOCAL_DEV',
    });

    return {
      success: true,
      transport: 'LOCAL_CAPTURE',
      providerStatus: 'CAPTURED_LOCAL_DEV',
      messageId: emailRecord.id,
      details: 'Dispatched to local development mailbox. Configure RESEND_API_KEY and verified domain for live inbox delivery.',
    };
  }

  private recordCapturedEmail(entry: {
    recipientEmail: string;
    recipientName: string;
    pin: string;
    token: string;
    verificationLink: string;
    subject: string;
    transport: EmailTransportMode;
    providerStatus: string;
    providerMessageId?: string;
  }): CapturedEmail {
    const emailRecord: CapturedEmail = {
      id: entry.providerMessageId || `mail_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      recipientEmail: entry.recipientEmail,
      recipientName: entry.recipientName,
      pin: entry.pin,
      token: entry.token,
      verificationLink: entry.verificationLink,
      sentAt: Date.now(),
      subject: entry.subject,
      transport: entry.transport,
      providerStatus: entry.providerStatus,
      providerMessageId: entry.providerMessageId,
    };

    this.capturedEmails.unshift(emailRecord);
    if (this.capturedEmails.length > this.maxCapturedEmails) {
      this.capturedEmails.pop();
    }

    return emailRecord;
  }

  /**
   * Retrieves recent captured emails for in-app developer inspection and automated tests.
   */
  public getCapturedEmails(): CapturedEmail[] {
    return [...this.capturedEmails];
  }

  /**
   * Clears inbox (for tests).
   */
  public clearInbox(): void {
    this.capturedEmails = [];
  }
}

export const emailDeliveryService = EmailDeliveryService.getInstance();

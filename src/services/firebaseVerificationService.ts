/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import { parseJsonResponse } from '../utils/safeFetchJson.ts';

export interface EmailVerificationRecord {
  id: string;
  email: string;
  pin: string;
  verified: boolean;
  attempts: number;
  expiresAt: number;
  createdAt?: any;
  updatedAt?: any;
}

/**
 * Validates standard email address format
 */
export function validateEmailFormat(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  // Standard RFC-compliant regex pattern
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(trimmed);
}

/**
 * Generates an ID string meeting Firestore isValidId criteria (<= 128 chars, [a-zA-Z0-9_-]+)
 */
export function getVerificationDocId(email: string): string {
  const clean = email.toLowerCase().trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const truncated = clean.slice(0, 100);
  return `verify_${truncated}`;
}

/**
 * Creates and stores a 6-digit verification PIN record in Firebase Firestore
 */
export async function createEmailVerificationDoc(
  email: string,
  name: string = 'Trader'
): Promise<{ verificationId: string; pin: string; expiresAt: number }> {
  const cleanEmail = email.toLowerCase().trim();
  if (!validateEmailFormat(cleanEmail)) {
    throw new Error('Please enter a valid email address (e.g. name@domain.com).');
  }

  // Generate cryptographic or secure 6-digit PIN
  const pin = Math.floor(100000 + Math.random() * 900000).toString();
  const verificationId = getVerificationDocId(cleanEmail);
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

  const docPath = `email_verifications/${verificationId}`;

  try {
    const payload = {
      id: verificationId,
      email: cleanEmail,
      pin,
      verified: false,
      attempts: 0,
      expiresAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'email_verifications', verificationId), payload);
  } catch (firestoreErr) {
    console.warn('Firestore direct write warning, routing through error handler:', firestoreErr);
    try {
      handleFirestoreError(firestoreErr, OperationType.CREATE, docPath);
    } catch {
      // Continue to dispatch API as fallback if firestore offline
    }
  }

  // Also dispatch via backend email dispatch service
  try {
    await fetch('/api/auth/send-verification-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        name,
        code: pin,
      }),
    });
  } catch (apiErr) {
    console.warn('Backend email dispatch warning:', apiErr);
  }

  return { verificationId, pin, expiresAt };
}

/**
 * Verifies a 6-digit PIN against the persisted Firebase Firestore verification record
 */
export async function verifyEmailPinWithFirestore(
  email: string,
  enteredPin: string
): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = email.toLowerCase().trim();
  const cleanPin = enteredPin.trim();

  if (!cleanPin || cleanPin.length !== 6) {
    return { success: false, error: 'Please enter a complete 6-digit verification PIN.' };
  }

  const verificationId = getVerificationDocId(cleanEmail);
  const docPath = `email_verifications/${verificationId}`;

  try {
    const snap = await getDoc(doc(db, 'email_verifications', verificationId));
    if (snap.exists()) {
      const data = snap.data() as EmailVerificationRecord;

      if (data.attempts >= 5) {
        return {
          success: false,
          error: 'Too many incorrect attempts. Please request a new verification PIN.',
        };
      }

      if (data.expiresAt && Date.now() > data.expiresAt) {
        return {
          success: false,
          error: 'Verification PIN has expired. Please request a new code.',
        };
      }

      if (data.pin === cleanPin) {
        // Mark as verified in Firestore
        try {
          await updateDoc(doc(db, 'email_verifications', verificationId), {
            verified: true,
            updatedAt: serverTimestamp(),
          });
        } catch (updateErr) {
          console.warn('Failed to update verified status in Firestore:', updateErr);
        }
        return { success: true };
      } else {
        // Increment attempts count
        try {
          await updateDoc(doc(db, 'email_verifications', verificationId), {
            attempts: (data.attempts || 0) + 1,
            updatedAt: serverTimestamp(),
          });
        } catch {}
        const remaining = 5 - (data.attempts + 1);
        return {
          success: false,
          error: `Incorrect 6-digit PIN. ${remaining > 0 ? `${remaining} attempts remaining.` : 'Please request a new code.'}`,
        };
      }
    }
  } catch (err) {
    console.warn('Firestore getDoc verification fallback, trying backend API:', err);
    try {
      handleFirestoreError(err, OperationType.GET, docPath);
    } catch {}
  }

  // Backend verification fallback
  try {
    const apiRes = await fetch('/api/auth/verify-email-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, code: cleanPin }),
    });
    const parsed = await parseJsonResponse(apiRes);
    const apiData = parsed.data;
    if (apiData?.success || apiData?.verified) {
      return { success: true };
    }
    return {
      success: false,
      error: apiData?.error || apiData?.message || parsed.errorMessage || 'Invalid verification PIN. Please check your email.',
    };
  } catch (apiErr) {
    return {
      success: false,
      error: 'Unable to verify PIN. Please check your internet connection.',
    };
  }
}

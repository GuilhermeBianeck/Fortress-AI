// Privacy-preserving Cloudflare Turnstile server-side anti-bot verifier.
// Active only when TURNSTILE_SECRET_KEY is configured in server/.env.
// Protects registration, password-reset, and email-resend endpoints from spam bots
// without degrading local dev or automated test suites when unset.

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export interface TurnstileVerificationResult {
  ok: boolean;
  bypassed?: boolean;
  error?: string;
}

export function isTurnstileEnabled(): boolean {
  return Boolean((process.env.TURNSTILE_SECRET_KEY ?? '').trim());
}

export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp?: string,
): Promise<TurnstileVerificationResult> {
  const secret = (process.env.TURNSTILE_SECRET_KEY ?? '').trim();
  if (!secret) {
    return { ok: true, bypassed: true };
  }

  const trimmed = (token ?? '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Please complete the human verification check and try again.' };
  }

  try {
    const body = new URLSearchParams();
    body.set('secret', secret);
    body.set('response', trimmed);
    if (remoteIp && remoteIp !== 'unknown') {
      body.set('remoteip', remoteIp);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6_000);
    try {
      const resp = await fetch(TURNSTILE_VERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: controller.signal,
      });
      if (!resp.ok) {
        return { ok: false, error: 'Anti-bot verification service unavailable. Please retry.' };
      }
      const data = (await resp.json()) as { success?: boolean; 'error-codes'?: string[] };
      if (!data.success) {
        return { ok: false, error: 'Human verification failed or expired. Please try again.' };
      }
      return { ok: true };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false, error: 'Could not verify human check. Please try again.' };
  }
}

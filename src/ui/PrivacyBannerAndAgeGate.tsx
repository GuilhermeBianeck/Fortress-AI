import React, { useState } from 'react';
import { Calendar, Cookie, ShieldCheck, Sliders } from 'lucide-react';
import type { ConsentPreferences, PolicyType, PrivacyContext } from '@shared/platformTypes';

export interface RoyalCmpBannerProps {
  privacyContext: PrivacyContext;
  gpcDetected: boolean;
  isChildSafeMode: boolean;
  onAcceptAll: () => void;
  onRejectAll: () => void;
  onSaveCustom: (prefs: Partial<ConsentPreferences>) => void;
  onOpenLegal: (policy: PolicyType) => void;
}

export const RoyalCmpBanner: React.FC<RoyalCmpBannerProps> = ({
  privacyContext,
  gpcDetected,
  isChildSafeMode,
  onAcceptAll,
  onRejectAll,
  onSaveCustom,
  onOpenLegal,
}) => {
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [crashDiagnostics, setCrashDiagnostics] = useState(false);

  if (isChildSafeMode) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 p-2 sm:p-3"
      role="region"
      aria-label="Privacy and Cookie Consent"
      data-testid="cmp-consent-banner"
    >
      <div className="royal-navy-panel mx-auto flex max-w-4xl flex-col gap-2.5 px-4 py-3 text-xs sm:px-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Cookie className="h-4 w-4 shrink-0 text-[#ffd86e]" />
              <span className="font-royal text-xs font-black tracking-wide text-[#ffe8a1]">
                Your Privacy &amp; Cookie Choices
              </span>
              {gpcDetected && (
                <span
                  className="rounded-full border border-[#7be2b0] bg-[#0b5c3e] px-2 py-0.5 text-[10px] font-extrabold text-[#dffef0]"
                  data-testid="cmp-gpc-badge"
                >
                  GPC Signal Honored
                </span>
              )}
              <span className="rounded border border-[#d6ab52]/45 bg-[#091c34] px-1.5 py-0.5 text-[10px] font-bold text-[#c7ddf2]">
                {privacyContext.jurisdiction === 'EU_EEA_UK'
                  ? 'RGPD / GDPR'
                  : privacyContext.jurisdiction === 'US'
                    ? 'US Privacy / CCPA'
                    : 'Global Privacy'}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#d9e9f8]">
              We use strictly necessary storage for login, audio, and multiplayer sync. Optional
              product analytics remain <strong>OFF</strong> unless you accept. Read our{' '}
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="font-bold text-[#ffe28a] underline hover:text-white"
              >
                Privacy Policy
              </button>{' '}
              &amp;{' '}
              <button
                type="button"
                onClick={() => onOpenLegal('cookies')}
                className="font-bold text-[#ffe28a] underline hover:text-white"
              >
                Cookie Policy
              </button>
              .
            </p>
          </div>

          {/* Equal-prominence Accept All / Reject All / Customize buttons (GDPR & FTC compliant) */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRejectAll}
              data-testid="cmp-reject-btn"
              className="royal-btn-brass !min-h-[38px] !px-3 text-xs"
            >
              Reject All
            </button>
            <button
              type="button"
              onClick={() => setCustomizeOpen((o) => !o)}
              data-testid="cmp-customize-btn"
              className="royal-btn-brass !min-h-[38px] !px-3 text-xs"
            >
              <Sliders className="h-3.5 w-3.5" />
              Customize
            </button>
            <button
              type="button"
              onClick={onAcceptAll}
              disabled={gpcDetected}
              title={
                gpcDetected
                  ? 'Your browser Global Privacy Control (GPC) signal opts you out of tracking.'
                  : 'Allow optional gameplay analytics'
              }
              data-testid="cmp-accept-btn"
              className="royal-btn-emerald !min-h-[38px] !px-3 text-xs"
            >
              Accept All
            </button>
          </div>
        </div>

        {customizeOpen && (
          <div className="grid gap-2 border-t border-[#e2b55a]/35 pt-2.5 sm:grid-cols-3">
            <label className="flex items-start gap-2 rounded border border-[#e2b55a]/35 bg-[#091c34] p-2">
              <input type="checkbox" checked disabled className="mt-0.5 accent-[#f5c85c]" />
              <span>
                <strong className="block text-[#ffe8a1]">Strictly Necessary</strong>
                <span className="text-[10px] text-[#bfd7ec]">
                  Session auth, audio settings, and anti-cheat security (Always On).
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 rounded border border-[#e2b55a]/35 bg-[#091c34] p-2">
              <input
                type="checkbox"
                checked={!gpcDetected && analytics}
                disabled={gpcDetected}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="mt-0.5 accent-[#f5c85c]"
              />
              <span>
                <strong className="block text-[#ffe8a1]">Optional Analytics</strong>
                <span className="text-[10px] text-[#bfd7ec]">
                  {gpcDetected
                    ? 'Locked OFF because Global Privacy Control (GPC) is enabled.'
                    : 'Pseudonymous UX & balance telemetry (Zero PII, 13-month TTL).'}
                </span>
              </span>
            </label>
            <div className="flex flex-col justify-between gap-2 rounded border border-[#e2b55a]/35 bg-[#091c34] p-2">
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={crashDiagnostics}
                  onChange={(e) => setCrashDiagnostics(e.target.checked)}
                  className="mt-0.5 accent-[#f5c85c]"
                />
                <span>
                  <strong className="block text-[#ffe8a1]">Crash Diagnostics</strong>
                  <span className="text-[10px] text-[#bfd7ec]">Helps fix browser &amp; mobile bugs.</span>
                </span>
              </label>
              <button
                type="button"
                onClick={() =>
                  onSaveCustom({
                    analytics: gpcDetected ? false : analytics,
                    crashDiagnostics,
                    doNotSellOrShare: gpcDetected || !analytics,
                  })
                }
                data-testid="cmp-save-custom-btn"
                className="royal-btn-gold !min-h-[32px] w-full text-xs"
              >
                Save Preferences
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export interface NeutralAgeGateModalProps {
  onSubmit: (birthYear: number, birthMonth: number) => Promise<{ ok: boolean; error?: string }>;
  onClose?: () => void;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const NeutralAgeGateModal: React.FC<NeutralAgeGateModalProps> = ({ onSubmit, onClose }) => {
  const currentYear = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = currentYear; y >= 1920; y--) years.push(y);

  // Blank initial values for strictly neutral COPPA / GDPR Art. 8 age gate (zero nudging!)
  const [month, setMonth] = useState<string>('');
  const [year, setYear] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!month || !year) {
      setError('Please select both your birth month and year.');
      return;
    }
    setBusy(true);
    const res = await onSubmit(Number(year), Number(month));
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not verify age.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061326]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Age Verification"
      data-testid="age-gate-modal"
    >
      <div className="royal-plaque-shell max-w-md">
        <span className="royal-plaque-corner is-tl" aria-hidden="true" />
        <span className="royal-plaque-corner is-tr" aria-hidden="true" />
        <span className="royal-plaque-corner is-bl" aria-hidden="true" />
        <span className="royal-plaque-corner is-br" aria-hidden="true" />
        <form onSubmit={handleConfirm} className="royal-plaque-body w-full overflow-hidden">
        <div className="flex items-center gap-2.5 border-b-2 border-[#c6933d] bg-gradient-to-b from-[#173f68] to-[#0e2a4a] px-4 py-3 text-[#fff3cd]">
          <Calendar className="h-5 w-5 text-[#ffd977]" />
          <h2 className="font-royal text-base font-black text-[#ffe8a3]">
            Enter Your Birth Month &amp; Year
          </h2>
        </div>

        <div className="space-y-3.5 p-4 text-[#eaf2fc]">
          <p className="text-xs leading-relaxed text-[#bfd4ee]">
            To apply the right privacy protections for your region (COPPA &amp; GDPR), please select
            your birth month and year. Your birth date is evaluated immediately and is never stored
            or shared.
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-xs font-bold text-[#ffe594]">
              <span>Birth Month</span>
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                data-testid="age-gate-month"
                className="royal-input w-full px-2.5 py-2 text-xs font-bold"
              >
                <option value="">Select month...</option>
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs font-bold text-[#ffe594]">
              <span>Birth Year</span>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                data-testid="age-gate-year"
                className="royal-input w-full px-2.5 py-2 text-xs font-bold"
              >
                <option value="">Select year...</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <div className="rounded-lg border border-[#ff7366] bg-[#4b1214] px-3 py-2 text-xs font-bold text-[#ffe1de]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="royal-btn-parchment !min-h-[38px] text-xs font-extrabold"
              >
                Later
              </button>
            ) : (
              <span className="flex items-center gap-1 text-[11px] font-bold text-[#5cf2a4]">
                <ShieldCheck className="h-3.5 w-3.5" /> Data Minimized
              </span>
            )}
            <button
              type="submit"
              disabled={busy}
              data-testid="age-gate-submit"
              className="royal-btn-emerald !min-h-[40px] px-5 text-xs"
            >
              {busy ? 'Verifying...' : 'Continue'}
            </button>
          </div>
        </div>
        </form>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { FileText, Scale, ShieldCheck, X } from 'lucide-react';
import type { PolicyType } from '@shared/platformTypes';
import { LEGAL_DOCUMENTS } from '../platform/legalDocuments';

export interface LegalCenterModalProps {
  initialPolicy?: PolicyType;
  onClose: () => void;
  onOpenPrivacySettings?: () => void;
}

const POLICY_TABS: PolicyType[] = [
  'terms',
  'privacy',
  'cookies',
  'refunds',
  'fairPlay',
  'accessibility',
];

export const LegalCenterModal: React.FC<LegalCenterModalProps> = ({
  initialPolicy = 'privacy',
  onClose,
  onOpenPrivacySettings,
}) => {
  const [activeTab, setActiveTab] = useState<PolicyType>(initialPolicy);
  const doc = LEGAL_DOCUMENTS[activeTab];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061326]/75 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Legal Policies and Trust Center"
      data-testid="legal-center-modal"
    >
      <div className="royal-plaque-shell max-w-3xl">
        <span className="royal-plaque-corner is-tl" aria-hidden="true" />
        <span className="royal-plaque-corner is-tr" aria-hidden="true" />
        <span className="royal-plaque-corner is-bl" aria-hidden="true" />
        <span className="royal-plaque-corner is-br" aria-hidden="true" />
        <div className="royal-plaque-body flex max-h-[88dvh] w-full flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#c6933d] bg-gradient-to-b from-[#173f68] to-[#0e2a4a] px-4 py-3 text-[#fff3cd]">
          <div className="flex items-center gap-2.5">
            <Scale className="h-5 w-5 text-[#ffd977]" />
            <div>
              <h2 className="font-royal text-base font-black tracking-wide text-[#ffe8a3] sm:text-lg">
                Royal Trust &amp; Legal Center
              </h2>
              <p className="text-[11px] font-semibold text-[#cde2f5]">
                EU/EEA/UK RGPD (GDPR) &amp; United States Compliance Policies
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Legal Center"
            data-testid="legal-close-btn"
            className="royal-btn-brass !min-h-[38px] !min-w-[38px] !p-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Policy Tab Bar */}
        <div
          className="royal-subbar flex flex-wrap gap-1.5 px-4 py-2.5"
          role="tablist"
        >
          {POLICY_TABS.map((key) => {
            const item = LEGAL_DOCUMENTS[key];
            const selected = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(key)}
                data-testid={`legal-tab-${key}`}
                className={
                  selected
                    ? 'royal-btn-sapphire !min-h-[34px] px-3 text-xs'
                    : 'royal-btn-parchment !min-h-[34px] px-3 text-xs font-extrabold'
                }
              >
                {item.shortTitle}
              </button>
            );
          })}
        </div>

        {/* Scrollable Document Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[#e7f0fb]">
          <div className="royal-parchment-inset p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-royal text-base font-black text-[#ffe694]">
                <FileText className="h-4 w-4 text-[#ffd262]" />
                {doc.title}
              </h3>
              <span className="rounded border border-[#e3b046]/70 bg-[#13294d] px-2 py-0.5 font-mono text-[11px] font-bold text-[#ffe696]">
                Version {doc.version}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-semibold leading-relaxed text-[#c6dcf2]">
              {doc.summary}
            </p>
          </div>

          {doc.sections.map((sec) => (
            <section key={sec.heading} className="space-y-1.5">
              <h4 className="font-royal text-sm font-black text-[#ffe592]">{sec.heading}</h4>
              {sec.body.map((para, idx) => (
                <p key={idx} className="text-xs leading-relaxed text-[#d7e6f7] sm:text-[13px]">
                  {para}
                </p>
              ))}
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e4b144]/45 bg-[#09162e] px-4 py-3">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#bfd4ee]">
            <ShieldCheck className="h-4 w-4 text-[#5cf2a4]" />
            Privacy Contact: privacy@fortressbattle.com
          </span>
          <div className="flex items-center gap-2">
            {onOpenPrivacySettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPrivacySettings();
                }}
                className="royal-btn-sapphire !min-h-[38px] text-xs"
              >
                Your Privacy Choices
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="royal-btn-gold !min-h-[38px] text-xs"
            >
              Close
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};

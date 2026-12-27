'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2,
  Camera, FileText, Loader2, Shield, Upload, X,
} from 'lucide-react';
import { Button, buttonVariants, Input } from '@/components/ui';
import { WizardStepper } from '@/components/WizardStepper';
import { useTranslation } from '@/lib/i18n';
import { uploadError } from '@/lib/i18n/server-message';

export default function OnboardingPage() {
  const router = useRouter();
  const t = useTranslation();

  // Built inside the component so labels follow the active locale.
  // Step 5 ("Done") is the success screen, not a stepper stop — the stepper
  // shows the four steps the provider actually fills in.
  const STEPS = [
    { key: 'identity',    label: t.onboarding.stepIdentity },
    { key: 'business',    label: t.onboarding.stepBusiness },
    { key: 'credentials', label: t.onboarding.stepCredentials },
    { key: 'selfie',      label: t.onboarding.stepSelfie },
  ];

  const BUSINESS_TYPES = [
    { id: 'sole_trader', label: t.onboarding.btSoleTrader, desc: t.onboarding.btSoleTraderDesc },
    { id: 'company',     label: t.onboarding.btCompany, desc: t.onboarding.btCompanyDesc },
    { id: 'freelancer',  label: t.onboarding.btFreelancer, desc: t.onboarding.btFreelancerDesc },
  ];

  const DOC_TYPES = [
    { id: 'id_card',     label: t.onboarding.docIdCard,      required: true },
    { id: 'passport',    label: t.onboarding.docPassport,    required: false },
    { id: 'certificate', label: t.onboarding.docCertificate, required: false },
    { id: 'insurance',   label: t.onboarding.docInsurance,   required: false },
  ];

  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [identity, setIdentity] = useState({ fullName: '', phone: '', idNumber: '' });
  const [businessType, setBusinessType] = useState('sole_trader');
  const [companyName, setCompanyName] = useState('');
  const [vatNumber, setVatNumber] = useState('');
  // A document entry exists while its upload runs and stays only once the
  // server stored it; the thumbnail is the stored URL, never a local preview.
  const [docs, setDocs] = useState<Record<string, { name: string; isImage: boolean; uploaded: boolean; url: string }>>({});
  const [docErrors, setDocErrors] = useState<Record<string, string>>({});
  const [selfie, setSelfie] = useState<{ file: File; preview: string } | null>(null);
  const selfieRef = useRef<HTMLInputElement>(null);

  const handleDocSelect = async (docType: string, file: File) => {
    setDocErrors(prev => { const n = { ...prev }; delete n[docType]; return n; });
    setDocs(prev => ({ ...prev, [docType]: { name: file.name, isImage: file.type.startsWith('image/'), uploaded: false, url: '' } }));
    const fail = (msg: string) => {
      // No entry, no URL on failure (503 STORAGE_NOT_CONFIGURED, 502
      // UPLOAD_FAILED, 413, 415, network) — the reason shows under the slot.
      setDocs(prev => { const n = { ...prev }; delete n[docType]; return n; });
      setDocErrors(prev => ({ ...prev, [docType]: msg }));
    };
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({} as any));
      if (res.ok && typeof data?.url === 'string' && /^https?:\/\//.test(data.url)) {
        setDocs(prev => (prev[docType] ? { ...prev, [docType]: { ...prev[docType], uploaded: true, url: data.url } } : prev));
      } else {
        fail(uploadError(t, res.status, data));
      }
    } catch {
      fail(t.common.networkError);
    }
  };

  const handleSelfieSelect = (file: File) => {
    setSelfie({ file, preview: URL.createObjectURL(file) });
  };

  const [finishError, setFinishError] = useState<string | null>(null);

  const handleFinish = async () => {
    setSaving(true);
    setFinishError(null);
    try {
      // Upload selfie first
      let selfieUrl = '';
      if (selfie) {
        const fd = new FormData();
        fd.append('file', selfie.file);
        const res = await fetch('/api/uploads', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({} as any));
        if (!res.ok || typeof data?.url !== 'string' || !/^https?:\/\//.test(data.url)) {
          // Don't submit without the selfie the pro took, and don't keep
          // showing it as if it were saved: say why and let them retake it.
          setSelfie(null);
          setFinishError(uploadError(t, res.status, data));
          return;
        }
        selfieUrl = data.url;
      }

      // Build document list for verification records
      const docTypeMap: Record<string, string> = {
        id_card: 'ID', passport: 'ID', certificate: 'CERTIFICATE', insurance: 'INSURANCE',
      };
      const documents = Object.entries(docs)
        .filter(([, d]) => d.uploaded && d.url)
        .map(([key, d]) => ({ docType: docTypeMap[key] || 'ID', docUrl: d.url }));

      if (selfieUrl) {
        documents.push({ docType: 'SELFIE', docUrl: selfieUrl });
      }

      // Nothing actually finished uploading → don't fake a success screen.
      if (documents.length === 0) {
        setFinishError(t.onboarding.errNoDocs);
        return;
      }

      // Submit verification documents to DB — only advance on success.
      const res = await fetch('/api/provider/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documents,
          identity: { fullName: identity.fullName, phone: identity.phone, companyName, vatNumber },
          businessType,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({} as any));
        setFinishError(d.error ?? t.onboarding.errSubmitFailed);
        return;
      }
      setStep(5);
    } catch {
      setFinishError(t.common.networkError);
    } finally {
      setSaving(false);
    }
  };

  const canProceed = () => {
    if (step === 1) return identity.fullName.trim().length > 2 && identity.phone.trim().length > 6;
    if (step === 2) return !!businessType;
    // Require the ID document to have finished uploading, not just be selected.
    if (step === 3) return !!docs['id_card']?.uploaded && !!docs['id_card']?.url;
    if (step === 4) return !!selfie;
    return true;
  };

  return (
    <div className="min-h-screen bg-canvas">
      {/* Header */}
      <header className="bg-card border-b border-border-dim sticky top-0 z-40">
        <div className="max-w-2xl mx-auto px-4 h-16 flex items-center gap-4">
          {step > 1 && step < 5 ? (
            <button
              onClick={() => setStep(s => s - 1)}
              className="p-2 hover:bg-surface-alt rounded-full transition-colors shrink-0"
              aria-label={t.common.back}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <Link
              href="/provider/dashboard"
              className="p-2 hover:bg-surface-alt rounded-full transition-colors shrink-0"
              aria-label={t.common.back}
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
          )}
          {/* Same stepper as the request wizard — connectors follow STEPS.length */}
          <WizardStepper steps={STEPS} current={step} />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8 pb-32">
        {/* Step 1: Identity */}
        {step === 1 && (
          <div>
            <h1 className="text-2xl font-bold tracking-tight mb-1">{t.onboarding.identityTitle}</h1>
            <p className="text-ink-dim text-sm mb-8">{t.onboarding.identitySubtitle}</p>
            <div className="space-y-5">
              <div>
                <label className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-2 block">{t.onboarding.fullLegalName}</label>
                <Input
                  type="text"
                  value={identity.fullName}
                  onChange={e => setIdentity(p => ({ ...p, fullName: e.target.value }))}
                  placeholder="Jonas Jonaitis"
                  aria-label={t.onboarding.fullLegalName}
                  className="py-4 text-base"
                />
              </div>
              <div>
                <label className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-2 block">{t.onboarding.phoneNumber}</label>
                <Input
                  type="tel"
                  value={identity.phone}
                  onChange={e => setIdentity(p => ({ ...p, phone: e.target.value }))}
                  placeholder="+370 6X XXX XXX"
                  aria-label={t.onboarding.phoneNumber}
                  className="py-4 text-base"
                />
              </div>
              <div>
                <label className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-2 block">{t.onboarding.nationalIdLabel} <span className="normal-case font-normal">{t.onboarding.optionalEncrypted}</span></label>
                <Input
                  type="text"
                  value={identity.idNumber}
                  onChange={e => setIdentity(p => ({ ...p, idNumber: e.target.value }))}
                  placeholder={t.onboarding.idPlaceholder}
                  aria-label={t.onboarding.nationalIdLabel}
                  className="py-4 text-base"
                />
              </div>
              <div className="p-4 bg-info-surface border border-info-edge rounded-card text-xs text-info leading-relaxed">
                <strong>{t.onboarding.privacyBold}</strong> {t.onboarding.privacyNote}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Business type */}
        {step === 2 && (
          <div>
            <h1 className="text-2xl font-bold tracking-tight mb-1">{t.onboarding.businessTitle}</h1>
            <p className="text-ink-dim text-sm mb-8">{t.onboarding.businessSubtitle}</p>
            <div className="space-y-3 mb-6">
              {BUSINESS_TYPES.map(bt => {
                const selected = businessType === bt.id;
                return (
                  <button
                    key={bt.id}
                    onClick={() => setBusinessType(bt.id)}
                    className={`relative w-full text-left p-5 rounded-card border-2 transition-all ${
                      selected
                        ? 'bg-brand text-white border-brand shadow-elevated'
                        : 'bg-card border-border text-ink-sub hover:border-border-dim'
                    }`}
                  >
                    {selected && <Check className="absolute top-4 right-4 w-4 h-4 text-white" strokeWidth={3} />}
                    <p className="font-bold mb-0.5 pr-6">{bt.label}</p>
                    <p className={`text-xs ${selected ? 'text-white/70' : 'text-ink-dim'}`}>{bt.desc}</p>
                  </button>
                );
              })}
            </div>

            {businessType === 'company' && (
              <div className="space-y-4">
                <div>
                  <label className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-2 block">{t.onboarding.companyName}</label>
                  <Input
                    type="text"
                    value={companyName}
                    onChange={e => setCompanyName(e.target.value)}
                    placeholder={t.onboarding.companyPlaceholder}
                    aria-label={t.onboarding.companyName}
                    className="py-4 text-base"
                  />
                </div>
                <div>
                  <label className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-2 block">{t.onboarding.vatNumber} <span className="normal-case font-normal">{t.wizard.optional}</span></label>
                  <Input
                    type="text"
                    value={vatNumber}
                    onChange={e => setVatNumber(e.target.value)}
                    placeholder="LT000000000"
                    aria-label={t.onboarding.vatNumber}
                    className="py-4 text-base"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 3: Documents */}
        {step === 3 && (
          <div>
            <h1 className="text-2xl font-bold tracking-tight mb-1">{t.onboarding.docsTitle}</h1>
            <p className="text-ink-dim text-sm mb-8">{t.onboarding.docsSubtitle}</p>
            <div className="space-y-4">
              {DOC_TYPES.map(doc => {
                const uploaded = docs[doc.id];
                return (
                  <div key={doc.id} className={`p-4 rounded-card border transition-all ${
                    uploaded?.uploaded ? 'border-trust-edge bg-trust-surface' : 'border-border bg-card'
                  }`}>
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <p className="font-bold text-sm text-ink">
                          {doc.label}
                          {doc.required && <span className="ml-1 text-danger">*</span>}
                        </p>
                        {!doc.required && <p className="text-xs text-ink-dim">{t.onboarding.optionalTrust}</p>}
                      </div>
                      {uploaded?.uploaded && <CheckCircle2 className="w-5 h-5 text-trust shrink-0" />}
                    </div>

                    {uploaded ? (
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-12 rounded-input overflow-hidden border border-border shrink-0 bg-surface-alt flex items-center justify-center">
                          {!uploaded.uploaded
                            ? <Loader2 className="w-4 h-4 animate-spin text-ink-dim" />
                            : uploaded.isImage
                              ? <img src={uploaded.url} alt={doc.label} className="w-full h-full object-cover" />
                              : <FileText className="w-4 h-4 text-ink-dim" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-ink-sub truncate">{uploaded.name}</p>
                          <p className="text-3xs text-ink-dim">{uploaded.uploaded ? t.onboarding.uploadedCheck : t.onboarding.uploading}</p>
                        </div>
                        <button
                          onClick={() => setDocs(prev => { const n = { ...prev }; delete n[doc.id]; return n; })}
                          aria-label={t.common.delete}
                          className="text-ink-dim hover:text-danger transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <input
                          ref={el => { fileRefs.current[doc.id] = el; }}
                          type="file"
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={e => { const f = e.target.files?.[0]; if (f) handleDocSelect(doc.id, f); }}
                        />
                        <button
                          onClick={() => fileRefs.current[doc.id]?.click()}
                          className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-border rounded-input text-sm font-bold text-ink-dim hover:border-brand hover:text-ink transition-colors"
                        >
                          <Upload className="w-4 h-4" /> {t.onboarding.uploadFile}
                        </button>
                        {docErrors[doc.id] && (
                          <p role="alert" className="text-xs text-danger mt-2">{docErrors[doc.id]}</p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 4: Selfie */}
        {step === 4 && (
          <div>
            <h1 className="text-2xl font-bold tracking-tight mb-1">{t.onboarding.selfieTitle}</h1>
            <p className="text-ink-dim text-sm mb-8">{t.onboarding.selfieSubtitle}</p>
            <input
              ref={selfieRef}
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleSelfieSelect(f); }}
            />
            {selfie ? (
              <div className="space-y-4">
                <div className="relative w-full aspect-[4/3] rounded-panel overflow-hidden border border-border">
                  <img src={selfie.preview} alt="Selfie" className="w-full h-full object-cover" />
                  <button
                    onClick={() => setSelfie(null)}
                    aria-label={t.common.delete}
                    className="absolute top-3 right-3 w-8 h-8 bg-ink/60 hover:bg-ink rounded-full flex items-center justify-center transition-colors"
                  >
                    <X className="w-4 h-4 text-white" />
                  </button>
                </div>
                <div className="p-4 bg-trust-surface border border-trust-edge rounded-card flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-trust shrink-0" />
                  <div>
                    <p className="font-bold text-sm text-trust">{t.onboarding.lookingGood}</p>
                    <p className="text-xs text-ink-sub">{t.onboarding.reviewIn24h}</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <button
                  onClick={() => selfieRef.current?.click()}
                  className="w-full aspect-[4/3] flex flex-col items-center justify-center border-2 border-dashed border-border rounded-panel hover:border-brand transition-colors gap-4 text-ink-dim hover:text-ink"
                >
                  <div className="w-16 h-16 bg-surface-alt rounded-full flex items-center justify-center">
                    <Camera className="w-8 h-8" />
                  </div>
                  <p className="font-bold">{t.onboarding.takeSelfie}</p>
                  <p className="text-xs text-ink-dim">{t.onboarding.orTapUpload}</p>
                </button>
                <div className="p-4 bg-surface-alt border border-border-dim rounded-card text-xs text-ink-dim space-y-1">
                  <p className="font-bold text-ink-sub">{t.onboarding.tipsTitle}</p>
                  <p>• {t.onboarding.tip1}</p>
                  <p>• {t.onboarding.tip2}</p>
                  <p>• {t.onboarding.tip3}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 5: Done */}
        {step === 5 && (
          <div className="text-center py-12">
            <div className="w-20 h-20 bg-trust-surface rounded-full flex items-center justify-center mx-auto mb-6">
              <Shield className="w-10 h-10 text-trust" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mb-3">{t.onboarding.doneTitle}</h1>
            <p className="text-ink-dim mb-8 max-w-sm mx-auto leading-relaxed">
              {t.onboarding.doneDescPrefix} <strong>{t.onboarding.done24h}</strong>{t.onboarding.doneDescSuffix}
            </p>
            <div className="bg-card rounded-panel border border-border-dim p-6 text-left max-w-sm mx-auto mb-8 shadow-card space-y-3">
              {[
                { label: t.onboarding.identityTitle, done: true },
                { label: t.onboarding.businessTitle, done: true },
                { label: t.onboarding.reviewDocsUploaded, done: Object.keys(docs).length > 0 },
                { label: t.onboarding.selfieTitle, done: !!selfie },
              ].map(item => (
                <div key={item.label} className="flex items-center gap-3">
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${item.done ? 'bg-trust' : 'bg-border'}`}>
                    {item.done && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                  </div>
                  <span className={`text-sm font-medium ${item.done ? 'text-ink' : 'text-ink-dim'}`}>{item.label}</span>
                </div>
              ))}
            </div>
            <Link href="/provider/dashboard" className={buttonVariants({ variant: 'primary', size: 'xl' })}>
              {t.onboarding.goToDashboard} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </main>

      {/* Bottom bar */}
      {step < 5 && (
        <div className="fixed bottom-0 left-0 right-0 bg-card border-t border-border-dim p-4">
          <div className="max-w-2xl mx-auto">
            {finishError && step === 4 && (
              <div className="px-4 py-3 mb-3 bg-caution-surface border border-caution-edge rounded-card text-sm font-medium text-caution leading-relaxed">
                {finishError}
              </div>
            )}
            {step < 4 ? (
              <Button
                onClick={() => setStep(s => s + 1)}
                disabled={!canProceed()}
                size="xl"
                className="w-full"
              >
                {t.wizard.continueBtn} <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                onClick={handleFinish}
                disabled={!canProceed()}
                loading={saving}
                size="xl"
                className="w-full"
              >
                {!saving && <Shield className="w-4 h-4" />} {t.onboarding.submitForReview}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useRef } from 'react';
import { FileText, ImagePlus, Loader2, X } from 'lucide-react';
import { useToast } from '@/components/ui';
import { useTranslation } from '@/lib/i18n';
import { fill } from '@/lib/i18n/format';
import { isStorageUnavailable, uploadError } from '@/lib/i18n/server-message';
import { cn } from '@/lib/utils';

/* ─── UploadList ────────────────────────────────────────────────────────────
 * Evidence / proof-of-work picker that uploads every file to POST /api/uploads
 * immediately and keeps only the server URL. No blob: previews: a thumbnail
 * appears only once the server has stored the file, so nothing on screen
 * implies an upload that did not happen. Callers send `uploadedUrls(items)`.
 * A failed upload (503 STORAGE_NOT_CONFIGURED, 502 UPLOAD_FAILED, 413, 415,
 * network) removes its tile and never keeps a URL; the toast says why, in the
 * user's language. When storage is off, a multi-file pick shows one message
 * instead of one per file.
 * ────────────────────────────────────────────────────────────────────────── */

export type UploadItem = {
  uid: string;
  name: string;
  isImage: boolean;
  status: 'uploading' | 'done';
  url?: string;
};

export const uploadedUrls = (items: UploadItem[]): string[] =>
  items.filter(i => i.status === 'done' && i.url).map(i => i.url as string);

export const isUploading = (items: UploadItem[]): boolean =>
  items.some(i => i.status === 'uploading');

export interface UploadListProps {
  items: UploadItem[];
  setItems: React.Dispatch<React.SetStateAction<UploadItem[]>>;
  max?: number;
  accept?: string;
  disabled?: boolean;
  /** Hide the "up to N files" hint (e.g. when the caller words it). */
  hideHint?: boolean;
  className?: string;
}

let uidSeq = 0;

export function UploadList({
  items, setItems, max = 10, accept = 'image/*,.pdf', disabled, hideHint, className,
}: UploadListProps) {
  const t = useTranslation();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const full = items.length >= max;

  const onSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, Math.max(0, max - items.length));
    if (fileRef.current) fileRef.current.value = '';
    let storageOff = false;
    await Promise.all(files.map(async file => {
      const uid = `u${++uidSeq}`;
      setItems(prev => [...prev, { uid, name: file.name, isImage: file.type.startsWith('image/'), status: 'uploading' }]);
      const drop = () => setItems(prev => prev.filter(x => x.uid !== uid));
      let res: Response;
      let data: any;
      try {
        const fd = new FormData();
        fd.append('file', file);
        res = await fetch('/api/uploads', { method: 'POST', body: fd });
        data = await res.json().catch(() => ({} as any));
      } catch {
        drop();
        toast.error(fill(t.lifecycle.uploadFailed, { name: file.name }));
        return;
      }
      if (res.ok && typeof data?.url === 'string' && /^https?:\/\//.test(data.url)) {
        setItems(prev => prev.map(x => (x.uid === uid ? { ...x, status: 'done', url: data.url } : x)));
        return;
      }
      drop();
      if (isStorageUnavailable(res.status, data)) {
        if (storageOff) return;
        storageOff = true;
        toast.error(uploadError(t, res.status, data));
        return;
      }
      toast.error(fill(t.serverMessages.context.uploadFileFailed, { name: file.name, reason: uploadError(t, res.status, data) }));
    }));
  };

  return (
    <div className={className}>
      <input ref={fileRef} type="file" accept={accept} multiple className="hidden" onChange={onSelect} />
      <div className="flex flex-wrap gap-2 sm:gap-3">
        {items.map(item => (
          <div key={item.uid} className="relative">
            {item.isImage ? (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-input overflow-hidden border border-border bg-surface-alt flex items-center justify-center">
                {item.status === 'done' && item.url
                  ? <img src={item.url} alt={item.name} className="w-full h-full object-cover" />
                  : <Loader2 className="w-4 h-4 animate-spin text-ink-dim" />}
              </div>
            ) : (
              <div className="h-16 sm:h-20 flex items-center gap-2 px-3 bg-surface-alt rounded-input border border-border">
                {item.status === 'uploading'
                  ? <Loader2 className="w-4 h-4 text-ink-dim shrink-0 animate-spin" />
                  : <FileText className="w-4 h-4 text-ink-dim shrink-0" />}
                <span className="text-xs font-medium text-ink-sub max-w-24 truncate">{item.name}</span>
              </div>
            )}
            {item.status === 'done' && !disabled && (
              <button
                type="button"
                aria-label={`${t.lifecycle.evidenceRemove}: ${item.name}`}
                onClick={() => setItems(prev => prev.filter(x => x.uid !== item.uid))}
                className="absolute top-1 right-1 w-5 h-5 bg-ink/60 rounded-full flex items-center justify-center hover:bg-ink transition-colors"
              >
                <X className="w-3 h-3 text-white" />
              </button>
            )}
          </div>
        ))}
        {!full && !disabled && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={cn(
              'w-16 h-16 sm:w-20 sm:h-20 rounded-input border border-dashed border-border',
              'flex flex-col items-center justify-center gap-1 text-ink-dim',
              'hover:border-brand hover:text-brand transition-colors',
            )}
          >
            <ImagePlus className="w-4 h-4" />
            <span className="text-3xs font-bold text-center leading-tight px-1">{t.lifecycle.evidenceAdd}</span>
          </button>
        )}
      </div>
      {!hideHint && <p className="text-xs text-ink-dim mt-2 leading-relaxed">{t.lifecycle.evidenceHint}</p>}
    </div>
  );
}

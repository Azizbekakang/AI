import React, { useEffect, useState } from 'react';
import { Crown, Download, ExternalLink, FileText, Loader2, X } from 'lucide-react';
import { apiFetchBlob } from '../../api/client';
import { Button } from './Primitives';

export async function downloadPdfFromApi(
  pdfPath: string,
  fallbackFilename?: string,
  onError?: (msg: string) => void
): Promise<boolean> {
  try {
    const sep = pdfPath.includes('?') ? '&' : '?';
    const { blob, filename } = await apiFetchBlob(`${pdfPath}${sep}download=1`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackFilename || filename || 'educore.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch (err) {
    onError?.(err instanceof Error ? err.message : 'PDF yuklab olinmadi.');
    return false;
  }
}

export function PdfViewerModal({
  open,
  title,
  pdfPath,
  allowDownload = true,
  isPreviewLocked = false,
  previewPages = 10,
  totalPages,
  onUpgrade,
  onClose,
  onToast,
}: {
  open: boolean;
  title: string;
  pdfPath: string | null;
  allowDownload?: boolean;
  isPreviewLocked?: boolean;
  previewPages?: number;
  totalPages?: number;
  onUpgrade?: () => void;
  onClose: () => void;
  onToast?: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [filename, setFilename] = useState<string>('educore.pdf');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !pdfPath) {
      setBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);

    apiFetchBlob(pdfPath)
      .then(({ blob, filename: serverName }) => {
        if (cancelled) return;
        const pdfBlob = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        createdUrl = URL.createObjectURL(pdfBlob);
        setFilename(serverName || 'educore.pdf');
        setBlobUrl(createdUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'PDF ochilmadi.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, pdfPath]);

  if (!open) return null;

  function handleDownload() {
    if (!blobUrl) return;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onToast?.('Haqiqiy PDF fayl yuklab olindi', 'success');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-6">
      <div className="w-full max-w-5xl h-[88vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">{title}</h3>
              <p className="text-[11px] text-slate-500 font-mono truncate">{filename}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {blobUrl && (
              <a
                href={blobUrl}
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Yangi oynada
              </a>
            )}
            {blobUrl && allowDownload && !isPreviewLocked && (
              <Button size="sm" onClick={handleDownload}>
                <Download className="h-3.5 w-3.5" />
                PDF yuklash
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF viewer"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {isPreviewLocked && (
          <div className="px-4 sm:px-5 py-2.5 border-b border-amber-800/60 bg-amber-950/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs text-amber-200">
              <Crown className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                Bepul tarifda faqat dastlabki <strong>{previewPages}</strong> bet ko‘rsatilmoqda
                {totalPages ? ` (jami ${totalPages} bet)` : ''}. To‘liq kitob va yuklab olish Premium tarifda.
              </span>
            </div>
            {onUpgrade && (
              <Button size="sm" onClick={onUpgrade}>
                <Crown className="h-3.5 w-3.5" />
                Premium tarifga o‘tish
              </Button>
            )}
          </div>
        )}

        <div className="flex-1 bg-slate-950 relative">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
              <p className="text-sm">Haqiqiy PDF hujjat tayyorlanmoqda...</p>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>
              <Button size="sm" variant="outline" onClick={onClose}>Yopish</Button>
            </div>
          ) : blobUrl ? (
            <iframe
              src={blobUrl}
              title={title}
              className="w-full h-full border-0"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

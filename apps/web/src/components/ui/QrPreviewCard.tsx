import { Check, Copy, Download, ExternalLink, Printer, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from './Button';

function slugFileName(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'queueflow-qr'
  );
}

export function QrPreviewCard({
  title,
  subtitle,
  path,
  size = 128,
}: {
  title: string;
  subtitle?: string;
  path: string;
  size?: number;
}) {
  const [copied, setCopied] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  function handleDownloadPng() {
    const svg = svgContainerRef.current?.querySelector('svg');
    if (!svg) return;
    try {
      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(svg);
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const exportSize = 512;
        const padding = 36;
        const canvas = document.createElement('canvas');
        canvas.width = exportSize;
        canvas.height = exportSize;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, exportSize, exportSize);
          ctx.drawImage(img, padding, padding, exportSize - padding * 2, exportSize - padding * 2);
          const pngUrl = canvas.toDataURL('image/png');
          const link = document.createElement('a');
          link.href = pngUrl;
          link.download = `${slugFileName(title)}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
        URL.revokeObjectURL(url);
      };
      img.src = url;
    } catch {
      // Ignore SVG serialization failures
    }
  }

  return (
    <>
      <div className="flex min-w-0 flex-col items-center gap-3 overflow-hidden rounded-xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-4 text-center sm:flex-row sm:items-center sm:text-left">
        <div
          ref={svgContainerRef}
          className="shrink-0 rounded-lg border border-slate-200 bg-white p-2"
        >
          <QRCodeSVG value={fullUrl} size={size} level="M" includeMargin={false} />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-sm font-semibold text-[var(--qf-text)]">{title}</p>
            {subtitle && <p className="mt-0.5 text-xs text-[var(--qf-text-muted)]">{subtitle}</p>}
          </div>
          <p className="truncate rounded-md bg-[var(--qf-surface-subtle)] px-2.5 py-1 font-mono text-xs text-[var(--qf-text-muted)]">
            {fullUrl}
          </p>
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? 'Copied link' : 'Copy link'}</span>
            </Button>
            <Button variant="outline" size="sm" onClick={handleDownloadPng}>
              <Download className="h-3.5 w-3.5" />
              <span>PNG</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPosterOpen(true)}>
              <Printer className="h-3.5 w-3.5" />
              <span>Print poster</span>
            </Button>
            <Link
              to={path}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--qf-border)] px-3 text-xs font-medium text-[var(--qf-text)] transition-colors hover:bg-[var(--qf-surface-subtle)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open</span>
            </Link>
          </div>
        </div>
      </div>

      {posterOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Printable QR poster for ${title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171B18]/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--qf-border)] bg-[var(--qf-surface)] p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[var(--qf-text)]">Printable QR poster</p>
              <Button variant="ghost" size="sm" onClick={() => setPosterOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="qf-print-poster rounded-xl border border-[#DCDDD4] bg-[#FFFEFA] p-6 text-center text-[#202522]">
              <div className="mx-auto max-w-sm space-y-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#184A3B]">
                  QueueFlow Check-In
                </p>
                <h2 className="text-xl font-bold text-[#202522]">{title}</h2>
                {subtitle && <p className="text-sm text-[#575F59]">{subtitle}</p>}
                <div className="mx-auto inline-flex rounded-2xl border-2 border-[#DCDDD4] bg-[#FFFEFA] p-4">
                  <QRCodeSVG
                    value={fullUrl}
                    size={220}
                    level="M"
                    fgColor="#202522"
                    bgColor="#FFFEFA"
                    includeMargin={false}
                  />
                </div>
                <p className="text-xs text-[#575F59]">
                  Point your phone camera at the code above to join or track your turn online.
                </p>
                <p className="break-all rounded-md bg-[#F5F3ED] px-3 py-1.5 font-mono text-[11px] text-[#202522]">
                  {fullUrl}
                </p>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setPosterOpen(false)}>
                Close
              </Button>
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                <span>Print poster</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

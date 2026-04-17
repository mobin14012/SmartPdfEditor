export default function PreviewModal({ isOpen, previewUrl, fileName, pageCount, onClose }) {
  if (!isOpen || !previewUrl) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm">
      <div className="glass-panel flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <p className="font-display text-3xl leading-none text-slate-900">Final PDF preview</p>
            <p className="mt-1 text-sm text-slate-600">
              {fileName} · {pageCount} pages
            </p>
          </div>

          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <iframe
            src={previewUrl}
            title="Final PDF preview"
            className="h-full w-full"
            loading="lazy"
          />
        </div>
      </div>
    </div>
  );
}

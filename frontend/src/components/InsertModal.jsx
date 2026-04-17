import { useEffect, useState } from "react";

import {
  MAX_PDF_SIZE_BYTES,
  fileToDataUrl,
  fileToUint8Array,
  imageDimensions,
  ensurePdfIsReadable,
  openPdfJsDocument,
  renderPdfThumbnail,
} from "../lib/pdfUtils";


const TYPE_LABELS = {
  pdf: "Insert from PDF",
  "pdf-all": "Insert whole PDF",
  image: "Insert from image",
  blank: "Insert blank page",
};


export default function InsertModal({
  isOpen,
  insertIndex,
  pageCount,
  referenceSize,
  remainingInsertCapacity,
  busy,
  onClose,
  onConfirm,
}) {
  const [mode, setMode] = useState("pdf");
  const [error, setError] = useState("");
  const [parsing, setParsing] = useState(false);
  const [progressMessage, setProgressMessage] = useState("");
  const [pdfState, setPdfState] = useState(null);
  const [imageState, setImageState] = useState(null);

  const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 0));

  useEffect(() => {
    if (!isOpen) {
      setMode("pdf");
      setError("");
      setParsing(false);
      setProgressMessage("");
      setPdfState(null);
      setImageState(null);
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handlePdfPick = async (file) => {
    if (!file) {
      return;
    }

    if (file.type !== "application/pdf") {
      setError("Only PDF files are accepted for this option.");
      return;
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
      setError("Inserted PDF is too large. Limit is 20MB.");
      return;
    }

    setError("");
    setParsing(true);
    setProgressMessage("Reading PDF...");

    try {
      const bytes = await fileToUint8Array(file);
      await ensurePdfIsReadable(bytes);
      const pdfDoc = await openPdfJsDocument(bytes);

      const allPages = [];

      for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
        setProgressMessage(`Rendering previews ${pageNumber}/${pdfDoc.numPages}...`);
        const preview = await renderPdfThumbnail(pdfDoc, pageNumber);
        allPages.push({
          pageIndex: pageNumber - 1,
          thumbnailUrl: preview.dataUrl,
          pageWidth: preview.width,
          pageHeight: preview.height,
        });

        if (pageNumber % 3 === 0) {
          await waitForUi();
        }
      }

      const firstPreview = allPages[0];

      setPdfState({
        bytes,
        fileName: file.name,
        pageCount: pdfDoc.numPages,
        selectedPageIndices: firstPreview ? [0] : [],
        previewUrl: firstPreview?.thumbnailUrl || "",
        pageWidth: firstPreview?.pageWidth || referenceSize.width,
        pageHeight: firstPreview?.pageHeight || referenceSize.height,
        allPages,
        assetKey: `${file.name}-${file.size}-${file.lastModified}`,
      });
      setProgressMessage("");
    } catch (innerError) {
      setError(innerError.message || "Failed to parse the inserted PDF.");
      setProgressMessage("");
    } finally {
      setParsing(false);
    }
  };

  const handleTogglePdfPage = (pageIndex) => {
    if (!pdfState) {
      return;
    }

    setPdfState((current) => {
      if (!current) {
        return current;
      }

      const currentlySelected = current.selectedPageIndices || [];
      const isAlreadySelected = currentlySelected.includes(pageIndex);

      if (isAlreadySelected && currentlySelected.length === 1) {
        return current;
      }

      const nextSelected = isAlreadySelected
        ? currentlySelected.filter((value) => value !== pageIndex)
        : [...currentlySelected, pageIndex].sort((a, b) => a - b);

      const previewPage = current.allPages[nextSelected[0]] || current.allPages[0];

      return {
        ...current,
        selectedPageIndices: nextSelected,
        previewUrl: previewPage?.thumbnailUrl || current.previewUrl,
        pageWidth: previewPage?.pageWidth || current.pageWidth,
        pageHeight: previewPage?.pageHeight || current.pageHeight,
      };
    });
  };

  const handleSelectAllPdfPages = () => {
    if (!pdfState) {
      return;
    }

    setPdfState((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        selectedPageIndices: current.allPages.map((item) => item.pageIndex),
      };
    });
  };

  const handleKeepFirstPdfPage = () => {
    if (!pdfState?.allPages?.length) {
      return;
    }

    const firstPage = pdfState.allPages[0];
    setPdfState((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        selectedPageIndices: [0],
        previewUrl: firstPage.thumbnailUrl,
        pageWidth: firstPage.pageWidth,
        pageHeight: firstPage.pageHeight,
      };
    });
  };

  const handleImagePick = async (file) => {
    if (!file) {
      return;
    }

    if (!(file.type === "image/jpeg" || file.type === "image/png")) {
      setError("Only JPG and PNG images are accepted for this option.");
      return;
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
      setError("Inserted image is too large. Limit is 20MB.");
      return;
    }

    setError("");
    setParsing(true);

    try {
      const bytes = await fileToUint8Array(file);
      const dataUrl = await fileToDataUrl(file);
      const dimensions = await imageDimensions(dataUrl);

      setImageState({
        bytes,
        mimeType: file.type,
        previewUrl: dataUrl,
        imageWidth: dimensions.width,
        imageHeight: dimensions.height,
      });
    } catch {
      setError("Could not read this image file.");
    } finally {
      setParsing(false);
    }
  };

  const handleConfirm = async () => {
    if (mode === "pdf") {
      if (!pdfState) {
        setError("Upload a PDF file before confirming insertion.");
        return;
      }

      const selectedPages = (pdfState.selectedPageIndices || [])
        .map((pageIndex) => pdfState.allPages[pageIndex])
        .filter(Boolean);

      if (!selectedPages.length) {
        setError("Select at least one PDF page to insert.");
        return;
      }

      if (selectedPages.length > remainingInsertCapacity) {
        setError(`You selected ${selectedPages.length} pages, but only ${remainingInsertCapacity} insert slots remain.`);
        return;
      }

      await onConfirm({
        type: "pdf",
        data: {
          bytes: pdfState.bytes,
          assetKey: pdfState.assetKey,
          pages: selectedPages.map((item) => ({
            pageIndex: item.pageIndex,
            thumbnailUrl: item.thumbnailUrl,
            pageWidth: item.pageWidth,
            pageHeight: item.pageHeight,
          })),
        },
      });
      return;
    }

    if (mode === "pdf-all") {
      if (!pdfState) {
        setError("Upload a PDF file before confirming insertion.");
        return;
      }

      if (pdfState.pageCount > remainingInsertCapacity) {
        setError(`This PDF has ${pdfState.pageCount} pages, but only ${remainingInsertCapacity} insert slots remain.`);
        return;
      }

      await onConfirm({
        type: "pdf-all",
        data: {
          bytes: pdfState.bytes,
          assetKey: pdfState.assetKey,
          pages: (pdfState.allPages || []).map((item) => ({
            pageIndex: item.pageIndex,
            thumbnailUrl: item.thumbnailUrl,
            pageWidth: item.pageWidth,
            pageHeight: item.pageHeight,
          })),
        },
      });
      return;
    }

    if (mode === "image") {
      if (!imageState) {
        setError("Upload an image before confirming insertion.");
        return;
      }

      await onConfirm({
        type: "image",
        data: {
          bytes: imageState.bytes,
          mimeType: imageState.mimeType,
          thumbnailUrl: imageState.previewUrl,
          imageWidth: imageState.imageWidth,
          imageHeight: imageState.imageHeight,
        },
      });
      return;
    }

    await onConfirm({ type: "blank", data: {} });
  };

  const positionLabel = `Insert at position ${insertIndex + 1} of ${pageCount + 1}`;
  const sizeLabel = `${Math.round(referenceSize.width)} x ${Math.round(referenceSize.height)} pt`;
  const selectedPdfPageCount = pdfState?.selectedPageIndices?.length || 0;
  const isPdfSelectionOverLimit = Boolean(
    mode === "pdf" && selectedPdfPageCount > remainingInsertCapacity,
  );
  const isWholePdfOverLimit = Boolean(pdfState && pdfState.pageCount > remainingInsertCapacity);
  const canConfirm =
    !parsing &&
    !busy &&
    !(mode === "pdf-all" && isWholePdfOverLimit) &&
    !(mode === "pdf" && isPdfSelectionOverLimit) &&
    !(mode === "pdf" && selectedPdfPageCount <= 0);

  const confirmLabel = (() => {
    if (parsing || busy) {
      return "Working...";
    }

    if (mode === "pdf-all") {
      return "Insert full PDF";
    }

    if (mode === "pdf" && selectedPdfPageCount > 1) {
      return `Insert ${selectedPdfPageCount} pages`;
    }

    return "Insert page";
  })();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
      <div className="glass-panel max-h-[90vh] w-full max-w-2xl overflow-auto p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-display text-3xl leading-none text-slate-900">Insert new page</p>
            <p className="mt-2 text-sm text-slate-600">{positionLabel}</p>
            <p className="mt-1 text-xs text-slate-500">Reference size for this slot: {sizeLabel}</p>
          </div>

          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(TYPE_LABELS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                mode === key
                  ? "border-cyan-700 bg-cyan-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
              }`}
              onClick={() => {
                setMode(key);
                setError("");
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-5 rounded-2xl border border-slate-200 bg-white/90 p-4">
          {(mode === "pdf" || mode === "pdf-all") && (
            <div className="space-y-3">
              <input
                type="file"
                accept="application/pdf"
                onChange={(event) => handlePdfPick(event.target.files?.[0])}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />

              {progressMessage ? (
                <p className="rounded-lg bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-800">{progressMessage}</p>
              ) : null}

              {pdfState && (
                <>
                  {mode === "pdf" ? (
                    <>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                        Selected pages: {selectedPdfPageCount} of {pdfState.pageCount}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn-secondary" onClick={handleSelectAllPdfPages}>
                          Select all
                        </button>
                        <button type="button" className="btn-secondary" onClick={handleKeepFirstPdfPage}>
                          Keep first only
                        </button>
                      </div>

                      <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white p-2">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {pdfState.allPages.map((item) => {
                            const isSelected = (pdfState.selectedPageIndices || []).includes(item.pageIndex);

                            return (
                              <button
                                key={`pick-${item.pageIndex}`}
                                type="button"
                                className={`rounded-lg border p-2 text-left text-xs transition ${
                                  isSelected
                                    ? "border-cyan-600 bg-cyan-50 text-cyan-900"
                                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                                }`}
                                onClick={() => handleTogglePdfPage(item.pageIndex)}
                              >
                                <img
                                  src={item.thumbnailUrl}
                                  alt={`PDF page ${item.pageIndex + 1}`}
                                  className="h-24 w-full rounded object-contain"
                                />
                                <div className="mt-1 flex items-center justify-between gap-2">
                                  <span>Page {item.pageIndex + 1}</span>
                                  <span className="text-[10px] font-semibold uppercase">{isSelected ? "Selected" : "Pick"}</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-sm text-cyan-900">
                      This will insert all {pdfState.pageCount} pages from this PDF starting at position {insertIndex + 1}.
                    </div>
                  )}

                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <img
                      src={pdfState.previewUrl}
                      alt={mode === "pdf-all" ? "First page preview for full PDF insert" : "Selected PDF page preview"}
                      className="h-auto w-full object-contain"
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {mode === "image" && (
            <div className="space-y-3">
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={(event) => handleImagePick(event.target.files?.[0])}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />

              {imageState && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <img src={imageState.previewUrl} alt="Selected image preview" className="h-auto w-full object-contain" />
                </div>
              )}
            </div>
          )}

          {mode === "blank" && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
              A blank page will be added using the current insertion slot reference size.
            </div>
          )}
        </div>

        {mode === "pdf-all" && isWholePdfOverLimit ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            The selected PDF has {pdfState?.pageCount || 0} pages, but only {remainingInsertCapacity} insert slots remain.
          </p>
        ) : null}

        {mode === "pdf" && isPdfSelectionOverLimit ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            You selected {selectedPdfPageCount} pages, but only {remainingInsertCapacity} insert slots remain.
          </p>
        ) : null}

        {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={!canConfirm} onClick={handleConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

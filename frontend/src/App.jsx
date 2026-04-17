import { useEffect, useMemo, useState } from "react";
import { PDFDocument, degrees } from "pdf-lib";

import FileDropZone from "./components/FileDropZone";
import InsertModal from "./components/InsertModal";
import PageStrip from "./components/PageStrip";
import PreviewModal from "./components/PreviewModal";
import {
  MAX_INSERTED_PAGES,
  MAX_PDF_SIZE_BYTES,
  blankThumbnail,
  editedFileName,
  ensurePdfIsReadable,
  fileToUint8Array,
  fitWithin,
  formatBytes,
  getReferencePageSize,
  makeId,
  openPdfJsDocument,
  pageSourceLabel,
  renderPdfThumbnail,
} from "./lib/pdfUtils";


const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 0));


function normalizeRotation(value) {
  const safe = Number.isFinite(value) ? value : 0;
  const snapped = Math.round(safe / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}


function buildOriginalPages(thumbs) {
  return thumbs.map((thumb, index) => ({
    id: makeId("orig"),
    source: "original",
    originalPageIndex: index,
    width: thumb.width,
    height: thumb.height,
    rotation: 0,
    thumbnailUrl: thumb.dataUrl,
  }));
}


function buildInsertedPdfAllPages({ bytes, assetKey, sourcePages, slotSize }) {
  return sourcePages.map((sourcePage) => ({
    id: makeId("ins"),
    source: "inserted-pdf",
    pdfBytes: bytes,
    pdfPageIndex: sourcePage.pageIndex,
    thumbnailUrl: sourcePage.thumbnailUrl,
    assetKey,
    width: slotSize.width,
    height: slotSize.height,
    rotation: 0,
  }));
}


export default function App() {
  const [sourceFileName, setSourceFileName] = useState("");
  const [sourcePdfBytes, setSourcePdfBytes] = useState(null);
  const [pages, setPages] = useState([]);
  const [undoStack, setUndoStack] = useState([]);

  const [busyMessage, setBusyMessage] = useState("Idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  const [isInsertModalOpen, setIsInsertModalOpen] = useState(false);
  const [insertIndex, setInsertIndex] = useState(0);

  const [previewUrl, setPreviewUrl] = useState("");
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);

  const insertedCount = useMemo(
    () => pages.filter((page) => page.source !== "original").length,
    [pages],
  );

  const referenceSize = useMemo(
    () => getReferencePageSize(pages, insertIndex),
    [insertIndex, pages],
  );

  useEffect(
    () => () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl],
  );

  const clearPreview = () => {
    setPreviewUrl("");
    setIsPreviewModalOpen(false);
  };

  const applyRotationToPage = (pdfPage, rotation) => {
    const current = pdfPage.getRotation()?.angle ?? 0;
    const normalized = normalizeRotation(current + (rotation ?? 0));
    pdfPage.setRotation(degrees(normalized));
  };

  const sanitizePdfBytes = (bytes) => {
    if (!bytes || !bytes.length) {
      throw new Error("PDF content is empty.");
    }

    return bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes);
  };

  const buildRebuiltPdfBytes = async (statusLabel = "Rebuilding pages") => {
    if (!pages.length) {
      throw new Error("Nothing to export. Add or keep at least one page.");
    }

    if (!sourcePdfBytes) {
      throw new Error("Source PDF context is missing. Re-upload the PDF.");
    }

    const basePdfDoc = await PDFDocument.load(sanitizePdfBytes(sourcePdfBytes), { ignoreEncryption: false });
    const outputDoc = await PDFDocument.create();
    const insertedPdfCache = new Map();

    for (let i = 0; i < pages.length; i += 1) {
      const page = pages[i];

      if (i % 2 === 0 || i === pages.length - 1) {
        setBusyMessage(`${statusLabel} ${i + 1}/${pages.length}...`);
        await waitForUi();
      }

      if (page.source === "original") {
        const [copiedPage] = await outputDoc.copyPages(basePdfDoc, [page.originalPageIndex]);
        applyRotationToPage(copiedPage, page.rotation);
        outputDoc.addPage(copiedPage);
        continue;
      }

      if (page.source === "inserted-pdf") {
        let insertDoc = insertedPdfCache.get(page.assetKey);
        if (!insertDoc) {
          insertDoc = await PDFDocument.load(sanitizePdfBytes(page.pdfBytes), { ignoreEncryption: false });
          insertedPdfCache.set(page.assetKey, insertDoc);
        }

        const sourcePage = insertDoc.getPage(page.pdfPageIndex);
        const embeddedPage = await outputDoc.embedPage(sourcePage);
        const targetPage = outputDoc.addPage([page.width, page.height]);
        const drawSize = fitWithin(page.width, page.height, embeddedPage.width, embeddedPage.height);

        targetPage.drawPage(embeddedPage, {
          x: (page.width - drawSize.width) / 2,
          y: (page.height - drawSize.height) / 2,
          width: drawSize.width,
          height: drawSize.height,
        });

        applyRotationToPage(targetPage, page.rotation);
        continue;
      }

      if (page.source === "inserted-image") {
        const targetPage = outputDoc.addPage([page.width, page.height]);
        const imageBytes = page.imageBytes instanceof Uint8Array ? page.imageBytes.slice() : new Uint8Array(page.imageBytes);
        const image =
          page.imageMimeType === "image/png"
            ? await outputDoc.embedPng(imageBytes)
            : await outputDoc.embedJpg(imageBytes);

        const drawSize = fitWithin(page.width, page.height, image.width, image.height);

        targetPage.drawImage(image, {
          x: (page.width - drawSize.width) / 2,
          y: (page.height - drawSize.height) / 2,
          width: drawSize.width,
          height: drawSize.height,
        });

        applyRotationToPage(targetPage, page.rotation);
        continue;
      }

      if (page.source === "blank") {
        const targetPage = outputDoc.addPage([page.width, page.height]);
        applyRotationToPage(targetPage, page.rotation);
      }
    }

    return outputDoc.save({ useObjectStreams: false });
  };

  const handleSourcePdfUpload = async (file) => {
    if (!file) {
      return;
    }

    setErrorMessage("");

    if (file.type !== "application/pdf") {
      setErrorMessage("Only PDF files are allowed for the source document.");
      return;
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
      setErrorMessage(`Source PDF is too large (${formatBytes(file.size)}). Max allowed is 20MB.`);
      return;
    }

    setIsProcessing(true);
    setBusyMessage("Reading source PDF...");

    try {
      clearPreview();
      const bytes = await fileToUint8Array(file);
      await ensurePdfIsReadable(bytes);
      const pdfDoc = await openPdfJsDocument(bytes);

      const thumbs = [];
      for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
        setBusyMessage(`Rendering page previews ${pageNumber}/${pdfDoc.numPages}...`);
        const thumb = await renderPdfThumbnail(pdfDoc, pageNumber);
        thumbs.push(thumb);

        if (pageNumber % 4 === 0) {
          await waitForUi();
        }
      }

      setSourcePdfBytes(bytes);
      setSourceFileName(file.name);
      setPages(buildOriginalPages(thumbs));
      setUndoStack([]);
      setBusyMessage(`Loaded ${pdfDoc.numPages} pages.`);
    } catch (error) {
      setErrorMessage(error.message || "Failed to parse the PDF.");
      setSourcePdfBytes(null);
      setSourceFileName("");
      setPages([]);
      setUndoStack([]);
      setBusyMessage("Idle");
    } finally {
      setIsProcessing(false);
    }
  };

  const openInsertModal = (index) => {
    if (!sourcePdfBytes) {
      setErrorMessage("Upload a source PDF before inserting new pages.");
      return;
    }

    if (insertedCount >= MAX_INSERTED_PAGES) {
      setErrorMessage(`Insertion limit reached (${MAX_INSERTED_PAGES} pages).`);
      return;
    }

    setInsertIndex(index);
    setIsInsertModalOpen(true);
  };

  const handleInsertConfirm = async ({ type, data }) => {
    const slotSize = getReferencePageSize(pages, insertIndex);
    const baseEntry = {
      id: makeId("ins"),
      width: slotSize.width,
      height: slotSize.height,
      rotation: 0,
    };

    let pageEntry = null;

    if (type === "pdf") {
      pageEntry = {
        ...baseEntry,
        source: "inserted-pdf",
        pdfBytes: data.bytes,
        pdfPageIndex: data.pageIndex,
        thumbnailUrl: data.thumbnailUrl,
        assetKey: data.assetKey,
      };
    }

    if (type === "image") {
      pageEntry = {
        ...baseEntry,
        source: "inserted-image",
        imageBytes: data.bytes,
        imageMimeType: data.mimeType,
        imageWidth: data.imageWidth,
        imageHeight: data.imageHeight,
        thumbnailUrl: data.thumbnailUrl,
      };
    }

    if (type === "blank") {
      pageEntry = {
        ...baseEntry,
        source: "blank",
        thumbnailUrl: blankThumbnail(slotSize.width, slotSize.height),
      };
    }

    if (type === "pdf-all") {
      if (!Array.isArray(data.pages) || data.pages.length === 0) {
        setErrorMessage("Inserted PDF has no pages to add.");
        return;
      }

      if (insertedCount + data.pages.length > MAX_INSERTED_PAGES) {
        setErrorMessage(`Insertion limit reached (${MAX_INSERTED_PAGES} pages).`);
        return;
      }

      const fullPdfEntries = buildInsertedPdfAllPages({
        bytes: data.bytes,
        assetKey: data.assetKey,
        sourcePages: data.pages,
        slotSize,
      });

      clearPreview();

      setPages((currentPages) => {
        const next = [...currentPages];
        next.splice(insertIndex, 0, ...fullPdfEntries);
        return next;
      });

      setUndoStack((stack) => [...stack, { entryIds: fullPdfEntries.map((entry) => entry.id), kind: "insert" }]);
      setBusyMessage(`Inserted full PDF (${fullPdfEntries.length} pages) at position ${insertIndex + 1}.`);
      setErrorMessage("");
      setIsInsertModalOpen(false);
      return;
    }

    if (!pageEntry) {
      return;
    }

    clearPreview();

    setPages((currentPages) => {
      const next = [...currentPages];
      next.splice(insertIndex, 0, pageEntry);
      return next;
    });

    setUndoStack((stack) => [...stack, { entryIds: [pageEntry.id], kind: "insert" }]);
    setBusyMessage(`Inserted page at position ${insertIndex + 1}.`);
    setErrorMessage("");
    setIsInsertModalOpen(false);
  };

  const handleUndoLastInsert = () => {
    if (!undoStack.length) {
      setErrorMessage("No insert actions to undo.");
      return;
    }

    const lastAction = undoStack[undoStack.length - 1];
    const idsToRemove = lastAction.entryIds || (lastAction.entryId ? [lastAction.entryId] : []);
    clearPreview();
    setPages((currentPages) => currentPages.filter((page) => !idsToRemove.includes(page.id)));
    setUndoStack((stack) => stack.slice(0, -1));
    if (idsToRemove.length > 1) {
      setBusyMessage(`Last insertion has been undone (${idsToRemove.length} pages removed).`);
    } else {
      setBusyMessage("Last insertion has been undone.");
    }
    setErrorMessage("");
  };

  const handleDeletePage = (pageId) => {
    clearPreview();
    setPages((currentPages) => currentPages.filter((page) => page.id !== pageId));
    setUndoStack((stack) =>
      stack
        .map((action) => ({
          ...action,
          entryIds: (action.entryIds || []).filter((id) => id !== pageId),
        }))
        .filter((action) => (action.entryIds || []).length > 0),
    );
    setBusyMessage("Page removed.");
  };

  const handleRotatePage = (pageId, delta) => {
    clearPreview();
    setPages((currentPages) =>
      currentPages.map((page) => {
        if (page.id !== pageId) {
          return page;
        }

        return {
          ...page,
          rotation: normalizeRotation((page.rotation ?? 0) + delta),
        };
      }),
    );
    setBusyMessage("Page rotation updated.");
  };

  const handleReorderPages = (pageId, dropIndex) => {
    let nextPosition = null;

    setPages((currentPages) => {
      const fromIndex = currentPages.findIndex((page) => page.id === pageId);
      if (fromIndex === -1) {
        return currentPages;
      }

      const boundedDropIndex = Math.max(0, Math.min(dropIndex, currentPages.length));
      const adjustedDropIndex = fromIndex < boundedDropIndex ? boundedDropIndex - 1 : boundedDropIndex;

      if (adjustedDropIndex === fromIndex) {
        return currentPages;
      }

      const nextPages = [...currentPages];
      const [moved] = nextPages.splice(fromIndex, 1);
      nextPages.splice(adjustedDropIndex, 0, moved);
      nextPosition = adjustedDropIndex + 1;
      return nextPages;
    });

    if (nextPosition !== null) {
      clearPreview();
      setBusyMessage(`Page moved to position ${nextPosition}.`);
    }
  };

  const handlePreviewFinalPdf = async () => {
    if (!pages.length) {
      setErrorMessage("Nothing to preview. Add or keep at least one page.");
      return;
    }

    if (!sourcePdfBytes) {
      setErrorMessage("Source PDF context is missing. Re-upload the PDF.");
      return;
    }

    setErrorMessage("");
    setIsProcessing(true);
    setBusyMessage("Generating PDF preview...");

    try {
      const bytes = await buildRebuiltPdfBytes("Preparing preview");
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      const blob = new Blob([bytes], { type: "application/pdf" });
      const nextPreviewUrl = URL.createObjectURL(blob);

      setPreviewUrl(nextPreviewUrl);
      setIsPreviewModalOpen(true);
      setBusyMessage("Preview ready.");
    } catch (error) {
      setErrorMessage(error.message || "Failed to generate preview PDF.");
      setIsPreviewModalOpen(false);
      setPreviewUrl("");
      setBusyMessage("Idle");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = async () => {
    if (!pages.length) {
      setErrorMessage("Nothing to export. Add or keep at least one page.");
      return;
    }

    if (!sourcePdfBytes) {
      setErrorMessage("Source PDF context is missing. Re-upload the PDF.");
      return;
    }

    setErrorMessage("");
    setIsProcessing(true);
    setBusyMessage("Building final PDF...");

    try {
      const bytes = await buildRebuiltPdfBytes("Rebuilding pages");
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);

      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = editedFileName(sourceFileName || "document.pdf");
      anchor.click();

      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setBusyMessage("Download ready.");
    } catch (error) {
      setErrorMessage(error.message || "Failed to generate the final PDF.");
      setBusyMessage("Idle");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen pb-10">
      <main className="mx-auto max-w-6xl px-4 pt-8">
        <header className="glass-panel animate-rise p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-cyan-700">Production utility</p>
          <h1 className="mt-2 font-display text-4xl leading-none text-slate-900 sm:text-5xl">
            Smart PDF Page Inserter
          </h1>
          <p className="mt-3 max-w-3xl text-sm text-slate-600 sm:text-base">
            Upload a PDF, insert pages from other PDFs, images, or blanks at exact positions, then rebuild and
            download the final document with accurate ordering.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <span className="status-pill">{busyMessage}</span>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700">
              Source pages: {pages.length}
            </span>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700">
              Insertions: {insertedCount}/{MAX_INSERTED_PAGES}
            </span>
          </div>
        </header>

        <section className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
          <aside className="animate-rise stagger-1 space-y-4">
            <FileDropZone
              busy={isProcessing}
              fileName={sourceFileName}
              pageCount={pages.length}
              onSelect={handleSourcePdfUpload}
            />

            <div className="glass-panel p-4">
              <p className="font-display text-2xl leading-none text-slate-900">Actions</p>
              <div className="mt-4 grid gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={isProcessing || pages.length === 0}
                  onClick={handleDownload}
                >
                  {isProcessing ? "Processing..." : "Download rebuilt PDF"}
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  disabled={isProcessing || pages.length === 0}
                  onClick={handlePreviewFinalPdf}
                >
                  Preview final PDF
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  disabled={isProcessing || undoStack.length === 0}
                  onClick={handleUndoLastInsert}
                >
                  Undo last insert
                </button>
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-white/80 px-3 py-3 text-xs text-slate-600">
                <p className="font-semibold uppercase tracking-wide text-slate-500">Validation</p>
                <ul className="mt-2 space-y-1">
                  <li>- Source PDF max size: 20MB</li>
                  <li>- Allowed insert files: PDF, JPG, PNG</li>
                  <li>- Encrypted PDFs are rejected</li>
                  <li>- Drag pages to reorder before export</li>
                  <li>- Rotate pages in 90 degree steps</li>
                </ul>
              </div>
            </div>

            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>
            )}
          </aside>

          <section className="glass-panel animate-rise stagger-2 p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Page sequence editor</p>
                <p className="text-sm text-slate-600">Click insertion rails to add pages, drag cards to reorder.</p>
              </div>
            </div>

            {pages.length ? (
              <div className="mb-3 rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs text-cyan-900">
                <p className="font-semibold uppercase tracking-wide text-cyan-700">Editing tips</p>
                <ul className="mt-1 space-y-0.5">
                  <li>- Drag any page card and drop on a rail to reorder.</li>
                  <li>- Rotate pages with ↺ / ↻ buttons.</li>
                  <li>- Preview checks the exact final PDF before download.</li>
                </ul>
              </div>
            ) : null}

            {pages.length ? (
              <PageStrip
                pages={pages}
                activeInsertIndex={isInsertModalOpen ? insertIndex : -1}
                onInsert={openInsertModal}
                onDelete={handleDeletePage}
                onRotate={handleRotatePage}
                onReorder={handleReorderPages}
              />
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-sm text-slate-500">
                Upload a PDF to start editing. You will see all page thumbnails with insertion points between pages.
              </div>
            )}

            {pages.length ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {pages.map((page, idx) => (
                  <div key={`legend-${page.id}`} className="rounded-lg border border-slate-200 bg-white/75 px-3 py-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-700">Page {idx + 1}</span>
                    <span className="mx-1">·</span>
                    <span>{pageSourceLabel(page.source)}</span>
                    <span className="mx-1">·</span>
                    <span>{page.rotation ?? 0}deg</span>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        </section>
      </main>

      <InsertModal
        isOpen={isInsertModalOpen}
        insertIndex={insertIndex}
        pageCount={pages.length}
        referenceSize={referenceSize}
        remainingInsertCapacity={Math.max(0, MAX_INSERTED_PAGES - insertedCount)}
        busy={isProcessing}
        onClose={() => setIsInsertModalOpen(false)}
        onConfirm={handleInsertConfirm}
      />

      <PreviewModal
        isOpen={isPreviewModalOpen}
        previewUrl={previewUrl}
        fileName={editedFileName(sourceFileName || "document.pdf")}
        pageCount={pages.length}
        onClose={clearPreview}
      />
    </div>
  );
}

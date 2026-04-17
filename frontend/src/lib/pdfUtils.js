import { PDFDocument } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

export const MAX_PDF_SIZE_BYTES = 20 * 1024 * 1024;
export const MAX_INSERTED_PAGES = 120;
export const DEFAULT_PAGE_SIZE = { width: 595.28, height: 841.89 };

export function makeId(prefix = "item") {
  const randomPart = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now()}-${randomPart}`;
}

export async function fileToUint8Array(file) {
  const buffer = await file.arrayBuffer();
  return new Uint8Array(buffer);
}

export async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result?.toString() ?? "");
    reader.onerror = () => reject(new Error("Unable to read file."));
    reader.readAsDataURL(file);
  });
}

export async function ensurePdfIsReadable(bytes) {
  try {
    await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (error) {
    const message = String(error ?? "").toLowerCase();
    if (message.includes("encrypted")) {
      throw new Error("Encrypted PDFs are not supported.");
    }
    throw new Error("The PDF is invalid or corrupted.");
  }
}

export async function openPdfJsDocument(bytes) {
  try {
    const safeBytes = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes);
    const task = pdfjsLib.getDocument({ data: safeBytes });
    return await task.promise;
  } catch {
    throw new Error("Failed to parse the PDF for preview rendering.");
  }
}

export async function renderPdfThumbnail(pdfDoc, pageNumber, maxWidth = 230) {
  const pdfPage = await pdfDoc.getPage(pageNumber);
  const baseViewport = pdfPage.getViewport({ scale: 1 });
  const scale = Math.max(Math.min(maxWidth / baseViewport.width, 1), 0.15);
  const viewport = pdfPage.getViewport({ scale });

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  if (!context) {
    throw new Error("Could not create canvas context for thumbnail rendering.");
  }

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);

  await pdfPage.render({ canvasContext: context, viewport }).promise;

  return {
    dataUrl: canvas.toDataURL("image/png", 0.9),
    width: baseViewport.width,
    height: baseViewport.height,
  };
}

export function blankThumbnail(width, height, maxWidth = 230) {
  const ratio = width / height;
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(maxWidth);
  canvas.height = Math.floor(maxWidth / Math.max(ratio, 0.1));

  const context = canvas.getContext("2d");
  if (!context) {
    return "";
  }

  context.fillStyle = "#fbfbf9";
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.strokeStyle = "rgba(30, 41, 52, 0.2)";
  context.setLineDash([4, 4]);
  context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  context.setLineDash([]);

  context.fillStyle = "rgba(30, 41, 52, 0.45)";
  context.font = "600 12px 'IBM Plex Sans'";
  context.textAlign = "center";
  context.fillText("Blank page", canvas.width / 2, canvas.height / 2);

  return canvas.toDataURL("image/png", 0.9);
}

export function getReferencePageSize(pages, insertIndex) {
  const previousPage = pages[insertIndex - 1];
  const nextPage = pages[insertIndex];
  const samplePage = previousPage ?? nextPage;

  if (!samplePage) {
    return { ...DEFAULT_PAGE_SIZE };
  }

  return {
    width: samplePage.width,
    height: samplePage.height,
  };
}

export function fitWithin(targetWidth, targetHeight, sourceWidth, sourceHeight) {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: targetWidth, height: targetHeight };
  }

  const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
  return {
    width: sourceWidth * scale,
    height: sourceHeight * scale,
  };
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 MB";
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function editedFileName(originalName) {
  const cleaned = originalName.replace(/\.pdf$/i, "") || "document";
  return `edited_${cleaned}.pdf`;
}

export async function imageDimensions(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => reject(new Error("Unable to decode image dimensions."));
    img.src = dataUrl;
  });
}

export function pageSourceLabel(source) {
  if (source === "original") {
    return "Original";
  }
  if (source === "inserted-pdf") {
    return "Inserted PDF";
  }
  if (source === "inserted-image") {
    return "Inserted Image";
  }
  return "Blank";
}

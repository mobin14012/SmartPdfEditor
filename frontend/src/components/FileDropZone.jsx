import { useRef, useState } from "react";


function isAcceptedMainPdf(file) {
  return file && file.type === "application/pdf";
}


export default function FileDropZone({ busy, fileName, pageCount, onSelect }) {
  const [isOver, setIsOver] = useState(false);
  const inputRef = useRef(null);

  const handleFile = (file) => {
    if (!file || !isAcceptedMainPdf(file)) {
      return;
    }
    onSelect(file);
  };

  return (
    <div
      className={`glass-panel p-5 transition ${isOver ? "ring-2 ring-cyan-500" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        setIsOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        const file = event.dataTransfer.files?.[0];
        handleFile(file);
      }}
    >
      <p className="font-display text-2xl leading-none text-slate-800">Upload source PDF</p>
      <p className="mt-2 text-sm text-slate-600">
        Drag and drop a PDF file here, or pick a file from your machine.
      </p>

      <button
        type="button"
        className="btn-primary mt-4"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? "Processing..." : "Choose PDF"}
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          handleFile(file);
          event.target.value = "";
        }}
      />

      <div className="mt-4 rounded-xl border border-slate-200 bg-white/80 px-3 py-3 text-sm text-slate-700">
        <p className="text-xs uppercase tracking-wide text-slate-500">Current file</p>
        <p className="mt-1 font-medium text-slate-800">{fileName || "No file loaded"}</p>
        <p className="mt-1 text-xs text-slate-500">{pageCount ? `${pageCount} pages parsed` : "Waiting for PDF"}</p>
      </div>
    </div>
  );
}

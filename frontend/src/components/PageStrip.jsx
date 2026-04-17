import { useState } from "react";

import { pageSourceLabel } from "../lib/pdfUtils";


function InsertSlot({
  index,
  active,
  draggingPageId,
  isDropTarget,
  onInsert,
  onDragOver,
  onDrop,
}) {
  return (
    <div
      className={`insert-slot ${active ? "insert-slot-active" : ""} ${isDropTarget ? "insert-slot-drop-target" : ""}`}
      onDragOver={(event) => onDragOver(event, index)}
      onDrop={(event) => onDrop(event, index)}
    >
      <button
        type="button"
        className="btn-secondary w-full"
        disabled={Boolean(draggingPageId)}
        onClick={() => onInsert(index)}
      >
        {draggingPageId ? `Drop page at position ${index + 1}` : `Insert page at position ${index + 1}`}
      </button>
    </div>
  );
}


function PageCard({
  page,
  pageNumber,
  isDragging,
  onDelete,
  onRotate,
  onDragStart,
  onDragEnd,
}) {
  const dimensions = `${Math.round(page.width)} x ${Math.round(page.height)} pt`;

  return (
    <article
      className={`page-card ${isDragging ? "page-card-dragging" : ""}`}
      draggable
      onDragStart={(event) => onDragStart(event, page.id)}
      onDragEnd={onDragEnd}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Page {pageNumber}</p>
          <p className="text-sm font-semibold text-slate-800">{pageSourceLabel(page.source)}</p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            className="mini-btn"
            onClick={() => onRotate(page.id, -90)}
            title="Rotate left"
            aria-label={`Rotate page ${pageNumber} left`}
          >
            ↺
          </button>

          <button
            type="button"
            className="mini-btn"
            onClick={() => onRotate(page.id, 90)}
            title="Rotate right"
            aria-label={`Rotate page ${pageNumber} right`}
          >
            ↻
          </button>

          <button
            type="button"
            className="mini-btn"
            onClick={() => onDelete(page.id)}
            title="Delete page"
            aria-label={`Delete page ${pageNumber}`}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex min-h-[160px] items-center justify-center p-3">
          <img
            src={page.thumbnailUrl}
            alt={`Preview for page ${pageNumber}`}
            className="max-h-72 max-w-full object-contain transition-transform duration-300"
            style={{ transform: `rotate(${page.rotation ?? 0}deg)` }}
            loading="lazy"
          />
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
        <p>{dimensions}</p>
        <p>Rotation: {page.rotation ?? 0}°</p>
      </div>
    </article>
  );
}


export default function PageStrip({
  pages,
  activeInsertIndex,
  onInsert,
  onDelete,
  onRotate,
  onReorder,
}) {
  const [draggingPageId, setDraggingPageId] = useState("");
  const [dropTargetIndex, setDropTargetIndex] = useState(-1);
  const sequence = [];

  const handleDragStart = (event, pageId) => {
    setDraggingPageId(pageId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", pageId);
  };

  const handleDragEnd = () => {
    setDraggingPageId("");
    setDropTargetIndex(-1);
  };

  const handleSlotDragOver = (event, index) => {
    if (!draggingPageId) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTargetIndex(index);
  };

  const handleSlotDrop = (event, index) => {
    if (!draggingPageId) {
      return;
    }

    event.preventDefault();
    const draggedId = event.dataTransfer.getData("text/plain") || draggingPageId;
    onReorder(draggedId, index);
    setDraggingPageId("");
    setDropTargetIndex(-1);
  };

  for (let index = 0; index <= pages.length; index += 1) {
    sequence.push(
      <InsertSlot
        key={`insert-${index}`}
        index={index}
        active={activeInsertIndex === index}
        draggingPageId={draggingPageId}
        isDropTarget={dropTargetIndex === index}
        onInsert={onInsert}
        onDragOver={handleSlotDragOver}
        onDrop={handleSlotDrop}
      />,
    );

    if (index < pages.length) {
      sequence.push(
        <PageCard
          key={pages[index].id}
          page={pages[index]}
          pageNumber={index + 1}
          isDragging={draggingPageId === pages[index].id}
          onDelete={onDelete}
          onRotate={onRotate}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        />,
      );
    }
  }

  return <div className="space-y-3">{sequence}</div>;
}

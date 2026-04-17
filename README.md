# Smart PDF Page Inserter

Smart PDF Page Inserter is a production-focused web app for inserting PDF, image, or blank pages at exact positions in an existing PDF and exporting a rebuilt document.

The app uses a Python backend for serving and a React + Tailwind frontend for the editor.

## Features

- Drag-and-drop source PDF upload (max 20MB) with validation.
- Thumbnail previews for every source page via pdf.js.
- Insert points before, between, and after all pages.
- Insert options:
  - PDF page(s) (choose one or multiple source pages).
  - Whole PDF (insert all pages in order).
  - JPG/PNG image converted into a PDF page.
  - Blank page.
- Multiple insert operations before export.
- Undo last insertion.
- Delete pages.
- Drag-and-drop page reordering.
- Rotate pages left/right in 90-degree steps.
- Final PDF preview in-app before download.
- Rebuild output PDF with accurate page ordering using pdf-lib.
- Download as `edited_<original_name>.pdf`.

## Tech

- Frontend: React + Vite + Tailwind CSS
- Preview rendering: pdf.js
- PDF generation and merging: pdf-lib
- Backend: FastAPI (Python)

## Run locally

### 1) Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### 2) Optional Python backend (serve built frontend)

Build frontend first:

```bash
cd frontend
npm run build
```

Then run backend:

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

Open `http://localhost:8000`.

## Notes on correctness

- Original pages are copied directly from the source PDF in sequence order.
- Inserted PDF pages are embedded and fit into the target slot page size.
- Inserted images are scaled proportionally and centered.
- Blank pages inherit dimensions from neighboring pages at insertion time (or A4 fallback if empty).
- Encrypted/corrupted PDFs are rejected during validation.

"""
pdf_processor.py
────────────────
Converts each page of a scanned PDF into a high-resolution PNG image (bytes).
Uses PyMuPDF (fitz) — no external Poppler / Ghostscript required.
"""

import fitz  # PyMuPDF


# DPI multiplier: 300 DPI gives crisp images for Gemini vision
_ZOOM = 300 / 72  # fitz default is 72 DPI


def pdf_to_images(pdf_bytes: bytes, dpi: int = 300) -> list:
    """
    Convert every page of a PDF to PNG image bytes.

    Parameters
    ----------
    pdf_bytes : bytes
        Raw bytes of the uploaded PDF file.
    dpi : int
        Render resolution. 300 is a good balance of quality vs size.

    Returns
    -------
    list of dict
        Each dict has:
          - "page"       : 1-based page number
          - "image_bytes": PNG bytes of that page
    """
    zoom = dpi / 72
    matrix = fitz.Matrix(zoom, zoom)

    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception as e:
        raise ValueError(f"Could not open the PDF file: {e}")

    if doc.page_count == 0:
        doc.close()
        raise ValueError("The PDF file has no pages.")

    pages = []
    for i in range(doc.page_count):
        page = doc.load_page(i)
        pix = page.get_pixmap(matrix=matrix, alpha=False)
        png_bytes = pix.tobytes("png")
        pages.append({
            "page": i + 1,
            "image_bytes": png_bytes,
        })

    doc.close()
    return pages


def pdf_page_count(pdf_bytes: bytes) -> int:
    """Quick helper to get the page count without full conversion."""
    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        count = doc.page_count
        doc.close()
        return count
    except Exception:
        return 0

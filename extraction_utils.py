"""
Robust handwritten marks extraction pipeline.

Strategy:
  1. Preprocess image (contrast, sharpness, upscale)
  2. Initial AI extraction (structured JSON, low temperature)
  3. Roster-guided verification pass (re-read image with draft + roster)
  4. Post-process: normalize rolls, fuzzy-correct OCR, dedupe, validate marks
"""

import io
import json
import os
import re

from google.genai import types
from PIL import Image, ImageEnhance

from excel_utils import (
    find_best_roster_roll,
    find_roll_row,
    normalize_roll_no,
)

EXTRACTION_MODEL = os.environ.get("GEMINI_EXTRACTION_MODEL", "gemini-2.5-flash")
VERIFY_MODEL = os.environ.get("GEMINI_VERIFY_MODEL", "gemini-2.5-flash")

GENERATION_CONFIG = types.GenerateContentConfig(
    temperature=0.0,
    response_mime_type="application/json",
)

INITIAL_PROMPT = """You are an expert at reading handwritten student mark sheets.

The image shows a handwritten page listing roll numbers with marks for one or more assignments.

LAYOUT:
- There may be MULTIPLE assignment columns side by side — read ALL of them.
- Each column is a separate assignment with its own heading.
- A student may appear in multiple columns with different marks.

ROLL NUMBER FORMAT:
- Pattern: batch code + dash + digits, e.g. "24F-0571", "23P-0566".
- Handwriting often uses lowercase f ("24f-0571") and spaces around the dash ("24f - 0571").
- Always return normalized form: UPPERCASE letter, no spaces (e.g. "24F-0571").

READING RULES — follow strictly:
1. Read EVERY visible row top-to-bottom. Do not skip rows at the top of the page.
2. Read each digit individually. Common confusions: 1↔7, 6↔8, 0↔6, 3↔8, 5↔6, 4↔9.
3. Marks are integers written to the RIGHT of each roll number.
4. Count the rows you see, then ensure your entries list has that many items.
5. If a name is written instead of a roll number, use "name" instead of "roll_no".

Return JSON in this exact format:
{
  "assignments": [
    {
      "name": "Assignment 1",
      "entries": [
        {"roll_no": "24F-0571", "mark": 20},
        {"roll_no": "24F-0568", "mark": 19}
      ]
    }
  ]
}

If only one assignment column exists, return a single item in "assignments".
"""


def clean_json_response(text):
    text = text.strip()
    if text.startswith("```"):
        lines = text.split("\n", 1)
        text = lines[1] if len(lines) > 1 else text[3:]
        if text.endswith("```"):
            text = text[:-3]
        text = text.strip()
        if text.lower().startswith("json"):
            text = text[4:].strip()
    return text


def preprocess_image(image_bytes, mime_type="image/jpeg"):
    """Enhance image for better OCR: upscale, contrast, sharpness."""
    try:
        img = Image.open(io.BytesIO(image_bytes))
        if img.mode != "RGB":
            img = img.convert("RGB")

        width, height = img.size
        if max(width, height) < 1600:
            scale = 1600 / max(width, height)
            img = img.resize(
                (int(width * scale), int(height * scale)),
                Image.Resampling.LANCZOS,
            )

        img = ImageEnhance.Contrast(img).enhance(1.35)
        img = ImageEnhance.Sharpness(img).enhance(1.6)

        out = io.BytesIO()
        img.save(out, format="JPEG", quality=95)
        return out.getvalue(), "image/jpeg"
    except Exception:
        return image_bytes, mime_type


def _call_model(client, model, prompt, image_bytes, mime_type):
    response = client.models.generate_content(
        model=model,
        contents=[
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
        ],
        config=GENERATION_CONFIG,
    )
    return json.loads(clean_json_response(response.text))


def normalize_extraction(data):
    if "assignments" in data and isinstance(data["assignments"], list):
        for i, assignment in enumerate(data["assignments"]):
            if "entries" not in assignment:
                assignment["entries"] = []
            if "name" not in assignment:
                assignment["name"] = f"Assignment {i + 1}"
        return data

    if "entries" in data and isinstance(data["entries"], list):
        return {"assignments": [{"name": "Assignment", "entries": data["entries"]}]}

    for val in data.values():
        if isinstance(val, list) and val and isinstance(val[0], dict):
            return {"assignments": [{"name": "Assignment", "entries": val}]}

    raise ValueError("Could not parse marks from the AI response. Try a clearer photo.")


def _sanitize_mark(value):
    if value is None or value == "":
        return None
    try:
        mark = int(float(str(value).strip()))
    except (TypeError, ValueError):
        return None
    if mark < 0 or mark > 100:
        return None
    return mark


def dedupe_entries(entries):
    """Keep the last occurrence when the same roll appears twice."""
    seen = {}
    order = []
    for entry in entries:
        roll = normalize_roll_no(entry.get("roll_no", ""))
        name = str(entry.get("name", "")).strip().upper()
        key = roll or f"NAME:{name}"
        if key in seen:
            order.remove(key)
        seen[key] = entry
        order.append(key)
    return [seen[k] for k in order]


def refine_entries(entries, roster_rolls=None, roster_names=None):
    """Normalize, fuzzy-correct against roster, and validate marks."""
    roster_rolls = roster_rolls or []
    roster_names = roster_names or []
    roll_lookup = {normalize_roll_no(r): r for r in roster_rolls if r}
    name_lookup = {str(n).strip().upper(): n for n in roster_names if n}

    refined = []
    for entry in entries:
        item = dict(entry)
        original_roll = item.get("roll_no", "")
        corrected = False

        if item.get("roll_no"):
            norm = normalize_roll_no(item["roll_no"])
            if roll_lookup:
                matched_roll, was_fuzzy = find_best_roster_roll(norm, roster_rolls)
                if matched_roll:
                    if matched_roll != norm or was_fuzzy:
                        corrected = True
                    item["roll_no"] = matched_roll
                else:
                    item["roll_no"] = norm
            else:
                item["roll_no"] = norm

        elif item.get("name") and name_lookup:
            name_key = str(item["name"]).strip().upper()
            if name_key in name_lookup:
                item["name"] = name_lookup[name_key]
            else:
                for full_name in name_lookup:
                    if full_name in name_key or name_key in full_name:
                        item["name"] = name_lookup[full_name]
                        corrected = True
                        break

        mark = _sanitize_mark(item.get("mark"))
        if mark is None and item.get("mark") not in (None, ""):
            corrected = True
        item["mark"] = mark if mark is not None else item.get("mark", "")

        if corrected and original_roll:
            item["ai_corrected"] = True
        refined.append(item)

    return dedupe_entries(refined)


def build_verify_prompt(assignments, roster_rolls):
    roster_lines = "\n".join(f"  - {r}" for r in sorted(set(roster_rolls)))
    draft = json.dumps({"assignments": assignments}, indent=2)

    return f"""You are verifying a draft extraction from a handwritten marks sheet.

DRAFT EXTRACTION (may contain OCR errors):
{draft}

VALID CLASS ROSTER — roll numbers MUST match one of these exactly:
{roster_lines}

Re-examine the image carefully and produce a CORRECTED extraction:

1. Read EVERY handwritten row visible on the page (especially rows at the TOP).
2. Fix any wrong digits in roll numbers by comparing character-by-character with the image.
   Common OCR mistakes: 1↔7, 6↔8, 0↔6, 3↔8, 5↔6.
3. Each roll_no must exactly match a roster entry above (normalized: XXF-####).
4. Re-read each mark digit — they are integers to the right of the roll number.
5. Do not skip students. Do not invent students not visible on the page.
6. If the draft missed a visible row, add it. If the draft has a phantom row, remove it.

Return JSON in this format:
{{"assignments": [{{"name": "...", "entries": [{{"roll_no": "24F-0571", "mark": 20}}]}}]}}
"""


def verify_extraction(client, image_bytes, mime_type, assignments, roster_rolls):
    if not roster_rolls:
        return assignments

    prompt = build_verify_prompt(assignments, roster_rolls)
    try:
        data = _call_model(client, VERIFY_MODEL, prompt, image_bytes, mime_type)
        verified = normalize_extraction(data)
        return verified.get("assignments", assignments)
    except Exception:
        return assignments


def compute_warnings(assignments, roster_rolls):
    warnings = []
    roster_set = {normalize_roll_no(r) for r in roster_rolls}
    extracted_rolls = set()

    for assignment in assignments:
        for entry in assignment.get("entries", []):
            roll = normalize_roll_no(entry.get("roll_no", ""))
            if roll:
                extracted_rolls.add(roll)

    if roster_set:
        missing = sorted(roster_set - extracted_rolls)
        unmatched = sorted(extracted_rolls - roster_set)
        if missing:
            preview = ", ".join(missing[:5])
            suffix = f" (+{len(missing) - 5} more)" if len(missing) > 5 else ""
            warnings.append(
                f"{len(missing)} roster student(s) not found in the image: {preview}{suffix}"
            )
        if unmatched:
            preview = ", ".join(unmatched[:5])
            suffix = f" (+{len(unmatched) - 5} more)" if len(unmatched) > 5 else ""
            warnings.append(
                f"{len(unmatched)} extracted roll(s) not in roster: {preview}{suffix}"
            )

    return warnings


def extract_marks_robust(
    client,
    image_bytes,
    mime_type="image/jpeg",
    roster_rolls=None,
    roster_names=None,
):
    """
    Full extraction pipeline: preprocess → extract → verify → refine.
    Returns {"assignments": [...], "warnings": [...]}.
    """
    roster_rolls = roster_rolls or []
    roster_names = roster_names or []

    image_bytes, mime_type = preprocess_image(image_bytes, mime_type)

    data = _call_model(client, EXTRACTION_MODEL, INITIAL_PROMPT, image_bytes, mime_type)
    data = normalize_extraction(data)
    assignments = data.get("assignments", [])

    if roster_rolls:
        assignments = verify_extraction(
            client, image_bytes, mime_type, assignments, roster_rolls
        )

    for assignment in assignments:
        assignment["entries"] = refine_entries(
            assignment.get("entries", []),
            roster_rolls=roster_rolls,
            roster_names=roster_names,
        )

    warnings = compute_warnings(assignments, roster_rolls)
    return {"assignments": assignments, "warnings": warnings}

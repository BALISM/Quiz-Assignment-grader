import os
import json
import uuid
import traceback
from flask import Flask, render_template, request, jsonify, session, send_from_directory
from werkzeug.utils import secure_filename
from dotenv import load_dotenv
from google import genai
from google.genai import types

from excel_utils import (
    ensure_dirs,
    validate_excel,
    validate_quiz_excel,
    update_excel,
    update_quiz_excel,
    parse_column,
    column_to_letter,
    get_roster_entries,
    get_quiz_roster_entries,
    UPLOAD_DIR,
    OUTPUT_DIR,
)
from pdf_processor import pdf_to_images
from mcq_grader import (
    parse_answer_key,
    process_class_pdf,
    process_single_page,
)

load_dotenv()

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "quiz-grader-dev-secret")
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

ALLOWED_EXCEL = {".xlsx", ".xlsm"}
ALLOWED_PDF = {".pdf"}
IMAGE_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
}


def detect_image_mime(filename):
    ext = os.path.splitext(filename or "")[1].lower()
    return IMAGE_MIME.get(ext, "image/jpeg")


def save_uploaded_excel(excel_file):
    ensure_dirs()
    original = secure_filename(excel_file.filename) or "roster.xlsx"
    ext = os.path.splitext(original)[1].lower()
    if ext not in ALLOWED_EXCEL:
        raise ValueError("Please upload a valid Excel file (.xlsx or .xlsm)")
    stored_name = f"{uuid.uuid4().hex}_{original}"
    path = os.path.join(UPLOAD_DIR, stored_name)
    excel_file.save(path)
    return path, original


def save_uploaded_pdf(pdf_file):
    ensure_dirs()
    original = secure_filename(pdf_file.filename) or "quiz.pdf"
    ext = os.path.splitext(original)[1].lower()
    if ext not in ALLOWED_PDF:
        raise ValueError("Please upload a valid PDF file (.pdf)")
    stored_name = f"{uuid.uuid4().hex}_{original}"
    path = os.path.join(UPLOAD_DIR, stored_name)
    pdf_file.save(path)
    return path, original


def clean_json_response(text):
    """Robustly extract JSON from a Gemini response that may be wrapped in markdown fences."""
    text = text.strip()

    # Strip markdown code fences: ```json ... ``` or ``` ... ```
    if text.startswith("```"):
        # Remove opening fence line
        lines = text.split("\n", 1)
        if len(lines) > 1:
            text = lines[1]
        else:
            # Single-line fence like ```{...}```
            text = text[3:]

        # Remove the closing fence
        if text.endswith("```"):
            text = text[:-3]

        text = text.strip()

        # If first line is just the language tag (e.g. "json"), remove it
        if text.lower().startswith("json"):
            text = text[4:].strip()

    return text


def extract_marks(image_bytes, mime_type="image/jpeg"):
    prompt = """You are an expert at reading handwritten documents. This image shows a 
handwritten page listing student roll numbers next to their marks for one or more 
assignments.

IMPORTANT LAYOUT NOTE:
- The page may have MULTIPLE assignment columns side by side (e.g. left half and 
  right half, or multiple columns separated by a vertical line).
- Each column/section is a SEPARATE assignment with its own heading.
- A student's roll number may appear in MORE THAN ONE column with DIFFERENT marks.
- You MUST read ALL columns/sections on the page.

Roll numbers look like "23F-0527" or "23P-0566" (a batch code, dash, then digits).
Marks are numbers (integers).

Read every roll number and its corresponding mark from the page. Go through each 
column/section from left to right, top to bottom.

If a name is written instead of a roll number, include it under "name" instead 
of "roll_no" for that entry.

If the page has multiple assignment columns, group them. Use the column heading 
as the assignment name if visible.

Return ONLY valid JSON in this exact format, no extra text, no markdown fences:
{
  "assignments": [
    {
      "name": "Assignment 1",
      "entries": [
        {"roll_no": "23F-0527", "mark": 88},
        {"roll_no": "23F-0538", "mark": 86}
      ]
    },
    {
      "name": "Assignment 2",
      "entries": [
        {"roll_no": "23F-0527", "mark": 87}
      ]
    }
  ]
}

If there is only ONE assignment column on the page, still use the same format 
with a single item in the "assignments" array.
"""
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
        ],
    )
    text = clean_json_response(response.text)
    data = json.loads(text)

    # Normalize: support both old flat format and new multi-assignment format
    data = normalize_extraction(data)
    return data


def normalize_extraction(data):
    """
    Ensure the data is in the multi-assignment format:
    {"assignments": [{"name": "...", "entries": [...]}]}
    
    Also supports the legacy flat format:
    {"entries": [...]}
    """
    if "assignments" in data and isinstance(data["assignments"], list):
        # Already in new format — validate each assignment has entries
        for i, a in enumerate(data["assignments"]):
            if "entries" not in a:
                a["entries"] = []
            if "name" not in a:
                a["name"] = f"Assignment {i + 1}"
        return data

    if "entries" in data and isinstance(data["entries"], list):
        # Legacy flat format — wrap into single assignment
        return {
            "assignments": [
                {"name": "Assignment", "entries": data["entries"]}
            ]
        }

    # Fallback: try to find any list of dicts that look like entries
    for key, val in data.items():
        if isinstance(val, list) and len(val) > 0 and isinstance(val[0], dict):
            return {
                "assignments": [
                    {"name": "Assignment", "entries": val}
                ]
            }

    raise ValueError("Could not parse marks from the AI response. Try a clearer photo.")


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/download/<filename>")
def download(filename):
    safe = secure_filename(filename)
    return send_from_directory(OUTPUT_DIR, safe, as_attachment=True)


# ─────────────────────────────────────────────────────────────
#  ASSIGNMENT MODE (existing)
# ─────────────────────────────────────────────────────────────

@app.route("/process", methods=["POST"])
def process():
    image_files = request.files.getlist("image")
    excel_file = request.files.get("excel")
    confirm_overwrite = request.form.get("confirm") == "true"

    if not confirm_overwrite and (not image_files or len(image_files) == 0 or not image_files[0].filename):
        return jsonify({"error": "At least one assignment photo is required"}), 400
    if not excel_file or not excel_file.filename:
        return jsonify({"error": "Excel roster file is required"}), 400

    try:
        target_col = parse_column(request.form["column"])
    except KeyError:
        return jsonify({"error": "Target column is required"}), 400
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    try:
        excel_path, excel_original = save_uploaded_excel(excel_file)
        roll_count, name_count = validate_excel(excel_path)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception:
        return jsonify({"error": "Could not read the Excel file. Make sure it is a valid .xlsx workbook."}), 400

    if confirm_overwrite:
        # Confirmed flow: write the entries directly received from the client
        entries_json = request.form.get("entries")
        if not entries_json:
            return jsonify({"error": "No entries received to write to Excel."}), 400
        try:
            entries_list = json.loads(entries_json)
        except Exception:
            return jsonify({"error": "Invalid entries JSON format."}), 400

        entries_data = {"entries": entries_list}

        try:
            matched, unmatched, status, extra = update_excel(
                entries_data, target_col, confirm_overwrite, excel_path
            )
        except ValueError as e:
            return jsonify({"error": str(e)}), 400
        except Exception:
            traceback.print_exc()
            return jsonify({"error": "Failed to update the Excel file."}), 500

        output_filename = os.path.basename(extra)
        return jsonify({
            "needs_confirmation": False,
            "total_extracted": len(entries_list),
            "matched": len(matched),
            "unmatched": unmatched,
            "roster_count": roll_count,
            "excel_name": excel_original,
            "column_letter": column_to_letter(target_col),
            "download_url": f"/download/{output_filename}",
            "download_name": f"graded_{excel_original}",
        })

    # Extraction flow (confirm_overwrite = False)
    all_assignments = []

    for img_file in image_files:
        if not img_file.filename:
            continue
        image_bytes = img_file.read()
        mime_type = detect_image_mime(img_file.filename)
        try:
            data = extract_marks(image_bytes, mime_type)
        except json.JSONDecodeError:
            return jsonify({"error": f"AI returned invalid data for {img_file.filename}. Try a clearer photo or try again."}), 500
        except Exception as e:
            traceback.print_exc()
            return jsonify({"error": f"Failed to read marks from {img_file.filename}. Try a clearer photo."}), 500

        assignments = data.get("assignments", [])
        all_assignments.extend(assignments)

    if not all_assignments:
        return jsonify({"error": "No assignments could be extracted from the uploaded image(s)."}), 500

    # Merge assignments by name (case-insensitive)
    merged_assignments = {}
    for a in all_assignments:
        name = a.get("name", "Assignment").strip()
        name_key = name.upper()

        if name_key not in merged_assignments:
            merged_assignments[name_key] = {
                "name": name,
                "entries": []
            }
        merged_assignments[name_key]["entries"].extend(a.get("entries", []))

    # Convert back to list
    final_assignments = list(merged_assignments.values())

    preview_assignments = []
    for i, a in enumerate(final_assignments):
        preview_assignments.append({
            "index": i,
            "name": a.get("name", f"Assignment {i + 1}"),
            "entries": a.get("entries", []),
            "count": len(a.get("entries", [])),
        })

    roster_entries = get_roster_entries(excel_path)

    return jsonify({
        "needs_confirmation": True,
        "assignments": preview_assignments,
        "roster_entries": roster_entries,
        "roster_count": roll_count,
        "excel_name": excel_original,
        "column_letter": column_to_letter(target_col),
        "message": (
            "This will erase ALL existing marks in the selected column and "
            "replace them with only the entries from the chosen assignment. "
            "Students not on the list will be left blank."
        ),
    })


# ─────────────────────────────────────────────────────────────
#  QUIZ MCQ MODE (new)
# ─────────────────────────────────────────────────────────────

@app.route("/process-mcq", methods=["POST"])
def process_mcq():
    """
    Process a scanned PDF of MCQ answer sheets for an entire class.
    
    Expects:
      - pdf      : PDF file (one page per student)
      - excel    : Excel roster file
      - answer_key : text string with correct answers
      - column   : target column letter for the Quiz sheet
    
    Returns JSON with preview data for all students.
    """
    pdf_file = request.files.get("pdf")
    excel_file = request.files.get("excel")
    answer_key_text = request.form.get("answer_key", "").strip()
    
    # Validate inputs
    if not pdf_file or not pdf_file.filename:
        return jsonify({"error": "A scanned PDF of the class test is required."}), 400
    if not excel_file or not excel_file.filename:
        return jsonify({"error": "Excel roster file is required."}), 400
    if not answer_key_text:
        return jsonify({"error": "Answer key is required. Enter the correct answers (e.g. 1:A, 2:B, 3:C)."}), 400

    try:
        target_col = parse_column(request.form.get("column", "E"))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    # Validate answer key
    try:
        answer_key = parse_answer_key(answer_key_text)
        total_questions = len(answer_key)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    # Save and validate Excel
    try:
        excel_path, excel_original = save_uploaded_excel(excel_file)
        roll_count, name_count = validate_quiz_excel(excel_path)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception:
        traceback.print_exc()
        return jsonify({"error": "Could not read the Excel file. Make sure it has a 'Quiz' sheet."}), 400

    # Save and process PDF
    try:
        pdf_bytes = pdf_file.read()
        results = process_class_pdf(pdf_bytes, answer_key_text, client)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": f"Failed to process the PDF: {str(e)}"}), 500

    # Get roster entries for matching preview
    quiz_roster = get_quiz_roster_entries(excel_path)

    return jsonify({
        "needs_confirmation": True,
        "mode": "mcq",
        "students": results["students"],
        "errors": results["errors"],
        "summary": results["summary"],
        "answer_key": results["answer_key"],
        "total_questions": results["total_questions"],
        "roster_entries": quiz_roster,
        "roster_count": roll_count,
        "excel_name": excel_original,
        "column_letter": column_to_letter(target_col),
    })


@app.route("/confirm-mcq", methods=["POST"])
def confirm_mcq():
    """
    Write the confirmed MCQ marks to the Quiz sheet in Excel.
    
    Expects:
      - excel    : Excel roster file
      - entries  : JSON string of [{roll_no, mark}, ...]
      - column   : target column letter
    """
    excel_file = request.files.get("excel")
    entries_json = request.form.get("entries", "")
    
    if not excel_file or not excel_file.filename:
        return jsonify({"error": "Excel roster file is required."}), 400
    if not entries_json:
        return jsonify({"error": "No entries to write."}), 400

    try:
        target_col = parse_column(request.form.get("column", "E"))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    try:
        entries = json.loads(entries_json)
    except Exception:
        return jsonify({"error": "Invalid entries data."}), 400

    try:
        excel_path, excel_original = save_uploaded_excel(excel_file)
        validate_quiz_excel(excel_path)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception:
        traceback.print_exc()
        return jsonify({"error": "Could not read the Excel file."}), 400

    try:
        matched, unmatched, output_path = update_quiz_excel(entries, target_col, excel_path)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception:
        traceback.print_exc()
        return jsonify({"error": "Failed to update the Excel file."}), 500

    output_filename = os.path.basename(output_path)
    return jsonify({
        "needs_confirmation": False,
        "total_extracted": len(entries),
        "matched": len(matched),
        "unmatched": unmatched,
        "roster_count": 0,
        "excel_name": excel_original,
        "column_letter": column_to_letter(target_col),
        "download_url": f"/download/{output_filename}",
        "download_name": f"quiz_graded_{excel_original}",
    })


if __name__ == "__main__":
    ensure_dirs()
    app.run(debug=True)

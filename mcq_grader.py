"""
mcq_grader.py
─────────────
Core logic for automatic MCQ answer-sheet grading.

Pipeline:
  1. Parse the teacher's answer key  (text → dict)
  2. Extract roll number + answers from each page image  (Gemini AI)
  3. Grade each student against the answer key
  4. Orchestrate the full class PDF
"""

import json
import re
from pdf_processor import pdf_to_images
from google.genai import types


# ─────────────────────────────────────────────
#  1. Answer Key Parser
# ─────────────────────────────────────────────

def parse_answer_key(text: str) -> dict:
    """
    Parse a human-typed answer key into {int: str}.

    Supported formats:
        "1:A, 2:B, 3:C, 4:D"
        "1:A 2:B 3:C 4:D"
        "1.A, 2.B, 3.C"
        "1)A  2)B  3)C"
        "A, B, C, D"          (auto-numbered 1,2,3,…)
        "A B C D"             (auto-numbered)
        One per line:
            1:A
            2:B
            3:C
    """
    text = text.strip()
    if not text:
        raise ValueError("Answer key is empty.")

    answer_key = {}

    # Try numbered format first: "1:A" or "1.A" or "1)A" or "1-A"
    numbered = re.findall(r'(\d+)\s*[:\.\)\-]\s*([A-Ea-e])', text)
    if numbered:
        for num_str, letter in numbered:
            answer_key[int(num_str)] = letter.upper()
        return answer_key

    # Fallback: just letters separated by commas, spaces, or newlines
    letters = re.findall(r'[A-Ea-e]', text)
    if letters:
        for i, letter in enumerate(letters, start=1):
            answer_key[i] = letter.upper()
        return answer_key

    raise ValueError(
        "Could not parse the answer key. Use format like '1:A, 2:B, 3:C' "
        "or just 'A, B, C, D'."
    )


# ─────────────────────────────────────────────
#  2. Extract MCQ Answers from a Single Page
# ─────────────────────────────────────────────

def _clean_json_response(text: str) -> str:
    """Strip markdown fences from Gemini's JSON response."""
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


def extract_mcq_answers(image_bytes: bytes, total_questions: int, client) -> dict:
    """
    Send one page's image to Gemini AI and extract:
      - roll_no  (string, e.g. "23F-0527")
      - answers  (dict of question_number → chosen_option)

    Returns dict: {"roll_no": "...", "answers": {"1": "A", "2": "B", ...}}
    """
    prompt = f"""You are an expert OMR / MCQ answer sheet reader. This image shows ONE student's 
MCQ answer sheet (bubble sheet / OMR sheet).

YOUR TASKS:
1. Find the student's ROLL NUMBER. It is usually written or printed somewhere at the top 
   of the page (top-left, top-right, or in a header field). Roll numbers look like 
   "23F-0527" or "23P-0566" (a batch code, dash, then digits), but could also be a 
   plain number or ID. Read it exactly as written.

2. Read the BUBBLED / CIRCLED answers for each MCQ question. Questions are numbered 
   1 through {total_questions}. Each question has options A, B, C, D (possibly E).
   Identify which option the student has marked (bubbled, circled, ticked, or filled in).

3. If a question has NO answer marked or is ambiguous, use "X" for that question.

4. If you cannot find a roll number at all, use "UNKNOWN" as the roll_no.

Return ONLY valid JSON in this exact format, no extra text, no markdown fences:
{{
  "roll_no": "23F-0527",
  "answers": {{
    "1": "A",
    "2": "B",
    "3": "C",
    "4": "D",
    "5": "A",
    "6": "X",
    "7": "B",
    "8": "C",
    "9": "D",
    "10": "A"
  }}
}}

IMPORTANT:
- The answers dict must have keys "1" through "{total_questions}" (as strings).
- Each value must be a single uppercase letter: A, B, C, D, E, or X (for unanswered).
- Read carefully — bubbled answers can be faint. Look at which circle is filled/marked.
- Do NOT guess. If truly unclear, use "X".
"""

    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type="image/png"),
        ],
    )

    text = _clean_json_response(response.text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        raise ValueError(f"AI returned invalid JSON. Raw response: {text[:300]}")

    # Normalize
    roll_no = str(data.get("roll_no", "UNKNOWN")).strip()
    raw_answers = data.get("answers", {})

    answers = {}
    for q in range(1, total_questions + 1):
        key = str(q)
        val = str(raw_answers.get(key, "X")).strip().upper()
        if val not in ("A", "B", "C", "D", "E", "X"):
            val = "X"
        answers[key] = val

    return {
        "roll_no": roll_no,
        "answers": answers,
    }


# ─────────────────────────────────────────────
#  3. Grade a Single Student
# ─────────────────────────────────────────────

def grade_student(student_answers: dict, answer_key: dict) -> dict:
    """
    Compare student's answers with the answer key.

    Parameters
    ----------
    student_answers : dict  {"1": "A", "2": "B", ...}
    answer_key      : dict  {1: "A", 2: "B", ...}

    Returns
    -------
    dict with:
      - correct_count  : int
      - total_questions : int
      - detail : list of dicts [{q, student, correct, is_correct}, ...]
    """
    detail = []
    correct_count = 0
    total = len(answer_key)

    for q_num in sorted(answer_key.keys()):
        correct_ans = answer_key[q_num]
        student_ans = student_answers.get(str(q_num), "X")
        is_correct = (student_ans == correct_ans)
        if is_correct:
            correct_count += 1
        detail.append({
            "q": q_num,
            "student": student_ans,
            "correct": correct_ans,
            "is_correct": is_correct,
        })

    return {
        "correct_count": correct_count,
        "total_questions": total,
        "detail": detail,
    }


# ─────────────────────────────────────────────
#  4. Process Entire Class PDF
# ─────────────────────────────────────────────

def process_class_pdf(pdf_bytes: bytes, answer_key_text: str, client) -> dict:
    """
    Full pipeline: PDF → page images → AI extraction → grading.

    Returns
    -------
    dict with:
      - "answer_key"  : the parsed answer key dict
      - "total_questions" : int
      - "students" : list of student result dicts
      - "summary"  : overall stats
    """
    # Parse the answer key first
    answer_key = parse_answer_key(answer_key_text)
    total_questions = len(answer_key)

    if total_questions == 0:
        raise ValueError("Answer key has no questions.")

    # Convert PDF to images
    pages = pdf_to_images(pdf_bytes, dpi=250)

    students = []
    errors = []

    for page_info in pages:
        page_num = page_info["page"]
        img_bytes = page_info["image_bytes"]

        try:
            # Extract answers from this page
            extracted = extract_mcq_answers(img_bytes, total_questions, client)

            # Grade
            grading = grade_student(extracted["answers"], answer_key)

            students.append({
                "page": page_num,
                "roll_no": extracted["roll_no"],
                "answers": extracted["answers"],
                "mark": grading["correct_count"],
                "total": grading["total_questions"],
                "detail": grading["detail"],
            })
        except Exception as e:
            errors.append({
                "page": page_num,
                "error": str(e),
            })

    # Summary stats
    marks_list = [s["mark"] for s in students]
    summary = {
        "total_pages": len(pages),
        "processed": len(students),
        "errors": len(errors),
        "avg_mark": round(sum(marks_list) / len(marks_list), 1) if marks_list else 0,
        "max_mark": max(marks_list) if marks_list else 0,
        "min_mark": min(marks_list) if marks_list else 0,
    }

    return {
        "answer_key": {str(k): v for k, v in answer_key.items()},
        "total_questions": total_questions,
        "students": students,
        "errors": errors,
        "summary": summary,
    }


def process_single_page(page_image_bytes: bytes, answer_key_text: str, page_num: int, client) -> dict:
    """
    Process a single page — useful for streaming / progress updates.
    Returns the same student dict as in the students list of process_class_pdf.
    """
    answer_key = parse_answer_key(answer_key_text)
    total_questions = len(answer_key)

    extracted = extract_mcq_answers(page_image_bytes, total_questions, client)
    grading = grade_student(extracted["answers"], answer_key)

    return {
        "page": page_num,
        "roll_no": extracted["roll_no"],
        "answers": extracted["answers"],
        "mark": grading["correct_count"],
        "total": grading["total_questions"],
        "detail": grading["detail"],
    }

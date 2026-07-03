import os
import uuid
from openpyxl import load_workbook

SHEET_NAME = "Assignment"
QUIZ_SHEET_NAME = "Quiz"
ROLL_COL = 2
NAME_COL = 3
FIRST_DATA_ROW = 5
MAX_COLUMN = 16384

UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads")
OUTPUT_DIR = os.path.join(UPLOAD_DIR, "output")


def ensure_dirs():
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    os.makedirs(OUTPUT_DIR, exist_ok=True)


def parse_column(value):
    value = str(value).strip().upper()
    if not value:
        raise ValueError("Please enter a column letter (e.g. E, J, AA)")

    if value.isdigit():
        col = int(value)
        if col < 1 or col > MAX_COLUMN:
            raise ValueError(f"Column number must be between 1 and {MAX_COLUMN}")
        return col

    if not value.isalpha():
        raise ValueError("Invalid column. Use letters only (e.g. E, J, AA)")

    col = 0
    for ch in value:
        col = col * 26 + (ord(ch) - ord("A") + 1)
    if col < 1 or col > MAX_COLUMN:
        raise ValueError(f"Column must be between A and XFD")
    return col


def column_to_letter(col):
    letters = ""
    while col > 0:
        col, remainder = divmod(col - 1, 26)
        letters = chr(ord("A") + remainder) + letters
    return letters


def load_roster(ws):
    roll_to_row = {}
    name_to_row = {}
    row = FIRST_DATA_ROW
    while True:
        roll = ws.cell(row=row, column=ROLL_COL).value
        name = ws.cell(row=row, column=NAME_COL).value
        if roll is None and name is None:
            break
        if roll:
            roll_to_row[str(roll).strip().upper()] = row
        if name:
            name_to_row[str(name).strip().upper()] = row
        row += 1
    return roll_to_row, name_to_row


def count_roster_rows(ws):
    roll_to_row, name_to_row = load_roster(ws)
    return len(roll_to_row), len(name_to_row)


def validate_excel(excel_path):
    wb = load_workbook(excel_path, read_only=True)
    if SHEET_NAME not in wb.sheetnames:
        wb.close()
        raise ValueError(f'Sheet "{SHEET_NAME}" not found in workbook')
    ws = wb[SHEET_NAME]
    roll_count, name_count = count_roster_rows(ws)
    wb.close()
    if roll_count == 0:
        raise ValueError("No student roll numbers found in column B (starting row 5)")
    return roll_count, name_count


def validate_quiz_excel(excel_path):
    """Validate that the Excel workbook has a 'Quiz' sheet with roll numbers."""
    wb = load_workbook(excel_path, read_only=True)
    if QUIZ_SHEET_NAME not in wb.sheetnames:
        wb.close()
        raise ValueError(
            f'Sheet "{QUIZ_SHEET_NAME}" not found in workbook. '
            f'Please create a sheet named "{QUIZ_SHEET_NAME}" with roll numbers in column B '
            f'and names in column C, starting from row 5.'
        )
    ws = wb[QUIZ_SHEET_NAME]
    roll_count, name_count = count_roster_rows(ws)
    wb.close()
    if roll_count == 0:
        raise ValueError(
            f'No student roll numbers found in the "{QUIZ_SHEET_NAME}" sheet '
            f'(column B, starting row 5).'
        )
    return roll_count, name_count


def update_excel(data, target_col, confirm_overwrite, excel_path):
    wb = load_workbook(excel_path)
    if SHEET_NAME not in wb.sheetnames:
        wb.close()
        raise ValueError(f'Sheet "{SHEET_NAME}" not found in workbook')

    ws = wb[SHEET_NAME]
    roll_to_row, name_to_row = load_roster(ws)

    if not confirm_overwrite:
        wb.close()
        return None, None, "not_confirmed", None

    row = FIRST_DATA_ROW
    while True:
        roll = ws.cell(row=row, column=ROLL_COL).value
        name = ws.cell(row=row, column=NAME_COL).value
        if roll is None and name is None:
            break
        ws.cell(row=row, column=target_col).value = None
        row += 1

    matched = []
    unmatched = []

    for entry in data["entries"]:
        row_num = None
        if "roll_no" in entry:
            key = str(entry["roll_no"]).strip().upper()
            row_num = roll_to_row.get(key)
        elif "name" in entry:
            key = str(entry["name"]).strip().upper()
            row_num = name_to_row.get(key)
            if row_num is None:
                for full_name, r in name_to_row.items():
                    if full_name in key or key in full_name:
                        row_num = r
                        break

        if row_num:
            matched.append(entry)
            ws.cell(row=row_num, column=target_col).value = entry["mark"]
        else:
            unmatched.append(entry)

    output_name = f"graded_{uuid.uuid4().hex[:8]}_{os.path.basename(excel_path)}"
    ensure_dirs()
    output_path = os.path.join(OUTPUT_DIR, output_name)
    wb.save(output_path)
    wb.close()

    return matched, unmatched, "done", output_path


def update_quiz_excel(entries, target_col, excel_path):
    """
    Write quiz/MCQ marks to the Quiz sheet of the Excel workbook.

    Parameters
    ----------
    entries : list of dict
        Each dict has "roll_no" and "mark" keys.
    target_col : int
        Column number to write marks into.
    excel_path : str
        Path to the Excel file.

    Returns
    -------
    tuple: (matched, unmatched, output_path)
    """
    wb = load_workbook(excel_path)
    if QUIZ_SHEET_NAME not in wb.sheetnames:
        wb.close()
        raise ValueError(f'Sheet "{QUIZ_SHEET_NAME}" not found in workbook')

    ws = wb[QUIZ_SHEET_NAME]
    roll_to_row, name_to_row = load_roster(ws)

    # Clear existing values in the target column
    row = FIRST_DATA_ROW
    while True:
        roll = ws.cell(row=row, column=ROLL_COL).value
        name = ws.cell(row=row, column=NAME_COL).value
        if roll is None and name is None:
            break
        ws.cell(row=row, column=target_col).value = None
        row += 1

    matched = []
    unmatched = []

    for entry in entries:
        row_num = None
        roll_no = str(entry.get("roll_no", "")).strip().upper()
        name = str(entry.get("name", "")).strip().upper()

        if roll_no:
            row_num = roll_to_row.get(roll_no)
            # Try partial match if exact fails
            if row_num is None:
                for roster_roll, r in roll_to_row.items():
                    if roster_roll in roll_no or roll_no in roster_roll:
                        row_num = r
                        break

        if row_num is None and name:
            row_num = name_to_row.get(name)
            if row_num is None:
                for full_name, r in name_to_row.items():
                    if full_name in name or name in full_name:
                        row_num = r
                        break

        if row_num:
            matched.append(entry)
            ws.cell(row=row_num, column=target_col).value = entry.get("mark", 0)
        else:
            unmatched.append(entry)

    output_name = f"quiz_{uuid.uuid4().hex[:8]}_{os.path.basename(excel_path)}"
    ensure_dirs()
    output_path = os.path.join(OUTPUT_DIR, output_name)
    wb.save(output_path)
    wb.close()

    return matched, unmatched, output_path


def get_roster_entries(excel_path):
    wb = load_workbook(excel_path, read_only=True)
    if SHEET_NAME not in wb.sheetnames:
        wb.close()
        return {"rolls": [], "names": []}
    ws = wb[SHEET_NAME]
    roll_to_row, name_to_row = load_roster(ws)
    wb.close()
    return {
        "rolls": list(roll_to_row.keys()),
        "names": list(name_to_row.keys()),
    }


def get_quiz_roster_entries(excel_path):
    """Get roll numbers and names from the Quiz sheet."""
    wb = load_workbook(excel_path, read_only=True)
    if QUIZ_SHEET_NAME not in wb.sheetnames:
        wb.close()
        return {"rolls": [], "names": []}
    ws = wb[QUIZ_SHEET_NAME]
    roll_to_row, name_to_row = load_roster(ws)
    wb.close()
    return {
        "rolls": list(roll_to_row.keys()),
        "names": list(name_to_row.keys()),
    }

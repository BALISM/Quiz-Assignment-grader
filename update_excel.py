import json
from openpyxl import load_workbook

# ---- CONFIG: adjust these to match your setup ----
EXCEL_PATH = "Evaluation_Spring 2026_CS4032(BCS-6B)_CFD.xlsx"
SHEET_NAME = "Assignment"
ROLL_COL = 2          # column B
NAME_COL = 3           # column C
TARGET_COL = 5          # column E = Assignment 1. Use 6 for F, 7 for G, 8 for H
FIRST_DATA_ROW = 5          # row where student data starts
JSON_PATH = "extracted_marks.json"
# ----------------------------------------------------


def load_roster(ws):
    """Build lookup dicts: roll_no -> row_number, and name -> row_number."""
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


def main():
    wb = load_workbook(EXCEL_PATH)
    ws = wb[SHEET_NAME]
    roll_to_row, name_to_row = load_roster(ws)

    with open(JSON_PATH) as f:
        data = json.load(f)

    matched = []
    unmatched = []

    for entry in data["entries"]:
        mark = entry.get("mark")
        row_num = None

        if "roll_no" in entry:
            key = str(entry["roll_no"]).strip().upper()
            row_num = roll_to_row.get(key)
        elif "name" in entry:
            key = str(entry["name"]).strip().upper()
            # try exact match, then try matching if the name is contained
            row_num = name_to_row.get(key)
            if row_num is None:
                for full_name, r in name_to_row.items():
                    if full_name in key or key in full_name:
                        row_num = r
                        break

        if row_num:
            matched.append((entry, row_num))
        else:
            unmatched.append(entry)

    print(f"Matched {len(matched)} / {len(data['entries'])} entries against the roster.\n")

    if unmatched:
        print("NOT matched to any roster row (skipped, nothing written):")
        for e in unmatched:
            print(" ", e)
        print()

    # Write matched marks into the target column
    for entry, row_num in matched:
        ws.cell(row=row_num, column=TARGET_COL).value = entry["mark"]

    wb.save(EXCEL_PATH)
    print(f"Saved. Wrote {len(matched)} marks into column {TARGET_COL} of '{SHEET_NAME}'.")


if __name__ == "__main__":
    main()
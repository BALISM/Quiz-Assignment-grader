from google.genai import types
import os
import json
from dotenv import load_dotenv
from google import genai

load_dotenv()
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

# Path to the photographed assignment sheet
image_path = "assignment_sheet.jpg"

with open(image_path, "rb") as f:
    image_bytes = f.read()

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
        types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
    ],
)

# Clean up in case the model wraps output in markdown fences anyway
text = response.text.strip()
if text.startswith("```"):
    lines = text.split("\n", 1)
    if len(lines) > 1:
        text = lines[1]
    else:
        text = text[3:]
    if text.endswith("```"):
        text = text[:-3]
    text = text.strip()
    if text.lower().startswith("json"):
        text = text[4:].strip()

data = json.loads(text)
print(json.dumps(data, indent=2))

# Save to a file so we can use it in the next step (writing to Excel)
with open("extracted_marks.json", "w") as f:
    json.dump(data, f, indent=2)

total_entries = sum(len(a.get("entries", [])) for a in data.get("assignments", []))
print(f"\nExtracted {total_entries} entries across {len(data.get('assignments', []))} assignment(s). Saved to extracted_marks.json")
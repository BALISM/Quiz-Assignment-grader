import os
from dotenv import load_dotenv
from google import genai

load_dotenv()
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

# Path to one scanned MCQ answer sheet
image_path = "sample_sheet.jpg"

with open(image_path, "rb") as f:
    image_bytes = f.read()

answer_key = """
Q1: B
Q2: D
Q3: A
Q4: C
Q5: B
"""

prompt = f"""
This image is a student's MCQ answer sheet. It contains a roll number and 
marked answers for each question.

Answer key:
{answer_key}

Read the roll number and the option the student marked for each question.
Compare against the answer key and compute the score.

Return ONLY valid JSON in this exact format, no extra text:
{{
  "roll_no": "string",
  "answers": {{"Q1": "B", "Q2": "A", ...}},
  "score": number,
  "total": number
}}
"""

response = client.models.generate_content(
    model="gemini-3.5-flash",
    contents=[
        prompt,
        {"mime_type": "image/jpeg", "data": image_bytes},
    ],
)

print(response.text)
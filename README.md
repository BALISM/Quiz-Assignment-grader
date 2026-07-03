# Quiz Grader — AI Assignment & MCQ Marker 🤖📊

A web-based AI grading tool that automates the tedious task of checking handwritten assignment marks and MCQ bubble sheets. Powered by the **Google Gemini 2.5 Flash Vision Model**, it reads scanned student papers, matches them to an Excel roster, and automatically fills in the grades.

## 🌟 Features

*   **📝 Assignment Marks Mode:** Upload an Excel roster and photos of handwritten marks sheets. The AI will extract every student's roll number and their corresponding score, matching them robustly to your class roster, and writing them directly into a selected Excel column.
*   **📋 Quiz MCQ Mode:** Upload a single PDF containing scanned MCQ bubble/OMR sheets (one per student). Provide an answer key in the UI, and the AI will extract the filled options, calculate the marks, and write the final scores to a "Quiz" sheet in your Excel file.
*   **👁️ Interactive Preview:** Before any changes are written to your Excel file, the app presents a clean, interactive table where you can review the AI's extractions, manually edit roll numbers or marks, and see an expandable breakdown of correct/incorrect answers for MCQs.
*   **✨ Modern Interface:** A stunning, glassmorphism UI with a smooth Aurora background, responsive drag-and-drop zones, and clear visual indicators for successful/failed matches.

## 🛠️ Technology Stack

*   **Backend:** Python, Flask
*   **AI Vision & OCR:** Google `genai` SDK (Gemini 2.5 Flash)
*   **PDF Processing:** `PyMuPDF` (fitz) for high-resolution page extraction without external system dependencies like Ghostscript.
*   **Excel Operations:** `openpyxl`
*   **Frontend:** Vanilla JS, CSS with modern properties (CSS grid, flexbox, backdrop-filter), Google Fonts (Outfit, Plus Jakarta Sans).

## 🚀 Quickstart (Local Development)

### Prerequisites
*   Python 3.10+
*   A Google Gemini API Key. Get one for free from Google AI Studio.

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/quiz-grader.git
   cd quiz-grader
   ```

2. **Set up a virtual environment:**
   ```bash
   python -m venv venv
   source venv/bin/activate  # On Windows use: venv\Scripts\activate
   ```

3. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

4. **Environment Variables:**
   Create a `.env` file in the root directory and add your Gemini API Key:
   ```env
   GEMINI_API_KEY=your_api_key_here
   FLASK_SECRET_KEY=a_secure_random_string_here
   ```

5. **Run the Application:**
   ```bash
   python app.py
   ```
   Open your browser and navigate to `http://127.0.0.1:5000`.

## 📂 Excel File Requirements

To use this tool effectively, your Excel roster needs specific sheet names:
*   **Assignment Mode:** Requires a sheet named **"Assignment"**. Roll numbers must be in column `B`, and student names in column `C`, starting from row `5`.
*   **MCQ Quiz Mode:** Requires a sheet named **"Quiz"**. It uses the exact same format (Roll numbers in `B`, Names in `C`, starting from row `5`).

## ☁️ Deployment

This app is ready to be deployed on platforms like **Render**, **Heroku**, or **PythonAnywhere**. 

For Render:
1. Push this repository to GitHub.
2. Create a new Web Service on Render linked to the repository.
3. Set the build command to `pip install -r requirements.txt`.
4. Set the start command to `gunicorn app:app`.
5. Add your `GEMINI_API_KEY` and `FLASK_SECRET_KEY` in the Environment Variables section.

---
*Powered by Gemini AI*

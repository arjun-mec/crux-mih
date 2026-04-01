# Cymonic 2.0: Meeting Intelligence Hub

Cymonic 2.0 is a premium AI-powered meeting analytics platform that extracts key decisions, action items, and insights from meeting transcripts. Built with a sleek, modern UI and powered by Gemini 3.1 Flash.

## ✨ Features

- **Intelligence Hub:** Detailed overview of meetings with executive summaries.
- **Decision Hub:** Centralized view of all strategic decisions across transcripts.
- **Chatbot Oracle:** Interactive RAG-based chat with source-grounded answers.
- **Export Capabilities:** High-fidelity PDF and CSV reports for sharing insights.
- **Multi-File Upload:** Intelligent cross-transcript deduplication and analysis.
- **Secure Auth:** Integrated with Firebase Authentication.

## 🛠️ Tech Stack

- **Frontend:** React, Vite, Tailwind CSS, Framer Motion.
- **Backend:** FastAPI (Python), Google GenAI SDK (Gemini 3.1).
- **Database/Auth:** Firebase Admin SDK.
- **Report Engine:** ReportLab.

## 🚀 Getting Started

### 1. Backend Setup
Navigate to the `backend/` directory.

1.  **Create a Virtual Environment:**
    ```bash
    python -m venv venv
    source venv/bin/activate  # On Windows: venv\Scripts\activate
    ```
2.  **Install Dependencies:**
    ```bash
    pip install -r requirements.txt
    ```
3.  **Environment Variables (`.env`):**
    Create a `.env` file in the `backend/` root:
    ```env
    GEMINI_API_KEY=your_gemini_api_key_here
    ```
4.  **Firebase Configuration:**
    Place your `firebase_credentials.json` in the `backend/` directory. This file is ignored by git for security.
5.  **Run Server:**
    ```bash
    uvicorn main:app --reload
    ```

### 2. Frontend Setup
Navigate to the `frontend/` directory.

1.  **Install Dependencies:**
    ```bash
    npm install
    ```
2.  **Run Development Server:**
    ```bash
    npm run dev
    ```

## 🔒 Security Note
- Never commit your `.env` or `firebase_credentials.json` files.
- The root `.gitignore` is pre-configured to ignore these sensitive assets.

## 📂 Project Structure
- `/backend`: FastAPI server, Gemini logic, and data processing.
- `/frontend`: React application with high-fidelity UI components.
- `/demo files`: Sample transcripts for testing.

---
Built with ❤️ by Antigravity

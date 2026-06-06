# Cymonic 2.0: Meeting Intelligence Hub

## The Problem
Organizations generate massive amounts of unstructured data during meetings, making it challenging to extract actionable insights, track strategic decisions, and manage cross-functional action items. Manually reviewing lengthy transcripts to find critical context or assigned tasks is inefficient and prone to human error.

## The Solution
Cymonic 2.0 is an AI-powered meeting analytics platform that automates the extraction of key decisions, action items, and executive summaries from meeting transcripts. It provides a centralized "Decision Hub" for tracking strategic choices and features a RAG-based "Chatbot Oracle" that delivers source-grounded answers to natural language queries about past meetings. Users can also export high-fidelity PDF and CSV reports to share insights effortlessly.

## Tech Stack
- **Programming languages:** Python, JavaScript
- **Frameworks:** React (with Vite), FastAPI, Tailwind CSS, Framer Motion
- **Databases:** Firebase (Firestore)
- **APIs or third-party tools:** Google GenAI API (Gemini 3.1 Flash), Firebase Admin SDK for Authentication, ReportLab (for PDF Generation)

## Setup Instructions

### 1. Backend Setup
Navigate to the `backend/` directory.

1. **Install dependencies:**
    ```bash
    python -m venv venv
    # On Windows: venv\Scripts\activate
    # On Mac/Linux: source venv/bin/activate
    
    pip install -r requirements.txt
    ```

    Ensure you configure your environment variables. Create a `.env` file in the `backend/` root:
    ```env
    GEMINI_API_KEY=your_gemini_api_key_here
    ```
    Also place your `firebase_credentials.json` file in the `backend/` directory for database and auth access.

2. **Run the project locally:**
    ```bash
    uvicorn main:app --reload
    ```

### 2. Frontend Setup
Navigate to the `frontend/` directory.

1. **Install dependencies:**
    ```bash
    npm install
    ```

2. **Run the project locally:**
    ```bash
    npm run dev
    ```

---
*Built with ❤️ by Antigravity*

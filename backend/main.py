import os
import uuid
import shutil
import json
import asyncio
import csv
import io
from datetime import datetime
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, UploadFile, File, Depends, Form, HTTPException, status, Query
from fastapi.responses import Response, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
import firebase_admin
from firebase_admin import credentials, auth as firebase_auth
from pydantic import BaseModel, Field

# SDK IMPORTS
from google import genai
from google.genai import types

# REPORTLAB IMPORTS FOR PDF GENERATION
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle

# --- PYDANTIC SCHEMAS ---
class Decision(BaseModel):
    summary: str = Field(description="A bold one line summary of the decision")
    context: str = Field(description="1-3 sentence snippet elaborating the decision and explaining the context")
    source_file: Optional[str] = Field(description="The source filename of the transcript", default=None)
    source_index: Optional[int] = Field(description="The 1-based index of the source transcript", default=None)

class Action(BaseModel):
    assignee: str = Field(description="Assignee (Who)")
    task: str = Field(description="Task (What)")
    deadline: str = Field(description="Deadline (By When) text.")
    status: str = Field(description="Must be one of: Pending, In progress, In review, Completed.")
    source_file: Optional[str] = Field(description="The source filename of the transcript", default=None)
    source_index: Optional[int] = Field(description="The 1-based index of the source transcript", default=None)

class TranscriptDetail(BaseModel):
    filename: str
    meeting_date: str
    duration: str
    participant_count: int
    executive_summary: str
    decisions: List[Decision]
    actions: List[Action]

class OverallMeetingDetails(BaseModel):
    meeting_heading: str
    overall_executive_summary: str
    location: str
    decisions: List[Decision]
    actions: List[Action]

class ContentPart(BaseModel):
    text: str

class ContentItem(BaseModel):
    role: str
    parts: List[ContentPart]

class ChatRequest(BaseModel):
    message: str
    history: List[ContentItem] = [] 

class UpdateMeetingRequest(BaseModel):
    meeting_heading: Optional[str] = None
    location: Optional[str] = None
    meeting_date: Optional[str] = None

# --- NEW REVISED: SENTIMENT ANALYSIS SCHEMAS ---

class SpeakerAxes(BaseModel):
    speaker: str = Field(description="The unique name of the speaker")
    alignment: int = Field(description="Score 0-100: Agreed, validated points, consensus.")
    pushback: int = Field(description="Score 0-100: Challenged assumptions constructively.")
    enthusiasm: int = Field(description="Score 0-100: Positive, motivated, celebratory.")
    frustration: int = Field(description="Score 0-100: Annoyance, negative tension.")
    action_focus: int = Field(description="Score 0-100: Assigned tasks, drove to conclusion.")

class OverallSentiment(BaseModel):
    vibe_score: int = Field(description="Overall vibe score out of 100 for the ENTIRE meeting")
    tagline: str = Field(description="A short 3-6 word tagline for the meeting vibe (e.g. 'Highly Collaborative & Energetic')")
    went_well: str = Field(description="What went well across the entire meeting")
    improvements: str = Field(description="Areas for improvement across the entire meeting")
    speaker_profiles: List[SpeakerAxes] = Field(description="Spider chart scoring for every unique speaker across all transcripts")

class DialogueSentiment(BaseModel):
    speaker: str = Field(description="The person who spoke")
    text: str = Field(description="Group consecutive lines by the same speaker with the same sentiment into a single text block.")
    sentiment: str = Field(description="Strictly one of: Consensus, Excitement, Conflict, Frustration, Hesitation, Informational, Directing")
    active_score: float = Field(default=0.0, description="Will be calculated mathematically by backend via sliding window.")

class TranscriptSentiment(BaseModel):
    filename: str = Field(default="unknown")
    vibe_score: int = Field(description="Vibe score out of 100 for THIS specific transcript")
    tagline: str = Field(description="A short 3-6 word tagline for THIS specific transcript")
    went_well: str = Field(description="What went well in this specific transcript")
    improvements: str = Field(description="Areas for improvement in this specific transcript")
    dialogues: List[DialogueSentiment] = Field(description="Line by line (or grouped) dialogue analysis")

class SentimentAnalysisResult(BaseModel):
    overall: OverallSentiment
    transcripts: List[TranscriptSentiment]

# --- INITIALIZATION ---
load_dotenv()

# Robust API Key Handling
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
if GEMINI_API_KEY:
    client = genai.Client(api_key=GEMINI_API_KEY)
else:
    client = None
    print("WARNING: GEMINI_API_KEY not found in environment. Gemini features will be disabled.")

# Dynamic CORS Origins
raw_origins = os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
ALLOWED_ORIGINS = [orig.strip() for orig in raw_origins.split(",") if orig.strip()]

try:
    firebase_admin.get_app()
except ValueError:
    try:
        if os.path.exists('firebase_credentials.json'):
            cred = credentials.Certificate('firebase_credentials.json')
            firebase_admin.initialize_app(cred)
        else:
            firebase_admin.initialize_app()
    except Exception as e:
        print(f"Warning: Firebase Admin init failed: {e}")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

security = HTTPBearer()

def get_current_user(cred: HTTPAuthorizationCredentials = Depends(security)):
    try:
        decoded_token = firebase_auth.verify_id_token(cred.credentials)
        return decoded_token
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid authentication credentials: {e}",
            headers={"WWW-Authenticate": "Bearer"},
        )

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

# --- UTILITIES ---

async def generate_with_backoff(prompt_or_contents, config=None, model_name="gemini-3.1-flash-lite-preview", response_schema=None, max_retries=5):
    base_delay = 2
    for attempt in range(max_retries):
        try:
            if not config:
                config = types.GenerateContentConfig(response_mime_type="application/json")
            if response_schema:
                config.response_schema = response_schema
            
            response = await client.aio.models.generate_content(
                model=model_name,
                contents=prompt_or_contents,
                config=config
            )
            return response
        except Exception as e:
            err_str = str(e).lower()
            if any(code in err_str for code in ["429", "resource_exhausted", "quota", "too many requests", "503", "unavailable"]):
                if attempt == max_retries - 1:
                    raise e
                wait_time = base_delay * (2 ** attempt)
                print(f"Gemini API Exception (possibly Rate Limit or Overload). Attempt {attempt+1}/{max_retries}. Retrying in {wait_time}s...")
                await asyncio.sleep(wait_time)
            else:
                raise e

def calculate_active_sentiment(dialogues: List[dict]):
    """
    Calculates active sentiment mathematically using a sliding window.
    Weights map the categorical sentiment to a numeric impact.
    Outputs a score mapped perfectly between -100 to +100.
    """
    # Weight Dictionary (Max positive = 2, Max negative = -2)
    weights = {
        "excitement": 2.0,
        "consensus": 1.0,
        "informational": 0.0,
        "directing": 0.0,
        "hesitation": -0.5,
        "conflict": -1.0,
        "frustration": -2.0
    }
    
    # We use a trailing window size of 3 (current line + 2 previous lines) to smooth the curve.
    window_size = 3 
    
    for idx, d in enumerate(dialogues):
        start = max(0, idx - window_size + 1)
        window = dialogues[start:idx+1]
        
        weight_sum = 0
        for wd in window:
            sentiment_key = wd.get("sentiment", "").lower()
            weight_sum += weights.get(sentiment_key, 0.0)
            
        average_weight = weight_sum / len(window)
        
        # Max weight is 2.0. So (average_weight / 2.0) gives a ratio from -1.0 to 1.0
        # Multiply by 100 to get a score from -100 to +100
        score = (average_weight / 2.0) * 100
        
        # Add the active score into the dictionary
        d["active_score"] = round(score, 1)

    return dialogues

# --- ENDPOINTS ---

@app.get("/")
def read_root():
    return {"message": "Meeting Intelligence Hub API"}

@app.get("/api/meetings")
async def list_meetings(user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    user_dir = os.path.join(UPLOAD_DIR, user_uid)
    if not os.path.exists(user_dir):
        return {"meetings": []}
    
    meetings = []
    for meeting_id in os.listdir(user_dir):
        meeting_dir_path = os.path.join(user_dir, meeting_id)
        if not os.path.isdir(meeting_dir_path):
            continue
        metadata_path = os.path.join(meeting_dir_path, 'metadata.json')
        if os.path.exists(metadata_path):
            with open(metadata_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
                tds = data.get("transcript_details", [])
                twc = sum(td.get("word_count", 0) for td in tds if isinstance(td, dict))

                meetings.append({
                    "meeting_id": meeting_id,
                    "heading": data.get("overall_meeting_details", {}).get("meeting_heading", "Untitled Meeting"),
                    "date": data.get("overall_meeting_details", {}).get("meeting_date", "Unknown Date"),
                    "total_word_count": twc
                })
    return {"meetings": meetings}

@app.get("/api/meeting/{meeting_id}")
async def get_meeting(meeting_id: str, user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    metadata_path = os.path.join(meeting_dir, 'metadata.json')
    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Meeting not found or access denied")
    with open(metadata_path, 'r', encoding='utf-8') as f:
        return json.load(f)

@app.patch("/api/meeting/{meeting_id}")
async def update_meeting(meeting_id: str, request: UpdateMeetingRequest, user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    metadata_path = os.path.join(meeting_dir, 'metadata.json')
    
    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Meeting not found or access denied")
        
    with open(metadata_path, 'r', encoding='utf-8') as f:
        metadata = json.load(f)
    
    if "overall_meeting_details" not in metadata:
        metadata["overall_meeting_details"] = {}

    if request.meeting_heading is not None:
        metadata["overall_meeting_details"]["meeting_heading"] = request.meeting_heading
    if request.location is not None:
        metadata["overall_meeting_details"]["location"] = request.location
    if request.meeting_date is not None:
        metadata["overall_meeting_details"]["meeting_date"] = request.meeting_date
        
    with open(metadata_path, 'w', encoding='utf-8') as f:
        json.dump(metadata, f, indent=2)
        
    return metadata

@app.get("/api/meeting/{meeting_id}/transcript/{filename}")
async def get_transcript(meeting_id: str, filename: str, user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    file_path = os.path.join(UPLOAD_DIR, user_uid, meeting_id, filename)
    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()
    return {"content": content}

@app.delete("/api/meeting/{meeting_id}")
async def delete_meeting(meeting_id: str, user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    if not os.path.exists(meeting_dir):
        raise HTTPException(status_code=404, detail="Meeting not found or access denied")
    
    metadata_path = os.path.join(meeting_dir, 'metadata.json')
    if os.path.exists(metadata_path):
        try:
            with open(metadata_path, 'r', encoding='utf-8') as f:
                metadata = json.load(f)
                store_name = metadata.get("file_search_store_name")
                if store_name and client:
                    try:
                        client.file_search_stores.delete(name=store_name)
                    except Exception as e:
                        print(f"Error deleting file search store: {e}")
        except Exception as e:
            print(f"Error reading metadata for deletion: {e}")

    shutil.rmtree(meeting_dir)
    return {"message": "Meeting deleted successfully"}

@app.post("/api/preview")
async def preview_files(files: List[UploadFile] = File(...), user: dict = Depends(get_current_user)):
    if not files:
        return {"error": "No files provided"}
    
    previews = {}
    for file in files:
        try:
            content = await file.read()
            text_content = content.decode('utf-8')
            previews[file.filename] = text_content[:500] + ("..." if len(text_content) > 500 else "")
        except Exception as e:
            previews[file.filename] = f"Error generating preview: {str(e)}"
    
    return {"previews": previews}


@app.post("/api/upload")
async def upload_files(files: List[UploadFile] = File(...), meeting_id: Optional[str] = Form(None), user: dict = Depends(get_current_user)):
    if not files:
        return {"error": "No files provided"}
        
    user_uid = user['uid']
    if not meeting_id:
        meeting_id = str(uuid.uuid4())
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    os.makedirs(meeting_dir, exist_ok=True)
    
    saved_files = []
    file_paths = []
    for file in files:
        file_path = os.path.join(meeting_dir, file.filename)
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        saved_files.append(file.filename)
        file_paths.append(file_path)
        
    if not client:
        return {
            "message": "Upload successful, but Gemini processing skipped due to missing API key.", 
            "meeting_id": meeting_id, 
            "files_saved": saved_files
        }

    file_search_store_name = None
    try:
        store = client.file_search_stores.create(
            config={'display_name': f'meeting-{meeting_id}'}
        )
        file_search_store_name = store.name
        
        for fp, fname in zip(file_paths, saved_files):
            client.file_search_stores.upload_to_file_search_store(
                file_search_store_name=file_search_store_name,
                file=fp,
                config={'display_name': fname}
            )
    except Exception as e:
        print(f"File Search Store Error: {e}")

    model_name = "gemini-3.1-flash-lite-preview"
    
    all_transcripts_data = []
    word_counts = {}
    for fp, fname in zip(file_paths, saved_files):
        with open(fp, 'r', encoding='utf-8') as f:
            content = f.read()
            all_transcripts_data.append((fname, content))
            word_counts[fname] = len(content.split())

    MAX_FILES_PER_BATCH = 4
    MAX_CHARS_PER_BATCH = 750000

    batches = []
    current_batch = []
    current_chars = 0

    for fname, content in all_transcripts_data:
        if current_batch and (len(current_batch) >= MAX_FILES_PER_BATCH or current_chars + len(content) > MAX_CHARS_PER_BATCH):
            batches.append(current_batch)
            current_batch = [(fname, content)]
            current_chars = len(content)
        else:
            current_batch.append((fname, content))
            current_chars += len(content)
    
    if current_batch:
        batches.append(current_batch)

    async def process_batch(batch_list):
        transcripts_text = ""
        for fname, content in batch_list:
            safe_content = content[:MAX_CHARS_PER_BATCH]
            transcripts_text += f"\n\n--- Start of {fname} ---\n{safe_content}\n--- End of {fname} ---\n"
            
        prompt = f"""
        Analyze the following meeting transcripts. For EACH transcript, extract the details strictly matching the provided JSON schema requirements.
        
        Rules:
        1. 'decisions': Extract all strategic decisions made. Do not duplicate decisions. 
           - 'summary': A bold one line summary
           - 'context': 1-3 sentence snippet elaborating
        2. 'actions': Extract all assigned tasks.
           - 'assignee': Assignee (Who)
           - 'task': Task (What)
           - 'deadline': Deadline (By When). You MUST provide an exact date in YYYY-MM-DD format. Resolve relative mentions based on context. DO NOT return strings like "Thursday Afternoon".
           - 'status': One of exactly "Pending", "In progress", "In review", "Completed"

        Transcripts:
        {transcripts_text}
        """
        try:
            resp = await generate_with_backoff(prompt, response_schema=list[TranscriptDetail])
            return json.loads(resp.text)
        except Exception as e:
            print(f"Error processing batch: {e}")
            return [{"filename": fname, "error": str(e)} for fname, _ in batch_list]

    tasks = [process_batch(b) for b in batches]
    batch_results = await asyncio.gather(*tasks)

    details_map = {}
    for res in batch_results:
        if isinstance(res, list):
            for detail in res:
                if isinstance(detail, dict) and "filename" in detail:
                    details_map[detail["filename"]] = detail

    transcript_details = []
    for fname in saved_files:
        detail = details_map.get(fname, {"error": "Failed to parse"})
        if "error" not in detail:
            detail["word_count"] = word_counts.get(fname, 0)
        transcript_details.append(detail)

    overall_meeting_details = {}
    try:
        if transcript_details:
            for i, td in enumerate(transcript_details):
                if "decisions" in td:
                    for d in td["decisions"]:
                        d["source_file"] = saved_files[i]
                        d["source_index"] = i + 1
                if "actions" in td:
                    for a in td["actions"]:
                        a["source_file"] = saved_files[i]
                        a["source_index"] = i + 1
            
            combined_summaries = json.dumps(transcript_details, indent=2)
            
            overall_prompt = f"""
            Analyze the following extracted meeting details from individual transcripts. Combining the information from all of them, extract the following overall details adhering strictly to the structured schema:
            
            1. meeting_heading: A suitable heading for the overall meeting.
            2. overall_executive_summary: An executive summary capturing the main points discussed across the entire meeting.
            3. location: The location of the meeting.
            4. decisions: Provide a single, unified list of all decisions across all transcripts, deduplicating any overlapping decisions. PRESERVE 'source_file' and 'source_index' EXACTLY as provided for each item.
            5. actions: Provide a single, unified list of all assigned tasks across all transcripts, deduplicating any overlapping tasks. PRESERVE 'source_file' and 'source_index' EXACTLY as provided for each item.

            Extracted Transcript Details:
            {combined_summaries}
            """
            
            resp = await generate_with_backoff(overall_prompt, response_schema=OverallMeetingDetails)
            overall_meeting_details = json.loads(resp.text)
    except Exception as e:
        print(f"Error processing overall meeting: {e}")
        overall_meeting_details = {"error": str(e)}

    metadata = {
        "message": "Upload and processing successful", 
        "owner_uid": user_uid,
        "meeting_id": meeting_id, 
        "files_saved": saved_files,
        "transcript_details": transcript_details,
        "overall_meeting_details": overall_meeting_details,
        "file_search_store_name": file_search_store_name
    }

    metadata_path = os.path.join(meeting_dir, "metadata.json")
    with open(metadata_path, "w", encoding='utf-8') as f:
        json.dump(metadata, f, indent=2)

    return metadata

@app.post("/api/meeting/{meeting_id}/chat")
async def chat_with_meeting(meeting_id: str, request: ChatRequest, user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    metadata_path = os.path.join(meeting_dir, 'metadata.json')
    
    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Meeting not found or access denied")
        
    with open(metadata_path, 'r', encoding='utf-8') as f:
        metadata = json.load(f)
        
    store_name = metadata.get("file_search_store_name")
    if not store_name:
        raise HTTPException(status_code=400, detail="File search store not found for this meeting")
        
    if not client:
        raise HTTPException(status_code=500, detail="Gemini client not initialized")
        
    try:
        system_prompt = """You are a helpful meeting assistant. Answer questions using ONLY information from the provided meeting transcripts.

MANDATORY CITATION RULES:
- After EVERY sentence that contains factual information from the transcripts, you MUST include a citation number in square brackets, like [1], [2], etc.
- Number the citations sequentially (starting from 1) based on the source passages you retrieve and use.
- If one sentence draws from multiple sources, include all relevant numbers, e.g. [1][3].
- Every factual claim MUST have at least one citation. Never omit citations.
- Do NOT explain the citation system to the user. Just use it naturally.

Example response format:
"The project deadline was set to next Thursday [1]. Sarah raised concerns about the timeline [2], but the team agreed to proceed [1][3]."
"""

        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            tools=[
                types.Tool(
                    file_search=types.FileSearch(
                        file_search_store_names=[store_name]
                    )
                )
            ]
        )
        
        contents = []
        if request.history:
            for item in request.history:
                contents.append(
                    types.Content(
                        role=item.role,
                        parts=[types.Part(text=part.text) for part in item.parts]
                    )
                )
        
        contents.append(types.Content(role="user", parts=[types.Part(text=request.message)]))

        response = await generate_with_backoff(contents, config=config)
        
        answer_text = response.text
        
        # --- Build citations from grounding_chunks ---
        citations = []
        
        if response.candidates and response.candidates[0].grounding_metadata:
            gm = response.candidates[0].grounding_metadata
            chunks = gm.grounding_chunks or []
            
            for idx, chunk in enumerate(chunks):
                title = "Source"
                snippet = ""
                
                if chunk.retrieved_context:
                    title = chunk.retrieved_context.title or "Source"
                    snippet = getattr(chunk.retrieved_context, 'text', None) or ""
                elif chunk.web:
                    title = chunk.web.title or "Web Source"
                
                citations.append({
                    "number": idx + 1,
                    "title": title,
                    "snippet": snippet
                })
        
        return {
            "text": answer_text,
            "citations": citations
        }
    except Exception as e:
        print(f"Error in chat endpoint: {str(e)}")
        err_str = str(e).lower()
        if "429" in err_str or "resource_exhausted" in err_str:
            raise HTTPException(status_code=429, detail="The Intelligence Hub is reaching its capacity limits. Retrying...")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/meeting/{meeting_id}/chat/history")
async def get_chat_history(meeting_id: str, user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    chatbot_path = os.path.join(meeting_dir, 'chatbot.json')
    if os.path.exists(chatbot_path):
        with open(chatbot_path, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {"messages": []}

@app.put("/api/meeting/{meeting_id}/chat/history")
async def save_chat_history(meeting_id: str, request: Dict[str, Any], user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    chatbot_path = os.path.join(meeting_dir, 'chatbot.json')
    
    if not os.path.exists(meeting_dir):
        raise HTTPException(status_code=404, detail="Meeting not found")
        
    with open(chatbot_path, 'w', encoding='utf-8') as f:
        json.dump(request, f, indent=2)
    return {"status": "success"}

@app.delete("/api/meeting/{meeting_id}/chat/history")
async def clear_chat_history(meeting_id: str, user: dict = Depends(get_current_user)):
    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    chatbot_path = os.path.join(meeting_dir, 'chatbot.json')
    
    if os.path.exists(chatbot_path):
        os.remove(chatbot_path)
    return {"status": "success", "message": "Chat history cleared"}

# --- NEW REVISED ON-DEMAND SENTIMENT ANALYSIS ENDPOINT ---

@app.post("/api/meeting/{meeting_id}/sentiment", response_model=SentimentAnalysisResult)
async def analyze_sentiment(
    meeting_id: str, 
    force: bool = Query(False, description="Set to true to recalculate sentiment even if it exists"),
    user: dict = Depends(get_current_user)
):
    if not client:
        raise HTTPException(status_code=500, detail="Gemini API is not configured.")

    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    metadata_path = os.path.join(meeting_dir, 'metadata.json')
    
    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Meeting not found or access denied")
        
    with open(metadata_path, 'r', encoding='utf-8') as f:
        metadata = json.load(f)

    # 1. Return cached version if it exists and 'force' is false
    if not force and "sentiment_analysis" in metadata:
        return metadata["sentiment_analysis"]

    files_saved = metadata.get("files_saved", [])
    if not files_saved:
        raise HTTPException(status_code=400, detail="No transcript files found for this meeting.")

    # Concurrency limiter to protect API quotas
    semaphore = asyncio.Semaphore(2)

    # PROCESS 2: PER TRANSCRIPT BASIS
    async def process_transcript_sentiment(fname: str) -> dict:
        file_path = os.path.join(meeting_dir, fname)
        with open(file_path, 'r', encoding='utf-8') as file:
            content = file.read()
            safe_content = content[:500000] # Safe boundary

        prompt = f"""
        Analyze the following individual meeting transcript.
        
        Part 1: Transcript Review
        Provide a vibe_score (0-100) specifically for THIS transcript.
        Provide a short tagline (3-6 words) for the vibe of THIS transcript.
        Summarize what went well and areas for improvement in THIS transcript.

        Part 2: Dialogue Analysis
        Go through the transcript line by line. Group consecutive lines spoken by the SAME person with the SAME overall sentiment into a single text block to save space.
        Categorize the sentiment of each dialogue block strictly into one of these:
        - Consensus (Acknowledging a point, validating an idea, or finalizing a decision)
        - Excitement (High energy, celebrating wins, or strong motivation)
        - Conflict (Healthy disagreement, challenging an assumption, or pointing out flaws)
        - Frustration (Unhealthy friction, repeated arguments, or annoyance)
        - Hesitation (Expressing doubt, lack of clarity, or stalling)
        - Informational (Standard status updates, sharing data, or setting agendas)
        - Directing (Assigning tasks or establishing next steps)
        
        Transcript filename: {fname}
        Transcript Text:
        {safe_content}
        """
        async with semaphore:
            try:
                resp = await generate_with_backoff(prompt, response_schema=TranscriptSentiment)
                result = json.loads(resp.text)
                result["filename"] = fname
                
                # Apply Python Mathematical calculation for Active Sentiment
                if "dialogues" in result and isinstance(result["dialogues"], list):
                    result["dialogues"] = calculate_active_sentiment(result["dialogues"])

                return result
            except Exception as e:
                print(f"Failed sentiment analysis for {fname}: {e}")
                return {
                    "filename": fname,
                    "vibe_score": 0, "tagline": "Analysis Failed",
                    "went_well": "", "improvements": "", "dialogues": []
                }

    # Execute per-transcript analysis concurrently
    sentiment_tasks = [process_transcript_sentiment(fname) for fname in files_saved]
    transcript_results = await asyncio.gather(*sentiment_tasks)

    # PROCESS 1: OVERALL MEETING BASIS
    all_transcripts_text = ""
    for fname in files_saved:
        file_path = os.path.join(meeting_dir, fname)
        with open(file_path, 'r', encoding='utf-8') as file:
            all_transcripts_text += f"\n\n--- Transcript: {fname} ---\n{file.read()[:300000]}" 

    overall_prompt = f"""
    You are evaluating team dynamics across an ENTIRE meeting, which consists of the transcripts below.
    
    1. Overall Meeting Vibe:
       - Give an overall vibe score (0-100) for the whole meeting.
       - A short 3-6 word tagline for the entire meeting.
       - What went well across the board.
       - Areas for improvement across the board.

    2. Speaker Profiles (Spider Chart):
       - Identify ALL unique speakers across ALL transcripts.
       - For EACH unique speaker, evaluate their combined dialogue and score them strictly from 0 to 100 on these 5 axes:
         * Alignment: Agreed, validated points, consensus. (High = team player).
         * Pushback: Challenged assumptions constructively. (High = critical thinker).
         * Enthusiasm: Positive, motivated, celebratory. (High = engaged).
         * Frustration: Annoyance, negative tension. (High = irritated).
         * Action_focus: Assigned tasks, drove to conclusion. (High = project manager).

    Meeting Transcripts:
    {all_transcripts_text}
    """

    overall_result = {
        "vibe_score": 0, "tagline": "Analysis Failed",
        "went_well": "", "improvements": "", "speaker_profiles": []
    }
    
    try:
        resp = await generate_with_backoff(overall_prompt, response_schema=OverallSentiment)
        overall_result = json.loads(resp.text)
    except Exception as e:
        print(f"Failed to calculate overall sentiment: {e}")

    # Combine into final structure
    final_analysis = {
        "overall": overall_result,
        "transcripts": transcript_results
    }

    # Save to cache
    metadata["sentiment_analysis"] = final_analysis
    with open(metadata_path, "w", encoding='utf-8') as f:
        json.dump(metadata, f, indent=2)

    return final_analysis

# --- EXPORT ENDPOINT CONTINUED (UNCHANGED) ---
@app.get("/api/meeting/{meeting_id}/export")
async def export_meeting_data(
    meeting_id: str, 
    format: str = Query("pdf", description="Export format: 'pdf' or 'csv'"),
    user: dict = Depends(get_current_user)
):
    user_uid = user['uid']
    meeting_dir = os.path.join(UPLOAD_DIR, user_uid, meeting_id)
    metadata_path = os.path.join(meeting_dir, 'metadata.json')
    
    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Meeting not found or access denied")
        
    with open(metadata_path, 'r', encoding='utf-8') as f:
        data = json.load(f)

    overall = data.get("overall_meeting_details", {})
    heading = overall.get("meeting_heading", "Meeting_Export")
    decisions = overall.get("decisions", [])
    actions = overall.get("actions", [])
    
    safe_heading = "".join([c if c.isalnum() else "_" for c in heading])

    if format.lower() == "csv":
        output = io.StringIO()
        writer = csv.writer(output)
        
        # Metadata Header
        writer.writerow(["CRUX HQ - MEETING INTELLIGENCE EXPORT"])
        writer.writerow(["Meeting Title", heading])
        writer.writerow(["Export Date", datetime.now().strftime("%B %d, %Y %H:%M")])
        writer.writerow([])
        
        # --- SECTION 1: KEY DECISIONS ---
        writer.writerow(["SECTION 1: KEY STRATEGIC DECISIONS"])
        writer.writerow(["#", "Decision Summary", "Context & Rationale", "Source File"])
        if decisions:
            for i, d in enumerate(decisions, 1):
                writer.writerow([
                    i, 
                    d.get("summary", ""), 
                    d.get("context", ""),
                    d.get("source_file", "N/A")
                ])
        else:
            writer.writerow(["No strategic decisions recorded."])
            
        writer.writerow([])
        writer.writerow([])
        
        # --- SECTION 2: ACTION ITEMS ---
        writer.writerow(["SECTION 2: ACTION ITEMS & TASKS"])
        writer.writerow(["#", "Task Description", "Assignee", "Status", "Deadline", "Source File"])
        if actions:
            for i, a in enumerate(actions, 1):
                writer.writerow([
                    i, 
                    a.get("task", ""), 
                    a.get("assignee", "Unassigned"), 
                    a.get("status", "Pending"), 
                    a.get("deadline", "No Date"),
                    a.get("source_file", "N/A")
                ])
        else:
            writer.writerow(["No action items extracted."])

        csv_content = output.getvalue()
        output.close()
        return Response(
            content=csv_content,
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={safe_heading}_Export.csv"}
        )
        
    elif format.lower() == "pdf":
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=letter, rightMargin=72, leftMargin=72, topMargin=72, bottomMargin=72)
        elements = []
        styles = getSampleStyleSheet()
        
        title_style = ParagraphStyle(
            'CustomTitle', parent=styles['Heading1'], fontSize=20, leading=24, 
            textColor=colors.HexColor("#003265"), spaceAfter=6, fontName="Helvetica-Bold"
        )
        subtitle_style = ParagraphStyle(
            'CustomSub', parent=styles['Normal'], fontSize=10, textColor=colors.gray, 
            spaceAfter=24, fontName="Helvetica"
        )
        heading2_style = ParagraphStyle(
            'CustomH2', parent=styles['Heading2'], fontSize=14, textColor=colors.HexColor("#003265"), 
            spaceAfter=12, spaceBefore=18, fontName="Helvetica-Bold"
        )
        cell_style = ParagraphStyle('CellStyle', parent=styles['Normal'], fontSize=9, leading=12, fontName="Helvetica")
        cell_bold = ParagraphStyle('CellBold', parent=styles['Normal'], fontSize=9, leading=12, fontName="Helvetica-Bold")

        elements.append(Paragraph(heading, title_style))
        elements.append(Paragraph(f"Strategic Decisions & Action Items Hub • Exported {datetime.now().strftime('%B %d, %Y')}", subtitle_style))

        def create_styled_table(data_matrix, col_widths):
            t = Table(data_matrix, colWidths=col_widths, repeatRows=1)
            t.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#003265")),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
                ('ALIGN', (0, 0), (-1, 0), 'LEFT'),
                ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
                ('FONTSIZE', (0, 0), (-1, 0), 10),
                ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
                ('TOPPADDING', (0, 0), (-1, 0), 12),
                ('BACKGROUND', (0, 1), (-1, -1), colors.white),
                ('TEXTCOLOR', (0, 1), (-1, -1), colors.black),
                ('ALIGN', (0, 1), (-1, -1), 'LEFT'),
                ('FONTNAME', (0, 1), (-1, -1), 'Helvetica'),
                ('FONTSIZE', (0, 1), (-1, -1), 9),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('BOTTOMPADDING', (0, 1), (-1, -1), 10),
                ('TOPPADDING', (0, 1), (-1, -1), 10),
                ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
            ]))
            return t

        printable_width = 468 

        if decisions:
            elements.append(Paragraph("Key Decisions", heading2_style))
            dec_data = [["Summary", "Context"]]
            for d in decisions:
                summary = Paragraph(d.get("summary", ""), cell_bold)
                context = Paragraph(d.get("context", ""), cell_style)
                dec_data.append([summary, context])
            dec_table = create_styled_table(dec_data, [printable_width * 0.35, printable_width * 0.65])
            elements.append(dec_table)
            elements.append(Spacer(1, 10))

        if actions:
            elements.append(Paragraph("Action Items", heading2_style))
            act_data = [["Assignee", "Task Description", "Status", "Deadline"]]
            for a in actions:
                assignee = Paragraph(a.get("assignee", "Unassigned"), cell_bold)
                task = Paragraph(a.get("task", ""), cell_style)
                status = Paragraph(a.get("status", "Pending"), cell_style)
                deadline = Paragraph(a.get("deadline", "No Date"), cell_style)
                act_data.append([assignee, task, status, deadline])
            act_table = create_styled_table(act_data, [printable_width * 0.18, printable_width * 0.52, printable_width * 0.15, printable_width * 0.15])
            elements.append(act_table)

        doc.build(elements)
        pdf_content = buffer.getvalue()
        buffer.close()

        return Response(
            content=pdf_content,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename={safe_heading}_Export.pdf"}
        )
    else:
        raise HTTPException(status_code=400, detail="Invalid format. Use 'pdf' or 'csv'.")
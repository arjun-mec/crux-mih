import os
import uuid
import shutil
import json
import asyncio
import csv
import io
from datetime import datetime
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, Depends, Form, HTTPException, status, Query
from fastapi.responses import Response, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
import firebase_admin
from firebase_admin import credentials, auth as firebase_auth
from pydantic import BaseModel, Field

# NEW SDK IMPORTS
from google import genai
from google.genai import types

# REPORTLAB IMPORTS FOR PDF GENERATION
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch

# --- PYDANTIC SCHEMAS ---
class Decision(BaseModel):
    summary: str = Field(description="A bold one line summary of the decision")
    context: str = Field(description="1-3 sentence snippet elaborating the decision and explaining the context")
    source_file: Optional[str] = Field(description="The source filename of the transcript", default=None)
    source_index: Optional[int] = Field(description="The 1-based index of the source transcript", default=None)

class Action(BaseModel):
    assignee: str = Field(description="Assignee (Who)")
    task: str = Field(description="Task (What)")
    deadline: str = Field(description="Deadline (By When) text. We will handle badge colors in frontend.")
    status: str = Field(description="Must be one of: Pending, In progress, In review, Completed.")
    source_file: Optional[str] = Field(description="The source filename of the transcript", default=None)
    source_index: Optional[int] = Field(description="The 1-based index of the source transcript", default=None)

class TranscriptDetail(BaseModel):
    filename: str = Field(description="The exact filename of the transcript being analyzed")
    meeting_date: str
    duration: str
    participant_count: int
    executive_summary: str
    decisions: List[Decision]
    actions: List[Action]

class OverallMeetingDetails(BaseModel):
    meeting_heading: str = Field(description="A suitable heading for the overall meeting.")
    overall_executive_summary: str = Field(description="An executive summary capturing the main points discussed across the entire meeting.")
    location: str = Field(description="The location of the meeting (string, use 'Unknown' if not found).")
    decisions: List[Decision] = Field(description="A single, unified list of all decisions across all transcripts, deduplicated.")
    actions: List[Action] = Field(description="A single, unified list of all assigned tasks across all transcripts, deduplicated.")

class ContentPart(BaseModel):
    text: str

class ContentItem(BaseModel):
    role: str = Field(description="Must be 'user' or 'model'")
    parts: List[ContentPart]

class ChatRequest(BaseModel):
    message: str
    history: List[ContentItem] = [] 

class UpdateMeetingRequest(BaseModel):
    meeting_heading: Optional[str] = None
    location: Optional[str] = None
    meeting_date: Optional[str] = None

# --- INITIALIZATION ---
load_dotenv()

# Initialize Gemini Client
api_key = os.environ.get("GEMINI_API_KEY")
client = genai.Client(api_key=api_key) if api_key else None

# Initialize Firebase Admin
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
        print(f"Warning: Firebase Admin initialization failed. Ensure credentials are set: {e}")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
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
    
    # Optional: Delete file search store if it exists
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

# --- NEW: EXPORT ENDPOINT ---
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
        
        # Meta Header
        writer.writerow(["Meeting Intelligence Hub Export"])
        writer.writerow(["Meeting:", heading])
        writer.writerow(["Date Exported:", datetime.now().strftime("%Y-%m-%d %H:%M")])
        writer.writerow([])
        
        # We consolidate them into a clean, uniform 5-column layout
        writer.writerow(["Category", "Item / Task / Summary", "Detail / Context / Assignee", "Status", "Deadline"])
        
        for d in decisions:
            writer.writerow(["Key Decision", d.get("summary", ""), d.get("context", ""), "N/A", "N/A"])
            
        for a in actions:
            writer.writerow(["Action Item", a.get("task", ""), a.get("assignee", "Unassigned"), a.get("status", "Pending"), a.get("deadline", "No Date")])

        csv_content = output.getvalue()
        output.close()
        
        return Response(
            content=csv_content,
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={safe_heading}_Export.csv"}
        )
        
    elif format.lower() == "pdf":
        buffer = io.BytesIO()
        # Document Setup (Letter size, standard 1-inch margins)
        doc = SimpleDocTemplate(buffer, pagesize=letter, rightMargin=72, leftMargin=72, topMargin=72, bottomMargin=72)
        elements = []
        
        # PDF Styles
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
        # Custom style for table cells to allow text wrapping
        cell_style = ParagraphStyle('CellStyle', parent=styles['Normal'], fontSize=9, leading=12, fontName="Helvetica")
        cell_bold = ParagraphStyle('CellBold', parent=styles['Normal'], fontSize=9, leading=12, fontName="Helvetica-Bold")

        # 1. Header Section
        elements.append(Paragraph(heading, title_style))
        elements.append(Paragraph(f"Strategic Decisions & Action Items Hub • Exported {datetime.now().strftime('%B %d, %Y')}", subtitle_style))

        # Helper function to generate standardized tables
        def create_styled_table(data_matrix, col_widths):
            t = Table(data_matrix, colWidths=col_widths, repeatRows=1)
            t.setStyle(TableStyle([
                # Header formatting
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#003265")),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
                ('ALIGN', (0, 0), (-1, 0), 'LEFT'),
                ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
                ('FONTSIZE', (0, 0), (-1, 0), 10),
                ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
                ('TOPPADDING', (0, 0), (-1, 0), 12),
                
                # Body formatting
                ('BACKGROUND', (0, 1), (-1, -1), colors.white),
                ('TEXTCOLOR', (0, 1), (-1, -1), colors.black),
                ('ALIGN', (0, 1), (-1, -1), 'LEFT'),
                ('FONTNAME', (0, 1), (-1, -1), 'Helvetica'),
                ('FONTSIZE', (0, 1), (-1, -1), 9),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('BOTTOMPADDING', (0, 1), (-1, -1), 10),
                ('TOPPADDING', (0, 1), (-1, -1), 10),
                
                # Grid & Alternating Colors
                ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
            ]))
            return t

        # Usable width for tables = 8.5 inches (612 points) - 144 points (margins) = 468 points
        printable_width = 468 

        # 2. Key Decisions Table
        if decisions:
            elements.append(Paragraph("Key Decisions", heading2_style))
            dec_data = [["Summary", "Context"]]
            for d in decisions:
                # Wrap text in Paragraph objects to enable auto text-wrapping in ReportLab
                summary = Paragraph(d.get("summary", ""), cell_bold)
                context = Paragraph(d.get("context", ""), cell_style)
                dec_data.append([summary, context])
            
            # Width split: 35% Summary, 65% Context
            dec_table = create_styled_table(dec_data, [printable_width * 0.35, printable_width * 0.65])
            elements.append(dec_table)
            elements.append(Spacer(1, 10))

        # 3. Action Items Table
        if actions:
            elements.append(Paragraph("Action Items", heading2_style))
            act_data = [["Assignee", "Task Description", "Status", "Deadline"]]
            for a in actions:
                assignee = Paragraph(a.get("assignee", "Unassigned"), cell_bold)
                task = Paragraph(a.get("task", ""), cell_style)
                status = Paragraph(a.get("status", "Pending"), cell_style)
                deadline = Paragraph(a.get("deadline", "No Date"), cell_style)
                act_data.append([assignee, task, status, deadline])
            
            # Width split: 18% Assignee, 52% Task, 15% Status, 15% Deadline
            act_table = create_styled_table(act_data, [
                printable_width * 0.18, 
                printable_width * 0.52, 
                printable_width * 0.15, 
                printable_width * 0.15
            ])
            elements.append(act_table)

        # Build PDF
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
            if "429" in err_str or "resource_exhausted" in err_str or "quota" in err_str or "too many requests" in err_str:
                if attempt == max_retries - 1:
                    raise e
                wait_time = base_delay * (2 ** attempt)
                print(f"Gemini API Rate limited. Attempt {attempt+1}/{max_retries}. Retrying in {wait_time}s...")
                await asyncio.sleep(wait_time)
            else:
                raise e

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
        config = types.GenerateContentConfig(
            system_instruction="You are a helpful meeting assistant. Answer based ONLY on the provided meeting transcripts. Cite your sources.",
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
        grounding_metadata = None
        if response.candidates and response.candidates[0].grounding_metadata:
            grounding_metadata = response.candidates[0].grounding_metadata.model_dump()
            
        return {
            "text": answer_text,
            "grounding_metadata": grounding_metadata
        }
    except Exception as e:
        print(f"Error in chat endpoint: {str(e)}")
        err_str = str(e).lower()
        if "429" in err_str or "resource_exhausted" in err_str:
            raise HTTPException(status_code=429, detail="The Intelligence Hub is reaching its capacity limits. Retrying...")
        raise HTTPException(status_code=500, detail=str(e))
import certifi
import os
from datetime import datetime

import google.generativeai as genai
from dotenv import load_dotenv
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import create_engine, Column, Integer, Text, DateTime
from sqlalchemy.orm import declarative_base, sessionmaker, Session

# ─────────────────────────────────────────────
#  1. Load Environment Variables
# ─────────────────────────────────────────────
load_dotenv()

DATABASE_URL: str = os.getenv("DATABASE_URL", "")
GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")

if not DATABASE_URL or not GEMINI_API_KEY:
    raise RuntimeError("🚨 .env file mein DATABASE_URL ya GEMINI_API_KEY missing hai.")

# ─────────────────────────────────────────────
#  2. Database Setup (TiDB + Windows SSL Fix)
# ─────────────────────────────────────────────
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=300,
    connect_args={
        "ssl": {
            "ca": certifi.where()
        }
    }
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class Chat(Base):
    __tablename__ = "chats"
    id = Column(Integer, primary_key=True, index=True)
    user_message = Column(Text, nullable=False)
    bot_response = Column(Text, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow, nullable=False)

Base.metadata.create_all(bind=engine)

def get_db():
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# ─────────────────────────────────────────────
#  3. Google Gemini Configuration
# ─────────────────────────────────────────────
genai.configure(api_key=GEMINI_API_KEY)

_SYSTEM_INSTRUCTION = "You are a helpful and polite college assistant chatbot. Keep your answers concise and focused on student-related queries."
gemini_model = genai.GenerativeModel(
    model_name="deepseek-ai/DeepSeek-R1-Distill-Qwen-1.5B",
    system_instruction=_SYSTEM_INSTRUCTION,
)

# ─────────────────────────────────────────────
#  4. FastAPI Application
# ─────────────────────────────────────────────
app = FastAPI(title="College Assistant Chatbot API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Allowed everything for testing
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ChatRequest(BaseModel):
    message: str

class ChatResponse(BaseModel):
    bot_response: str

class HistoryItem(BaseModel):
    id: int
    user_message: str
    bot_response: str
    timestamp: datetime
    class Config:
        from_attributes = True

# ─────────────────────────────────────────────
#  5. API Endpoints
# ─────────────────────────────────────────────
@app.get("/")
def root():
    return {"status": "ok", "message": "Backend is running!"}

@app.post("/chat", response_model=ChatResponse)
def post_chat(payload: ChatRequest, db: Session = Depends(get_db)):
    user_message = payload.message.strip()
    
    # 1. Call Gemini
    try:
        print(f"\n👉 React se message aaya: {user_message}")
        print("⏳ Gemini ko bhej rahe hain...")
        gemini_response = gemini_model.generate_content(user_message)
        bot_response: str = gemini_response.text.strip()
        print("✅ Gemini ka reply aa gaya!")
    except Exception as exc:
        print(f"\n🚨 GEMINI ERROR: {repr(exc)}\n") # <-- Asli error yahan print hogi!
        raise HTTPException(status_code=502, detail=f"Gemini Error: {exc}")

    # 2. Save to Database
    try:
        chat_record = Chat(user_message=user_message, bot_response=bot_response)
        db.add(chat_record)
        db.commit()
        print("✅ Database mein save ho gaya!")
    except Exception as db_exc:
        print(f"\n🚨 DATABASE ERROR: {repr(db_exc)}\n")
        db.rollback()
        raise HTTPException(status_code=500, detail="Database error")

    return ChatResponse(bot_response=bot_response)

@app.get("/history", response_model=list[HistoryItem])
def get_history(db: Session = Depends(get_db)):
    return db.query(Chat).order_by(Chat.timestamp.asc()).all()
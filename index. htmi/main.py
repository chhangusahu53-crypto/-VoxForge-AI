import asyncio, os, re, uuid
from pathlib import Path

import edge_tts
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

API_KEY = os.environ.get("API_KEY")
if not API_KEY:
    raise RuntimeError("API_KEY environment variable set karo")

OUT = Path("audio")
OUT.mkdir(exist_ok=True)
MAX_SECONDS = 2 * 60 * 60          # 2 ghante
BYTES_PER_SEC = 6000               # edge-tts MP3: 48 kbps
CHUNK = 2500
jobs: dict[str, dict] = {}
tasks = set()
slots = asyncio.Semaphore(2)       # ek saath 2 jobs

VOICES = {
    "male": "hi-IN-MadhurNeural",
    "female": "hi-IN-SwaraNeural",
    "english_male": "en-IN-PrabhatNeural",
    "english_female": "en-IN-NeerjaNeural",
}


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=150_000)
    voice: str = "male"
    speed: int = Field(0, ge=-50, le=100)    # percent
    pitch: int = Field(0, ge=-50, le=50)     # Hz


def split_text(text: str) -> list[str]:
    parts, current = [], ""
    for sentence in re.split(r"(?<=[।.!?\n])\s+", text.strip()):
        while len(sentence) > CHUNK:
            cut = sentence.rfind(" ", 0, CHUNK)
            cut = cut if cut > 0 else CHUNK
            if current:
                parts.append(current)
                current = ""
            parts.append(sentence[:cut])
            sentence = sentence[cut:].strip()
        if len(current) + len(sentence) + 1 > CHUNK and current:
            parts.append(current)
            current = ""
        current = f"{current} {sentence}".strip()
    if current:
        parts.append(current)
    return parts


async def speak(text: str, req: TTSRequest) -> bytes:
    for attempt in range(3):
        try:
            data = bytearray()
            tts = edge_tts.Communicate(
                text, VOICES[req.voice],
                rate=f"{req.speed:+d}%", pitch=f"{req.pitch:+d}Hz")
            async for item in tts.stream():
                if item["type"] == "audio":
                    data += item["data"]
            return bytes(data)
        except Exception:
            if attempt == 2:
                raise
            await asyncio.sleep(2 ** attempt)


async def run_job(job_id: str, req: TTSRequest):
    job, path = jobs[job_id], OUT / f"{job_id}.mp3"
    async with slots:
        try:
            job["status"] = "processing"
            chunks, size = split_text(req.text), 0
            with path.open("wb") as f:
                for i, chunk in enumerate(chunks, 1):
                    audio = await speak(chunk, req)
                    size += len(audio)
                    if size > MAX_SECONDS * BYTES_PER_SEC:
                        raise ValueError("Audio 2 ghante se lamba hai")
                    f.write(audio)
                    job["progress"] = round(i * 100 / len(chunks))
            job.update(status="done", duration_seconds=size // BYTES_PER_SEC)
        except Exception as e:
            path.unlink(missing_ok=True)
            job.update(status="failed", error=str(e))


def check_key(x_api_key: str = Header()):
    if x_api_key != API_KEY:
        raise HTTPException(401, "Galat API key")


app = FastAPI(title="Voice API", dependencies=[Depends(check_key)])


@app.get("/voices")
def voices():
    return VOICES


@app.post("/generate", status_code=202)
async def generate(req: TTSRequest):
    if req.voice not in VOICES:
        raise HTTPException(400, f"Voice chuno: {list(VOICES)}")
    if not req.text.strip():
        raise HTTPException(400, "Text khali hai")
    job_id = uuid.uuid4().hex
    jobs[job_id] = {"status": "queued", "progress": 0}
    task = asyncio.create_task(run_job(job_id, req))
    tasks.add(task)
    task.add_done_callback(tasks.discard)
    return {"job_id": job_id}


@app.get("/status/{job_id}")
def status(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "Job nahi mila")
    return jobs[job_id]


@app.get("/download/{job_id}")
def download(job_id: str):
    if jobs.get(job_id, {}).get("status") != "done":
        raise HTTPException(404, "Audio abhi ready nahi")
    return FileResponse(OUT / f"{job_id}.mp3", media_type="audio/mpeg",
                        filename="voice.mp3")

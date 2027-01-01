# Voice API (Hindi / Hinglish, 2 ghante tak)

## Chalana
    pip install -r requirements.txt
    export API_KEY="apna-secret-key"
    uvicorn main:app --port 8000

Windows PowerShell me: $env:API_KEY="apna-secret-key"

Browser me test: http://localhost:8000/docs (x-api-key me apna key daalo)

## Use
    curl -X POST http://localhost:8000/generate -H "x-api-key: apna-secret-key" \
      -H "Content-Type: application/json" -d '{"text":"नमस्ते दोस्तों!","voice":"male"}'

    curl http://localhost:8000/status/JOB_ID -H "x-api-key: apna-secret-key"
    curl http://localhost:8000/download/JOB_ID -H "x-api-key: apna-secret-key" -o voice.mp3

## Dhyan do
- edge-tts Microsoft ki unofficial free service use karta hai. Bechne (commercial API) ke liye official Azure Speech ya koi licensed TTS lagao.
- Job list memory me hai: server restart par status kho jata hai.
- Audio files "audio" folder me jama hoti hain, purani delete karte raho.

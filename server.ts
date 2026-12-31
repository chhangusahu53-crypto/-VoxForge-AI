import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Module-scope Gemini SDK clients (server-side only; keys are never exposed to clients)
const apiKey = process.env.GEMINI_API_KEY;
const CARTESIA_VERSION = '2026-08-14';
let lastCartesiaKeyHash = '';

function getCartesiaApiKey(): string {
  let raw = process.env.CARTESIA_API_KEY?.trim() || '';
  raw = raw.replace(/^CARTESIA_API_KEY\s*=\s*/i, '').trim();
  raw = raw.replace(/^Bearer\s+/i, '').trim();
  raw = raw.replace(/^['"]|['"]$/g, '').trim();
  return raw;
}

const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// In-memory ring buffer of operational events / errors for Admin monitoring
interface ServerLogEntry {
  id: string;
  level: 'info' | 'warning' | 'error';
  source: string;
  message: string;
  timestamp: string;
}

const serverLogs: ServerLogEntry[] = [];
function logEvent(level: ServerLogEntry['level'], source: string, message: string): void {
  const entry: ServerLogEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    level,
    source,
    message: message.slice(0, 400),
    timestamp: new Date().toISOString(),
  };
  serverLogs.unshift(entry);
  if (serverLogs.length > 60) serverLogs.length = 60;
  if (level === 'error') {
    console.error(`[${source}]`, message);
  }
}

// Cache voice previews in memory so repeated previews are instant
const previewCache = new Map<string, { audioBase64: string; mimeType: string }>();
let cachedLiveVoices: { fetchedAt: number; voices: Array<Record<string, unknown>> } | null = null;
let cachedCartesiaVoices: { fetchedAt: number; voices: Array<Record<string, unknown>> } | null = null;

function mapLanguageToCartesiaCode(lang: string): string {
  const base = String(lang || 'en').split('-')[0].toLowerCase();
  const allowed = new Set(['en', 'hi', 'ta', 'te', 'bn', 'mr', 'gu', 'kn', 'ml', 'pa', 'es', 'fr', 'de', 'ja']);
  return allowed.has(base) ? base : 'en';
}

function stripWavHeader(buf: Buffer): Buffer {
  let pcm = buf;
  if (
    buf.byteLength > 44 &&
    buf[0] === 0x52 && // R
    buf[1] === 0x49 && // I
    buf[2] === 0x46 && // F
    buf[3] === 0x46 // F
  ) {
    let offset = 12;
    let found = false;
    while (offset + 8 <= buf.byteLength) {
      const id = buf.toString('ascii', offset, offset + 4);
      const size = buf.readUInt32LE(offset + 4);
      if (id === 'data') {
        const start = offset + 8;
        const end = Math.min(buf.byteLength, start + size);
        pcm = buf.subarray(start, end);
        found = true;
        break;
      }
      offset += 8 + size + (size % 2);
    }
    if (!found) {
      pcm = buf.subarray(44);
    }
  }
  // Ensure 16-bit PCM samples stay even-byte aligned when concatenating chunks
  const alignedLen = pcm.byteLength - (pcm.byteLength % 2);
  return alignedLen === pcm.byteLength ? pcm : pcm.subarray(0, alignedLen);
}

function wrapPcmAsWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.byteLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.byteLength, 40);
  return Buffer.concat([header, pcm]);
}

function splitScriptIntoChunks(text: string, maxChunkChars = 3000): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxChunkChars) return [trimmed];

  const chunks: string[] = [];
  let remaining = trimmed;

  while (remaining.length > maxChunkChars) {
    const window = remaining.slice(0, maxChunkChars);
    // Prefer splitting at paragraph, sentence, or whitespace boundary
    const cut = Math.max(
      window.lastIndexOf('\n\n'),
      window.lastIndexOf('\n'),
      window.lastIndexOf('। '),
      window.lastIndexOf('. '),
      window.lastIndexOf('! '),
      window.lastIndexOf('? '),
    );
    const splitAt = cut > maxChunkChars * 0.4 ? cut + 1 : Math.max(window.lastIndexOf(' '), maxChunkChars);
    const part = remaining.slice(0, splitAt).trim();
    if (part) chunks.push(part);
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function sanitizeUpstreamMessage(raw: string): string {
  // Never leak any API key or token string in logs or client errors
  return raw
    .replace(/sk_car_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/AIza[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

async function fetchCartesia(url: string, init: RequestInit): Promise<Response> {
  const key = getCartesiaApiKey();
  const baseHeaders = { ...(init.headers as Record<string, string>) };
  // Try standard Cartesia auth headers
  const attempts: Array<Record<string, string>> = [
    { Authorization: `Bearer ${key}`, 'Cartesia-Version': CARTESIA_VERSION },
    { 'X-API-Key': key, 'Cartesia-Version': CARTESIA_VERSION },
    { Authorization: key, 'Cartesia-Version': CARTESIA_VERSION },
  ];
  let lastResp: Response | null = null;
  for (const authHeaders of attempts) {
    const resp = await fetch(url, {
      ...init,
      headers: { ...baseHeaders, ...authHeaders },
    });
    if (resp.status !== 401) return resp;
    lastResp = resp;
  }
  return lastResp!;
}

async function synthesizeWithCartesia(params: {
  text: string;
  voiceId: string;
  language: string;
}): Promise<{ audioBase64: string; mimeType: string }> {
  if (!getCartesiaApiKey()) {
    throw new Error('CARTESIA_API_KEY is not set. Add it in Settings > Secrets to use Cartesia Sonic.');
  }
  const chunks = splitScriptIntoChunks(params.text, 2800);
  const pcmParts: Buffer[] = [];

  for (const chunk of chunks) {
    const resp = await fetchCartesia('https://api.cartesia.ai/tts/bytes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model_id: 'sonic-3.6',
        transcript: chunk,
        voice: { mode: 'id', id: params.voiceId },
        language: mapLanguageToCartesiaCode(params.language),
        output_format: {
          container: 'wav',
          encoding: 'pcm_s16le',
          sample_rate: 24000,
        },
      }),
    });
    if (!resp.ok) {
      const errText = sanitizeUpstreamMessage(await resp.text().catch(() => ''));
      if (resp.status === 401) {
        throw new Error('Cartesia API returned 401 (Unauthorized). Verify or rotate CARTESIA_API_KEY in Settings > Secrets.');
      }
      throw new Error(`Cartesia API error (${resp.status}): ${errText || resp.statusText}`);
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (chunks.length === 1) {
      return { audioBase64: buf.toString('base64'), mimeType: 'audio/wav' };
    }
    pcmParts.push(stripWavHeader(buf));
  }

  const stitched = wrapPcmAsWav(Buffer.concat(pcmParts), 24000, 1, 16);
  return { audioBase64: stitched.toString('base64'), mimeType: 'audio/wav' };
}

function formatErrorForClient(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('API key not valid') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Gemini API authentication failed. Please check the API key in Settings > Secrets.',
    };
  }
  if (raw.includes('401') && raw.toLowerCase().includes('cartesia')) {
    return {
      status: 401,
      message: 'Cartesia API returned 401 (Unauthorized). Verify or rotate CARTESIA_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429') || raw.toLowerCase().includes('quota')) {
    return {
      status: 429,
      message: 'Gemini API quota reached. Please wait briefly or verify billing in Settings > Secrets.',
    };
  }
  if (!apiKey) {
    return {
      status: 500,
      message: 'GEMINI_API_KEY is not configured in the server environment. Set it in Settings > Secrets.',
    };
  }
  return { status: 500, message: raw.slice(0, 260) };
}

function estimateWavDurationSec(base64: string): number {
  try {
    const buf = Buffer.from(base64, 'base64');
    // Use actual PCM data chunk length (24kHz mono 16-bit = 48,000 bytes/sec)
    const pcmBytes = stripWavHeader(buf).byteLength;
    return Math.round((pcmBytes / 48000) * 10) / 10;
  } catch {
    return 0;
  }
}

function buildStyleDirection(params: {
  language?: string;
  style?: string;
  emotion?: string;
  tone?: string;
  speed?: number;
  pitch?: number;
  pauseHint?: string;
  customDesign?: string;
}): string {
  const parts: string[] = [];
  if (params.customDesign?.trim()) {
    parts.push(`Voice persona: ${params.customDesign.trim()}`);
  }
  if (params.emotion) parts.push(`${params.emotion} emotion`);
  if (params.style) parts.push(`${params.style} speaking style`);
  if (params.tone) parts.push(`${params.tone} tone`);
  if (params.language === 'hi-Latn') {
    parts.push('Speak in natural Indian Hinglish cadence mixing Hindi and English smoothly');
  }
  if (typeof params.speed === 'number' && Math.abs(params.speed - 1) >= 0.05) {
    parts.push(
      params.speed > 1
        ? `slightly brisk pacing around ${params.speed.toFixed(2)}x speed`
        : `measured slower pacing around ${params.speed.toFixed(2)}x speed`,
    );
  }
  if (typeof params.pitch === 'number' && Math.abs(params.pitch) >= 2) {
    parts.push(params.pitch > 0 ? 'brighter slightly higher pitch' : 'deeper slightly lower pitch');
  }
  if (params.pauseHint?.trim()) {
    parts.push(`Pronunciation & pause notes: ${params.pauseHint.trim()}`);
  }
  return parts.join(', ') || 'Natural, clear, human-like studio delivery';
}

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request payload is too large. Split into smaller batches if over 10MB.' });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  next(err);
});

// Health check
app.get('/api/health', (_req, res) => {
  const hasCartesia = Boolean(getCartesiaApiKey());
  res.json({
    ok: true,
    geminiConfigured: Boolean(apiKey),
    cartesiaConfigured: hasCartesia,
    models: {
      ttsStandard: 'gemini-3.8-flash-lite-tts',
      ttsExpressive: 'gemini-3.8-flash-tts',
      liveCoach: 'gemini-4-live',
      analyzer: 'gemini-helium',
      ...(hasCartesia ? { cartesia: 'sonic-3.6' } : {}),
    },
  });
});

// Admin operational status (never exposes secrets or keys)
app.get('/api/admin/config-status', (_req, res) => {
  const hasCartesia = Boolean(getCartesiaApiKey());
  res.json({
    geminiConfigured: Boolean(apiKey),
    cartesiaConfigured: hasCartesia,
    previewCacheCount: previewCache.size,
    models: [
      { id: 'gemini-3.8-flash-lite-tts', role: 'Standard Multilingual TTS', apiVersion: 'v1beta' },
      { id: 'gemini-3.8-flash-tts', role: 'Expressive & Dual-Speaker TTS', apiVersion: 'v1beta' },
      { id: 'gemini-4-live', role: 'Real-Time Voice Interview Coach', apiVersion: 'v1beta' },
      { id: 'gemini-helium', role: 'Script Polish & Pacing Analysis', apiVersion: 'default' },
      ...(hasCartesia
        ? [{ id: 'sonic-3.6', role: 'Cartesia Sonic TTS', apiVersion: CARTESIA_VERSION }]
        : []),
    ],
    recentLogs: serverLogs.slice(0, 30),
  });
});

// Optional Cartesia voices listing (only active when CARTESIA_API_KEY is configured on server)
app.get('/api/cartesia/voices', async (req, res) => {
  const key = getCartesiaApiKey();
  if (!key) {
    res.json({ configured: false, voices: [] });
    return;
  }
  try {
    const forceRefresh = req.query.refresh === '1';
    const keyMarker = `${key.length}:${key.slice(-4)}`;
    if (keyMarker !== lastCartesiaKeyHash) {
      cachedCartesiaVoices = null;
      lastCartesiaKeyHash = keyMarker;
    }
    const now = Date.now();
    if (forceRefresh || !cachedCartesiaVoices || now - cachedCartesiaVoices.fetchedAt > 10 * 60 * 1000) {
      const resp = await fetchCartesia('https://api.cartesia.ai/voices', {
        method: 'GET',
      });
      if (!resp.ok) {
        const rawErr = sanitizeUpstreamMessage(await resp.text().catch(() => ''));
        const formatHint = !key.startsWith('sk_car_')
          ? ' (key does not start with sk_car_)'
          : key.includes('=') || key.includes(' ')
          ? ' (remove any variable name or spaces)'
          : '';
        if (resp.status === 401) {
          const detail = rawErr ? ` — ${rawErr}` : '';
          throw new Error(
            `Cartesia rejected the API key (401)${formatHint}${detail}`,
          );
        }
        throw new Error(`Cartesia /voices returned ${resp.status}${rawErr ? `: ${rawErr}` : ''}`);
      }
      const data = await resp.json();
      const rawList = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
      const mappedVoices = rawList
        .slice(0, 60)
        .map((v: Record<string, unknown>) => ({
          id: String(v.id || ''),
          name: String(v.name || 'Cartesia Voice'),
          description: String(v.description || 'Natural Cartesia Sonic voice'),
          language: String(v.language || 'en'),
          gender: String(v.gender || 'neutral'),
        }))
        .filter((v: Record<string, unknown>) => Boolean(v.id));
      if (mappedVoices.length > 0) {
        cachedCartesiaVoices = { fetchedAt: now, voices: mappedVoices };
      } else {
        res.json({ configured: true, voices: [], error: 'Cartesia returned an empty voice list.' });
        return;
      }
    }
    res.json({ configured: true, voices: cachedCartesiaVoices.voices });
  } catch (err) {
    const msg = sanitizeUpstreamMessage(err instanceof Error ? err.message : String(err));
    logEvent('warning', 'cartesia.voices', msg);
    res.json({ configured: true, voices: [], error: msg });
  }
});

// Dynamic voice listing via liveAi.voices.list
app.get('/api/voices', async (req, res) => {
  try {
    const now = Date.now();
    if (!cachedLiveVoices || now - cachedLiveVoices.fetchedAt > 10 * 60 * 1000) {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const result = await liveAi.voices.list({
        type: ['prebuilt'],
        page_size: 40,
        ...(search ? { search } : {}),
      });
      cachedLiveVoices = {
        fetchedAt: now,
        voices: (result.voices ?? []).map((v) => ({
          id: v.id,
          display_name: v.display_name,
          description: v.description,
          gender: v.gender,
          language_code: v.language_code,
          accent: v.accent,
          pitch: v.pitch,
        })),
      };
    }
    res.json({ voices: cachedLiveVoices.voices });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logEvent('warning', 'voices.list', `Dynamic voice listing fallback: ${msg}`);
    res.json({ voices: [] });
  }
});

// Core Text-to-Speech generation endpoint (single speaker, expressive, or dual-speaker podcast)
app.post('/api/tts/generate', async (req, res) => {
  try {
    const {
      text,
      voice = 'Kore',
      secondVoice = 'Puck',
      language = 'en-IN',
      style = 'Conversational',
      emotion = 'Natural',
      tone = 'Clear',
      speed = 1,
      pitch = 0,
      pauseHint = '',
      customDesign = '',
      mode = 'standard',
      provider = 'gemini',
      cartesiaVoiceId = '',
    } = req.body ?? {};

    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Please enter some text to synthesize.' });
      return;
    }
    const cleanText = text.trim();

    // Optional Cartesia Sonic TTS route when provider='cartesia'
    if (provider === 'cartesia') {
      const targetVoiceId = String(cartesiaVoiceId || voice || '').trim();
      if (!targetVoiceId) {
        res.status(400).json({ error: 'Please select a Cartesia voice.' });
        return;
      }
      const cartesiaAudio = await synthesizeWithCartesia({
        text: cleanText,
        voiceId: targetVoiceId,
        language: String(language),
      });
      const durationSec = estimateWavDurationSec(cartesiaAudio.audioBase64);
      logEvent('info', 'tts.cartesia', `Generated ${durationSec}s audio (${cleanText.length} chars) with Cartesia sonic-3.6`);
      res.json({
        audioBase64: cartesiaAudio.audioBase64,
        mimeType: cartesiaAudio.mimeType,
        durationSec,
        charCount: cleanText.length,
        modelUsed: 'cartesia/sonic-3.6',
      });
      return;
    }

    const safeLang = language === 'hi-Latn' ? 'hi-IN' : String(language);
    const direction = buildStyleDirection({
      language,
      style,
      emotion,
      tone,
      speed: Number(speed),
      pitch: Number(pitch),
      pauseHint: String(pauseHint || ''),
      customDesign: String(customDesign || ''),
    });

    const needsExpressiveModel =
      mode === 'expressive' ||
      mode === 'dual' ||
      Boolean(String(customDesign || '').trim()) ||
      /<(laugh|gasp|breath|sigh|whisper)>|\|(yeah|mhm|uh-huh|right)\|/i.test(cleanText);

    const modelToUse = needsExpressiveModel ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';

    let finalBase64 = '';
    let finalMime = 'audio/wav';

    if (mode === 'dual') {
      // Parse lines into Speaker A: ... / Speaker B: ...
      const lines = cleanText
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);

      const speakerNames: string[] = [];
      const parsedBlocks = lines.map((line) => {
        const match = line.match(/^([A-Za-z0-9_ ]{2,20}):\s*(.+)$/);
        if (match) {
          const spk = match[1].trim();
          if (!speakerNames.includes(spk)) speakerNames.push(spk);
          return { speaker: spk, text: match[2].trim() };
        }
        const fallbackSpeaker = speakerNames[0] || 'Host';
        if (!speakerNames.includes(fallbackSpeaker)) speakerNames.push(fallbackSpeaker);
        return { speaker: fallbackSpeaker, text: line };
      });

      const primarySpeaker = speakerNames[0] || 'Host';
      const rawSecondary = speakerNames[1] || (primarySpeaker === 'Guest' ? 'Host' : 'Guest');
      const secondarySpeaker = rawSecondary === primarySpeaker ? `${primarySpeaker} 2` : rawSecondary;

      const speakersConfig = [
        { speaker: primarySpeaker, voice: String(voice) },
        { speaker: secondarySpeaker, voice: String(secondVoice || 'Puck') },
      ];

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: parsedBlocks.map((b, idx) => {
          const speakerIdx = speakerNames.indexOf(b.speaker);
          const resolvedSpeaker =
            speakerNames.length === 1
              ? primarySpeaker
              : speakerIdx >= 0
              ? speakerIdx % 2 === 1
                ? secondarySpeaker
                : primarySpeaker
              : idx % 2 === 1
              ? secondarySpeaker
              : primarySpeaker;
          return {
            type: 'text' as const,
            text: `${resolvedSpeaker}: ${b.text}`,
            annotations: [
              {
                type: 'speech_metadata' as const,
                speaker: resolvedSpeaker,
                style: direction,
              },
            ],
          };
        }),
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: {
            speakers: speakersConfig,
          },
        },
        store: false,
      });
      if (!interaction.output_audio?.data) {
        logEvent('error', 'tts.generate', 'No audio returned from gemini-3.8-flash-tts');
        res.status(502).json({ error: 'The voice model returned no audio data. Please try again.' });
        return;
      }
      finalBase64 = interaction.output_audio.data;
      finalMime = interaction.output_audio.mime_type || 'audio/wav';
    } else {
      const chunks = splitScriptIntoChunks(cleanText, 3000);
      if (chunks.length === 1) {
        const interaction = await audioAi.interactions.create({
          model: modelToUse,
          input: [
            {
              type: 'text',
              text: chunks[0],
              annotations: [
                {
                  type: 'speech_metadata',
                  style: direction,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: safeLang,
                voice: String(voice),
              },
            ],
          },
          store: false,
        });
        if (!interaction.output_audio?.data) {
          logEvent('error', 'tts.generate', `No audio returned from ${modelToUse}`);
          res.status(502).json({ error: 'The voice model returned no audio data. Please try again.' });
          return;
        }
        finalBase64 = interaction.output_audio.data;
        finalMime = interaction.output_audio.mime_type || 'audio/wav';
      } else {
        // Multi-chunk unlimited-length narration stitched seamlessly into one WAV file
        const pcmParts: Buffer[] = [];
        for (const chunk of chunks) {
          const interaction = await audioAi.interactions.create({
            model: modelToUse,
            input: [
              {
                type: 'text',
                text: chunk,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: direction,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: safeLang,
                  voice: String(voice),
                },
              ],
            },
            store: false,
          });
          if (!interaction.output_audio?.data) {
            throw new Error(`No audio returned for script segment starting with "${chunk.slice(0, 32)}..."`);
          }
          const wavBuf = Buffer.from(interaction.output_audio.data, 'base64');
          pcmParts.push(stripWavHeader(wavBuf));
        }
        finalBase64 = wrapPcmAsWav(Buffer.concat(pcmParts), 24000, 1, 16).toString('base64');
        finalMime = 'audio/wav';
      }
    }

    const durationSec = estimateWavDurationSec(finalBase64);
    logEvent('info', 'tts.generate', `Generated ${durationSec}s audio (${cleanText.length} chars) with ${modelToUse} / ${voice}`);

    res.json({
      audioBase64: finalBase64,
      mimeType: finalMime,
      durationSec,
      charCount: cleanText.length,
      modelUsed: modelToUse,
    });
  } catch (err) {
    const formatted = formatErrorForClient(err);
    logEvent('error', 'tts.generate', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Cached short voice preview endpoint
app.post('/api/tts/preview', async (req, res) => {
  try {
    const {
      voice = 'Kore',
      language = 'en-IN',
      sampleLine = '',
      emotion = 'Natural',
      provider = 'gemini',
    } = req.body ?? {};
    const text = String(sampleLine || 'Welcome to VoxForge AI. This is how your narration will sound.').slice(0, 180);
    const cacheKey = `${provider}::${voice}::${language}::${emotion}::${text}`;
    const hit = previewCache.get(cacheKey);
    if (hit) {
      res.json({ audioBase64: hit.audioBase64, mimeType: hit.mimeType, cached: true });
      return;
    }

    if (provider === 'cartesia') {
      const cartesiaAudio = await synthesizeWithCartesia({
        text,
        voiceId: String(voice),
        language: String(language),
      });
      if (previewCache.size > 40) {
        const oldestKey = previewCache.keys().next().value;
        if (oldestKey) previewCache.delete(oldestKey);
      }
      previewCache.set(cacheKey, cartesiaAudio);
      res.json({ ...cartesiaAudio, cached: false });
      return;
    }

    const safeLang = language === 'hi-Latn' ? 'hi-IN' : String(language);
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style: `${emotion} friendly voice preview, natural pacing`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ language: safeLang, voice: String(voice) }],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Preview generation returned empty audio.' });
      return;
    }

    if (previewCache.size > 40) {
      const oldestKey = previewCache.keys().next().value;
      if (oldestKey) previewCache.delete(oldestKey);
    }
    const payload = { audioBase64: audio.data, mimeType: audio.mime_type || 'audio/wav' };
    previewCache.set(cacheKey, payload);
    res.json({ ...payload, cached: false });
  } catch (err) {
    const formatted = formatErrorForClient(err);
    logEvent('error', 'tts.preview', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Script enhancer using gemini-helium
app.post('/api/tts/enhance-script', async (req, res) => {
  try {
    const { text, style = 'Conversational', language = 'en-IN', goal = 'clarity' } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Provide a draft script first.' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Rewrite the following voiceover script to optimize it for spoken ${style} delivery in ${language}. Focus on: ${goal}. Keep meaning faithful, improve rhythm for reading aloud, keep length similar, and optionally sprinkle subtle <breath> or ... pauses only where natural. Return ONLY the improved script text with no intro or quotes.\n\nDraft:\n${text.trim().slice(0, 3000)}`,
      system_instruction: 'You are a voiceover script editor. Output only the polished spoken script.',
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const improved = interaction.output_text?.trim();
    if (!improved) {
      res.status(502).json({ error: 'Could not refine script right now.' });
      return;
    }
    res.json({ improvedText: improved });
  } catch (err) {
    const formatted = formatErrorForClient(err);
    logEvent('error', 'tts.enhance', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Concise Interview Coach Pacing & Clarity Notes using gemini-helium structured JSON
app.post('/api/coach/analyze', async (req, res) => {
  try {
    const {
      role = 'Software Engineer',
      question = '',
      transcript = '',
      durationSec = 0,
      wordCount = 0,
      fillerCount = 0,
    } = req.body ?? {};

    if (typeof transcript !== 'string' || !transcript.trim()) {
      res.status(400).json({ error: 'No spoken answer transcript was captured to analyze.' });
      return;
    }

    const wpm = durationSec > 2 ? Math.round((Number(wordCount) / Number(durationSec)) * 60) : 0;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Analyze this candidate's spoken interview answer and return concise, encouraging pacing and clarity coaching notes.\n\nRole: ${String(role)}\nQuestion: ${String(question)}\nDuration (seconds): ${Number(durationSec)}\nWord count: ${Number(wordCount)}\nEstimated pace (WPM): ${wpm}\nDetected filler words count: ${Number(fillerCount)}\n\nTranscript:\n${transcript.trim().slice(0, 4500)}`,
      system_instruction:
        'You are a friendly, sharp interview practice coach. Keep every field concise (1-2 crisp sentences max). Ideal spoken interview pace is 125-155 words per minute. Be warm, direct, and actionable.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            pacingVerdict: {
              type: 'string',
              description: 'Short label like Ideal Pace, Slightly Fast, or Slightly Slow',
            },
            pacingNote: {
              type: 'string',
              description: 'Concise 1-2 sentence note on speaking speed and pauses.',
            },
            clarityNote: {
              type: 'string',
              description: 'Concise 1-2 sentence note on structure, specificity, and readability aloud.',
            },
            fillerNote: {
              type: 'string',
              description: 'Brief note on filler words (um, uh, like, basically) or phrasing tightness.',
            },
            strengths: {
              type: 'array',
              items: { type: 'string' },
              description: '2 brief strengths from the answer.',
            },
            nextTip: {
              type: 'string',
              description: 'One concrete habit to practice on the next answer.',
            },
            improvedOpening: {
              type: 'string',
              description: 'A sharper 1-2 sentence opening line the candidate could use.',
            },
          },
          required: ['pacingVerdict', 'pacingNote', 'clarityNote', 'fillerNote', 'strengths', 'nextTip', 'improvedOpening'],
        },
      },
      store: false,
    });

    const jsonText = interaction.output_text?.trim() || '{}';
    const notes = JSON.parse(jsonText);
    logEvent('info', 'coach.analyze', `Generated coaching notes for ${role} (${wpm} WPM)`);
    res.json({ wpm, notes });
  } catch (err) {
    const formatted = formatErrorForClient(err);
    logEvent('error', 'coach.analyze', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// HTTP + WebSocket Server for Live API (gemini-4-live)
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/live' });

wss.on('connection', (clientWs: WebSocket) => {
  let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let closed = false;

  const safeSend = (payload: Record<string, unknown>) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  clientWs.on('message', async (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'start') {
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }

      if (!apiKey) {
        safeSend({
          type: 'error',
          message: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
        });
        return;
      }

      const role = String(msg.role || 'Software Engineer');
      const question = String(
        msg.question || 'Tell me about a project outcome you are proud of.',
      );
      const voiceName = String(msg.voiceName || 'Zephyr');
      const coachTone = String(msg.coachTone || 'Friendly & Direct');
      const language = String(msg.language || 'English');

      const systemInstruction = `You are a friendly, encouraging, concise live voice interview practice coach on VoxForge AI.
Role being practiced: ${role}
Preferred language: ${language}
Coaching tone: ${coachTone}
Opening question to ask right away: "${question}"

Guidelines:
- Keep every spoken turn brief and conversational (2-4 sentences).
- Listen attentively while the candidate answers out loud.
- After they finish an answer, give one warm sentence on pacing/clarity (e.g., whether they sounded rushed or well-paced and one phrasing upgrade), then naturally ask a thoughtful follow-up question for the ${role} role.
- Never read markdown symbols or bullet lists aloud.`;

      try {
        const session = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', audio: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                safeSend({ type: 'turnComplete' });
              }
            },
            onerror: (err) => {
              const errMsg = err instanceof Error ? err.message : String(err);
              logEvent('error', 'live.session', errMsg);
              safeSend({ type: 'error', message: `Live voice connection error: ${errMsg}` });
            },
            onclose: () => {
              if (!closed) {
                safeSend({ type: 'closed' });
              }
            },
          },
        });

        liveSession = session;
        logEvent('info', 'live.session', `Started gemini-4-live coaching session for ${role} (${voiceName})`);
        safeSend({ type: 'ready' });

        // Trigger the coach's warm spoken welcome + opening question immediately
        session.sendRealtimeInput({
          text: `Please greet me warmly in one short sentence and ask me the opening ${role} interview question: "${question}"`,
        });
      } catch (err) {
        const formatted = formatErrorForClient(err);
        logEvent('error', 'live.connect', formatted.message);
        safeSend({ type: 'error', message: formatted.message });
      }
      return;
    }

    if (msg.type === 'audio' && typeof msg.audio === 'string' && liveSession) {
      try {
        liveSession.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } catch {
        // ignore transient send errors on teardown
      }
      return;
    }

    if (msg.type === 'text' && typeof msg.text === 'string' && liveSession) {
      try {
        liveSession.sendRealtimeInput({ text: msg.text.slice(0, 1000) });
      } catch {
        // ignore
      }
      return;
    }

    if (msg.type === 'stop') {
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
      safeSend({ type: 'closed' });
    }
  });

  clientWs.on('close', () => {
    closed = true;
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // ignore
      }
      liveSession = null;
    }
  });
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VoxForge AI server listening on http://localhost:${PORT}`);
    logEvent('info', 'server', `Started on port ${PORT} (production=${isProduction})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VoxForge AI server:', err);
  process.exit(1);
});

import { Mp3Encoder } from '@breezystack/lamejs';

const DB_NAME = 'voxforge-audio-cache';
const STORE_NAME = 'clips';

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheAudioClip(id: string, base64Wav: string): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(base64Wav, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Unable to cache audio clip locally:', err);
  }
}

export async function getCachedAudioClip(id: string): Promise<string | null> {
  try {
    const db = await openAudioDb();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as string) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteCachedAudioClip(id: string): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64WavToObjectUrl(base64: string, mimeType = 'audio/wav'): string {
  const bytes = base64ToUint8Array(base64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  return URL.createObjectURL(blob);
}

/**
 * Parses a standard RIFF WAV buffer (16-bit PCM mono/stereo) into Int16 samples and sampleRate.
 */
function parseWavHeader(bytes: Uint8Array): {
  samples: Int16Array;
  sampleRate: number;
  channels: number;
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Check RIFF header
  if (
    bytes.byteLength > 44 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 // F
  ) {
    const channels = view.getUint16(22, true) || 1;
    const sampleRate = view.getUint32(24, true) || 24000;
    // Locate 'data' subchunk safely
    let offset = 12;
    while (offset + 8 <= bytes.byteLength) {
      const chunkId =
        String.fromCharCode(bytes[offset]) +
        String.fromCharCode(bytes[offset + 1]) +
        String.fromCharCode(bytes[offset + 2]) +
        String.fromCharCode(bytes[offset + 3]);
      const chunkSize = view.getUint32(offset + 4, true);
      if (chunkId === 'data') {
        const start = offset + 8;
        const length = Math.min(chunkSize, bytes.byteLength - start);
        const pcmBytes = bytes.slice(start, start + length - (length % 2));
        return {
          samples: new Int16Array(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength / 2),
          sampleRate,
          channels,
        };
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }
  // Fallback: treat entire payload as raw 24kHz 16-bit LE mono PCM
  const evenLen = bytes.byteLength - (bytes.byteLength % 2);
  const pcmBytes = bytes.slice(0, evenLen);
  return {
    samples: new Int16Array(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength / 2),
    sampleRate: 24000,
    channels: 1,
  };
}

/**
 * Encodes a base64 WAV audio clip into a genuine downloadable MP3 Blob using @breezystack/lamejs.
 */
export function convertBase64WavToMp3Blob(base64Wav: string, kbps = 128): Blob {
  const bytes = base64ToUint8Array(base64Wav);
  const { samples, sampleRate, channels } = parseWavHeader(bytes);
  const encoder = new Mp3Encoder(channels === 2 ? 2 : 1, sampleRate, kbps);
  const chunkSize = 1152;
  const mp3Chunks: Uint8Array[] = [];

  if (channels === 2) {
    const left = new Int16Array(Math.floor(samples.length / 2));
    const right = new Int16Array(Math.floor(samples.length / 2));
    for (let i = 0; i < left.length; i++) {
      left[i] = samples[i * 2];
      right[i] = samples[i * 2 + 1];
    }
    for (let i = 0; i < left.length; i += chunkSize) {
      const encoded = encoder.encodeBuffer(
        left.subarray(i, i + chunkSize),
        right.subarray(i, i + chunkSize),
      );
      if (encoded.length > 0) {
        const copy = new Uint8Array(encoded.length);
        copy.set(encoded);
        mp3Chunks.push(copy);
      }
    }
  } else {
    for (let i = 0; i < samples.length; i += chunkSize) {
      const encoded = encoder.encodeBuffer(samples.subarray(i, i + chunkSize));
      if (encoded.length > 0) {
        const copy = new Uint8Array(encoded.length);
        copy.set(encoded);
        mp3Chunks.push(copy);
      }
    }
  }

  const flush = encoder.flush();
  if (flush.length > 0) {
    const copy = new Uint8Array(flush.length);
    copy.set(flush);
    mp3Chunks.push(copy);
  }

  return new Blob(mp3Chunks as BlobPart[], { type: 'audio/mpeg' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function extractWaveformBars(base64Wav: string, barCount = 72): number[] {
  try {
    const bytes = base64ToUint8Array(base64Wav);
    const { samples } = parseWavHeader(bytes);
    if (samples.length === 0) return Array.from({ length: barCount }, () => 0.2);
    const step = Math.max(1, Math.floor(samples.length / barCount));
    const bars: number[] = [];
    let maxAmp = 0.001;
    for (let i = 0; i < barCount; i++) {
      const start = i * step;
      const end = Math.min(samples.length, start + step);
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += Math.abs(samples[j]);
      }
      const avg = end > start ? sum / (end - start) : 0;
      bars.push(avg);
      if (avg > maxAmp) maxAmp = avg;
    }
    return bars.map((v) => Math.max(0.12, Math.min(1, v / maxAmp)));
  } catch {
    return Array.from({ length: barCount }, (_, i) => 0.25 + 0.4 * Math.abs(Math.sin(i * 0.35)));
  }
}

export function sanitizeFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9\-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'voxforge-audio'
  );
}

/**
 * Float32 PCM (Web Audio mic capture at 16kHz) -> base64 Int16 LE PCM string for Gemini Live API.
 */
export function float32ToPcmBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Base64 Int16 LE PCM (24kHz Gemini Live API output) -> Float32Array for AudioContext playback.
 */
export function pcmBase64ToFloat32(base64: string): Float32Array {
  const bytes = base64ToUint8Array(base64);
  const evenLen = bytes.byteLength - (bytes.byteLength % 2);
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, evenLen / 2);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

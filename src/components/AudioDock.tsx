import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Download,
  Bookmark,
  BookmarkCheck,
  X,
  Loader2,
  Volume2,
} from 'lucide-react';
import {
  base64WavToObjectUrl,
  base64ToUint8Array,
  convertBase64WavToMp3Blob,
  extractWaveformBars,
  sanitizeFilename,
  triggerBlobDownload,
} from '../lib/audioCodec';
import { formatDuration } from '../shared/catalog';

export interface ActiveClip {
  id: string;
  title: string;
  voiceName: string;
  language: string;
  modelUsed: string;
  durationSec: number;
  charCount: number;
  audioBase64: string;
  mimeType: string;
  isSaved: boolean;
}

interface AudioDockProps {
  clip: ActiveClip;
  onClose: () => void;
  onToggleSave: (clip: ActiveClip) => void;
  onDownloadLogged: (clip: ActiveClip, format: 'wav' | 'mp3') => void;
}

export const AudioDock: React.FC<AudioDockProps> = ({
  clip,
  onClose,
  onToggleSave,
  onDownloadLogged,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(clip.durationSec || 0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [encodingMp3, setEncodingMp3] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [dockError, setDockError] = useState<string | null>(null);

  const waveform = useMemo(() => extractWaveformBars(clip.audioBase64, 64), [clip.audioBase64]);

  useEffect(() => {
    const url = base64WavToObjectUrl(clip.audioBase64, clip.mimeType || 'audio/wav');
    setAudioUrl(url);
    setCurrentTime(0);
    setDuration(clip.durationSec || 0);
    setIsPlaying(false);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [clip.id, clip.audioBase64, clip.mimeType, clip.durationSec]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Auto-play newly loaded clip safely
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    el.play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }, [audioUrl]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSeek = (ratio: number) => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    el.currentTime = Math.max(0, Math.min(el.duration, ratio * el.duration));
    setCurrentTime(el.currentTime);
  };

  const handleDownloadWav = () => {
    const bytes = base64ToUint8Array(clip.audioBase64);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: 'audio/wav' });
    triggerBlobDownload(blob, `${sanitizeFilename(clip.title)}.wav`);
    onDownloadLogged(clip, 'wav');
  };

  const handleDownloadMp3 = () => {
    setEncodingMp3(true);
    setDockError(null);
    // Allow button spinner frame to paint before encoding PCM -> MP3
    setTimeout(() => {
      try {
        const blob = convertBase64WavToMp3Blob(clip.audioBase64, 128);
        triggerBlobDownload(blob, `${sanitizeFilename(clip.title)}.mp3`);
        onDownloadLogged(clip, 'mp3');
      } catch (err) {
        console.error('MP3 encoding error:', err);
        setDockError('MP3 export failed for this clip. Try WAV download instead.');
        setTimeout(() => setDockError(null), 4000);
      } finally {
        setEncodingMp3(false);
      }
    }, 30);
  };

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="fixed bottom-0 inset-x-0 z-40 bg-[#0d0e17]/95 backdrop-blur-md border-t border-[#23263a]">
      <audio
        ref={audioRef}
        src={audioUrl}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setIsPlaying(false);
          setDockError('Audio playback error. Try re-generating this clip.');
        }}
      />

      {dockError && (
        <div className="bg-rose-500/15 border-b border-rose-500/30 px-4 py-1 text-center text-[11px] text-rose-200">
          {dockError}
        </div>
      )}

      <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-2.5 flex items-center gap-3 md:gap-5">
        {/* Play / Pause */}
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
          className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-br from-violet-600 to-teal-500 text-white flex items-center justify-center hover:opacity-95 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        {/* Clip Meta */}
        <div className="min-w-0 w-36 sm:w-48 shrink-0 hidden sm:block">
          <div className="text-sm font-medium text-[#f1f2f6] truncate">{clip.title}</div>
          <div className="text-xs text-[#8d93ad] truncate">
            {clip.voiceName}
            <span aria-hidden="true"> · </span>
            {clip.language}
          </div>
        </div>

        {/* Interactive Waveform */}
        <div className="flex-1 min-w-0 flex items-center gap-2.5">
          <span className="text-xs font-mono tabular-nums text-[#8d93ad] hidden md:inline w-9 text-right shrink-0">
            {formatDuration(currentTime)}
          </span>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Audio playback progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              handleSeek((e.clientX - rect.left) / rect.width);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') handleSeek(progress + 0.05);
              if (e.key === 'ArrowLeft') handleSeek(progress - 0.05);
            }}
            className="flex-1 h-9 flex items-center gap-[2px] cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-400 rounded"
          >
            {waveform.map((amp, i) => {
              const barRatio = i / waveform.length;
              const active = barRatio <= progress;
              return (
                <div
                  key={i}
                  style={{ height: `${Math.round(amp * 28 + 4)}px` }}
                  className={`flex-1 rounded-[1px] transition-colors ${
                    active
                      ? 'bg-gradient-to-t from-violet-500 to-teal-400'
                      : 'bg-[#2a2e46] group-hover:bg-[#3a4060]'
                  }`}
                />
              );
            })}
          </div>
          <span className="text-xs font-mono tabular-nums text-[#8d93ad] hidden md:inline w-9 shrink-0">
            {formatDuration(duration)}
          </span>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const rates = [0.85, 1, 1.25, 1.5];
              const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
              setPlaybackRate(next);
            }}
            className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#b8bdd1] hover:text-white border border-[#23263a] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Cycle playback speed"
          >
            <Volume2 className="w-3.5 h-3.5" />
            {playbackRate}x
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(clip)}
            aria-label={clip.isSaved ? 'Remove from saved library' : 'Save to library'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              clip.isSaved
                ? 'border-teal-500/50 bg-teal-500/10 text-teal-300'
                : 'border-[#23263a] text-[#b8bdd1] hover:text-white hover:border-[#393e5c]'
            }`}
          >
            {clip.isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{clip.isSaved ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadWav}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#23263a] text-[#e2e4ef] hover:border-violet-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            WAV
          </button>

          <button
            type="button"
            disabled={encodingMp3}
            onClick={handleDownloadMp3}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-violet-600/90 hover:bg-violet-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {encodingMp3 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            MP3
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close player"
            className="p-1.5 text-[#8d93ad] hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

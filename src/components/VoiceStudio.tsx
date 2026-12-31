import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  Loader2,
  SlidersHorizontal,
  Volume2,
  Wand2,
  Users,
  Mic,
  Check,
  AlertCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  LANGUAGES,
  VOICE_CATALOG,
  STUDIO_PRESETS,
  EMOTIONS,
  SPEAKING_STYLES,
  EXPRESSIVE_CUES,
  VoicePersona,
  StudioPreset,
  formatDuration,
} from '../shared/catalog';
import { base64WavToObjectUrl, cacheAudioClip } from '../lib/audioCodec';
import type { ActiveClip } from './AudioDock';
import type { UserProfile, VoiceProfileRecord } from '../lib/db';
import {
  saveGenerationRecord,
  incrementUserCredits,
  saveVoiceProfile,
  deleteVoiceProfile,
  logActivity,
} from '../lib/db';

const HERO_IMAGE = '/src/assets/images/voxforge_studio_hero_1798706915391.jpg';
const CLONE_IMAGE = '/src/assets/images/voice_cloning_studio_1798706916094.jpg';

interface VoiceStudioProps {
  userProfile: UserProfile | null;
  authUid: string | null;
  customVoices: VoiceProfileRecord[];
  onClipGenerated: (clip: ActiveClip) => void;
  onRefreshDashboard: () => void;
  onRequireSignIn: () => void;
  onOpenCoach: () => void;
}

export const VoiceStudio: React.FC<VoiceStudioProps> = ({
  userProfile,
  authUid,
  customVoices,
  onClipGenerated,
  onRefreshDashboard,
  onRequireSignIn,
  onOpenCoach,
}) => {
  const [mode, setMode] = useState<'standard' | 'expressive' | 'dual'>('standard');
  const [title, setTitle] = useState('Welcome Studio Intro');
  const [text, setText] = useState(LANGUAGES[0].sampleText);
  const [language, setLanguage] = useState(userProfile?.preferredLanguage || 'en-IN');
  const [selectedVoiceId, setSelectedVoiceId] = useState(VOICE_CATALOG[0].id);
  const [secondVoiceId, setSecondVoiceId] = useState(VOICE_CATALOG[1].id);
  const [emotion, setEmotion] = useState('Warm & Friendly');
  const [style, setStyle] = useState('Conversational');
  const [tone, setTone] = useState('Clear and expressive');
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const [pauseHint, setPauseHint] = useState('');

  // Right sidebar panel
  const [panelTab, setPanelTab] = useState<'voices' | 'controls' | 'clone'>('voices');
  const [voiceFilter, setVoiceFilter] = useState<'all' | 'indian' | 'female' | 'male'>('all');
  const [voiceSearch, setVoiceSearch] = useState('');

  // Optional Cartesia Sonic provider (activated when CARTESIA_API_KEY is set in server secrets)
  const [provider, setProvider] = useState<'gemini' | 'cartesia'>('gemini');
  const [cartesiaConfigured, setCartesiaConfigured] = useState(false);
  const [cartesiaVoices, setCartesiaVoices] = useState<
    Array<{ id: string; name: string; description: string; language: string; gender: string }>
  >([]);
  const [selectedCartesiaVoiceId, setSelectedCartesiaVoiceId] = useState('');
  const [cartesiaError, setCartesiaError] = useState<string | null>(null);
  const [retryingCartesia, setRetryingCartesia] = useState(false);
  const [cartesiaDismissed, setCartesiaDismissed] = useState(false);
  const languageSyncedRef = useRef(false);

  // Generation & Preview state
  const [generating, setGenerating] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!languageSyncedRef.current && userProfile?.preferredLanguage) {
      languageSyncedRef.current = true;
      setLanguage(userProfile.preferredLanguage);
    }
  }, [userProfile?.preferredLanguage]);

  const loadCartesiaVoices = () => {
    setRetryingCartesia(true);
    fetch('/api/cartesia/voices?refresh=1')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.voices) && data.voices.length > 0) {
          setCartesiaVoices(data.voices);
          setCartesiaError(null);
          setCartesiaDismissed(false);
          setSelectedCartesiaVoiceId((prev) => prev || data.voices[0].id);
        } else if (data?.error) {
          setCartesiaError(String(data.error));
        }
      })
      .catch(() => {
        setCartesiaError('Unable to reach Cartesia voice list right now.');
      })
      .finally(() => {
        setRetryingCartesia(false);
      });
  };

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((health) => {
        if (!active || !health?.cartesiaConfigured) return;
        setCartesiaConfigured(true);
        return fetch('/api/cartesia/voices')
          .then((r) => r.json())
          .then((data) => {
            if (!active) return;
            if (Array.isArray(data?.voices) && data.voices.length > 0) {
              setCartesiaVoices(data.voices);
              setCartesiaError(null);
              setSelectedCartesiaVoiceId(data.voices[0].id);
            } else if (data?.error) {
              setCartesiaError(String(data.error));
            }
          });
      })
      .catch(() => {
        // Silent — Gemini TTS remains default
      });
    return () => {
      active = false;
    };
  }, []);

  // Voice Design & Consent-gated Cloning form
  const [newVoiceKind, setNewVoiceKind] = useState<'designed' | 'cloned'>('designed');
  const [newVoiceName, setNewVoiceName] = useState('');
  const [newVoiceGender, setNewVoiceGender] = useState<'female' | 'male' | 'neutral'>('female');
  const [newVoiceBase, setNewVoiceBase] = useState('Kore');
  const [newVoiceDesc, setNewVoiceDesc] = useState('');
  const [consentOwnerName, setConsentOwnerName] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [savingVoice, setSavingVoice] = useState(false);

  const selectedVoice: VoicePersona =
    VOICE_CATALOG.find((v) => v.id === selectedVoiceId) || VOICE_CATALOG[0];
  const secondVoice: VoicePersona =
    VOICE_CATALOG.find((v) => v.id === secondVoiceId) || VOICE_CATALOG[1];

  // Also check if user picked a custom voice profile
  const [activeCustomVoiceId, setActiveCustomVoiceId] = useState<string | null>(null);
  const activeCustomVoice = customVoices.find((v) => v.id === activeCustomVoiceId) || null;

  const filteredVoices = useMemo(() => {
    const q = voiceSearch.trim().toLowerCase();
    return VOICE_CATALOG.filter((v) => {
      if (voiceFilter === 'indian' && v.regionTag !== 'indian') return false;
      if (voiceFilter === 'female' && v.gender !== 'female') return false;
      if (voiceFilter === 'male' && v.gender !== 'male') return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.languageLabel.toLowerCase().includes(q) ||
        v.styles.some((s) => s.toLowerCase().includes(q)) ||
        v.description.toLowerCase().includes(q)
      );
    });
  }, [voiceFilter, voiceSearch]);

  const charCount = text.length;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const estimatedDurationSec = Math.max(1, Math.round((wordCount / 2.4) / Math.max(0.6, speed)));

  const applyPreset = (preset: StudioPreset) => {
    setMode(preset.mode);
    setTitle(preset.name);
    setText(preset.text);
    setLanguage(preset.language);
    setSelectedVoiceId(preset.voiceId);
    setActiveCustomVoiceId(null);
    if (preset.secondVoiceId) setSecondVoiceId(preset.secondVoiceId);
    setStyle(preset.style);
    setEmotion(preset.emotion);
    setSpeed(preset.speed);
    setPitch(preset.pitch);
    setErrorMsg(null);
    setStatusNote(`Loaded preset: ${preset.name}`);
    setTimeout(() => setStatusNote(null), 2600);
  };

  const insertCue = (token: string) => {
    setText((prev) => `${prev}${prev.endsWith(' ') || prev.length === 0 ? '' : ' '}${token} `);
    if (token.startsWith('<') || token.startsWith('|')) {
      if (mode === 'standard') setMode('expressive');
    }
  };

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewingId(null);
  };

  const handlePreviewVoice = async (voice: VoicePersona) => {
    if (previewingId === voice.id) {
      stopPreview();
      return;
    }
    stopPreview();
    setPreviewingId(voice.id);
    setErrorMsg(null);

    try {
      const resp = await fetch('/api/tts/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voice: voice.geminiVoice,
          language: voice.primaryLanguage,
          sampleLine: voice.sampleLine,
          emotion: voice.recommendedEmotion,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not load voice preview.');
      }
      const url = base64WavToObjectUrl(data.audioBase64, data.mimeType || 'audio/wav');
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setPreviewingId(null);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        setPreviewingId(null);
      };
      await audio.play();
    } catch (err) {
      setPreviewingId(null);
      setErrorMsg(err instanceof Error ? err.message : 'Preview playback failed.');
    }
  };

  const handleEnhanceScript = async () => {
    if (!text.trim()) {
      setErrorMsg('Enter a draft script before polishing.');
      return;
    }
    setEnhancing(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/tts/enhance-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          style,
          language,
          goal: mode === 'dual' ? 'natural dual-speaker podcast flow' : 'smooth natural spoken pacing',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Script refinement failed.');
      setText(data.improvedText);
      setStatusNote('Script polished for natural spoken rhythm.');
      setTimeout(() => setStatusNote(null), 2600);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to polish script.');
    } finally {
      setEnhancing(false);
    }
  };

  const handleGenerate = async () => {
    if (!text.trim()) {
      setErrorMsg('Enter some text in the script editor first.');
      return;
    }

    stopPreview();
    setGenerating(true);
    setErrorMsg(null);
    setStatusNote('Rendering studio speech...');

    const usingCartesia = provider === 'cartesia' && cartesiaConfigured && Boolean(selectedCartesiaVoiceId);
    const activeCartesiaVoice = cartesiaVoices.find((v) => v.id === selectedCartesiaVoiceId);
    const voiceToUse = activeCustomVoice ? activeCustomVoice.baseVoice : selectedVoice.geminiVoice;
    const voiceLabel = usingCartesia
      ? activeCartesiaVoice?.name || 'Cartesia Voice'
      : activeCustomVoice
      ? activeCustomVoice.name
      : selectedVoice.name;

    try {
      const resp = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voice: voiceToUse,
          secondVoice: secondVoice.geminiVoice,
          language,
          style,
          emotion,
          tone,
          speed,
          pitch,
          pauseHint,
          customDesign: activeCustomVoice ? activeCustomVoice.description : '',
          mode,
          provider: usingCartesia ? 'cartesia' : 'gemini',
          cartesiaVoiceId: usingCartesia ? selectedCartesiaVoiceId : '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Voice generation failed.');
      }

      const clipId = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await cacheAudioClip(clipId, data.audioBase64);

      const newClip: ActiveClip = {
        id: clipId,
        title: title.trim() || `${voiceLabel} Narration`,
        voiceName: mode === 'dual' && !usingCartesia ? `${voiceLabel} & ${secondVoice.name}` : voiceLabel,
        language,
        modelUsed: data.modelUsed,
        durationSec: data.durationSec || estimatedDurationSec,
        charCount: data.charCount || text.trim().length,
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || 'audio/wav',
        isSaved: false,
      };

      onClipGenerated(newClip);
      setStatusNote(`Ready · ${formatDuration(newClip.durationSec)} audio generated`);
      setTimeout(() => setStatusNote(null), 3500);

      // Persist metadata to Firestore when signed in (never blocks audio playback/download)
      if (authUid) {
        try {
          await saveGenerationRecord(
            authUid,
            {
              title: newClip.title,
              textPreview: text.trim().slice(0, 1200),
              voiceId: usingCartesia
                ? selectedCartesiaVoiceId
                : activeCustomVoice
                ? activeCustomVoice.id
                : selectedVoice.id,
              voiceName: newClip.voiceName,
              language,
              style,
              emotion,
              speed,
              pitch,
              durationSec: newClip.durationSec,
              charCount: newClip.charCount,
              modelUsed: newClip.modelUsed,
              isSaved: false,
            },
            clipId,
          );
          await incrementUserCredits(authUid, newClip.charCount);
          await logActivity(authUid, 'generation', `Generated ${newClip.durationSec}s audio (${newClip.charCount} chars) with ${newClip.voiceName}`);
          onRefreshDashboard();
        } catch (dbErr) {
          console.warn('Generation saved locally, cloud sync skipped:', dbErr);
        }
      }
    } catch (err) {
      setStatusNote(null);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate speech right now.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveCustomVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUid) {
      onRequireSignIn();
      return;
    }
    if (!newVoiceName.trim() || !newVoiceDesc.trim()) {
      setErrorMsg('Please enter both a voice name and style description.');
      return;
    }
    if (newVoiceKind === 'cloned' && (!consentChecked || !consentOwnerName.trim())) {
      setErrorMsg('Voice cloning requires explicit owner consent and the voice owner name.');
      return;
    }

    setSavingVoice(true);
    setErrorMsg(null);
    try {
      await saveVoiceProfile(authUid, {
        name: newVoiceName.trim(),
        kind: newVoiceKind,
        gender: newVoiceGender,
        language,
        baseVoice: newVoiceBase,
        description: newVoiceDesc.trim(),
        consentGiven: newVoiceKind === 'cloned' ? true : consentChecked,
        consentOwnerName: consentOwnerName.trim(),
        status: 'active',
      });
      await logActivity(authUid, 'voice', `Created ${newVoiceKind} voice profile "${newVoiceName.trim()}"`);
      setNewVoiceName('');
      setNewVoiceDesc('');
      setConsentOwnerName('');
      setConsentChecked(false);
      setStatusNote('Custom voice profile saved to your library.');
      setTimeout(() => setStatusNote(null), 2800);
      onRefreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save custom voice profile.');
    } finally {
      setSavingVoice(false);
    }
  };

  return (
    <div className="space-y-6 pb-24">
      {/* Studio Banner */}
      <section className="relative overflow-hidden rounded-xl border border-[#23263a] bg-[#11121c]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 md:p-8 flex flex-col justify-between gap-5 relative z-10">
            <div className="space-y-2.5 max-w-2xl">
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#f1f2f6]">
                Studio Voice Generation &amp; Live Coaching
              </h1>
              <p className="text-sm sm:text-[15px] text-[#a3a9c2] leading-relaxed">
                Write in Hindi, Hinglish, English, or regional Indian languages, render natural human-like speech with Gemini TTS, and export studio WAV or MP3 files instantly.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenCoach}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border border-teal-500/40 bg-teal-500/10 text-teal-200 hover:bg-teal-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                Practice Interview Out Loud
              </button>
              <span className="text-xs text-[#8d93ad] tabular-nums">
                {userProfile
                  ? `Unlimited generation enabled · ${userProfile.creditsUsed.toLocaleString('en-IN')} chars generated so far`
                  : 'Unlimited generation enabled · Sign in to sync history & library'}
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[160px] lg:min-h-full bg-[#151726]">
            <img
              src={HERO_IMAGE}
              alt="Dark acoustic recording studio with condenser microphone"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#11121c] via-[#11121c]/40 to-transparent" />
          </div>
        </div>
      </section>

      {/* Preset Quick Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <span className="text-xs text-[#8d93ad] whitespace-nowrap shrink-0 pr-1">Quick presets:</span>
        {STUDIO_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => applyPreset(preset)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#23263a] bg-[#11121c] text-[#d5d9e8] hover:border-violet-500/50 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {preset.name}
          </button>
        ))}
      </div>

      {/* Main 2-Column Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Script Editor */}
        <div className="xl:col-span-7 bg-[#11121c] border border-[#23263a] rounded-xl p-5 md:p-6 space-y-5">
          {/* Top Editor Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-[#0b0c14] border border-[#23263a] rounded-lg">
              {([
                { id: 'standard', label: 'Single Voice' },
                { id: 'expressive', label: 'Expressive' },
                { id: 'dual', label: 'Dual Speaker' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === tab.id
                      ? 'bg-[#1d2033] text-white'
                      : 'text-[#8d93ad] hover:text-[#d5d9e8]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="studio-language" className="sr-only">
                Language
              </label>
              <select
                id="studio-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-1.5 text-xs font-medium text-[#f1f2f6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-500"
              >
                <optgroup label="Indian Languages">
                  {LANGUAGES.filter((l) => l.group === 'Indian').map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label} — {l.nativeLabel}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Global Languages">
                  {LANGUAGES.filter((l) => l.group === 'Global').map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </optgroup>
              </select>

              <button
                type="button"
                onClick={() => {
                  const found = LANGUAGES.find((l) => l.code === language);
                  if (found) setText(found.sampleText);
                }}
                className="px-2.5 py-1.5 text-xs text-[#a3a9c2] hover:text-white border border-[#23263a] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sample text
              </button>
            </div>
          </div>

          {/* Clip Title */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              placeholder="Clip title (used for library & downloads)"
              className="flex-1 bg-[#0b0c14] border border-[#23263a] rounded-lg px-3.5 py-2 text-sm text-[#f1f2f6] placeholder:text-[#666c87] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-500"
            />
            {mode === 'dual' && (
              <div className="flex items-center gap-2 text-xs text-[#a3a9c2] shrink-0">
                <Users className="w-4 h-4 text-teal-400" />
                <span>
                  {selectedVoice.name} &amp; {secondVoice.name}
                </span>
              </div>
            )}
          </div>

          {/* Script Textarea */}
          <div className="space-y-2">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              placeholder={
                mode === 'dual'
                  ? 'Arjun: Welcome back!\nAnanya: Thanks for having me, |yeah| let us dive in.'
                  : 'Enter or paste your script in Hindi, English, Hinglish, Tamil, Telugu, Bengali, Marathi, Gujarati, or another language...'
              }
              className="w-full resize-y bg-[#0b0c14] border border-[#23263a] rounded-lg p-4 text-[15px] leading-relaxed text-[#f1f2f6] placeholder:text-[#5c627a] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-teal-500/70"
            />

            {/* Expressive Cue Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {EXPRESSIVE_CUES.map((cue) => (
                  <button
                    key={cue.label}
                    type="button"
                    onClick={() => insertCue(cue.token)}
                    className="px-2.5 py-1 text-xs text-[#a3a9c2] hover:text-white bg-[#171928] hover:bg-[#1f2236] border border-[#23263a] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    + {cue.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={enhancing || !text.trim()}
                onClick={handleEnhanceScript}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-teal-300 hover:text-teal-200 border border-teal-500/30 bg-teal-500/10 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {enhancing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                Polish Script
              </button>
            </div>
          </div>

          {/* Feedback messages */}
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}
          {statusNote && !errorMsg && (
            <div className="flex items-center gap-2 text-xs text-teal-300">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{statusNote}</span>
            </div>
          )}

          {/* Footer Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#23263a]">
            <div className="text-xs text-[#8d93ad] flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
              <span>{charCount.toLocaleString('en-IN')} chars · Unlimited</span>
              <span aria-hidden="true">·</span>
              <span>~{formatDuration(estimatedDurationSec)} est.</span>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-[#b8bdd1]">
                Voice: {activeCustomVoice ? activeCustomVoice.name : selectedVoice.name}
              </span>
            </div>

            <button
              type="button"
              disabled={generating || !text.trim()}
              onClick={handleGenerate}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating Audio...
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4" />
                  Generate Speech
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Voice Library / Controls / Voice Design & Cloning */}
        <div className="xl:col-span-5 bg-[#11121c] border border-[#23263a] rounded-xl p-5 md:p-6 space-y-5">
          {/* Panel Switcher */}
          <div className="flex items-center gap-1 p-1 bg-[#0b0c14] border border-[#23263a] rounded-lg">
            <button
              type="button"
              onClick={() => setPanelTab('voices')}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                panelTab === 'voices' ? 'bg-[#1d2033] text-white' : 'text-[#8d93ad] hover:text-white'
              }`}
            >
              Voice Library
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('controls')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                panelTab === 'controls' ? 'bg-[#1d2033] text-white' : 'text-[#8d93ad] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Controls
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('clone')}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                panelTab === 'clone' ? 'bg-[#1d2033] text-white' : 'text-[#8d93ad] hover:text-white'
              }`}
            >
              Design &amp; Clone
            </button>
          </div>

          {panelTab === 'voices' && (
            <div className="space-y-4">
              {cartesiaConfigured && cartesiaError && !cartesiaDismissed && cartesiaVoices.length === 0 && (
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-2">
                  <div className="leading-relaxed">
                    Cartesia Sonic is paused: {cartesiaError}. Update <strong className="text-amber-100">CARTESIA_API_KEY</strong> in Settings &rarr; Secrets and retry. Gemini TTS is active and ready.
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={retryingCartesia}
                      onClick={loadCartesiaVoices}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-400/40 text-amber-100 hover:bg-amber-500/20 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {retryingCartesia && <Loader2 className="w-3 h-3 animate-spin" />}
                      {retryingCartesia ? 'Checking...' : 'Retry'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCartesiaDismissed(true)}
                      className="px-2 py-1 text-amber-200/80 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {cartesiaConfigured && cartesiaVoices.length > 0 && (
                <div className="flex items-center justify-between gap-2 p-1 bg-[#0b0c14] border border-[#23263a] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setProvider('gemini')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      provider === 'gemini' ? 'bg-[#1d2033] text-white' : 'text-[#8d93ad] hover:text-white'
                    }`}
                  >
                    Gemini TTS
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvider('cartesia')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      provider === 'cartesia' ? 'bg-[#1d2033] text-teal-200' : 'text-[#8d93ad] hover:text-white'
                    }`}
                  >
                    Cartesia Sonic
                  </button>
                </div>
              )}

              {provider === 'cartesia' && cartesiaConfigured && (
                <div className="max-h-[430px] overflow-y-auto pr-1 divide-y divide-[#1e2133]">
                  {cartesiaVoices.map((cv) => {
                    const isSelected = selectedCartesiaVoiceId === cv.id;
                    const isPreviewing = previewingId === cv.id;
                    return (
                      <div
                        key={cv.id}
                        onClick={() => setSelectedCartesiaVoiceId(cv.id)}
                        className={`py-3 px-2.5 -mx-1 rounded-lg flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                          isSelected ? 'bg-gradient-to-r from-violet-600/15 to-teal-500/10' : 'hover:bg-[#171928]/70'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-semibold text-white">{cv.name}</div>
                          <div className="text-xs text-[#9ea3ba] leading-relaxed">{cv.description}</div>
                          <div className="text-xs text-[#737996]">
                            {cv.language} · {cv.gender}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (previewingId === cv.id) {
                              stopPreview();
                              return;
                            }
                            stopPreview();
                            setPreviewingId(cv.id);
                            try {
                              const resp = await fetch('/api/tts/preview', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  provider: 'cartesia',
                                  voice: cv.id,
                                  language: cv.language,
                                  sampleLine: 'Welcome to VoxForge AI powered by Cartesia Sonic.',
                                }),
                              });
                              const data = await resp.json();
                              if (!resp.ok) throw new Error(data.error || 'Preview failed');
                              const url = base64WavToObjectUrl(data.audioBase64, data.mimeType || 'audio/wav');
                              const audio = new Audio(url);
                              previewAudioRef.current = audio;
                              audio.onended = () => {
                                URL.revokeObjectURL(url);
                                setPreviewingId(null);
                              };
                              audio.onerror = () => {
                                URL.revokeObjectURL(url);
                                setPreviewingId(null);
                              };
                              await audio.play();
                            } catch (err) {
                              setPreviewingId(null);
                              setErrorMsg(err instanceof Error ? err.message : 'Preview failed.');
                            }
                          }}
                          className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border transition-colors cursor-pointer ${
                            isPreviewing
                              ? 'border-teal-400 bg-teal-500/20 text-teal-300'
                              : 'border-[#282b42] bg-[#151726] text-[#c7cbe0] hover:border-violet-400 hover:text-white'
                          }`}
                        >
                          {isPreviewing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {!(provider === 'cartesia' && cartesiaConfigured) && (
                <>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="search"
                  value={voiceSearch}
                  onChange={(e) => setVoiceSearch(e.target.value)}
                  placeholder="Search voice, language, or style..."
                  className="flex-1 bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-1.5 text-xs text-[#f1f2f6] placeholder:text-[#666c87] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-500"
                />
                <div className="flex items-center gap-1">
                  {(['all', 'indian', 'female', 'male'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setVoiceFilter(f)}
                      className={`px-2.5 py-1.5 text-xs capitalize rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        voiceFilter === f
                          ? 'border-violet-500/60 bg-violet-500/15 text-violet-200'
                          : 'border-[#23263a] text-[#8d93ad] hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {mode === 'dual' && (
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#0b0c14] border border-[#23263a] text-xs">
                  <span className="text-[#a3a9c2]">Co-host (Speaker 2):</span>
                  <select
                    value={secondVoiceId}
                    onChange={(e) => setSecondVoiceId(e.target.value)}
                    className="bg-[#171928] border border-[#23263a] rounded px-2.5 py-1 text-xs text-white"
                  >
                    {VOICE_CATALOG.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.gender})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Saved Custom Voices */}
              {customVoices.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#8d93ad]">Your custom voices</div>
                  <div className="divide-y divide-[#23263a] border border-[#23263a] rounded-lg overflow-hidden">
                    {customVoices.map((cv) => {
                      const active = activeCustomVoiceId === cv.id;
                      return (
                        <div
                          key={cv.id}
                          onClick={() => setActiveCustomVoiceId(cv.id)}
                          className={`p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                            active ? 'bg-violet-500/10' : 'bg-[#0d0e17] hover:bg-[#151726]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate">{cv.name}</div>
                            <div className="text-xs text-[#8d93ad] truncate">
                              {cv.kind === 'cloned' ? 'Consent-verified clone' : 'Voice design'} · Base: {cv.baseVoice}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label="Delete custom voice"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await deleteVoiceProfile(cv.id);
                              if (activeCustomVoiceId === cv.id) setActiveCustomVoiceId(null);
                              onRefreshDashboard();
                            }}
                            className="p-1.5 text-[#707793] hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Curated Voice List */}
              <div className="max-h-[430px] overflow-y-auto pr-1 divide-y divide-[#1e2133]">
                {filteredVoices.map((voice) => {
                  const isSelected = !activeCustomVoiceId && selectedVoiceId === voice.id;
                  const isPreviewing = previewingId === voice.id;
                  return (
                    <div
                      key={voice.id}
                      onClick={() => {
                        setActiveCustomVoiceId(null);
                        setSelectedVoiceId(voice.id);
                        setEmotion(voice.recommendedEmotion);
                      }}
                      className={`py-3 px-2.5 -mx-1 rounded-lg flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                        isSelected ? 'bg-gradient-to-r from-violet-600/15 to-teal-500/10' : 'hover:bg-[#171928]/70'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className={`text-sm font-semibold ${isSelected ? 'text-white' : 'text-[#e3e6f2]'}`}>
                            {voice.name}
                          </span>
                          <span className="text-xs text-[#8d93ad]">
                            {voice.gender === 'female' ? 'Female' : 'Male'} · {voice.accent}
                          </span>
                        </div>
                        <div className="text-xs text-[#9ea3ba] leading-relaxed">{voice.description}</div>
                        <div className="text-xs text-[#737996]">
                          {voice.languageLabel} · {voice.styles.join(' / ')}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePreviewVoice(voice);
                        }}
                        aria-label={isPreviewing ? `Stop ${voice.name} preview` : `Preview ${voice.name}`}
                        className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border transition-colors cursor-pointer ${
                          isPreviewing
                            ? 'border-teal-400 bg-teal-500/20 text-teal-300'
                            : 'border-[#282b42] bg-[#151726] text-[#c7cbe0] hover:border-violet-400 hover:text-white'
                        }`}
                      >
                        {isPreviewing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                      </button>
                    </div>
                  );
                })}
                {filteredVoices.length === 0 && (
                  <p className="py-8 text-center text-xs text-[#8d93ad]">No voices match your search.</p>
                )}
              </div>
                </>
              )}
            </div>
          )}

          {panelTab === 'controls' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#c5cadc] font-medium">Voice speed</span>
                  <span className="font-mono tabular-nums text-teal-300">{speed.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.4}
                  step={0.02}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-full studio-slider"
                />
                <div className="flex justify-between text-[11px] text-[#737996]">
                  <span>0.70x Slow</span>
                  <span>1.00x Natural</span>
                  <span>1.40x Fast</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#c5cadc] font-medium">Pitch register</span>
                  <span className="font-mono tabular-nums text-violet-300">
                    {pitch > 0 ? `+${pitch}` : pitch}
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={1}
                  value={pitch}
                  onChange={(e) => setPitch(Number(e.target.value))}
                  className="w-full studio-slider"
                />
                <div className="flex justify-between text-[11px] text-[#737996]">
                  <span>Deeper (-6)</span>
                  <span>Balanced (0)</span>
                  <span>Brighter (+6)</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#c5cadc]">Emotion</label>
                  <select
                    value={emotion}
                    onChange={(e) => setEmotion(e.target.value)}
                    className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
                  >
                    {EMOTIONS.map((em) => (
                      <option key={em} value={em}>
                        {em}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#c5cadc]">Speaking style</label>
                  <select
                    value={style}
                    onChange={(e) => setStyle(e.target.value)}
                    className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
                  >
                    {SPEAKING_STYLES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#c5cadc]">Tone direction</label>
                <input
                  type="text"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  maxLength={120}
                  placeholder="e.g., Crisp, intimate studio warmth with gentle smile"
                  className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white placeholder:text-[#5c627a]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#c5cadc]">
                  Pause &amp; pronunciation guide
                </label>
                <textarea
                  value={pauseHint}
                  onChange={(e) => setPauseHint(e.target.value)}
                  maxLength={240}
                  rows={3}
                  placeholder="e.g., Pronounce VoxForge as Vox-Forge; pause briefly after numbers and before the final call to action."
                  className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg p-3 text-xs text-white placeholder:text-[#5c627a]"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setSpeed(1.0);
                  setPitch(0);
                  setEmotion('Natural');
                  setStyle('Conversational');
                  setTone('Clear and expressive');
                  setPauseHint('');
                }}
                className="w-full py-2 text-xs font-medium text-[#a3a9c2] hover:text-white border border-[#23263a] rounded-lg transition-colors cursor-pointer"
              >
                Reset Voice Controls
              </button>
            </div>
          )}

          {panelTab === 'clone' && (
            <form onSubmit={handleSaveCustomVoice} className="space-y-4">
              <div className="relative h-28 rounded-lg overflow-hidden border border-[#23263a]">
                <img
                  src={CLONE_IMAGE}
                  alt="Dark audio engineering console"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090f]/95 via-[#09090f]/45 to-transparent flex items-end p-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Voice Design &amp; Cloning Studio</div>
                    <div className="text-xs text-[#b8bdd1]">
                      Craft custom personas with Flash TTS or log consent-verified voice profiles.
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['designed', 'cloned'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setNewVoiceKind(k)}
                    className={`py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      newVoiceKind === k
                        ? 'border-violet-500/60 bg-violet-500/15 text-white'
                        : 'border-[#23263a] text-[#8d93ad] hover:text-white'
                    }`}
                  >
                    {k === 'designed' ? 'Design Persona' : 'Consent Voice Clone'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#c5cadc]">Profile name</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={newVoiceName}
                    onChange={(e) => setNewVoiceName(e.target.value)}
                    placeholder="e.g., Kabir Docu"
                    className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[#c5cadc]">Base model voice</label>
                  <select
                    value={newVoiceBase}
                    onChange={(e) => setNewVoiceBase(e.target.value)}
                    className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
                  >
                    {VOICE_CATALOG.map((v) => (
                      <option key={v.id} value={v.geminiVoice}>
                        {v.geminiVoice} ({v.name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#c5cadc]">Voice style &amp; persona brief</label>
                <textarea
                  required
                  maxLength={500}
                  rows={3}
                  value={newVoiceDesc}
                  onChange={(e) => setNewVoiceDesc(e.target.value)}
                  placeholder="Describe age, texture, pacing, warmth, regional inflection, and ideal use cases..."
                  className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg p-3 text-xs text-white placeholder:text-[#5c627a]"
                />
              </div>

              {newVoiceKind === 'cloned' && (
                <div className="space-y-3 p-3 rounded-lg bg-[#0b0c14] border border-[#23263a]">
                  <div className="space-y-1">
                    <label className="text-xs text-[#c5cadc]">Voice owner full name</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={consentOwnerName}
                      onChange={(e) => setConsentOwnerName(e.target.value)}
                      placeholder="Full legal name of the voice owner"
                      className="w-full bg-[#11121c] border border-[#23263a] rounded-lg px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                  <label className="flex items-start gap-2 text-xs text-[#a3a9c2] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-0.5 accent-teal-500"
                    />
                    <span>
                      I confirm I have explicit written consent from the voice owner to create and synthesize this voice profile.
                    </span>
                  </label>
                  <p className="text-[11px] text-[#737996]">
                    Voice cloning replication binds to provider tier capabilities. In this studio, your profile is saved securely with persona direction ready to run on Expressive TTS.
                  </p>
                </div>
              )}

              <div className="flex items-center gap-3">
                <select
                  value={newVoiceGender}
                  onChange={(e) => setNewVoiceGender(e.target.value as 'female' | 'male' | 'neutral')}
                  className="bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="neutral">Neutral</option>
                </select>
                <button
                  type="submit"
                  disabled={savingVoice}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                >
                  {savingVoice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  {authUid ? 'Save Voice Profile' : 'Sign In to Save Voice'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

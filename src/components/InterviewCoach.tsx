import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Shuffle,
  Loader2,
  ArrowRight,
  Check,
  AlertCircle,
  MessageSquareText,
} from 'lucide-react';
import { INTERVIEW_ROLES, VOICE_CATALOG, formatDuration } from '../shared/catalog';
import { float32ToPcmBase64, pcmBase64ToFloat32 } from '../lib/audioCodec';
import {
  saveInterviewSession,
  incrementUserLiveSessions,
  logActivity,
  type InterviewSessionRecord,
  type UserProfile,
} from '../lib/db';

const COACH_AVATAR = '/src/assets/images/interview_coach_avatar_1798706914396.jpg';
const FILLER_REGEX = /\b(um|uh|er|ah|like|basically|actually|literally|you know|sort of|kind of)\b/gi;

interface TranscriptLine {
  id: string;
  speaker: 'you' | 'coach';
  text: string;
}

interface CoachNotes {
  pacingVerdict: string;
  pacingNote: string;
  clarityNote: string;
  fillerNote: string;
  strengths: string[];
  nextTip: string;
  improvedOpening: string;
}

interface InterviewCoachProps {
  authUid: string | null;
  userProfile: UserProfile | null;
  recentSessions: InterviewSessionRecord[];
  onRefreshDashboard: () => void;
}

export const InterviewCoach: React.FC<InterviewCoachProps> = ({
  authUid,
  userProfile,
  recentSessions,
  onRefreshDashboard,
}) => {
  const [roleId, setRoleId] = useState(INTERVIEW_ROLES[0].id);
  const [customRole, setCustomRole] = useState('');
  const [questionIdx, setQuestionIdx] = useState(0);
  const [coachVoice, setCoachVoice] = useState('Zephyr');
  const [coachTone, setCoachTone] = useState('Friendly & Direct');
  const [language, setLanguage] = useState('English');

  // Live session state
  const [sessionState, setSessionState] = useState<'idle' | 'connecting' | 'live' | 'analyzing'>('idle');
  const [muted, setMuted] = useState(false);
  const [coachSpeaking, setCoachSpeaking] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<{ wpm: number; notes: CoachNotes } | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  // Refs to prevent stale closures inside audio/ws callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef<number>(0);
  const mutedRef = useRef<boolean>(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const elapsedRef = useRef<number>(0);
  const transcriptRef = useRef<TranscriptLine[]>([]);
  const timerRef = useRef<number | null>(null);
  const speakingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    transcriptRef.current = transcript;
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  useEffect(() => {
    elapsedRef.current = elapsedSec;
  }, [elapsedSec]);

  useEffect(() => {
    return () => {
      cleanupSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedRole = INTERVIEW_ROLES.find((r) => r.id === roleId) || INTERVIEW_ROLES[0];
  const activeRoleTitle = roleId === 'custom' && customRole.trim() ? customRole.trim() : selectedRole.title;
  const currentQuestion = selectedRole.questions[questionIdx % selectedRole.questions.length];

  const userWords = transcript
    .filter((t) => t.speaker === 'you')
    .map((t) => t.text)
    .join(' ')
    .trim();
  const wordCount = userWords ? userWords.split(/\s+/).length : 0;
  const fillerCount = userWords ? (userWords.match(FILLER_REGEX) || []).length : 0;
  const liveWpm = elapsedSec >= 4 && wordCount > 0 ? Math.round((wordCount / elapsedSec) * 60) : 0;

  const stopQueuedOutput = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
    setCoachSpeaking(false);
  };

  const cleanupSession = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (speakingTimeoutRef.current !== null) {
      window.clearTimeout(speakingTimeoutRef.current);
      speakingTimeoutRef.current = null;
    }
    stopQueuedOutput();

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'stop' }));
      } catch {
        // ignore
      }
      wsRef.current.close();
      wsRef.current = null;
    }
    setMicLevel(0);
    setCoachSpeaking(false);
  };

  const appendTranscript = (speaker: 'you' | 'coach', chunk: string) => {
    if (!chunk) return;
    setTranscript((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        const updated = [...prev];
        updated[updated.length - 1] = { ...last, text: `${last.text}${chunk}` };
        return updated;
      }
      return [
        ...prev,
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, speaker, text: chunk },
      ];
    });
  };

  const scheduleAudioChunk = (base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const float32 = pcmBase64ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
      if (activeSourcesRef.current.length === 0) {
        setCoachSpeaking(false);
      }
    };

    setCoachSpeaking(true);
    if (speakingTimeoutRef.current !== null) window.clearTimeout(speakingTimeoutRef.current);
    speakingTimeoutRef.current = window.setTimeout(() => {
      if (activeSourcesRef.current.length === 0) setCoachSpeaking(false);
    }, Math.ceil((buffer.duration + 0.25) * 1000));
  };

  const startLiveCoaching = async () => {
    setErrorMsg(null);
    setAnalysis(null);
    setTranscript([]);
    setElapsedSec(0);
    setMuted(false);
    setSessionState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await Promise.allSettled([inputCtx.resume(), outputCtx.resume()]);
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${window.location.host}/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(
          JSON.stringify({
            type: 'start',
            role: activeRoleTitle,
            question: currentQuestion,
            voiceName: coachVoice,
            coachTone,
            language,
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.type === 'ready') {
          setSessionState('live');
          // Start elapsed timer
          timerRef.current = window.setInterval(() => {
            setElapsedSec((s) => s + 1);
          }, 1000);

          // Connect mic capture to WS
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;
          processor.onaudioprocess = (e) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) {
              setMicLevel(0);
              return;
            }
            const channel = e.inputBuffer.getChannelData(0);
            let sum = 0;
            for (let i = 0; i < channel.length; i += 8) {
              sum += Math.abs(channel[i]);
            }
            const avg = Math.min(1, (sum / (channel.length / 8)) * 5);
            setMicLevel(avg);
            const pcmBase64 = float32ToPcmBase64(channel);
            ws.send(JSON.stringify({ type: 'audio', audio: pcmBase64 }));
          };
          source.connect(processor);
          processor.connect(inputCtx.destination);
        } else if (msg.type === 'audio' && typeof msg.audio === 'string') {
          scheduleAudioChunk(msg.audio);
        } else if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
          appendTranscript('you', msg.text);
        } else if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
          appendTranscript('coach', msg.text);
        } else if (msg.type === 'interrupted') {
          stopQueuedOutput();
        } else if (msg.type === 'error') {
          setErrorMsg(String(msg.message || 'Live voice connection encountered an error.'));
          cleanupSession();
          setSessionState('idle');
        } else if (msg.type === 'closed') {
          setSessionState((prev) => (prev === 'live' || prev === 'connecting' ? 'idle' : prev));
        }
      };

      ws.onclose = () => {
        setSessionState((prev) => (prev === 'live' || prev === 'connecting' ? 'idle' : prev));
      };

      ws.onerror = () => {
        setErrorMsg('Unable to open the live voice socket. Please try again.');
        cleanupSession();
        setSessionState('idle');
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone access was denied. Please allow microphone permissions to practice out loud.'
          : err instanceof Error
          ? err.message
          : 'Could not start live coaching.';
      setErrorMsg(msg);
      cleanupSession();
      setSessionState('idle');
    }
  };

  const askNextQuestion = () => {
    const nextIdx = (questionIdx + 1) % selectedRole.questions.length;
    setQuestionIdx(nextIdx);
    const nextQ = selectedRole.questions[nextIdx];
    if (sessionState === 'live' && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'text',
          text: `Great! Please briefly acknowledge my last answer in one short sentence and now ask me this next question: "${nextQ}"`,
        }),
      );
    }
  };

  const endAndAnalyze = async () => {
    const finalTranscriptLines = [...transcriptRef.current];
    const finalDuration = Math.max(1, elapsedRef.current);
    cleanupSession();

    const userText = finalTranscriptLines
      .filter((t) => t.speaker === 'you')
      .map((t) => t.text)
      .join(' ')
      .trim();

    if (!userText) {
      setSessionState('idle');
      setErrorMsg('No spoken answer was transcribed yet. Start a session and answer out loud to receive pacing and clarity notes.');
      return;
    }

    const finalWordCount = userText.split(/\s+/).length;
    const finalFillerCount = (userText.match(FILLER_REGEX) || []).length;

    setSessionState('analyzing');
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/coach/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: activeRoleTitle,
          question: currentQuestion,
          transcript: userText,
          durationSec: finalDuration,
          wordCount: finalWordCount,
          fillerCount: finalFillerCount,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not generate coaching notes.');
      setAnalysis({ wpm: data.wpm, notes: data.notes });

      if (authUid) {
        try {
          await saveInterviewSession(authUid, {
            role: activeRoleTitle,
            question: currentQuestion,
            durationSec: finalDuration,
            wordCount: finalWordCount,
            wpm: data.wpm || 0,
            pacingVerdict: data.notes.pacingVerdict || 'Measured',
            pacingNote: data.notes.pacingNote || '-',
            clarityNote: data.notes.clarityNote || '-',
            fillerNote: data.notes.fillerNote || '-',
            strengths: Array.isArray(data.notes.strengths) ? data.notes.strengths : [],
            nextTip: data.notes.nextTip || '-',
            improvedOpening: data.notes.improvedOpening || '-',
            transcriptPreview: userText.slice(0, 2000),
          });
          await incrementUserLiveSessions(authUid);
          await logActivity(authUid, 'coach', `Completed ${activeRoleTitle} live coaching (${data.wpm} WPM)`);
          onRefreshDashboard();
        } catch (dbErr) {
          console.warn('Coaching notes displayed, cloud save skipped:', dbErr);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze session.');
    } finally {
      setSessionState('idle');
    }
  };

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white border-dotted border-[15px]">
            Live Voice Interview Coach
          </h1>
          <p className="text-sm text-[#a3a9c2] leading-relaxed">
            Pick a role, answer out loud with a real-time conversational coach powered by live audio streaming, and get concise pacing and clarity notes immediately afterward.
          </p>
        </div>
        <div className="text-xs text-teal-300/90 tabular-nums">
          Unlimited live sessions
          {userProfile ? ` · ${userProfile.liveSessionsUsed} completed` : ''}
        </div>
      </div>

      {/* Role Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {INTERVIEW_ROLES.map((role) => (
          <button
            key={role.id}
            type="button"
            disabled={sessionState === 'live' || sessionState === 'connecting'}
            onClick={() => {
              setRoleId(role.id);
              setQuestionIdx(0);
            }}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
              roleId === role.id
                ? 'border-teal-500/60 bg-teal-500/15 text-teal-100'
                : 'border-[#23263a] bg-[#11121c] text-[#b8bdd1] hover:text-white hover:border-[#393e5c]'
            }`}
          >
            {role.title}
          </button>
        ))}
      </div>

      {/* Main 2-Column Coach Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live Coach Stage */}
        <div className="xl:col-span-7 bg-[#11121c] border border-[#23263a] rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="relative w-24 h-24 shrink-0 rounded-2xl overflow-hidden border border-[#282b42] bg-[#171928]">
              <img
                src={COACH_AVATAR}
                alt="Friendly live interview coach"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              {coachSpeaking && (
                <div className="absolute bottom-2 inset-x-0 flex items-end justify-center gap-1 h-6 bg-gradient-to-t from-black/80 to-transparent pb-1">
                  <span className="w-1 h-4 bg-teal-400 rounded-full animate-eq-1" />
                  <span className="w-1 h-5 bg-violet-400 rounded-full animate-eq-2" />
                  <span className="w-1 h-3 bg-teal-300 rounded-full animate-eq-3" />
                  <span className="w-1 h-4 bg-violet-300 rounded-full animate-eq-4" />
                </div>
              )}
            </div>

            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="text-lg font-semibold text-white">{activeRoleTitle} Practice</div>
              <p className="text-xs text-[#9ea3ba]">{selectedRole.focus}</p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#8d93ad] font-mono tabular-nums">
                <span>Time: {formatDuration(elapsedSec)}</span>
                <span aria-hidden="true">·</span>
                <span>Words: {wordCount}</span>
                <span aria-hidden="true">·</span>
                <span>Pace: {liveWpm > 0 ? `${liveWpm} WPM` : '—'}</span>
                <span aria-hidden="true">·</span>
                <span>Fillers: {fillerCount}</span>
              </div>
            </div>
          </div>

          {roleId === 'custom' && sessionState === 'idle' && (
            <input
              type="text"
              value={customRole}
              onChange={(e) => setCustomRole(e.target.value)}
              placeholder="Enter your target role (e.g., Cloud Architect, Founder Pitch)"
              maxLength={80}
              className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3.5 py-2 text-sm text-white placeholder:text-[#5c627a]"
            />
          )}

          {/* Active Prompt Card */}
          <div className="p-4 rounded-lg bg-[#0b0c14] border border-[#23263a] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-teal-300 font-medium">Current interview prompt</span>
              <button
                type="button"
                onClick={askNextQuestion}
                className="inline-flex items-center gap-1.5 text-xs text-[#a3a9c2] hover:text-white transition-colors cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                {sessionState === 'live' ? 'Ask Next Question' : 'Shuffle Question'}
              </button>
            </div>
            <p className="text-[15px] leading-relaxed text-[#f1f2f6] font-medium">
              {currentQuestion}
            </p>
          </div>

          {/* Setup Controls when idle */}
          {sessionState === 'idle' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#9ea3ba]">Coach voice</label>
                <select
                  value={coachVoice}
                  onChange={(e) => setCoachVoice(e.target.value)}
                  className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
                >
                  {VOICE_CATALOG.slice(0, 6).map((v) => (
                    <option key={v.id} value={v.geminiVoice}>
                      {v.name} ({v.gender})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#9ea3ba]">Coaching style</label>
                <select
                  value={coachTone}
                  onChange={(e) => setCoachTone(e.target.value)}
                  className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="Friendly & Direct">Friendly &amp; Direct</option>
                  <option value="Warm & Encouraging">Warm &amp; Encouraging</option>
                  <option value="Sharp Hiring Manager">Sharp Hiring Manager</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#9ea3ba]">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Hinglish">Hinglish</option>
                </select>
              </div>
            </div>
          )}

          {/* Error Feedback */}
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {sessionState === 'idle' && (
              <button
                type="button"
                onClick={startLiveCoaching}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white hover:opacity-95 transition-opacity cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                Start Live Coaching
              </button>
            )}

            {sessionState === 'connecting' && (
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1d2033] text-[#d5d9e8]"
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                Connecting Live Audio...
              </button>
            )}

            {sessionState === 'analyzing' && (
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1d2033] text-[#d5d9e8]"
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating Pacing &amp; Clarity Notes...
              </button>
            )}

            {sessionState === 'live' && (
              <>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors cursor-pointer ${
                    muted
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                      : 'border-[#282b42] bg-[#171928] text-white hover:border-teal-500/50'
                  }`}
                >
                  {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-teal-400" />}
                  {muted ? 'Unmute Mic' : 'Mute Mic'}
                </button>

                <div className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0b0c14] border border-[#23263a]">
                  <span className="text-[11px] text-[#8d93ad]">Mic</span>
                  <div className="w-16 h-1.5 bg-[#23263a] rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.round(micLevel * 100)}%` }}
                      className="h-full bg-gradient-to-r from-violet-500 to-teal-400 transition-[width] duration-75"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={endAndAnalyze}
                  className="ml-auto inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  End &amp; Get Notes
                </button>
              </>
            )}
          </div>

          {/* Live Transcript */}
          <div className="space-y-2 border-t border-[#23263a] pt-4">
            <div className="flex items-center gap-2 text-xs font-medium text-[#9ea3ba]">
              <MessageSquareText className="w-3.5 h-3.5" />
              Live conversation transcript
            </div>
            <div className="h-56 overflow-y-auto bg-[#0b0c14] border border-[#23263a] rounded-lg p-4 space-y-3">
              {transcript.length === 0 ? (
                <p className="text-xs text-[#666c87] text-center py-14">
                  Click &ldquo;Start Live Coaching&rdquo; — your coach will greet you out loud and ask the opening question. Speak naturally to see your live transcript here.
                </p>
              ) : (
                transcript.map((line) => (
                  <div key={line.id} className="space-y-0.5">
                    <div
                      className={`text-xs font-medium ${
                        line.speaker === 'coach' ? 'text-teal-300' : 'text-violet-300'
                      }`}
                    >
                      {line.speaker === 'coach' ? 'Coach' : 'You'}
                    </div>
                    <p className="text-sm text-[#e4e7f2] leading-relaxed">{line.text}</p>
                  </div>
                ))
              )}
              <div ref={transcriptEndRef} />
            </div>
          </div>
        </div>

        {/* Right: Concise Pacing & Clarity Notes */}
        <div className="xl:col-span-5 space-y-5">
          <div className="bg-[#11121c] border border-[#23263a] rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">Pacing &amp; Clarity Notes</h2>
              {analysis && (
                <span className="text-xs font-mono tabular-nums text-teal-300">
                  {analysis.wpm} WPM · {analysis.notes.pacingVerdict}
                </span>
              )}
            </div>

            {!analysis ? (
              <div className="space-y-4 text-sm text-[#9ea3ba]">
                <p className="leading-relaxed">
                  After you finish answering out loud and click <strong className="text-white">End &amp; Get Notes</strong>, you will receive concise feedback tailored to your exact wording and cadence:
                </p>
                <div className="divide-y divide-[#23263a] border border-[#23263a] rounded-lg bg-[#0b0c14] text-xs">
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-[#c5cadc]">Ideal interview pace</span>
                    <span className="font-mono tabular-nums text-teal-300">125 – 155 WPM</span>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-[#c5cadc]">Filler word tracking</span>
                    <span className="text-[#8d93ad]">um, uh, like, basically</span>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-[#c5cadc]">Clarity &amp; stronger opening</span>
                    <span className="text-[#8d93ad]">1-2 crisp sentences</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-sm">
                <div className="p-3.5 rounded-lg bg-[#0b0c14] border border-[#23263a] space-y-1">
                  <div className="text-xs font-medium text-teal-300">Pacing</div>
                  <p className="text-[#e4e7f2] leading-relaxed">{analysis.notes.pacingNote}</p>
                </div>

                <div className="p-3.5 rounded-lg bg-[#0b0c14] border border-[#23263a] space-y-1">
                  <div className="text-xs font-medium text-violet-300">Clarity</div>
                  <p className="text-[#e4e7f2] leading-relaxed">{analysis.notes.clarityNote}</p>
                </div>

                <div className="p-3.5 rounded-lg bg-[#0b0c14] border border-[#23263a] space-y-1">
                  <div className="text-xs font-medium text-[#b8bdd1]">Filler words &amp; tightness</div>
                  <p className="text-[#d6daea] leading-relaxed">{analysis.notes.fillerNote}</p>
                </div>

                {analysis.notes.strengths?.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#a3a9c2]">What worked well</div>
                    <ul className="space-y-1.5">
                      {analysis.notes.strengths.map((s, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-xs text-[#e4e7f2]">
                          <Check className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="p-3.5 rounded-lg bg-gradient-to-br from-violet-600/10 to-teal-500/10 border border-[#2d314c] space-y-1">
                  <div className="text-xs font-medium text-white flex items-center gap-1.5">
                    <ArrowRight className="w-3.5 h-3.5 text-teal-300" />
                    Stronger opening line
                  </div>
                  <p className="text-xs text-[#e4e7f2] leading-relaxed italic">
                    &ldquo;{analysis.notes.improvedOpening}&rdquo;
                  </p>
                </div>

                <p className="text-xs text-[#a3a9c2]">
                  <strong className="text-white">Next practice tip:</strong> {analysis.notes.nextTip}
                </p>
              </div>
            )}
          </div>

          {/* Recent Saved Coaching Notes */}
          {recentSessions.length > 0 && (
            <div className="bg-[#11121c] border border-[#23263a] rounded-xl p-5 space-y-3">
              <div className="text-sm font-semibold text-white">Recent practice sessions</div>
              <div className="divide-y divide-[#1e2133]">
                {recentSessions.slice(0, 4).map((sess) => (
                  <div key={sess.id} className="py-2.5 space-y-0.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#f1f2f6]">{sess.role}</span>
                      <span className="font-mono tabular-nums text-teal-300">
                        {sess.wpm} WPM · {sess.pacingVerdict}
                      </span>
                    </div>
                    <p className="text-xs text-[#8d93ad] truncate">{sess.clarityNote}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

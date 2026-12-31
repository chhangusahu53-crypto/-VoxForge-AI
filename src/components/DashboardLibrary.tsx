import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  Bookmark,
  BookmarkCheck,
  Trash2,
  Download,
  UserCheck,
  LogOut,
  Check,
  Loader2,
} from 'lucide-react';
import {
  LANGUAGES,
  formatDuration,
} from '../shared/catalog';
import {
  deleteGenerationRecord,
  deleteInterviewSession,
  deleteVoiceProfile,
  toggleGenerationSaved,
  updateUserPreferences,
  type DownloadRecord,
  type GenerationRecord,
  type InterviewSessionRecord,
  type UserProfile,
  type VoiceProfileRecord,
} from '../lib/db';
import {
  deleteCachedAudioClip,
  getCachedAudioClip,
} from '../lib/audioCodec';
import type { ActiveClip } from './AudioDock';

interface DashboardLibraryProps {
  authUid: string | null;
  userProfile: UserProfile | null;
  generations: GenerationRecord[];
  downloads: DownloadRecord[];
  interviewSessions: InterviewSessionRecord[];
  voiceProfiles: VoiceProfileRecord[];
  onPlayClip: (clip: ActiveClip) => void;
  onRefresh: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenStudio: () => void;
  onOpenPlans: () => void;
}

export const DashboardLibrary: React.FC<DashboardLibraryProps> = ({
  authUid,
  userProfile,
  generations,
  downloads,
  interviewSessions,
  voiceProfiles,
  onPlayClip,
  onRefresh,
  onSignIn,
  onSignOut,
  onOpenStudio,
  onOpenPlans,
}) => {
  const [tab, setTab] = useState<'history' | 'saved' | 'downloads' | 'interviews' | 'voices' | 'settings'>('history');
  const [search, setSearch] = useState('');
  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [preferredLanguage, setPreferredLanguage] = useState(userProfile?.preferredLanguage || 'en-IN');
  const [defaultFormat, setDefaultFormat] = useState<'wav' | 'mp3'>(userProfile?.defaultFormat || 'mp3');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefSaved, setPrefSaved] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!userProfile) return;
    setDisplayName(userProfile.displayName || '');
    setPreferredLanguage(userProfile.preferredLanguage || 'en-IN');
    setDefaultFormat(userProfile.defaultFormat === 'wav' ? 'wav' : 'mp3');
  }, [userProfile]);

  const filteredGenerations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return generations.filter((g) => {
      if (tab === 'saved' && !g.isSaved) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.voiceName.toLowerCase().includes(q) ||
        g.textPreview.toLowerCase().includes(q)
      );
    });
  }, [generations, tab, search]);

  const handleLoadAudio = async (gen: GenerationRecord) => {
    const cached = await getCachedAudioClip(gen.id);
    if (!cached) {
      setNotice('Audio preview for this older clip is not cached in this browser session. Re-generate it from the Voice Studio to replay or export.');
      setTimeout(() => setNotice(null), 4000);
      return;
    }
    onPlayClip({
      id: gen.id,
      title: gen.title,
      voiceName: gen.voiceName,
      language: gen.language,
      modelUsed: gen.modelUsed,
      durationSec: gen.durationSec,
      charCount: gen.charCount,
      audioBase64: cached,
      mimeType: 'audio/wav',
      isSaved: gen.isSaved,
    });
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUid) return;
    setSavingPrefs(true);
    try {
      await updateUserPreferences(authUid, {
        displayName: displayName || userProfile?.displayName || 'Creator',
        preferredLanguage,
        defaultFormat,
      });
      setPrefSaved(true);
      setTimeout(() => setPrefSaved(false), 2500);
      onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save preferences.');
      setTimeout(() => setNotice(null), 4000);
    } finally {
      setSavingPrefs(false);
    }
  };

  if (!authUid || !userProfile) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-5">
        <div className="w-12 h-12 mx-auto rounded-xl bg-gradient-to-br from-violet-600/20 to-teal-500/20 border border-[#23263a] flex items-center justify-center">
          <UserCheck className="w-6 h-6 text-teal-300" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-white">Your VoxForge Library &amp; Dashboard</h1>
          <p className="text-sm text-[#9ea3ba] leading-relaxed">
            Sign in with Google to sync your voice generation history, saved audio library, custom voice profiles, download logs, monthly credits, and live interview coaching notes.
          </p>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white hover:opacity-95 transition-opacity cursor-pointer"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-24">
      {/* Profile & Quota Summary */}
      <div className="bg-[#11121c] border border-[#23263a] rounded-xl p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-5 space-y-1">
          <h1 className="text-2xl font-semibold text-white">{userProfile.displayName}</h1>
          <div className="text-xs text-[#8d93ad]">
            {userProfile.email} · {userProfile.plan.toUpperCase()} Plan · {userProfile.role}
          </div>
          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenPlans}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-violet-500/40 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20 transition-colors cursor-pointer"
            >
              Manage Plan
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#23263a] text-[#a3a9c2] hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t md:border-t-0 md:border-l border-[#23263a] pt-4 md:pt-0 md:pl-6">
          <div className="space-y-1">
            <div className="text-xs text-[#8d93ad]">Characters generated</div>
            <div className="text-lg font-mono font-semibold tabular-nums text-white">
              {userProfile.creditsUsed.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-teal-300">
              Unlimited generation enabled
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-[#8d93ad]">Saved audio clips</div>
            <div className="text-lg font-mono font-semibold tabular-nums text-white">
              {generations.filter((g) => g.isSaved).length}
            </div>
            <div className="text-[11px] text-[#737996] tabular-nums">
              {generations.length} total generated
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-[#8d93ad]">Live coach runs</div>
            <div className="text-lg font-mono font-semibold tabular-nums text-white">
              {userProfile.liveSessionsUsed}
            </div>
            <div className="text-[11px] text-teal-300">
              Unlimited · {downloads.length} downloads
            </div>
          </div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#11121c] border border-[#23263a] rounded-lg overflow-x-auto">
          {([
            { id: 'history', label: 'History' },
            { id: 'saved', label: 'Saved Library' },
            { id: 'downloads', label: 'Downloads' },
            { id: 'interviews', label: 'Interview Notes' },
            { id: 'voices', label: 'Voice Profiles' },
            { id: 'settings', label: 'Settings' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id ? 'bg-[#1d2033] text-white' : 'text-[#8d93ad] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {(tab === 'history' || tab === 'saved') && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter clips..."
            className="bg-[#11121c] border border-[#23263a] rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-[#666c87] w-full sm:w-60"
          />
        )}
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          {notice}
        </div>
      )}

      {/* History / Saved Table */}
      {(tab === 'history' || tab === 'saved') && (
        <div className="bg-[#11121c] border border-[#23263a] rounded-xl overflow-hidden">
          {filteredGenerations.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm text-[#9ea3ba]">
                {tab === 'saved'
                  ? 'No saved audio clips yet. Bookmark any generated clip to keep it here.'
                  : 'No voice generations yet. Head to the Voice Studio to create your first clip.'}
              </p>
              <button
                type="button"
                onClick={onOpenStudio}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-violet-600 text-white hover:bg-violet-500 transition-colors cursor-pointer"
              >
                Open Voice Studio
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#23263a] text-[#8d93ad]">
                    <th className="py-3 px-4 font-medium">Clip</th>
                    <th className="py-3 px-4 font-medium">Voice &amp; Language</th>
                    <th className="py-3 px-4 font-medium text-right">Duration</th>
                    <th className="py-3 px-4 font-medium text-right">Chars</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e2133]">
                  {filteredGenerations.map((gen) => (
                    <tr key={gen.id} className="hover:bg-[#161826] transition-colors">
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-[#f1f2f6] truncate">{gen.title}</div>
                        <div className="text-[#8d93ad] truncate">{gen.textPreview}</div>
                      </td>
                      <td className="py-3 px-4 text-[#c5cadc] whitespace-nowrap">
                        {gen.voiceName} · {gen.language}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#c5cadc] whitespace-nowrap">
                        {formatDuration(gen.durationSec)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#9ea3ba] whitespace-nowrap">
                        {gen.charCount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadAudio(gen)}
                            title="Play & download"
                            className="p-1.5 rounded-md border border-[#282b42] text-teal-300 hover:bg-teal-500/15 transition-colors cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await toggleGenerationSaved(gen.id, !gen.isSaved);
                              onRefresh();
                            }}
                            title={gen.isSaved ? 'Unsave clip' : 'Save to library'}
                            className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                              gen.isSaved
                                ? 'border-teal-500/50 text-teal-300 bg-teal-500/10'
                                : 'border-[#282b42] text-[#8d93ad] hover:text-white'
                            }`}
                          >
                            {gen.isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteGenerationRecord(gen.id);
                              await deleteCachedAudioClip(gen.id);
                              onRefresh();
                            }}
                            title="Delete clip"
                            className="p-1.5 rounded-md border border-[#282b42] text-[#8d93ad] hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Downloads Log */}
      {tab === 'downloads' && (
        <div className="bg-[#11121c] border border-[#23263a] rounded-xl overflow-hidden">
          {downloads.length === 0 ? (
            <p className="p-10 text-center text-sm text-[#9ea3ba]">
              No downloads recorded yet. Export any clip as WAV or MP3 from the player dock.
            </p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#23263a] text-[#8d93ad]">
                  <th className="py-3 px-4 font-medium">File</th>
                  <th className="py-3 px-4 font-medium">Format</th>
                  <th className="py-3 px-4 font-medium text-right">Chars</th>
                  <th className="py-3 px-4 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1e2133]">
                {downloads.map((dl) => (
                  <tr key={dl.id} className="hover:bg-[#161826]">
                    <td className="py-3 px-4 font-medium text-white flex items-center gap-2">
                      <Download className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                      {dl.title}
                    </td>
                    <td className="py-3 px-4 uppercase font-mono text-teal-300">{dl.format}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#a3a9c2]">
                      {dl.charCount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#8d93ad]">
                      {new Date(dl.createdAtMs).toLocaleDateString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Interview Sessions */}
      {tab === 'interviews' && (
        <div className="space-y-3">
          {interviewSessions.length === 0 ? (
            <div className="bg-[#11121c] border border-[#23263a] rounded-xl p-10 text-center text-sm text-[#9ea3ba]">
              No saved interview coaching sessions yet. Complete a live practice run to review pacing and clarity notes here.
            </div>
          ) : (
            interviewSessions.map((sess) => (
              <div
                key={sess.id}
                className="bg-[#11121c] border border-[#23263a] rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-white">{sess.role}</h3>
                    <div className="text-xs text-[#8d93ad] tabular-nums">
                      {sess.wpm} WPM · {sess.pacingVerdict} · {formatDuration(sess.durationSec)} · {sess.wordCount} words
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteInterviewSession(sess.id);
                      onRefresh();
                    }}
                    aria-label="Delete session"
                    className="p-1.5 text-[#737996] hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-[#c5cadc] font-medium">{sess.question}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[#0b0c14] border border-[#23263a]">
                    <span className="text-teal-300 font-medium block mb-1">Pacing note</span>
                    <span className="text-[#d6daea] leading-relaxed">{sess.pacingNote}</span>
                  </div>
                  <div className="p-3 rounded-lg bg-[#0b0c14] border border-[#23263a]">
                    <span className="text-violet-300 font-medium block mb-1">Clarity note</span>
                    <span className="text-[#d6daea] leading-relaxed">{sess.clarityNote}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Custom Voice Profiles */}
      {tab === 'voices' && (
        <div className="bg-[#11121c] border border-[#23263a] rounded-xl overflow-hidden">
          {voiceProfiles.length === 0 ? (
            <p className="p-10 text-center text-sm text-[#9ea3ba]">
              No custom voice profiles saved yet. Open Voice Studio &rarr; Design &amp; Clone to create one.
            </p>
          ) : (
            <div className="divide-y divide-[#1e2133]">
              {voiceProfiles.map((vp) => (
                <div key={vp.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-semibold text-white">{vp.name}</div>
                    <div className="text-xs text-[#8d93ad]">
                      {vp.kind === 'cloned' ? 'Consent-verified clone' : 'Designed persona'} · Base: {vp.baseVoice} · {vp.language}
                    </div>
                    <p className="text-xs text-[#a3a9c2] truncate">{vp.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteVoiceProfile(vp.id);
                      onRefresh();
                    }}
                    className="p-2 text-[#737996] hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Account Settings */}
      {tab === 'settings' && (
        <form
          onSubmit={handleSavePrefs}
          className="bg-[#11121c] border border-[#23263a] rounded-xl p-6 max-w-xl space-y-4"
        >
          <h2 className="text-base font-semibold text-white">Account Preferences</h2>
          <div className="space-y-1.5">
            <label className="text-xs text-[#c5cadc]">Display name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={120}
              className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-[#c5cadc]">Default language</label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#c5cadc]">Preferred download format</label>
              <select
                value={defaultFormat}
                onChange={(e) => setDefaultFormat(e.target.value as 'wav' | 'mp3')}
                className="w-full bg-[#0b0c14] border border-[#23263a] rounded-lg px-3 py-2 text-xs text-white"
              >
                <option value="mp3">MP3 (Compressed 128kbps)</option>
                <option value="wav">WAV (Lossless 24kHz PCM)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={savingPrefs}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white hover:opacity-95 cursor-pointer disabled:opacity-60"
            >
              {savingPrefs && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Preferences
            </button>
            {prefSaved && (
              <span className="inline-flex items-center gap-1 text-xs text-teal-300">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
          </div>
        </form>
      )}
    </div>
  );
};

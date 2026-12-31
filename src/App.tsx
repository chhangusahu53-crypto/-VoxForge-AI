import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Menu, X } from 'lucide-react';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import {
  ensureUserProfile,
  isEmailAdmin,
  listUserDownloads,
  listUserGenerations,
  listUserInterviewSessions,
  listUserVoiceProfiles,
  logActivity,
  recordDownload,
  toggleGenerationSaved,
  type DownloadRecord,
  type GenerationRecord,
  type InterviewSessionRecord,
  type UserProfile,
  type VoiceProfileRecord,
} from './lib/db';
import { ErrorBoundary } from './components/ErrorBoundary';
import { VoiceStudio } from './components/VoiceStudio';
import { InterviewCoach } from './components/InterviewCoach';
import { DashboardLibrary } from './components/DashboardLibrary';
import { PlansView, AdminPanel } from './components/PlansAndAdmin';
import { AudioDock, type ActiveClip } from './components/AudioDock';

type ViewId = 'studio' | 'coach' | 'library' | 'plans' | 'admin';

const NAV_ITEMS: Array<{ id: ViewId; label: string }> = [
  { id: 'studio', label: 'Voice Studio' },
  { id: 'coach', label: 'Interview Coach' },
  { id: 'library', label: 'Library' },
  { id: 'plans', label: 'Plans' },
  { id: 'admin', label: 'Admin' },
];

export default function App() {
  const [view, setView] = useState<ViewId>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [generations, setGenerations] = useState<GenerationRecord[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [interviewSessions, setInterviewSessions] = useState<InterviewSessionRecord[]>([]);
  const [voiceProfiles, setVoiceProfiles] = useState<VoiceProfileRecord[]>([]);

  const [activeClip, setActiveClip] = useState<ActiveClip | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Startup Firestore connectivity check
  useEffect(() => {
    testConnection();
  }, []);

  const refreshUserData = useCallback(async (uid: string, user?: User | null) => {
    const [profileRes, gensRes, dlsRes, sessionsRes, voicesRes] = await Promise.allSettled([
      user ? ensureUserProfile(user) : Promise.resolve(null),
      listUserGenerations(uid),
      listUserDownloads(uid),
      listUserInterviewSessions(uid),
      listUserVoiceProfiles(uid),
    ]);
    if (profileRes.status === 'fulfilled' && profileRes.value) {
      setUserProfile(profileRes.value);
    } else if (profileRes.status === 'rejected') {
      console.error('Error loading user profile:', profileRes.reason);
    }
    if (gensRes.status === 'fulfilled') setGenerations(gensRes.value);
    else console.error('Error loading generations:', gensRes.reason);
    if (dlsRes.status === 'fulfilled') setDownloads(dlsRes.value);
    else console.error('Error loading downloads:', dlsRes.reason);
    if (sessionsRes.status === 'fulfilled') setInterviewSessions(sessionsRes.value);
    else console.error('Error loading interview sessions:', sessionsRes.reason);
    if (voicesRes.status === 'fulfilled') setVoiceProfiles(voicesRes.value);
    else console.error('Error loading voice profiles:', voicesRes.reason);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        await refreshUserData(user.uid, user);
      } else {
        setUserProfile(null);
        setGenerations([]);
        setDownloads([]);
        setInterviewSessions([]);
        setVoiceProfiles([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [refreshUserData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setActiveClip(null);
  };

  const handleToggleSaveClip = async (clip: ActiveClip) => {
    const nextSaved = !clip.isSaved;
    setActiveClip((prev) => (prev && prev.id === clip.id ? { ...prev, isSaved: nextSaved } : prev));
    if (fbUser?.uid) {
      try {
        await toggleGenerationSaved(clip.id, nextSaved);
        refreshUserData(fbUser.uid);
      } catch (err) {
        console.warn('Could not update saved state:', err);
      }
    }
  };

  const handleDownloadLogged = async (clip: ActiveClip, format: 'wav' | 'mp3') => {
    if (!fbUser?.uid) return;
    try {
      await recordDownload(fbUser.uid, {
        generationId: clip.id,
        title: clip.title,
        format,
        charCount: clip.charCount,
      });
      await logActivity(fbUser.uid, 'download', `Downloaded "${clip.title}" as ${format.toUpperCase()}`);
      refreshUserData(fbUser.uid);
    } catch (err) {
      console.warn('Download audit log skipped:', err);
    }
  };

  const isAdmin = Boolean(userProfile?.role === 'admin' || isEmailAdmin(fbUser));

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#09090f] text-[#f1f2f6] flex flex-col relative overflow-x-hidden">
        {/* Subtle atmospheric top gradient wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_70%_50%_at_50%_-10%,rgba(124,58,237,0.14),rgba(20,184,166,0.06)_55%,transparent_100%)]"
        />

        {/* Top Bar Contract: 3 zones — Wordmark | 5 concise links | 1 primary action */}
        <header className="sticky top-0 z-30 h-16 bg-[#09090f]/85 backdrop-blur-md border-b border-[#1d2033]">
          <div className="max-w-[1400px] mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-8">
            {/* Zone 1: Single text element wordmark */}
            <button
              type="button"
              onClick={() => setView('studio')}
              className="font-display text-lg font-bold tracking-tight bg-gradient-to-r from-[#f5f3ff] via-violet-300 to-teal-300 bg-clip-text text-transparent whitespace-nowrap shrink-0 cursor-pointer"
            >
              VoxForge AI
            </button>

            {/* Zone 2: 5 clean single-line navigation links */}
            <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
              {NAV_ITEMS.map((item) => {
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active ? 'text-white' : 'text-[#9ea3ba] hover:text-white'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-gradient-to-r from-violet-500 to-teal-400" />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: 1 primary action */}
            <div className="flex items-center gap-3 shrink-0">
              {fbUser ? (
                <button
                  type="button"
                  onClick={() => setView('library')}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#2a2e46] bg-[#141624] text-[#f1f2f6] hover:border-violet-500/60 transition-colors whitespace-nowrap shrink-0 max-w-[160px] truncate cursor-pointer"
                >
                  {userProfile?.displayName || fbUser.displayName || 'Account'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!authReady}
                  onClick={handleSignIn}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  Sign In
                </button>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((o) => !o)}
                aria-label="Toggle navigation menu"
                className="md:hidden p-2 text-[#b8bdd1] hover:text-white cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav className="md:hidden bg-[#0e101a] border-b border-[#23263a] px-4 py-3 flex flex-col gap-1 z-30">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`text-left px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                  view === item.id
                    ? 'bg-[#1b1e30] text-white'
                    : 'text-[#9ea3ba] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}

        {/* Auth Error Notice */}
        {authError && (
          <div className="max-w-[1400px] w-full mx-auto px-4 md:px-6 pt-4">
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-3">
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="text-rose-300 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="relative z-10 flex-1 max-w-[1400px] w-full mx-auto px-4 md:px-6 pt-6 md:pt-8">
          {view === 'studio' && (
            <VoiceStudio
              userProfile={userProfile}
              authUid={fbUser?.uid || null}
              customVoices={voiceProfiles}
              onClipGenerated={(clip) => setActiveClip(clip)}
              onRefreshDashboard={() => fbUser?.uid && refreshUserData(fbUser.uid)}
              onRequireSignIn={handleSignIn}
              onOpenCoach={() => setView('coach')}
            />
          )}

          {view === 'coach' && (
            <InterviewCoach
              authUid={fbUser?.uid || null}
              userProfile={userProfile}
              recentSessions={interviewSessions}
              onRefreshDashboard={() => fbUser?.uid && refreshUserData(fbUser.uid)}
            />
          )}

          {view === 'library' && (
            <DashboardLibrary
              authUid={fbUser?.uid || null}
              userProfile={userProfile}
              generations={generations}
              downloads={downloads}
              interviewSessions={interviewSessions}
              voiceProfiles={voiceProfiles}
              onPlayClip={(clip) => setActiveClip(clip)}
              onRefresh={() => fbUser?.uid && refreshUserData(fbUser.uid)}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onOpenStudio={() => setView('studio')}
              onOpenPlans={() => setView('plans')}
            />
          )}

          {view === 'plans' && (
            <PlansView
              authUid={fbUser?.uid || null}
              userProfile={userProfile}
              onRequireSignIn={handleSignIn}
            />
          )}

          {view === 'admin' && (
            <AdminPanel isAdmin={isAdmin} onSignIn={handleSignIn} />
          )}
        </main>

        {/* Quiet Footer */}
        <footer className={`border-t border-[#1a1d2e] py-5 px-4 md:px-6 text-xs text-[#6f7691] ${activeClip ? 'pb-24' : ''}`}>
          <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-3">
            <span>VoxForge AI · Multilingual Voice Studio &amp; Live Interview Coach</span>
            <div className="flex items-center gap-5">
              <button type="button" onClick={() => setView('studio')} className="hover:text-[#c5cadc] cursor-pointer">
                Studio
              </button>
              <button type="button" onClick={() => setView('coach')} className="hover:text-[#c5cadc] cursor-pointer">
                Coach
              </button>
              <button type="button" onClick={() => setView('plans')} className="hover:text-[#c5cadc] cursor-pointer">
                Plans
              </button>
            </div>
          </div>
        </footer>

        {/* Sticky Studio Audio Player Dock */}
        {activeClip && (
          <AudioDock
            clip={activeClip}
            onClose={() => setActiveClip(null)}
            onToggleSave={handleToggleSaveClip}
            onDownloadLogged={handleDownloadLogged}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}

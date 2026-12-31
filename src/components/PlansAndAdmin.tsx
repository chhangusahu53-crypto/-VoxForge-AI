import React, { useEffect, useState } from 'react';
import {
  Check,
  ShieldCheck,
  Loader2,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { PLANS, formatInr, type PlanDefinition } from '../shared/catalog';
import {
  createPlanRequest,
  adminListUsers,
  adminUpdateUserPlan,
  adminListAllPlanRequests,
  adminUpdatePlanRequestStatus,
  adminListActivityLogs,
  adminListAllGenerationsCount,
  adminSaveSystemSettings,
  getSystemSettings,
  DEFAULT_SYSTEM_SETTINGS,
  logActivity,
  type UserProfile,
  type PlanRequestRecord,
  type ActivityLogRecord,
  type SystemSettingsRecord,
} from '../lib/db';

interface PlansViewProps {
  authUid: string | null;
  userProfile: UserProfile | null;
  onRequireSignIn: () => void;
}

export const PlansView: React.FC<PlansViewProps> = ({
  authUid,
  userProfile,
  onRequireSignIn,
}) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('yearly');
  const [checkoutPlan, setCheckoutPlan] = useState<PlanDefinition | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const handleCheckoutSubmit = async () => {
    if (!checkoutPlan || checkoutPlan.id === 'free') return;
    if (!authUid || !userProfile) {
      setCheckoutPlan(null);
      onRequireSignIn();
      return;
    }

    const amountInr =
      billingCycle === 'yearly'
        ? checkoutPlan.yearlyMonthlyInr * 12
        : checkoutPlan.monthlyInr;

    setSubmitting(true);
    setPlanError(null);
    try {
      await createPlanRequest(authUid, {
        email: userProfile.email,
        plan: checkoutPlan.id,
        billingCycle,
        amountInr,
        paymentMethod,
      });
      await logActivity(
        authUid,
        'plan',
        `Submitted ${checkoutPlan.name} (${billingCycle}) request for ${formatInr(amountInr)} via ${paymentMethod.toUpperCase()}`,
      );
      setConfirmedMsg(
        `Your ${checkoutPlan.name} (${formatInr(amountInr)}) request via ${paymentMethod.toUpperCase()} has been recorded for activation. No live payment was charged in this demo checkout.`,
      );
      setCheckoutPlan(null);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Unable to submit plan request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Simple INR Plans for Indian Creators &amp; Teams
          </h1>
          <p className="text-sm text-[#a3a9c2]">
            Start free with real Gemini speech synthesis and live interview coaching. Upgrade smoothly via UPI, card, or NetBanking as your usage grows.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-[#11121c] border border-[#23263a] rounded-lg">
          <button
            type="button"
            onClick={() => setBillingCycle('monthly')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              billingCycle === 'monthly' ? 'bg-[#1d2033] text-white' : 'text-[#8d93ad] hover:text-white'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('yearly')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              billingCycle === 'yearly' ? 'bg-[#1d2033] text-white' : 'text-[#8d93ad] hover:text-white'
            }`}
          >
            Yearly (Save 20%)
          </button>
        </div>
      </div>

      {confirmedMsg && (
        <div className="p-4 rounded-xl bg-teal-500/10 border border-teal-500/30 text-sm text-teal-200 flex items-start gap-2.5">
          <Check className="w-4 h-4 shrink-0 mt-0.5 text-teal-300" />
          <span>{confirmedMsg}</span>
        </div>
      )}
      {planError && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
          {planError}
        </div>
      )}

      {/* Plan Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {PLANS.map((plan) => {
          const price = billingCycle === 'yearly' ? plan.yearlyMonthlyInr : plan.monthlyInr;
          const isCurrent = userProfile?.plan === plan.id;
          const highlighted = plan.id === 'creator';
          return (
            <div
              key={plan.id}
              className={`rounded-xl p-6 flex flex-col justify-between gap-6 border ${
                highlighted
                  ? 'bg-gradient-to-b from-[#17162a] to-[#11121c] border-violet-500/50'
                  : 'bg-[#11121c] border-[#23263a]'
              }`}
            >
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-white">{plan.name}</h2>
                  <p className="text-xs text-[#9ea3ba] mt-1">{plan.audience}</p>
                </div>

                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-mono font-semibold tabular-nums text-white">
                    {formatInr(price)}
                  </span>
                  <span className="text-xs text-[#8d93ad]">
                    / month {billingCycle === 'yearly' && price > 0 ? 'billed yearly' : ''}
                  </span>
                </div>

                <ul className="space-y-2.5 border-t border-[#23263a] pt-4 text-xs text-[#d6daea]">
                  {plan.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || plan.id === 'free'}
                onClick={() => setCheckoutPlan(plan)}
                className={`w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-default ${
                  highlighted
                    ? 'bg-gradient-to-r from-violet-600 to-teal-500 text-white hover:opacity-95'
                    : 'border border-[#2d314a] text-white hover:bg-[#191c2e]'
                }`}
              >
                {isCurrent
                  ? 'Current Plan'
                  : plan.id === 'free'
                  ? 'Included by Default'
                  : `Choose ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Concrete Comparison Table */}
      <div className="bg-[#11121c] border border-[#23263a] rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#23263a] text-[#8d93ad]">
              <th className="py-3 px-5 font-medium">Allocation</th>
              <th className="py-3 px-5 font-medium text-right">Starter Free</th>
              <th className="py-3 px-5 font-medium text-right">Creator Pro</th>
              <th className="py-3 px-5 font-medium text-right">Studio Ultra</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1e2133] tabular-nums">
            <tr>
              <td className="py-3 px-5 text-[#d6daea]">Monthly characters</td>
              <td className="py-3 px-5 text-right font-mono text-[#a3a9c2]">10,000</td>
              <td className="py-3 px-5 text-right font-mono text-white">150,000</td>
              <td className="py-3 px-5 text-right font-mono text-white">750,000</td>
            </tr>
            <tr>
              <td className="py-3 px-5 text-[#d6daea]">Live Interview Coach sessions</td>
              <td className="py-3 px-5 text-right font-mono text-[#a3a9c2]">5 / mo</td>
              <td className="py-3 px-5 text-right font-mono text-white">40 / mo</td>
              <td className="py-3 px-5 text-right font-mono text-white">200 / mo</td>
            </tr>
            <tr>
              <td className="py-3 px-5 text-[#d6daea]">Custom voice profiles</td>
              <td className="py-3 px-5 text-right font-mono text-[#a3a9c2]">1</td>
              <td className="py-3 px-5 text-right font-mono text-white">5</td>
              <td className="py-3 px-5 text-right font-mono text-white">25</td>
            </tr>
            <tr>
              <td className="py-3 px-5 text-[#d6daea]">Export formats</td>
              <td className="py-3 px-5 text-right text-[#a3a9c2]">WAV &amp; MP3</td>
              <td className="py-3 px-5 text-right text-white">WAV &amp; MP3</td>
              <td className="py-3 px-5 text-right text-white">WAV &amp; MP3</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Checkout Modal */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#11121c] border border-[#23263a] rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-white">Upgrade to {checkoutPlan.name}</h3>
                <p className="text-xs text-[#9ea3ba] mt-0.5">
                  {billingCycle === 'yearly' ? 'Annual billing' : 'Monthly billing'} · Demo INR checkout request
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="text-[#8d93ad] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-lg bg-[#0b0c14] border border-[#23263a] flex items-center justify-between">
              <span className="text-xs text-[#a3a9c2]">Amount payable</span>
              <span className="text-xl font-mono font-semibold tabular-nums text-teal-300">
                {formatInr(
                  billingCycle === 'yearly'
                    ? checkoutPlan.yearlyMonthlyInr * 12
                    : checkoutPlan.monthlyInr,
                )}
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#c5cadc]">Select Indian payment method</div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'upi', label: 'UPI / QR' },
                  { id: 'card', label: 'Card' },
                  { id: 'netbanking', label: 'NetBanking' },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      paymentMethod === m.id
                        ? 'border-teal-500/60 bg-teal-500/15 text-white'
                        : 'border-[#23263a] text-[#8d93ad] hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[11px] text-[#7c839e] leading-relaxed">
              This saves a subscription upgrade request to Firestore for admin review (no real payment credentials are collected).
            </p>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="flex-1 py-2.5 text-xs font-medium rounded-lg border border-[#23263a] text-[#b8bdd1] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCheckoutSubmit}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white hover:opacity-95 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Submit Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface AdminPanelProps {
  isAdmin: boolean;
  onSignIn: () => void;
}

interface ServerStatus {
  geminiConfigured: boolean;
  cartesiaConfigured?: boolean;
  previewCacheCount: number;
  models: Array<{ id: string; role: string; apiVersion: string }>;
  recentLogs: Array<{ id: string; level: string; source: string; message: string; timestamp: string }>;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ isAdmin, onSignIn }) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [planRequests, setPlanRequests] = useState<PlanRequestRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [settings, setSettings] = useState<SystemSettingsRecord>(DEFAULT_SYSTEM_SETTINGS);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [chartData, setChartData] = useState<Array<{ name: string; count: number }>>([]);
  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const loadAdminData = async () => {
    if (!isAdmin) return;
    setLoading(true);
    setAdminError(null);
    try {
      const [u, reqs, logs, gens, sys, statusResp] = await Promise.all([
        adminListUsers(),
        adminListAllPlanRequests(),
        adminListActivityLogs(),
        adminListAllGenerationsCount(),
        getSystemSettings(),
        fetch('/api/admin/config-status').then((r) => r.json()),
      ]);
      setUsers(u);
      setPlanRequests(reqs);
      setActivityLogs(logs);
      setSettings(sys);
      setServerStatus(statusResp as ServerStatus);

      // Group generations by language for clean Recharts bar visualization
      const byLang = new Map<string, number>();
      for (const g of gens) {
        const key = g.language || 'en-IN';
        byLang.set(key, (byLang.get(key) || 0) + 1);
      }
      setChartData(
        Array.from(byLang.entries()).map(([name, count]) => ({ name, count })),
      );
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 mx-auto text-violet-400" />
        <h1 className="text-xl font-semibold text-white">Administrator Access Required</h1>
        <p className="text-sm text-[#9ea3ba]">
          Sign in with an authorized VoxForge AI administrator account to manage users, subscription plans, generation limits, and system activity.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Admin Console</h1>
          <p className="text-xs text-[#9ea3ba]">
            Monitor usage, approve INR plan requests, manage generation limits, and inspect server activity.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={loadAdminData}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#23263a] bg-[#11121c] text-white hover:border-violet-500/50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {adminError && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
          {adminError}
        </div>
      )}

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#11121c] border border-[#23263a] rounded-xl p-4">
          <div className="text-xs text-[#8d93ad]">Registered users</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-white mt-1">{users.length}</div>
        </div>
        <div className="bg-[#11121c] border border-[#23263a] rounded-xl p-4">
          <div className="text-xs text-[#8d93ad]">Plan requests</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-white mt-1">
            {planRequests.length}
          </div>
        </div>
        <div className="bg-[#11121c] border border-[#23263a] rounded-xl p-4">
          <div className="text-xs text-[#8d93ad]">Preview cache clips</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-teal-300 mt-1">
            {serverStatus?.previewCacheCount ?? 0}
          </div>
        </div>
        <div className="bg-[#11121c] border border-[#23263a] rounded-xl p-4">
          <div className="text-xs text-[#8d93ad]">Server voice models</div>
          <div className="text-sm font-medium text-white mt-2">
            {serverStatus?.geminiConfigured ? 'Gemini Ready' : 'Gemini Missing'}
            {serverStatus?.cartesiaConfigured ? ' · Cartesia Key Set' : ''}
          </div>
        </div>
      </div>

      {/* Chart + Plan Limits */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-[#11121c] border border-[#23263a] rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Generations by Language</h2>
          <div className="h-60">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#8d93ad]">
                Generate audio clips in Voice Studio to populate language usage data.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid stroke="#23263a" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" stroke="#8d93ad" fontSize={11} tickLine={false} />
                  <YAxis stroke="#8d93ad" fontSize={11} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b0c14',
                      borderColor: '#23263a',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingSettings(true);
            setAdminError(null);
            try {
              await adminSaveSystemSettings(settings);
              setSavedFlag(true);
              setTimeout(() => setSavedFlag(false), 2500);
            } catch (err) {
              setAdminError(err instanceof Error ? err.message : 'Unable to save system limits.');
            } finally {
              setSavingSettings(false);
            }
          }}
          className="xl:col-span-5 bg-[#11121c] border border-[#23263a] rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-white">Plan Generation Limits</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-[#9ea3ba]">Free chars / mo</span>
              <input
                type="number"
                value={settings.freeCharLimit}
                onChange={(e) => setSettings({ ...settings, freeCharLimit: Number(e.target.value) })}
                className="w-full bg-[#0b0c14] border border-[#23263a] rounded px-2.5 py-1.5 font-mono text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#9ea3ba]">Free live runs</span>
              <input
                type="number"
                value={settings.freeLiveLimit}
                onChange={(e) => setSettings({ ...settings, freeLiveLimit: Number(e.target.value) })}
                className="w-full bg-[#0b0c14] border border-[#23263a] rounded px-2.5 py-1.5 font-mono text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#9ea3ba]">Creator chars / mo</span>
              <input
                type="number"
                value={settings.creatorCharLimit}
                onChange={(e) => setSettings({ ...settings, creatorCharLimit: Number(e.target.value) })}
                className="w-full bg-[#0b0c14] border border-[#23263a] rounded px-2.5 py-1.5 font-mono text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#9ea3ba]">Creator live runs</span>
              <input
                type="number"
                value={settings.creatorLiveLimit}
                onChange={(e) => setSettings({ ...settings, creatorLiveLimit: Number(e.target.value) })}
                className="w-full bg-[#0b0c14] border border-[#23263a] rounded px-2.5 py-1.5 font-mono text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#9ea3ba]">Studio chars / mo</span>
              <input
                type="number"
                value={settings.studioCharLimit}
                onChange={(e) => setSettings({ ...settings, studioCharLimit: Number(e.target.value) })}
                className="w-full bg-[#0b0c14] border border-[#23263a] rounded px-2.5 py-1.5 font-mono text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#9ea3ba]">Studio live runs</span>
              <input
                type="number"
                value={settings.studioLiveLimit}
                onChange={(e) => setSettings({ ...settings, studioLiveLimit: Number(e.target.value) })}
                className="w-full bg-[#0b0c14] border border-[#23263a] rounded px-2.5 py-1.5 font-mono text-white"
              />
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-violet-600 to-teal-500 text-white cursor-pointer"
            >
              {savingSettings ? 'Saving...' : 'Save Limits'}
            </button>
            {savedFlag && <span className="text-xs text-teal-300">Updated</span>}
          </div>
        </form>
      </div>

      {/* Users Management Table */}
      <div className="bg-[#11121c] border border-[#23263a] rounded-xl overflow-x-auto">
        <div className="p-4 border-b border-[#23263a] text-sm font-semibold text-white">
          User Accounts &amp; Quotas
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#23263a] text-[#8d93ad]">
              <th className="py-2.5 px-4 font-medium">User</th>
              <th className="py-2.5 px-4 font-medium">Plan</th>
              <th className="py-2.5 px-4 font-medium text-right">Used / Limit</th>
              <th className="py-2.5 px-4 font-medium text-right">Update Plan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1e2133]">
            {users.map((u) => (
              <tr key={u.uid} className="hover:bg-[#161826]">
                <td className="py-2.5 px-4">
                  <div className="font-medium text-white">{u.displayName}</div>
                  <div className="text-[#8d93ad]">{u.email}</div>
                </td>
                <td className="py-2.5 px-4 uppercase font-mono text-teal-300">{u.plan}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#c5cadc]">
                  {u.creditsUsed.toLocaleString('en-IN')} / {u.creditsLimit.toLocaleString('en-IN')}
                </td>
                <td className="py-2.5 px-4 text-right">
                  <select
                    value={u.plan}
                    onChange={async (e) => {
                      const nextPlan = e.target.value as 'free' | 'creator' | 'studio';
                      const limitMap = {
                        free: settings.freeCharLimit,
                        creator: settings.creatorCharLimit,
                        studio: settings.studioCharLimit,
                      };
                      const liveMap = {
                        free: settings.freeLiveLimit,
                        creator: settings.creatorLiveLimit,
                        studio: settings.studioLiveLimit,
                      };
                      try {
                        await adminUpdateUserPlan(u.uid, {
                          plan: nextPlan,
                          creditsLimit: limitMap[nextPlan],
                          liveSessionsLimit: liveMap[nextPlan],
                        });
                        loadAdminData();
                      } catch (err) {
                        setAdminError(err instanceof Error ? err.message : 'Unable to update user plan.');
                      }
                    }}
                    className="bg-[#0b0c14] border border-[#23263a] rounded px-2 py-1 text-xs text-white"
                  >
                    <option value="free">Free</option>
                    <option value="creator">Creator Pro</option>
                    <option value="studio">Studio Ultra</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Plan Requests & Server Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-[#11121c] border border-[#23263a] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#23263a] text-sm font-semibold text-white">
            INR Subscription Requests
          </div>
          {planRequests.length === 0 ? (
            <p className="p-6 text-xs text-[#8d93ad]">No subscription requests yet.</p>
          ) : (
            <div className="divide-y divide-[#1e2133]">
              {planRequests.map((r) => (
                <div key={r.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-medium text-white">
                      {r.email} · {r.plan.toUpperCase()} ({r.billingCycle})
                    </div>
                    <div className="text-[#8d93ad] font-mono tabular-nums">
                      {formatInr(r.amountInr)} · {r.paymentMethod.toUpperCase()} · {r.status}
                    </div>
                  </div>
                  {r.status === 'pending' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await adminUpdatePlanRequestStatus(r.id, 'active');
                          await adminUpdateUserPlan(r.ownerId, {
                            plan: r.plan,
                            creditsLimit: r.plan === 'studio' ? settings.studioCharLimit : settings.creatorCharLimit,
                            liveSessionsLimit: r.plan === 'studio' ? settings.studioLiveLimit : settings.creatorLiveLimit,
                          });
                          loadAdminData();
                        } catch (err) {
                          setAdminError(err instanceof Error ? err.message : 'Unable to approve plan request.');
                        }
                      }}
                      className="px-3 py-1.5 rounded bg-teal-600/80 hover:bg-teal-500 text-white font-medium cursor-pointer"
                    >
                      Approve
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#11121c] border border-[#23263a] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#23263a] text-sm font-semibold text-white">
            Server Errors &amp; Platform Activity
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[#1e2133] text-xs">
            {(serverStatus?.recentLogs ?? []).map((log) => (
              <div key={log.id} className="p-3 space-y-0.5">
                <div className="flex items-center justify-between">
                  <span
                    className={`font-mono ${
                      log.level === 'error'
                        ? 'text-rose-400'
                        : log.level === 'warning'
                        ? 'text-amber-300'
                        : 'text-teal-300'
                    }`}
                  >
                    {log.source}
                  </span>
                  <span className="text-[#737996] font-mono tabular-nums">
                    {new Date(log.timestamp).toLocaleTimeString('en-IN')}
                  </span>
                </div>
                <p className="text-[#c5cadc] break-words">{log.message}</p>
              </div>
            ))}
            {activityLogs.map((log) => (
              <div key={log.id} className="p-3 space-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-violet-300">{log.category}</span>
                  <span className="text-[#737996] font-mono tabular-nums">
                    {new Date(log.createdAtMs).toLocaleTimeString('en-IN')}
                  </span>
                </div>
                <p className="text-[#c5cadc]">{log.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

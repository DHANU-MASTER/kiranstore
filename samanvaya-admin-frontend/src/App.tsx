import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Wallet,
  Store,
  Truck,
  ShieldCheck,
  LogOut,
  Check,
  X,
  Trash2,
} from "lucide-react";
import {
  api,
  formatINR,
  getToken,
  setToken,
  type AdminProfile,
  type AuditLogRow,
  type BankAccount,
  type CommissionRow,
  type DriverRow,
  type FinanceSummary,
  type MerchantRow,
} from "./api";
import { AuthModeForms, BankUpdateForm, ProfileAndTransferPanel } from "./AdminActions";

type Tab = "dashboard" | "finance" | "merchants" | "drivers" | "security";

function LoginScreen({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [showOtherAuth, setShowOtherAuth] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const handleRequestOtp = async () => {
    setError("");
    setLoading(true);
    try {
      await api.requestOtp("ADMIN_LOGIN", identifier);
      setOtpSent(true);
      setCountdown(60);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.login(identifier, password, otp);
      setToken(res.token);
      onAuthenticated();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-100">
      <div className="hidden md:flex md:w-2/5 bg-navy text-white flex-col justify-center p-12">
        <div className="text-3xl font-bold tracking-tight">Samanvaya</div>
        <div className="text-blue-300 mt-1 text-lg">Master Administration</div>
        <p className="text-slate-300 mt-4 text-sm">Connect • Manage • Grow</p>
      </div>
      <div className="flex-1 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="bg-white w-full max-w-md rounded-xl shadow-sm border border-slate-200 p-8 space-y-4">
          <h1 className="text-xl font-semibold text-slate-900">Secure Admin Login</h1>
          <p className="text-xs text-slate-500">Master Admin authorization required</p>

          {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-xs">{error}</div>}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Email or Phone</label>
            <input
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
              placeholder="admin@samanvaya.in"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Password</label>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-600">6-digit OTP</label>
              <button
                type="button"
                disabled={!identifier || countdown > 0 || loading}
                onClick={handleRequestOtp}
                className="text-xs font-medium text-brand disabled:text-slate-400"
              >
                {countdown > 0 ? `Resend in ${countdown}s` : otpSent ? "Resend OTP" : "Send OTP"}
              </button>
            </div>
            <input
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-brand"
              placeholder="000000"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-brand hover:bg-blue-700 text-white font-medium py-2.5 rounded-lg text-sm transition"
          >
            {loading ? "Verifying..." : "Verify & Enter Dashboard"}
          </button>

          {!showOtherAuth ? (
            <button
              type="button"
              onClick={() => setShowOtherAuth(true)}
              className="w-full text-xs text-brand hover:underline"
            >
              Admin Signup / Forgot Password
            </button>
          ) : (
            <AuthModeForms onSuccessLogin={() => setShowOtherAuth(false)} />
          )}
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(Boolean(getToken()));
  const [tab, setTab] = useState<Tab>("dashboard");
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [merchants, setMerchants] = useState<MerchantRow[]>([]);
  const [bank, setBank] = useState<BankAccount | null>(null);
  const [audits, setAudits] = useState<AuditLogRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loadData = async (activeTab: Tab) => {
    setError("");
    setLoading(true);
    try {
      if (!profile) {
        const p = await api.getProfile();
        setProfile(p);
      }
      if (activeTab === "dashboard" || activeTab === "finance") {
        const [f, c] = await Promise.all([api.getFinanceSummary(), api.getCommissions()]);
        setFinance(f);
        setCommissions(c.items);
        if (activeTab === "finance") {
          api.getBankAccount().then(setBank).catch(() => setBank(null));
        }
      }
      if (activeTab === "drivers" || activeTab === "dashboard") {
        const d = await api.getDrivers("PENDING");
        setDrivers(d.items);
      }
      if (activeTab === "merchants" || activeTab === "dashboard") {
        const m = await api.getMerchants("PENDING");
        setMerchants(m.items);
      }
      if (activeTab === "security") {
        const a = await api.getAuditLogs();
        setAudits(a.items);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authed) loadData(tab);
  }, [authed, tab]);

  if (!authed) return <LoginScreen onAuthenticated={() => setAuthed(true)} />;

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setToken(null);
    setAuthed(false);
  };

  const nav: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "finance", label: "Finance & Bank", icon: Wallet },
    { id: "merchants", label: "Merchants", icon: Store },
    { id: "drivers", label: "Drivers", icon: Truck },
    { id: "security", label: "Audit & Security", icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <div className="flex flex-1">
        <aside className="w-60 bg-white border-r border-slate-200 p-4 flex flex-col">
          <div className="font-bold text-lg text-navy px-2 mb-6">Samanvaya Admin</div>
          <nav className="space-y-1 flex-1">
            {nav.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition ${
                    active ? "bg-blue-50 text-brand" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Icon size={16} />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg"
          >
            <LogOut size={16} />
            Logout
          </button>
        </aside>

        <main className="flex-1 p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-semibold capitalize text-slate-900">{tab}</h1>
            <div className="text-xs text-slate-500">
              {profile ? `${profile.full_name} (${profile.role})` : "Loading profile..."}
            </div>
          </div>

          {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}
          {loading && <div className="text-sm text-slate-500">Loading live data...</div>}

          {(tab === "dashboard" || tab === "finance") && finance && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">Total Gross Today</div>
                <div className="text-2xl font-bold mt-1">{formatINR(finance.total_gross_paise)}</div>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">Today's Commission</div>
                <div className="text-2xl font-bold mt-1">{formatINR(finance.total_commission_paise)}</div>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">UPI Settled</div>
                <div className="text-2xl font-bold mt-1">{formatINR(finance.upi_settled_paise)}</div>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">COD Cash</div>
                <div className="text-2xl font-bold mt-1">{formatINR(finance.cod_cash_paise)}</div>
              </div>
            </div>
          )}

          {tab === "finance" && (
            <div className="space-y-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <h2 className="font-medium text-sm mb-2">Primary Settlement Account</h2>
                {bank ? (
                  <div className="text-sm text-slate-700 space-y-1">
                    <div>{bank.bank_name} • {bank.account_holder_name}</div>
                    <div>Account: ••••{bank.account_last4} | IFSC: {bank.ifsc_code}</div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">No bank account configured yet.</div>
                )}
              </div>
              <BankUpdateForm onSaved={setBank} />
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="p-3">Order ID</th>
                      <th className="p-3">Owner</th>
                      <th className="p-3">Settled Via</th>
                      <th className="p-3">Commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commissions.length === 0 ? (
                      <tr><td colSpan={4} className="p-4 text-center text-slate-500">No commission entries yet.</td></tr>
                    ) : commissions.map((c) => (
                      <tr key={c.id} className="border-t border-slate-100">
                        <td className="p-3 font-mono text-xs">{c.order_id}</td>
                        <td className="p-3">{c.owner_type}</td>
                        <td className="p-3">{c.settled_via}</td>
                        <td className="p-3 font-medium">{formatINR(c.amount_paise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "merchants" && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="p-3">Store</th>
                    <th className="p-3">Owner</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {merchants.length === 0 ? (
                    <tr><td colSpan={5} className="p-4 text-center text-slate-500">No pending merchants.</td></tr>
                  ) : merchants.map((m) => (
                    <tr key={m.id} className="border-t border-slate-100">
                      <td className="p-3 font-medium">{m.store_name}</td>
                      <td className="p-3">{m.owner_name}</td>
                      <td className="p-3">{m.phone}</td>
                      <td className="p-3">{m.approval_status}</td>
                      <td className="p-3 flex gap-2">
                        <button onClick={() => api.decideMerchant(m.id, "APPROVE").then(() => loadData("merchants"))} className="p-1.5 rounded bg-green-50 text-green-700" title="Approve"><Check size={14} /></button>
                        <button onClick={() => api.decideMerchant(m.id, "REJECT").then(() => loadData("merchants"))} className="p-1.5 rounded bg-amber-50 text-amber-700" title="Reject"><X size={14} /></button>
                        <button onClick={() => api.decideMerchant(m.id, "DELETE").then(() => loadData("merchants"))} className="p-1.5 rounded bg-red-50 text-red-700" title="Delete"><Trash2 size={14} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "drivers" && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="p-3">Name</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.length === 0 ? (
                    <tr><td colSpan={4} className="p-4 text-center text-slate-500">No pending drivers.</td></tr>
                  ) : drivers.map((d) => (
                    <tr key={d.id} className="border-t border-slate-100">
                      <td className="p-3 font-medium">{d.full_name}</td>
                      <td className="p-3">{d.phone}</td>
                      <td className="p-3">{d.approval_status}</td>
                      <td className="p-3 flex gap-2">
                        <button onClick={() => api.decideDriver(d.id, "APPROVE").then(() => loadData("drivers"))} className="p-1.5 rounded bg-green-50 text-green-700" title="Approve"><Check size={14} /></button>
                        <button onClick={() => api.decideDriver(d.id, "REJECT").then(() => loadData("drivers"))} className="p-1.5 rounded bg-amber-50 text-amber-700" title="Reject"><X size={14} /></button>
                        <button onClick={() => api.decideDriver(d.id, "DELETE").then(() => loadData("drivers"))} className="p-1.5 rounded bg-red-50 text-red-700" title="Delete"><Trash2 size={14} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "security" && (
            <div className="space-y-4">
              {profile && (
                <>
                  <div className="bg-white p-4 rounded-xl border border-slate-200 text-sm">
                    Primary Authority: <strong>{profile.full_name}</strong>{" "}
                    {profile.is_root_admin && <span className="text-blue-700">(Root Master Admin — Non-deletable)</span>}
                  </div>
                  <ProfileAndTransferPanel
                    profile={profile}
                    onProfileUpdated={setProfile}
                    onDeleted={() => setAuthed(false)}
                  />
                </>
              )}
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="p-3">Time</th>
                      <th className="p-3">Action</th>
                      <th className="p-3">Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audits.length === 0 ? (
                      <tr><td colSpan={3} className="p-4 text-center text-slate-500">No audit events recorded yet.</td></tr>
                    ) : audits.map((a) => (
                      <tr key={a.id} className="border-t border-slate-100">
                        <td className="p-3 text-xs">{new Date(a.created_at).toLocaleString()}</td>
                        <td className="p-3 font-medium">{a.action}</td>
                        <td className="p-3">{a.target_type}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      <footer className="bg-white border-t border-slate-200 py-2.5 text-center text-xs text-slate-500">
        Built with 💙 • Samanvaya Admin
      </footer>
    </div>
  );
}

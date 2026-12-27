import { useEffect, useState } from "react";
import { Truck, Wallet, LogOut, CheckCircle2, MapPin } from "lucide-react";
import {
  driverApi,
  formatINR,
  getToken,
  setToken,
  type AvailableOrder,
  type DriverFinance,
  type DriverInfo,
} from "./api";

type Tab = "deliveries" | "earnings";

function DriverAuth({ onAuthed }: { onAuthed: (d: DriverInfo) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const submitSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const res = await driverApi.signup({ fullName, email, phone });
      setMsg(`${res.message} (Status: ${res.driver.approval_status})`);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const res = await driverApi.login(phone, otp);
      setToken(res.token);
      onAuthed(res.driver);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border-2 border-slate-200 p-6 space-y-4">
          <div>
            <div className="text-2xl font-bold text-ink">Sampada</div>
            <div className="text-xs text-slate-500">Deliver with Pride • Fast • Reliable • On Time</div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button onClick={() => setMode("login")} className={`py-2 rounded-lg font-semibold ${mode === "login" ? "bg-cobalt text-white" : "bg-slate-100"}`}>Login</button>
            <button onClick={() => setMode("signup")} className={`py-2 rounded-lg font-semibold ${mode === "signup" ? "bg-cobalt text-white" : "bg-slate-100"}`}>Register</button>
          </div>
          {err && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}
          {msg && <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs">{msg}</div>}

          {mode === "signup" ? (
            <form onSubmit={submitSignup} className="space-y-2.5 text-sm">
              <input required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full border-2 border-slate-200 rounded-lg px-3 py-2" />
              <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border-2 border-slate-200 rounded-lg px-3 py-2" />
              <input required placeholder="Phone Number" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full border-2 border-slate-200 rounded-lg px-3 py-2" />
              <button type="submit" className="w-full bg-cobalt text-white font-semibold py-2.5 rounded-lg text-sm">Submit for Admin Approval</button>
              <div className="text-[11px] text-slate-500 text-center">Operational screens stay locked until Samanvaya Admin approves.</div>
            </form>
          ) : (
            <form onSubmit={submitLogin} className="space-y-2.5 text-sm">
              <div className="flex gap-2">
                <input required placeholder="Phone Number" value={phone} onChange={(e) => setPhone(e.target.value)} className="flex-1 border-2 border-slate-200 rounded-lg px-3 py-2" />
                <button type="button" onClick={() => driverApi.requestOtp(phone).then(() => setMsg("Phone OTP sent")).catch((e) => setErr(e.message))} className="px-3 bg-slate-100 rounded-lg text-xs font-semibold">Send OTP</button>
              </div>
              <input required maxLength={6} placeholder="6-digit Phone OTP" value={otp} onChange={(e) => setOtp(e.target.value)} className="w-full border-2 border-slate-200 rounded-lg px-3 py-2 tracking-widest" />
              <button type="submit" className="w-full bg-cobalt text-white font-semibold py-2.5 rounded-lg text-sm">Verify & Go Online</button>
            </form>
          )}
        </div>
      </div>
      <footer className="bg-white border-t border-slate-200 py-2.5 text-center text-xs text-slate-500">
        Built with 💙 • Sampada
      </footer>
    </div>
  );
}

export default function App() {
  const [driver, setDriver] = useState<DriverInfo | null>(null);
  const [authed, setAuthed] = useState(Boolean(getToken()));
  const [tab, setTab] = useState<Tab>("deliveries");
  const [orders, setOrders] = useState<AvailableOrder[]>([]);
  const [activeOrder, setActiveOrder] = useState<AvailableOrder | null>(null);
  const [deliveryOtp, setDeliveryOtp] = useState("");
  const [codMode, setCodMode] = useState<"CASH" | "UPI">("CASH");
  const [finance, setFinance] = useState<DriverFinance | null>(null);
  const [period, setPeriod] = useState<"today" | "week" | "month" | "year">("today");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = async (active: Tab, p = period) => {
    setErr("");
    try {
      if (active === "deliveries") setOrders((await driverApi.getAvailableOrders()).items);
      if (active === "earnings") setFinance(await driverApi.getFinance(p));
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (authed) load(tab, period);
  }, [authed, tab, period]);

  if (!authed) {
    return (
      <DriverAuth
        onAuthed={(d) => {
          setDriver(d);
          setAuthed(true);
        }}
      />
    );
  }

  const pickup = async (o: AvailableOrder) => {
    setErr("");
    setMsg("");
    try {
      await driverApi.pickupOrder(o.id);
      setActiveOrder(o);
      setMsg("Order picked up. Cannot be changed once picked up.");
      await load("deliveries");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const deliver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    setErr("");
    setMsg("");
    try {
      await driverApi.deliverOrder(activeOrder.id, {
        otp: activeOrder.chosen_payment_mode === "COD" ? undefined : deliveryOtp,
        codSettledVia: activeOrder.chosen_payment_mode === "COD" ? codMode : undefined,
      });
      setActiveOrder(null);
      setDeliveryOtp("");
      setMsg("Delivery completed successfully.");
      await load("deliveries");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-ink text-white px-4 py-3 flex items-center justify-between">
        <div>
          <div className="font-bold">Sampada Driver</div>
          <div className="text-[11px] text-emerald-400">{driver?.full_name ?? "Online"}</div>
        </div>
        <button onClick={() => { setToken(null); setAuthed(false); }} title="Logout"><LogOut size={16} /></button>
      </header>

      <div className="max-w-2xl w-full mx-auto p-4 flex-1 space-y-4">
        <div className="flex gap-2 text-xs">
          <button onClick={() => setTab("deliveries")} className={`flex items-center gap-1 px-4 py-2 rounded-lg font-semibold ${tab === "deliveries" ? "bg-cobalt text-white" : "bg-white border-2 border-slate-200"}`}><Truck size={14} /> Deliveries</button>
          <button onClick={() => setTab("earnings")} className={`flex items-center gap-1 px-4 py-2 rounded-lg font-semibold ${tab === "earnings" ? "bg-cobalt text-white" : "bg-white border-2 border-slate-200"}`}><Wallet size={14} /> Earnings</button>
        </div>

        {err && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}
        {msg && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-xs">{msg}</div>}

        {tab === "deliveries" && (
          <div className="space-y-4">
            {activeOrder && (
              <form onSubmit={deliver} className="bg-white p-4 rounded-xl border-2 border-cobalt space-y-3 text-sm">
                <div className="font-bold text-cobalt">Active Delivery: {activeOrder.id.slice(0, 8)}</div>
                <div className="text-xs flex items-center gap-1 text-slate-600"><MapPin size={14} /> {activeOrder.delivery_location}</div>
                <div className="text-xs font-semibold">Amount: {formatINR(activeOrder.total_paise)} • {activeOrder.chosen_payment_mode}</div>
                {activeOrder.chosen_payment_mode === "COD" ? (
                  <div className="flex gap-2 text-xs">
                    <button type="button" onClick={() => setCodMode("CASH")} className={`flex-1 py-2 rounded-lg border-2 font-semibold ${codMode === "CASH" ? "border-cobalt bg-blue-50 text-cobalt" : "border-slate-200"}`}>Cash Collected</button>
                    <button type="button" onClick={() => setCodMode("UPI")} className={`flex-1 py-2 rounded-lg border-2 font-semibold ${codMode === "UPI" ? "border-cobalt bg-blue-50 text-cobalt" : "border-slate-200"}`}>UPI Paid at Doorstep</button>
                  </div>
                ) : (
                  <input required maxLength={6} placeholder="Enter Customer Delivery OTP" value={deliveryOtp} onChange={(e) => setDeliveryOtp(e.target.value)} className="w-full border-2 border-slate-200 rounded-lg px-3 py-2 tracking-widest" />
                )}
                <button type="submit" className="w-full bg-emerald-600 text-white font-semibold py-2.5 rounded-lg flex items-center justify-center gap-1">
                  <CheckCircle2 size={16} /> Complete Delivery
                </button>
              </form>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-500 uppercase">Available Orders (Ready for Pickup)</div>
              {orders.length === 0 ? (
                <div className="bg-white p-6 rounded-xl border-2 border-slate-200 text-sm text-slate-500">No orders waiting for pickup right now.</div>
              ) : orders.map((o) => (
                <div key={o.id} className="bg-white p-4 rounded-xl border-2 border-slate-200 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold">{formatINR(o.total_paise)} • {o.chosen_payment_mode}</div>
                    <div className="text-xs text-slate-500">{o.delivery_location}</div>
                  </div>
                  <button onClick={() => pickup(o)} className="px-4 py-2 rounded-lg bg-cobalt text-white text-xs font-semibold">Confirm Pickup</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "earnings" && (
          <div className="space-y-3">
            <div className="flex gap-2 text-xs">
              {(["today", "week", "month", "year"] as const).map((p) => (
                <button key={p} onClick={() => setPeriod(p)} className={`px-3 py-1.5 rounded-lg capitalize font-semibold ${period === p ? "bg-cobalt text-white" : "bg-white border-2 border-slate-200"}`}>{p}</button>
              ))}
            </div>
            {finance && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="bg-white p-4 rounded-xl border-2 border-slate-200">Cash: <strong>{formatINR(finance.cash_paise)}</strong></div>
                <div className="bg-white p-4 rounded-xl border-2 border-slate-200">UPI: <strong>{formatINR(finance.upi_paise)}</strong></div>
                <div className="bg-white p-4 rounded-xl border-2 border-slate-200">Credit Card: <strong>{formatINR(finance.credit_card_paise)}</strong></div>
                <div className="bg-white p-4 rounded-xl border-2 border-slate-200">Debit Card: <strong>{formatINR(finance.debit_card_paise)}</strong></div>
                <div className="bg-white p-4 rounded-xl border-2 border-slate-200 sm:col-span-2">Total Entries: <strong>{finance.total_entries}</strong></div>
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="bg-white border-t border-slate-200 py-2.5 text-center text-xs text-slate-500">
        Built with 💙 • Sampada
      </footer>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Store, Package, Plus, Trash2, Wallet, LogOut, CheckCircle2 } from "lucide-react";
import {
  formatINR,
  getToken,
  merchantApi,
  setToken,
  type MerchantFinance,
  type MerchantInfo,
  type MerchantItem,
  type MerchantOrder,
} from "./api";

type Tab = "orders" | "inventory" | "finance";

function MerchantAuth({ onAuthed }: { onAuthed: (m: MerchantInfo) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [storeName, setStoreName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [storeType, setStoreType] = useState<"GENERAL_KIRANA" | "FLOWER_SHOP" | "MEDICAL_PHARMACY" | "HOTEL_RESTAURANT">("GENERAL_KIRANA");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const submitSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const res = await merchantApi.signup({ storeName, ownerName, email, phone, storeType });
      setMsg(`${res.message} (Status: ${res.merchant.approval_status})`);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const res = await merchantApi.login({ email, phone, emailOtp, phoneOtp });
      setToken(res.token);
      onAuthed(res.merchant);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-warmbg">
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div>
            <div className="text-2xl font-bold text-tealink">Artha</div>
            <div className="text-xs text-slate-500">Grow Your Business • Sell • Earn • Expand</div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button onClick={() => setMode("login")} className={`py-2 rounded-lg font-medium ${mode === "login" ? "bg-tealink text-white" : "bg-warmbg"}`}>Login</button>
            <button onClick={() => setMode("signup")} className={`py-2 rounded-lg font-medium ${mode === "signup" ? "bg-tealink text-white" : "bg-warmbg"}`}>Register Store</button>
          </div>
          {err && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}
          {msg && <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs">{msg}</div>}

          {mode === "signup" ? (
            <form onSubmit={submitSignup} className="space-y-2.5 text-sm">
              <input required placeholder="Store Name" value={storeName} onChange={(e) => setStoreName(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
              <select
                required
                value={storeType}
                onChange={(e) => setStoreType(e.target.value as any)}
                className="w-full border rounded-lg px-3 py-2 bg-white"
              >
                <option value="GENERAL_KIRANA">General / Kirana</option>
                <option value="FLOWER_SHOP">Flower Shop</option>
                <option value="MEDICAL_PHARMACY">Medical / Pharmacy</option>
                <option value="HOTEL_RESTAURANT">Hotel / Restaurant</option>
              </select>
              <input required placeholder="Owner Name" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
              <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
              <input required placeholder="Phone Number" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
              <button type="submit" className="w-full bg-tealink text-white font-semibold py-2.5 rounded-lg text-sm">Submit for Admin Approval</button>
              <div className="text-[11px] text-slate-500 text-center">No operational access until approved by Samanvaya Admin.</div>
            </form>
          ) : (
            <form onSubmit={submitLogin} className="space-y-2.5 text-sm">
              <div className="flex gap-2">
                <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="flex-1 border rounded-lg px-3 py-2" />
                <button type="button" onClick={() => merchantApi.requestOtp(email).then(() => setMsg("Email OTP sent")).catch((e) => setErr(e.message))} className="px-3 bg-slate-100 rounded-lg text-xs">Send OTP</button>
              </div>
              <input required maxLength={6} placeholder="Email OTP" value={emailOtp} onChange={(e) => setEmailOtp(e.target.value)} className="w-full border rounded-lg px-3 py-2 tracking-widest" />
              <div className="flex gap-2">
                <input required placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="flex-1 border rounded-lg px-3 py-2" />
                <button type="button" onClick={() => merchantApi.requestOtp(phone).then(() => setMsg("Phone OTP sent")).catch((e) => setErr(e.message))} className="px-3 bg-slate-100 rounded-lg text-xs">Send OTP</button>
              </div>
              <input required maxLength={6} placeholder="Phone OTP" value={phoneOtp} onChange={(e) => setPhoneOtp(e.target.value)} className="w-full border rounded-lg px-3 py-2 tracking-widest" />
              <button type="submit" className="w-full bg-tealink text-white font-semibold py-2.5 rounded-lg text-sm">Verify & Enter Store</button>
            </form>
          )}
        </div>
      </div>
      <footer className="bg-white border-t border-slate-200 py-2.5 text-center text-xs text-slate-500">
        Built with 💙 • Artha Partner
      </footer>
    </div>
  );
}

export default function App() {
  const [merchant, setMerchant] = useState<MerchantInfo | null>(null);
  const [authed, setAuthed] = useState(Boolean(getToken()));
  const [tab, setTab] = useState<Tab>("orders");
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [items, setItems] = useState<MerchantItem[]>([]);
  const [finance, setFinance] = useState<MerchantFinance | null>(null);
  const [period, setPeriod] = useState<"today" | "week" | "month" | "year">("today");
  const [err, setErr] = useState("");

  // Add item form
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [stockQty, setStockQty] = useState("");

  const load = async (active: Tab, p = period) => {
    setErr("");
    try {
      if (active === "orders") setOrders((await merchantApi.getOrders()).items);
      if (active === "inventory") setItems((await merchantApi.getItems()).items);
      if (active === "finance") setFinance(await merchantApi.getFinance(p));
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (authed) load(tab, period);
  }, [authed, tab, period]);

  if (!authed) {
    return (
      <MerchantAuth
        onAuthed={(m) => {
          setMerchant(m);
          setAuthed(true);
        }}
      />
    );
  }

  const toggleOpen = async () => {
    const next = !(merchant?.is_open ?? false);
    try {
      const updated = await merchantApi.setStoreStatus(next);
      setMerchant(updated);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await merchantApi.addItem({
        name,
        description,
        pricePaise: Math.round(Number(price) * 100),
        stockQty: Number(stockQty),
      });
      setName("");
      setDescription("");
      setPrice("");
      setStockQty("");
      await load("inventory");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-warmbg">
      <header className="bg-tealink text-white px-4 py-3 flex items-center justify-between">
        <div>
          <div className="font-bold">{merchant?.store_name ?? "Artha Store"}</div>
          <div className="text-[11px] text-emerald-200">{merchant?.is_open ? "Store Open (Active)" : "Store Closed"}</div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <button onClick={toggleOpen} className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20">
            {merchant?.is_open ? "Close Store" : "Open Store"}
          </button>
          <button onClick={() => { setToken(null); setAuthed(false); }} title="Logout"><LogOut size={16} /></button>
        </div>
      </header>

      <div className="max-w-3xl w-full mx-auto p-4 flex-1 space-y-4">
        <div className="flex gap-2 text-xs">
          <button onClick={() => setTab("orders")} className={`flex items-center gap-1 px-3 py-2 rounded-lg font-medium ${tab === "orders" ? "bg-tealink text-white" : "bg-white border"}`}><Package size={14} /> Orders</button>
          <button onClick={() => setTab("inventory")} className={`flex items-center gap-1 px-3 py-2 rounded-lg font-medium ${tab === "inventory" ? "bg-tealink text-white" : "bg-white border"}`}><Store size={14} /> Inventory</button>
          <button onClick={() => setTab("finance")} className={`flex items-center gap-1 px-3 py-2 rounded-lg font-medium ${tab === "finance" ? "bg-tealink text-white" : "bg-white border"}`}><Wallet size={14} /> Finance</button>
        </div>

        {err && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}

        {tab === "orders" && (
          <div className="space-y-2.5">
            {orders.length === 0 ? (
              <div className="bg-white p-6 rounded-xl border text-sm text-slate-500">No incoming orders yet.</div>
            ) : orders.map((o) => (
              <div key={o.id} className="bg-white p-4 rounded-xl border border-amber-200 flex items-center justify-between text-sm">
                <div>
                  <div className="font-mono text-xs text-slate-500">{o.id}</div>
                  <div className="font-semibold">{formatINR(o.total_paise)} • {o.chosen_payment_mode}</div>
                  <div className="text-xs text-slate-500">{o.status}</div>
                </div>
                {o.status === "ORDERED" && (
                  <button
                    onClick={() => merchantApi.packOrder(o.id).then(() => load("orders")).catch((e) => setErr(e.message))}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                  >
                    <CheckCircle2 size={14} /> Mark Packed
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === "inventory" && (
          <div className="space-y-4">
            <form onSubmit={addItem} className="bg-white p-4 rounded-xl border space-y-2 text-xs">
              <div className="font-semibold text-sm flex items-center gap-1"><Plus size={14} /> Add New Item</div>
              <input required placeholder="Item Name" value={name} onChange={(e) => setName(e.target.value)} className="w-full border rounded px-3 py-2" />
              <input required placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full border rounded px-3 py-2" />
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" step="0.01" placeholder="Price (₹)" value={price} onChange={(e) => setPrice(e.target.value)} className="border rounded px-3 py-2" />
                <input required type="number" placeholder="Stock Qty" value={stockQty} onChange={(e) => setStockQty(e.target.value)} className="border rounded px-3 py-2" />
              </div>
              <button type="submit" className="bg-tealink text-white px-4 py-2 rounded-lg font-medium">Save & Publish</button>
            </form>
            <div className="space-y-2">
              {items.length === 0 ? (
                <div className="bg-white p-6 rounded-xl border text-sm text-slate-500">No items added yet.</div>
              ) : items.map((item) => (
                <div key={item.id} className="bg-white p-4 rounded-xl border flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold">{item.name}</div>
                    <div className="text-xs text-slate-500">{item.description} • Stock: {item.stock_qty}</div>
                    <div className="font-bold text-tealink">{formatINR(item.price_paise)}</div>
                  </div>
                  <button onClick={() => merchantApi.deleteItem(item.id).then(() => load("inventory"))} className="p-2 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "finance" && (
          <div className="space-y-3">
            <div className="flex gap-2 text-xs">
              {(["today", "week", "month", "year"] as const).map((p) => (
                <button key={p} onClick={() => setPeriod(p)} className={`px-3 py-1.5 rounded-lg capitalize ${period === p ? "bg-tealink text-white" : "bg-white border"}`}>{p}</button>
              ))}
            </div>
            {finance && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="bg-white p-4 rounded-xl border">UPI Payments: <strong>{formatINR(finance.upi_paise)}</strong></div>
                <div className="bg-white p-4 rounded-xl border">Credit Card: <strong>{formatINR(finance.credit_card_paise)}</strong></div>
                <div className="bg-white p-4 rounded-xl border">Debit Card: <strong>{formatINR(finance.debit_card_paise)}</strong></div>
                <div className="bg-white p-4 rounded-xl border">COD Cash: <strong>{formatINR(finance.cod_cash_paise)}</strong></div>
                <div className="bg-white p-4 rounded-xl border sm:col-span-2">COD paid via UPI (not double-counted): <strong>{formatINR(finance.cod_paid_via_upi_paise)}</strong></div>
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="bg-white border-t border-slate-200 py-2.5 text-center text-xs text-slate-500">
        Built with 💙 • Artha Partner
      </footer>
    </div>
  );
}

import { useEffect, useState } from "react";
import { MapPin, ShoppingCart, Store as StoreIcon, PackageCheck, Minus, Plus, LogOut } from "lucide-react";
import { customerApi, formatINR, getToken, setToken, type CustomerOrder, type Store, type StoreItem } from "./api";

type View = "stores" | "items" | "cart" | "orders";

function CustomerAuth({ onAuthed }: { onAuthed: (defaultLocation?: string | null) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [locationText, setLocationText] = useState("");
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

  const sendOtp = async () => {
    setError("");
    setLoading(true);
    try {
      await customerApi.requestOtp(phone);
      setOtpSent(true);
      setCountdown(60);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res =
        mode === "signup"
          ? await customerApi.signup({
              fullName,
              phone,
              email: email || undefined,
              locationText: locationText || undefined,
              otp,
            })
          : await customerApi.login(phone, otp);
      setToken(res.token);
      onAuthed(res.customer.location_text);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-cream text-charcoal">
      <div className="flex-1 flex items-center justify-center p-4">
        <form onSubmit={submit} className="w-full max-w-md bg-white rounded-2xl border border-forest/10 p-6 space-y-4">
          <div>
            <div className="text-2xl font-bold text-forest">Arvaya</div>
            <div className="text-xs text-charcoal/60">Your Neighbourhood Grocery • Verify once every 30 days</div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <button type="button" onClick={() => setMode("login")} className={`py-2 rounded-lg font-medium ${mode === "login" ? "bg-forest text-white" : "bg-cream"}`}>Login</button>
            <button type="button" onClick={() => setMode("signup")} className={`py-2 rounded-lg font-medium ${mode === "signup" ? "bg-forest text-white" : "bg-cream"}`}>Sign Up</button>
          </div>

          {error && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{error}</div>}

          {mode === "signup" && (
            <>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="w-full rounded-lg border px-3 py-2 text-sm" />
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Email (optional)" className="w-full rounded-lg border px-3 py-2 text-sm" />
              <input value={locationText} onChange={(e) => setLocationText(e.target.value)} placeholder="Delivery Location (Manual)" className="w-full rounded-lg border px-3 py-2 text-sm" />
            </>
          )}

          <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Mobile Number" className="w-full rounded-lg border px-3 py-2 text-sm" />

          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-charcoal/70">6-digit Phone OTP</span>
              <button type="button" disabled={!phone || countdown > 0 || loading} onClick={sendOtp} className="text-forest font-medium disabled:text-charcoal/40">
                {countdown > 0 ? `Resend in ${countdown}s` : otpSent ? "Resend OTP" : "Send OTP"}
              </button>
            </div>
            <input required maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="000000" className="w-full rounded-lg border px-3 py-2 text-sm tracking-widest" />
          </div>

          <button type="submit" disabled={loading} className="w-full bg-forest text-white font-semibold py-2.5 rounded-lg text-sm">
            {loading ? "Verifying..." : mode === "signup" ? "Create Account & Continue" : "Verify & Continue"}
          </button>
        </form>
      </div>
      <footer className="bg-white border-t border-forest/10 py-2.5 text-center text-xs text-charcoal/60">
        Built with 💙 • Arvaya
      </footer>
    </div>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(Boolean(getToken()));
  const [view, setView] = useState<View>("stores");
  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStore, setSelectedStore] = useState<Store | null>(null);
  const [items, setItems] = useState<StoreItem[]>([]);
  const [cart, setCart] = useState<Record<string, { item: StoreItem; qty: number }>>({});
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [location, setLocation] = useState("");
  const [paymentMode, setPaymentMode] = useState<"UPI" | "CREDIT_CARD" | "DEBIT_CARD" | "COD">("UPI");
  const [lastOtp, setLastOtp] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loadStores = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await customerApi.getStores();
      setStores(res.items);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const openStore = async (store: Store) => {
    setSelectedStore(store);
    setError("");
    setLoading(true);
    try {
      const res = await customerApi.getStoreItems(store.id);
      setItems(res.items);
      setView("items");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadOrders = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await customerApi.getOrders();
      setOrders(res.items);
      setView("orders");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStores();
  }, []);

  const updateQty = (item: StoreItem, delta: number) => {
    setCart((prev) => {
      const current = prev[item.id]?.qty ?? 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      }
      return { ...prev, [item.id]: { item, qty: next } };
    });
  };

  const cartEntries = Object.values(cart);
  const cartSubtotal = cartEntries.reduce((sum, e) => sum + Number(e.item.price_paise) * e.qty, 0);

  const handleCheckout = async () => {
    if (!selectedStore || cartEntries.length === 0) return;
    if (!location.trim()) {
      setError("Please enter your delivery location.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const res = await customerApi.placeOrder({
        merchantId: selectedStore.id,
        chosenPaymentMode: paymentMode,
        deliveryLocation: location.trim(),
        items: cartEntries.map((e) => ({ itemId: e.item.id, quantity: e.qty })),
      });
      setLastOtp(res.deliveryOtp);
      setCart({});
      await loadOrders();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  if (!authed) {
    return (
      <CustomerAuth
        onAuthed={(loc) => {
          if (loc) setLocation(loc);
          setAuthed(true);
        }}
      />
    );
  }

  const handleLogout = async () => {
    await customerApi.logout().catch(() => {});
    setToken(null);
    setAuthed(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-cream text-charcoal">
      <header className="bg-forest text-white px-4 py-3 flex items-center justify-between sticky top-0 z-10">
        <div>
          <div className="font-bold text-lg tracking-tight">Arvaya</div>
          <div className="text-[11px] text-limefresh">Your Neighbourhood Grocery</div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <button onClick={() => setView("stores")} className="flex items-center gap-1 hover:text-limefresh">
            <StoreIcon size={16} /> Stores
          </button>
          <button onClick={() => setView("cart")} className="flex items-center gap-1 hover:text-limefresh">
            <ShoppingCart size={16} /> Cart ({cartEntries.length})
          </button>
          <button onClick={loadOrders} className="flex items-center gap-1 hover:text-limefresh">
            <PackageCheck size={16} /> Orders
          </button>
          <button onClick={handleLogout} className="flex items-center gap-1 hover:text-limefresh" title="Logout">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto p-4 space-y-4">
        {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}
        {loading && <div className="text-sm text-charcoal/70">Loading live data...</div>}

        {lastOtp && (
          <div className="p-4 rounded-xl bg-limefresh/30 border border-forest/20 text-sm">
            Delivery Verification OTP (share only on handoff): <strong className="tracking-widest">{lastOtp}</strong>
          </div>
        )}

        {view === "stores" && (
          <div className="space-y-3">
            <h1 className="text-lg font-semibold">Nearby Kirana Stores</h1>
            {stores.length === 0 ? (
              <div className="p-6 bg-white rounded-xl border border-forest/10 text-sm text-charcoal/60">
                No approved stores available right now.
              </div>
            ) : (
              stores.map((s) => (
                <button
                  key={s.id}
                  onClick={() => openStore(s)}
                  className="w-full text-left bg-white p-4 rounded-xl border border-forest/10 flex items-center justify-between hover:border-forest"
                >
                  <div>
                    <div className="font-semibold">{s.store_name}</div>
                    <div className="text-xs text-charcoal/60">{s.is_open ? "Open now" : "Closed"}</div>
                  </div>
                  <span className="text-xs font-medium text-forest">Browse →</span>
                </button>
              ))
            )}
          </div>
        )}

        {view === "items" && selectedStore && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-semibold">{selectedStore.store_name}</h1>
              <button onClick={() => setView("stores")} className="text-xs text-forest underline">All Stores</button>
            </div>
            {items.length === 0 ? (
              <div className="p-6 bg-white rounded-xl border border-forest/10 text-sm text-charcoal/60">
                No items listed by this store yet.
              </div>
            ) : (
              items.map((item) => {
                const qty = cart[item.id]?.qty ?? 0;
                return (
                  <div key={item.id} className="bg-white p-4 rounded-xl border border-forest/10 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold">{item.name}</div>
                      <div className="text-xs text-charcoal/60">{item.description}</div>
                      <div className="text-sm font-bold text-forest mt-1">{formatINR(item.price_paise)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => updateQty(item, -1)} className="w-8 h-8 rounded-lg border flex items-center justify-center"><Minus size={14} /></button>
                      <span className="w-6 text-center text-sm font-medium">{qty}</span>
                      <button onClick={() => updateQty(item, 1)} className="w-8 h-8 rounded-lg bg-forest text-white flex items-center justify-center"><Plus size={14} /></button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {view === "cart" && (
          <div className="space-y-4">
            <h1 className="text-lg font-semibold">Cart & Checkout</h1>
            {cartEntries.length === 0 ? (
              <div className="p-6 bg-white rounded-xl border border-forest/10 text-sm text-charcoal/60">
                Your cart is empty.
              </div>
            ) : (
              <div className="bg-white p-4 rounded-xl border border-forest/10 space-y-4">
                {cartEntries.map(({ item, qty }) => (
                  <div key={item.id} className="flex items-center justify-between text-sm">
                    <span>{item.name} × {qty}</span>
                    <span className="font-semibold">{formatINR(Number(item.price_paise) * qty)}</span>
                  </div>
                ))}
                <div className="border-t pt-3 flex justify-between font-bold">
                  <span>Items Total</span>
                  <span>{formatINR(cartSubtotal)}</span>
                </div>
                <div>
                  <label className="flex items-center gap-1 text-xs font-medium text-charcoal/70 mb-1">
                    <MapPin size={14} /> Delivery Location
                  </label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Enter address or use current location"
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {(["UPI", "CREDIT_CARD", "DEBIT_CARD", "COD"] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => setPaymentMode(mode)}
                      className={`py-2 rounded-lg border font-medium ${paymentMode === mode ? "bg-forest text-white border-forest" : "bg-white"}`}
                    >
                      {mode.replace("_", " ")}
                    </button>
                  ))}
                </div>
                <button
                  onClick={handleCheckout}
                  disabled={loading}
                  className="w-full bg-forest text-white font-semibold py-2.5 rounded-lg text-sm"
                >
                  Place Order (2-min cancel window for non-COD)
                </button>
              </div>
            )}
          </div>
        )}

        {view === "orders" && (
          <div className="space-y-3">
            <h1 className="text-lg font-semibold">Orders & Past Bills</h1>
            {orders.length === 0 ? (
              <div className="p-6 bg-white rounded-xl border border-forest/10 text-sm text-charcoal/60">
                No orders yet.
              </div>
            ) : (
              orders.map((o) => (
                <div key={o.id} className="bg-white p-4 rounded-xl border border-forest/10 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-mono text-xs text-charcoal/60">{o.id}</div>
                    <div className="font-semibold mt-0.5">{o.status.replaceAll("_", " ")} • {formatINR(o.total_paise)}</div>
                    <div className="text-xs text-charcoal/60">{new Date(o.created_at).toLocaleString()}</div>
                  </div>
                  {o.status === "ORDERED" && o.chosen_payment_mode !== "COD" && (
                    <button
                      onClick={() => customerApi.cancelOrder(o.id).then(loadOrders).catch((e) => setError(e.message))}
                      className="text-xs px-3 py-1.5 rounded-lg bg-red-50 text-red-700 font-medium"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>

      <footer className="bg-white border-t border-forest/10 py-2.5 text-center text-xs text-charcoal/60">
        Built with 💙 • Arvaya
      </footer>
    </div>
  );
}

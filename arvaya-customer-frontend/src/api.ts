const BASE_URL = import.meta.env.VITE_CUSTOMER_API_BASE_URL ?? "http://localhost:4100";

export const getToken = () => localStorage.getItem("arvaya_customer_token");
export const setToken = (t: string | null) =>
  t ? localStorage.setItem("arvaya_customer_token", t) : localStorage.removeItem("arvaya_customer_token");

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.code || `Request failed (${res.status})`);
  return data as T;
}

export interface Store {
  id: string;
  store_name: string;
  store_type?: string;
  is_open: boolean;
}

export interface StoreItem {
  id: string;
  name: string;
  description: string;
  photo_url: string | null;
  price_paise: string;
  stock_qty: number;
}

export interface CustomerOrder {
  id: string;
  merchant_id: string;
  status: string;
  chosen_payment_mode: string;
  settled_via: string | null;
  total_paise: string;
  cancel_deadline_at: string;
  created_at: string;
}

export const formatINR = (paise: string | number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise || 0) / 100);

export interface CustomerProfile {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  location_text: string | null;
}

export const customerApi = {
  requestOtp: (phone: string) =>
    request<{ ok: boolean; expiresInSeconds: number }>("/v1/customer/otp/request", {
      method: "POST",
      body: JSON.stringify({ phone }),
    }),
  signup: (payload: { fullName: string; phone: string; email?: string; locationText?: string; otp: string }) =>
    request<{ token: string; customer: CustomerProfile; otpValidDays: number }>("/v1/customer/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (phone: string, otp: string) =>
    request<{ token: string; customer: CustomerProfile; otpValidDays: number }>("/v1/customer/auth/login", {
      method: "POST",
      body: JSON.stringify({ phone, otp }),
    }),
  logout: () => request<{ ok: boolean }>("/v1/customer/auth/logout", { method: "POST" }),
  getProfile: () => request<CustomerProfile>("/v1/customer/profile"),
  getStores: () => request<{ items: Store[] }>("/v1/customer/stores"),
  getStoreItems: (merchantId: string) =>
    request<{ items: StoreItem[] }>(`/v1/customer/stores/${merchantId}/items`),
  placeOrder: (payload: {
    merchantId: string;
    chosenPaymentMode: "UPI" | "CREDIT_CARD" | "DEBIT_CARD" | "COD";
    deliveryLocation: string;
    items: { itemId: string; quantity: number }[];
  }) =>
    request<{ order: CustomerOrder; loyaltyApplied: string | null; deliveryOtp: string | null }>(
      "/v1/customer/orders",
      { method: "POST", body: JSON.stringify(payload) },
    ),
  cancelOrder: (id: string) =>
    request(`/v1/customer/orders/${id}/cancel`, { method: "POST" }),
  getOrders: () => request<{ items: CustomerOrder[] }>("/v1/customer/orders"),
};

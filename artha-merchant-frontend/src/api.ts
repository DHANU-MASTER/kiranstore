const BASE_URL = import.meta.env.VITE_MERCHANT_API_BASE_URL ?? "http://localhost:4200";

export const getToken = () => localStorage.getItem("artha_merchant_token");
export const setToken = (t: string | null) =>
  t ? localStorage.setItem("artha_merchant_token", t) : localStorage.removeItem("artha_merchant_token");

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export interface MerchantInfo {
  id: string;
  store_name: string;
  approval_status: string;
  is_open: boolean;
}

export interface MerchantItem {
  id: string;
  name: string;
  description: string;
  photo_url: string | null;
  price_paise: string;
  stock_qty: number;
  is_active: boolean;
}

export interface MerchantOrder {
  id: string;
  status: string;
  chosen_payment_mode: string;
  total_paise: string;
  created_at: string;
}

export interface MerchantFinance {
  period: string;
  upi_paise: string;
  credit_card_paise: string;
  debit_card_paise: string;
  cod_cash_paise: string;
  cod_paid_via_upi_paise: string;
}

export const formatINR = (paise: string | number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise || 0) / 100);

export const merchantApi = {
  signup: (payload: {
    storeName: string;
    ownerName: string;
    email: string;
    phone: string;
    storeType: "GENERAL_KIRANA" | "FLOWER_SHOP" | "MEDICAL_PHARMACY" | "HOTEL_RESTAURANT";
  }) =>
    request<{ merchant: MerchantInfo; message: string }>("/v1/merchant/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  requestOtp: (identifier: string) =>
    request<{ ok: boolean; expiresInSeconds: number }>("/v1/merchant/otp/request", {
      method: "POST",
      body: JSON.stringify({ identifier }),
    }),
  login: (payload: { email: string; phone: string; emailOtp: string; phoneOtp: string }) =>
    request<{ token: string; merchant: MerchantInfo; sessionDays: number }>("/v1/merchant/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  setStoreStatus: (isOpen: boolean) =>
    request<MerchantInfo>("/v1/merchant/store/status", { method: "PATCH", body: JSON.stringify({ isOpen }) }),
  getItems: () => request<{ items: MerchantItem[] }>("/v1/merchant/items"),
  addItem: (payload: { name: string; description: string; photoUrl?: string; pricePaise: number; stockQty: number }) =>
    request<MerchantItem>("/v1/merchant/items", { method: "POST", body: JSON.stringify(payload) }),
  deleteItem: (id: string) => request(`/v1/merchant/items/${id}`, { method: "DELETE" }),
  getOrders: () => request<{ items: MerchantOrder[] }>("/v1/merchant/orders"),
  packOrder: (id: string) => request(`/v1/merchant/orders/${id}/pack`, { method: "PATCH" }),
  getFinance: (period: "today" | "week" | "month" | "year") =>
    request<MerchantFinance>(`/v1/merchant/finance?period=${period}`),
};

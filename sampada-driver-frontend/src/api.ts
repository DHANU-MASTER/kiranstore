const BASE_URL = import.meta.env.VITE_DRIVER_API_BASE_URL ?? "http://localhost:4300";

export const getToken = () => localStorage.getItem("sampada_driver_token");
export const setToken = (t: string | null) =>
  t ? localStorage.setItem("sampada_driver_token", t) : localStorage.removeItem("sampada_driver_token");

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

export interface DriverInfo {
  id: string;
  full_name: string;
  approval_status: string;
}

export interface AvailableOrder {
  id: string;
  merchant_id: string;
  delivery_location: string;
  chosen_payment_mode: string;
  total_paise: string;
  created_at: string;
}

export interface DriverFinance {
  period: string;
  cash_paise: string;
  upi_paise: string;
  credit_card_paise: string;
  debit_card_paise: string;
  total_entries: number;
}

export const formatINR = (paise: string | number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise || 0) / 100);

export const driverApi = {
  signup: (payload: { fullName: string; email: string; phone: string }) =>
    request<{ driver: DriverInfo; message: string }>("/v1/driver/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  requestOtp: (phone: string) =>
    request<{ ok: boolean; expiresInSeconds: number }>("/v1/driver/otp/request", {
      method: "POST",
      body: JSON.stringify({ phone }),
    }),
  login: (phone: string, otp: string) =>
    request<{ token: string; driver: DriverInfo }>("/v1/driver/auth/login", {
      method: "POST",
      body: JSON.stringify({ phone, otp }),
    }),
  getAvailableOrders: () => request<{ items: AvailableOrder[] }>("/v1/driver/orders/available"),
  pickupOrder: (id: string) => request(`/v1/driver/orders/${id}/pickup`, { method: "POST" }),
  deliverOrder: (id: string, payload: { otp?: string; codSettledVia?: "CASH" | "UPI" }) =>
    request(`/v1/driver/orders/${id}/deliver`, { method: "POST", body: JSON.stringify(payload) }),
  getFinance: (period: "today" | "week" | "month" | "year") =>
    request<DriverFinance>(`/v1/driver/finance?period=${period}`),
};

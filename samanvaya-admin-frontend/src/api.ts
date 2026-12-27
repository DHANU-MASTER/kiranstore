const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

export function getToken(): string | null {
  return localStorage.getItem("samanvaya_admin_token");
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem("samanvaya_admin_token", token);
  else localStorage.removeItem("samanvaya_admin_token");
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.code || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface FinanceSummary {
  date: string;
  total_gross_paise: string;
  total_commission_paise: string;
  upi_settled_paise: string;
  cod_cash_paise: string;
  cod_paid_via_upi_paise: string;
}

export interface CommissionRow {
  id: number;
  order_id: string;
  owner_type: string;
  settled_via: string;
  amount_paise: string;
  created_at: string;
}

export interface DriverRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  approval_status: string;
  created_at: string;
}

export interface MerchantRow {
  id: string;
  store_name: string;
  owner_name: string;
  email: string;
  phone: string;
  is_open: boolean;
  approval_status: string;
  created_at: string;
}

export interface BankAccount {
  bank_name: string;
  account_holder_name: string;
  account_last4: string;
  ifsc_code: string;
  updated_at: string;
}

export interface AuditLogRow {
  id: number;
  admin_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  created_at: string;
}

export interface AdminProfile {
  id: string;
  username: string;
  full_name: string;
  email: string;
  phone: string;
  photo_url: string | null;
  location_text: string | null;
  role: string;
  is_root_admin: boolean;
}

export const formatINR = (paise: string | number) => {
  const value = Number(paise || 0) / 100;
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);
};

export const api = {
  requestOtp: (purpose: string, identifier: string) =>
    request<{ ok: boolean; expiresInSeconds: number }>("/v1/admin/otp/request", {
      method: "POST",
      body: JSON.stringify({ purpose, identifier }),
    }),

  login: (identifier: string, password: string, otp: string) =>
    request<{ token: string; role: string; isRootAdmin: boolean }>("/v1/admin/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password, otp }),
    }),

  signup: (payload: {
    username: string;
    fullName: string;
    email: string;
    phone: string;
    password: string;
    locationText?: string;
    otp: string;
  }) =>
    request<{ admin: AdminProfile; next: string }>("/v1/admin/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  forgotPassword: (payload: {
    email: string;
    phone: string;
    emailOtp: string;
    phoneOtp: string;
    newPassword: string;
  }) =>
    request<{ ok: boolean }>("/v1/admin/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>("/v1/admin/auth/logout", { method: "POST" }),
  getProfile: () => request<AdminProfile>("/v1/admin/profile"),
  updateProfile: (payload: { fullName?: string; locationText?: string; photoUrl?: string }) =>
    request<AdminProfile>("/v1/admin/profile", { method: "PATCH", body: JSON.stringify(payload) }),
  deleteProfile: () => request<{ ok: boolean }>("/v1/admin/profile", { method: "DELETE" }),
  transferAdmin: (payload: { targetEmail: string; targetPhone: string; emailOtp: string; phoneOtp: string }) =>
    request<{ ok: boolean; rootAuthorityRetained: boolean }>("/v1/admin/transfer", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getFinanceSummary: () => request<FinanceSummary>("/v1/admin/finance/summary"),
  getCommissions: () => request<{ items: CommissionRow[] }>("/v1/admin/finance/commissions"),
  getDrivers: (status = "PENDING") =>
    request<{ items: DriverRow[] }>(`/v1/admin/drivers?status=${encodeURIComponent(status)}`),
  decideDriver: (id: string, action: "APPROVE" | "REJECT" | "DELETE") =>
    request(`/v1/admin/drivers/${id}/decision`, { method: "POST", body: JSON.stringify({ action }) }),
  getMerchants: (status = "PENDING") =>
    request<{ items: MerchantRow[] }>(`/v1/admin/merchants?status=${encodeURIComponent(status)}`),
  decideMerchant: (id: string, action: "APPROVE" | "REJECT" | "DELETE") =>
    request(`/v1/admin/merchants/${id}/decision`, { method: "POST", body: JSON.stringify({ action }) }),
  getBankAccount: () => request<BankAccount>("/v1/admin/bank-account"),
  updateBankAccount: (payload: {
    bankName: string;
    accountHolderName: string;
    accountNumber: string;
    ifscCode: string;
    emailOtp: string;
    phoneOtp: string;
  }) => request<BankAccount>("/v1/admin/bank-account", { method: "PUT", body: JSON.stringify(payload) }),
  getAuditLogs: () => request<{ items: AuditLogRow[] }>("/v1/admin/audit-logs"),
};

import { useState } from "react";
import { api, setToken, type AdminProfile, type BankAccount } from "./api";

export function AuthModeForms({ onSuccessLogin }: { onSuccessLogin: () => void }) {
  const [mode, setMode] = useState<"signup" | "forgot">("signup");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Signup
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [locationText, setLocationText] = useState("");
  const [otp, setOtp] = useState("");

  // Forgot password
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const submitSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await api.signup({ username, fullName, email, phone, password, locationText: locationText || undefined, otp });
      setMsg("Signup successful. Please return to Login.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const submitForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await api.forgotPassword({ email, phone, emailOtp, phoneOtp, newPassword });
      setMsg("Password reset successful. Please return to Login.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-3 border-t pt-4">
      <div className="flex gap-2 text-xs">
        <button type="button" onClick={() => setMode("signup")} className={`px-2.5 py-1 rounded ${mode === "signup" ? "bg-brand text-white" : "bg-slate-100"}`}>Admin Signup</button>
        <button type="button" onClick={() => setMode("forgot")} className={`px-2.5 py-1 rounded ${mode === "forgot" ? "bg-brand text-white" : "bg-slate-100"}`}>Forgot Password</button>
        <button type="button" onClick={onSuccessLogin} className="ml-auto text-brand underline">Back to Login</button>
      </div>
      {err && <div className="p-2 rounded bg-red-50 text-red-700 text-xs">{err}</div>}
      {msg && <div className="p-2 rounded bg-green-50 text-green-700 text-xs">{msg}</div>}

      {mode === "signup" ? (
        <form onSubmit={submitSignup} className="space-y-2 text-xs">
          <input required placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <input required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <div className="flex gap-2">
            <input required placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="flex-1 border rounded px-2.5 py-1.5" />
            <button type="button" onClick={() => api.requestOtp("ADMIN_SIGNUP", phone).then(() => setMsg("Signup OTP sent")).catch((e) => setErr(e.message))} className="px-2.5 py-1.5 bg-slate-100 rounded">Send OTP</button>
          </div>
          <input required maxLength={6} placeholder="6-digit Phone OTP" value={otp} onChange={(e) => setOtp(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <input required type="password" placeholder="Password (min 8 chars)" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <input placeholder="Location (optional)" value={locationText} onChange={(e) => setLocationText(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <button type="submit" className="w-full bg-brand text-white py-2 rounded font-medium">Create Admin Account</button>
        </form>
      ) : (
        <form onSubmit={submitForgot} className="space-y-2 text-xs">
          <div className="flex gap-2">
            <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="flex-1 border rounded px-2.5 py-1.5" />
            <button type="button" onClick={() => api.requestOtp("FORGOT_PASSWORD", email).then(() => setMsg("Email OTP sent")).catch((e) => setErr(e.message))} className="px-2.5 py-1.5 bg-slate-100 rounded">Email OTP</button>
          </div>
          <input required maxLength={6} placeholder="Email OTP" value={emailOtp} onChange={(e) => setEmailOtp(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <div className="flex gap-2">
            <input required placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="flex-1 border rounded px-2.5 py-1.5" />
            <button type="button" onClick={() => api.requestOtp("FORGOT_PASSWORD", phone).then(() => setMsg("Phone OTP sent")).catch((e) => setErr(e.message))} className="px-2.5 py-1.5 bg-slate-100 rounded">Phone OTP</button>
          </div>
          <input required maxLength={6} placeholder="Phone OTP" value={phoneOtp} onChange={(e) => setPhoneOtp(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <input required type="password" placeholder="New Password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full border rounded px-2.5 py-1.5" />
          <button type="submit" className="w-full bg-brand text-white py-2 rounded font-medium">Reset Password</button>
        </form>
      )}
    </div>
  );
}

export function BankUpdateForm({ onSaved }: { onSaved: (b: BankAccount) => void }) {
  const [bankName, setBankName] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const updated = await api.updateBankAccount({ bankName, accountHolderName, accountNumber, ifscCode, emailOtp, phoneOtp });
      onSaved(updated);
      setMsg("Bank account updated.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <form onSubmit={submit} className="bg-white p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
      <h3 className="font-semibold text-sm">Update Settlement Bank Account (Dual OTP)</h3>
      {err && <div className="p-2 rounded bg-red-50 text-red-700">{err}</div>}
      {msg && <div className="p-2 rounded bg-green-50 text-green-700">{msg}</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input required placeholder="Bank Name" value={bankName} onChange={(e) => setBankName(e.target.value)} className="border rounded px-2.5 py-1.5" />
        <input required placeholder="Account Holder Name" value={accountHolderName} onChange={(e) => setAccountHolderName(e.target.value)} className="border rounded px-2.5 py-1.5" />
        <input required placeholder="Account Number" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} className="border rounded px-2.5 py-1.5" />
        <input required placeholder="IFSC Code (e.g. HDFC0000120)" value={ifscCode} onChange={(e) => setIfscCode(e.target.value.toUpperCase())} className="border rounded px-2.5 py-1.5" />
        <input required maxLength={6} placeholder="Email OTP" value={emailOtp} onChange={(e) => setEmailOtp(e.target.value)} className="border rounded px-2.5 py-1.5" />
        <input required maxLength={6} placeholder="Phone OTP" value={phoneOtp} onChange={(e) => setPhoneOtp(e.target.value)} className="border rounded px-2.5 py-1.5" />
      </div>
      <button type="submit" className="bg-brand text-white px-4 py-1.5 rounded font-medium">Save Bank Account</button>
    </form>
  );
}

export function ProfileAndTransferPanel({
  profile,
  onProfileUpdated,
  onDeleted,
}: {
  profile: AdminProfile;
  onProfileUpdated: (p: AdminProfile) => void;
  onDeleted: () => void;
}) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [locationText, setLocationText] = useState(profile.location_text ?? "");
  const [targetEmail, setTargetEmail] = useState("");
  const [targetPhone, setTargetPhone] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const updated = await api.updateProfile({ fullName, locationText });
      onProfileUpdated(updated);
      setMsg("Profile updated.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const transfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await api.transferAdmin({ targetEmail, targetPhone, emailOtp, phoneOtp });
      setMsg("Admin role transferred. Root Master Admin authority retained.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const removeProfile = async () => {
    if (!confirm("Delete this admin profile? Root Master Admin cannot be deleted.")) return;
    setErr("");
    try {
      await api.deleteProfile();
      setToken(null);
      onDeleted();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
      <form onSubmit={saveProfile} className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
        <h3 className="font-semibold text-sm">Edit Profile</h3>
        {err && <div className="p-2 rounded bg-red-50 text-red-700">{err}</div>}
        {msg && <div className="p-2 rounded bg-green-50 text-green-700">{msg}</div>}
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="w-full border rounded px-2.5 py-1.5" />
        <input value={locationText} onChange={(e) => setLocationText(e.target.value)} placeholder="Location" className="w-full border rounded px-2.5 py-1.5" />
        <div className="flex gap-2">
          <button type="submit" className="bg-brand text-white px-3 py-1.5 rounded font-medium">Save Profile</button>
          <button type="button" onClick={removeProfile} className="bg-red-50 text-red-700 px-3 py-1.5 rounded font-medium">Delete Profile</button>
        </div>
      </form>

      <form onSubmit={transfer} className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
        <h3 className="font-semibold text-sm">Transfer Admin (Dual OTP)</h3>
        <div className="flex gap-2">
          <input required type="email" value={targetEmail} onChange={(e) => setTargetEmail(e.target.value)} placeholder="Target Email" className="flex-1 border rounded px-2.5 py-1.5" />
          <button type="button" onClick={() => api.requestOtp("TRANSFER_ADMIN", targetEmail).then(() => setMsg("Target email OTP sent")).catch((e) => setErr(e.message))} className="px-2 bg-slate-100 rounded">Send OTP</button>
        </div>
        <input required maxLength={6} value={emailOtp} onChange={(e) => setEmailOtp(e.target.value)} placeholder="Target Email OTP" className="w-full border rounded px-2.5 py-1.5" />
        <div className="flex gap-2">
          <input required value={targetPhone} onChange={(e) => setTargetPhone(e.target.value)} placeholder="Target Phone" className="flex-1 border rounded px-2.5 py-1.5" />
          <button type="button" onClick={() => api.requestOtp("TRANSFER_ADMIN", targetPhone).then(() => setMsg("Target phone OTP sent")).catch((e) => setErr(e.message))} className="px-2 bg-slate-100 rounded">Send OTP</button>
        </div>
        <input required maxLength={6} value={phoneOtp} onChange={(e) => setPhoneOtp(e.target.value)} placeholder="Target Phone OTP" className="w-full border rounded px-2.5 py-1.5" />
        <button type="submit" className="bg-navy text-white px-3 py-1.5 rounded font-medium">Transfer Role</button>
      </form>
    </div>
  );
}

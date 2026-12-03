import React, { useEffect, useState } from "react";
import { Phone, Lock, Eye, EyeOff, ArrowRight, Loader2, CheckCircle, AlertCircle, Store } from "lucide-react";
import { toast } from "sonner";
import { sellerApi } from "../services/sellerApi";

export const RESEND_SECONDS = 60;
export const MIN_PASSWORD_LENGTH = 8;

export const isValidMobile = (val) => /^\d{10}$/.test(String(val || ""));
export const maskMobile = (val) => {
  const v = String(val || "");
  return v.length === 10 ? `${v.slice(0, 2)}******${v.slice(-2)}` : v;
};

// The first thing wrong with the two password boxes, or "" when they are fine.
export const newPasswordProblem = (newPassword, confirmPassword) => {
  if (!newPassword) return "Please enter a new password";
  if (newPassword.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  if (newPassword.length > 128) return "Password is too long (max 128 characters)";
  if (newPassword !== confirmPassword) return "New password and confirm password do not match";
  return "";
};

const inputBase =
  "w-full bg-slate-50 border-2 border-transparent rounded-lg font-bold text-slate-700 outline-none focus:bg-white focus:border-slate-200 transition-all placeholder:text-slate-300";
const primaryBtn =
  "w-full flex items-center justify-center gap-2 bg-slate-900 text-white p-4 rounded-xl text-sm font-black uppercase tracking-widest hover:bg-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
const secondaryBtn =
  "w-full flex items-center justify-center bg-slate-100 text-slate-700 p-4 rounded-xl text-sm font-black uppercase tracking-widest hover:bg-slate-200 transition-colors";

/**
 * Seller forgot password, in 3 steps, all through the registered mobile number:
 *  1. type the number -> an OTP is sent to it
 *  2. type the OTP -> proves the number, and shows whose account it is
 *  3. type the new password twice -> saved; the seller then logs in with it
 */
const ForgotPasswordFlow = ({ onBack, onDone }) => {
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [token, setToken] = useState("");
  const [account, setAccount] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const fail = (err, fallback) => setError(err?.response?.data?.message || fallback);

  const sendOtp = async (e) => {
    e?.preventDefault();
    if (!isValidMobile(phone) || busy) return;
    setBusy(true);
    setError("");
    try {
      await sellerApi.sendResetOtp({ channel: "phone", rawValue: phone });
      toast.success(`OTP sent to ${maskMobile(phone)}`);
      setOtp("");
      setWait(RESEND_SECONDS);
      setStep(2);
    } catch (err) {
      fail(err, "Could not send the OTP. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e) => {
    e.preventDefault();
    if (otp.length !== 4 || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await sellerApi.verifyResetOtp({ channel: "phone", rawValue: phone, otp });
      const result = res.data?.result || res.data?.data || {};
      setToken(result.verificationToken || "");
      setAccount(result.account || null);
      setStep(3);
    } catch (err) {
      fail(err, "Wrong or expired OTP");
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    if (busy) return;
    const problem = newPasswordProblem(newPassword, confirmPassword);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await sellerApi.resetPassword({ channel: "phone", rawValue: phone, token, newPassword });
      toast.success("Password changed. Please log in with your new password.");
      onDone?.(phone);
    } catch (err) {
      fail(err, "Could not change the password. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="forgot-password-flow">
      {step === 1 && (
        <form onSubmit={sendOtp} className="space-y-4" noValidate>
          <p className="text-sm font-semibold text-slate-600">
            Enter the mobile number you registered with. We will send an OTP to it.
          </p>
          <div>
            <div className="relative group">
              <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                <Phone size={18} />
              </div>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                name="forgotPhone"
                maxLength={10}
                placeholder="Registered mobile number"
                className={`${inputBase} pl-12 pr-6 py-4 text-sm`}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 10));
                  if (error) setError("");
                }}
              />
            </div>
            {phone && (
              <div className="mt-1.5 px-1 text-xs font-semibold">
                {isValidMobile(phone) ? (
                  <span className="text-emerald-600 flex items-center gap-1.5">
                    <CheckCircle size={14} className="shrink-0" /> 10-digit mobile number
                  </span>
                ) : (
                  <span className="text-rose-500 flex items-center gap-1.5">
                    <AlertCircle size={14} className="shrink-0" /> Enter your 10-digit mobile number
                  </span>
                )}
              </div>
            )}
          </div>
          <button type="submit" disabled={busy || !isValidMobile(phone)} className={primaryBtn}>
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : "Send OTP"}
            <ArrowRight size={18} />
          </button>
          <button type="button" onClick={onBack} className={secondaryBtn}>
            Back to Login
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={verifyOtp} className="space-y-4" noValidate>
          <p className="text-sm font-semibold text-slate-600">
            We sent a 4-digit OTP to <span className="font-black text-slate-900">{maskMobile(phone)}</span>.
          </p>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            name="forgotOtp"
            maxLength={4}
            placeholder="Enter 4-digit OTP"
            className={`${inputBase} px-6 py-4 text-center tracking-[0.5em] text-xl font-black placeholder:tracking-normal placeholder:text-sm`}
            value={otp}
            onChange={(e) => {
              setOtp(e.target.value.replace(/\D/g, "").slice(0, 4));
              if (error) setError("");
            }}
          />
          <button type="submit" disabled={busy || otp.length !== 4} className={primaryBtn}>
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : "Verify OTP"}
            <ArrowRight size={18} />
          </button>
          <div className="flex items-center justify-between gap-3 text-xs font-bold">
            <button
              type="button"
              data-testid="forgot-resend"
              disabled={busy || wait > 0}
              onClick={sendOtp}
              className="text-violet-700 hover:text-violet-900 disabled:text-slate-400 disabled:cursor-not-allowed">
              {wait > 0 ? `Resend OTP in ${wait}s` : "Resend OTP"}
            </button>
            <button
              type="button"
              onClick={() => {
                setError("");
                setStep(1);
              }}
              className="text-slate-500 hover:text-slate-800">
              Change number
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <form onSubmit={resetPassword} className="space-y-4" noValidate>
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-100" data-testid="forgot-account">
            <CheckCircle size={20} className="text-emerald-600 mt-0.5 shrink-0" />
            <div className="min-w-0 text-xs font-semibold text-emerald-900 leading-relaxed">
              <p className="font-black">Number verified: {maskMobile(phone)}</p>
              {account?.name || account?.shopName ? (
                <p className="flex items-center gap-1.5 mt-0.5 break-words">
                  <Store size={13} className="shrink-0" />
                  <span>
                    This number belongs to <b>{account.name || "your account"}</b>
                    {account.shopName ? <> ({account.shopName})</> : null}
                  </span>
                </p>
              ) : null}
              <p className="mt-0.5">Now set a new password for this account.</p>
            </div>
          </div>
          <div className="relative group">
            <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
              <Lock size={18} />
            </div>
            <input
              type={showPassword ? "text" : "password"}
              name="forgotNewPassword"
              autoComplete="new-password"
              maxLength={128}
              placeholder="New Password"
              className={`${inputBase} pl-12 pr-14 py-4 text-sm`}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (error) setError("");
              }}
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide passwords" : "Show passwords"}
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-600 transition-colors px-2">
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <div className="relative group">
            <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
              <Lock size={18} />
            </div>
            <input
              type={showPassword ? "text" : "password"}
              name="forgotConfirmPassword"
              autoComplete="new-password"
              maxLength={128}
              placeholder="Confirm New Password"
              className={`${inputBase} pl-12 pr-6 py-4 text-sm`}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (error) setError("");
              }}
            />
          </div>
          <p className="px-1 text-xs font-semibold text-slate-500">At least {MIN_PASSWORD_LENGTH} characters.</p>
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : "Reset Password"}
            <ArrowRight size={18} />
          </button>
        </form>
      )}

      {error && (
        <p role="alert" data-testid="forgot-error" className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-xl px-4 py-3">
          {error}
        </p>
      )}
    </div>
  );
};

export default ForgotPasswordFlow;

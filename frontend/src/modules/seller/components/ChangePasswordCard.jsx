import React, { useState } from "react";
import { Lock, Eye, EyeOff, KeyRound } from "lucide-react";
import { toast } from "sonner";
import Card from "@shared/components/ui/Card";
import Button from "@shared/components/ui/Button";
import { sellerApi } from "../services/sellerApi";

export const MIN_PASSWORD_LENGTH = 8;

// Returns the first thing wrong with what the seller typed, or "" when it is fine to send.
export const passwordFormProblem = ({ currentPassword, newPassword, confirmPassword }) => {
  if (!currentPassword) return "Please enter your current password";
  if (!newPassword) return "Please enter a new password";
  if (newPassword.length < MIN_PASSWORD_LENGTH) return `New password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  if (newPassword.length > 128) return "New password is too long (max 128 characters)";
  if (newPassword === currentPassword) return "New password must be different from the current one";
  if (newPassword !== confirmPassword) return "New password and confirm password do not match";
  return "";
};

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "" };

const PasswordInput = ({ label, name, value, onChange, show, onToggle, autoComplete, placeholder }) => (
  <div className="space-y-2">
    <label htmlFor={`pw-${name}`} className="text-xs font-bold text-slate-700 ml-0.5">
      {label} *
    </label>
    <div className="relative group">
      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#6666FF] transition-colors">
        <Lock size={18} />
      </div>
      <input
        id={`pw-${name}`}
        type={show ? "text" : "password"}
        name={name}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        maxLength={128}
        placeholder={placeholder}
        className="w-full pl-11 pr-12 py-3 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 outline-none focus:bg-white focus:border-[#6666FF] focus:ring-4 focus:ring-[#6666FF]/10 transition-all"
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={show ? `Hide ${label}` : `Show ${label}`}
        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer">
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  </div>
);

const ChangePasswordCard = () => {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const close = () => {
    setOpen(false);
    setForm(EMPTY);
    setShow(false);
    setError("");
  };

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = passwordFormProblem(form);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      await sellerApi.changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      toast.success("Password changed. Use the new password the next time you log in.");
      close();
    } catch (err) {
      setError(err.response?.data?.message || "Could not change the password. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      data-testid="change-password-card"
      className="p-5 sm:p-7 md:p-8 border-none shadow-[0_20px_50px_rgba(0,0,0,0.05)] rounded-2xl border-t-4 border-t-amber-500 bg-white">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6 sm:mb-8 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center font-bold shadow-sm shrink-0">
            <KeyRound size={20} />
          </div>
          <div>
            <h3 className="text-xl font-bold text-slate-900">Password</h3>
            <p className="text-xs text-slate-500 font-medium">Change the password you use to log in</p>
          </div>
        </div>
        {!open && (
          <Button
            type="button"
            onClick={() => setOpen(true)}
            className="bg-slate-900 text-white hover:bg-black rounded-lg px-5 py-2 text-[10px] font-black tracking-[2px] shrink-0">
            CHANGE PASSWORD
          </Button>
        )}
      </div>

      {!open ? (
        <p className="text-xs text-slate-500 font-medium leading-relaxed">
          Your password is hidden for safety. Tap &quot;Change password&quot; to set a new one. You will need your current password.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 md:gap-6">
            <div className="sm:col-span-2">
              <PasswordInput
                label="Current Password"
                name="currentPassword"
                value={form.currentPassword}
                onChange={handleChange}
                show={show}
                onToggle={() => setShow((s) => !s)}
                autoComplete="current-password"
                placeholder="Your current password"
              />
            </div>
            <PasswordInput
              label="New Password"
              name="newPassword"
              value={form.newPassword}
              onChange={handleChange}
              show={show}
              onToggle={() => setShow((s) => !s)}
              autoComplete="new-password"
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
            />
            <PasswordInput
              label="Confirm New Password"
              name="confirmPassword"
              value={form.confirmPassword}
              onChange={handleChange}
              show={show}
              onToggle={() => setShow((s) => !s)}
              autoComplete="new-password"
              placeholder="Type it again"
            />
          </div>

          {error && (
            <p role="alert" data-testid="change-password-error" className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-xl px-4 py-3">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={saving}
              className="rounded-xl px-6 py-3 text-xs font-black tracking-[2px]">
              CANCEL
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="bg-gradient-to-r from-[#7777FF] to-[#6666FF] text-white rounded-xl px-8 py-3 text-xs font-black tracking-[2px]">
              {saving ? "SAVING..." : "SAVE NEW PASSWORD"}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
};

export default ChangePasswordCard;

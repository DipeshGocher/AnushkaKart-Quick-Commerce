import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ForgotPasswordFlow, {
  isValidMobile,
  maskMobile,
  newPasswordProblem,
  MIN_PASSWORD_LENGTH,
  RESEND_SECONDS,
} from "../../modules/seller/components/ForgotPasswordFlow";

describe("seller forgot password (mobile number + OTP)", () => {
  it("only a 10-digit number is accepted", () => {
    expect(isValidMobile("9876543210")).toBe(true);
    expect(isValidMobile("987654321")).toBe(false);
    expect(isValidMobile("98765432100")).toBe(false);
    expect(isValidMobile("98765 43210")).toBe(false);
    expect(isValidMobile("seller@test.com")).toBe(false);
    expect(isValidMobile("")).toBe(false);
  });

  it("the number is hidden in the middle when shown back to the seller", () => {
    expect(maskMobile("9876543210")).toBe("98******10");
    expect(maskMobile("123")).toBe("123");
  });

  it("the new password boxes explain the first problem in plain words", () => {
    expect(newPasswordProblem("", "")).toMatch(/enter a new password/i);
    expect(newPasswordProblem("short12", "short12")).toMatch(/at least 8/i);
    expect(newPasswordProblem("a".repeat(129), "a".repeat(129))).toMatch(/too long/i);
    expect(newPasswordProblem("brandNew456", "brandNew457")).toMatch(/do not match/i);
    expect(newPasswordProblem("brandNew456", "brandNew456")).toBe("");
  });

  it("the rules are the same as the backend: 8 characters, resend after 60 seconds", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(RESEND_SECONDS).toBe(60);
    expect(newPasswordProblem("1234567", "1234567")).not.toBe("");
    expect(newPasswordProblem("12345678", "12345678")).toBe("");
  });

  it("it starts by asking for the registered mobile number only (no email box, no OTP box yet)", () => {
    const html = renderToStaticMarkup(<ForgotPasswordFlow onBack={() => {}} onDone={() => {}} />);
    expect(html).toContain("Registered mobile number");
    expect(html).toContain("Send OTP");
    expect(html).toContain("Back to Login");
    expect(html).not.toMatch(/email/i);
    expect(html).not.toContain("Enter 4-digit OTP");
    expect(html).not.toContain("New Password");
    // the Send OTP button is off until 10 digits are typed
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*Send OTP|<button type="submit" disabled=""/);
  });
});

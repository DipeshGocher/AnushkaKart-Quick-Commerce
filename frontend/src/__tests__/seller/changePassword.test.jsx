import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ChangePasswordCard, { passwordFormProblem, MIN_PASSWORD_LENGTH } from "../../modules/seller/components/ChangePasswordCard";

const ok = { currentPassword: "oldpass123", newPassword: "brandNew456", confirmPassword: "brandNew456" };

describe("seller profile: change password", () => {
  it("a correct form has no problem", () => {
    expect(passwordFormProblem(ok)).toBe("");
  });

  it("tells the seller what is wrong, one thing at a time, in plain words", () => {
    expect(passwordFormProblem({ ...ok, currentPassword: "" })).toMatch(/current password/i);
    expect(passwordFormProblem({ ...ok, newPassword: "", confirmPassword: "" })).toMatch(/enter a new password/i);
    expect(passwordFormProblem({ ...ok, newPassword: "short12", confirmPassword: "short12" })).toMatch(/at least 8/i);
    expect(passwordFormProblem({ ...ok, newPassword: "a".repeat(129), confirmPassword: "a".repeat(129) })).toMatch(/too long/i);
    expect(passwordFormProblem({ ...ok, newPassword: "oldpass123", confirmPassword: "oldpass123" })).toMatch(/different/i);
    expect(passwordFormProblem({ ...ok, confirmPassword: "brandNew457" })).toMatch(/do not match/i);
  });

  it("the minimum length is 8, the same as the backend", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(passwordFormProblem({ ...ok, newPassword: "1234567", confirmPassword: "1234567" })).not.toBe("");
    expect(passwordFormProblem({ ...ok, newPassword: "12345678", confirmPassword: "12345678" })).toBe("");
  });

  it("spaces are not trimmed away: a password of 8 spaces counts as typed", () => {
    expect(passwordFormProblem({ ...ok, newPassword: "        ", confirmPassword: "        " })).toBe("");
  });

  it("the card first shows only a heading and the button (no password boxes yet)", () => {
    const html = renderToStaticMarkup(<ChangePasswordCard />);
    expect(html).toContain("Password");
    expect(html).toContain("CHANGE PASSWORD");
    expect(html).not.toContain('type="password"');
    expect(html).not.toContain("SAVE NEW PASSWORD");
  });
});

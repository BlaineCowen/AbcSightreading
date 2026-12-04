import { describe, expect, test } from "bun:test";
import { authProblem, emailSuggestion } from "../../src/lib/auth-messages";

describe("authProblem", () => {
  test("an email that already has an account offers sign in", () => {
    const p = authProblem({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", status: 422, message: "User already exists. Use another email." }, "signup");
    expect(p.text).toBe("That email already has an account.");
    expect(p.action?.mode).toBe("signin");
  });
  test("a wrong password offers the reset", () => {
    const p = authProblem({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }, "signin");
    expect(p.action?.mode).toBe("forgot");
  });
  test("rate limits say to wait", () => {
    expect(authProblem({ status: 429 }, "signin").text).toMatch(/Wait a minute/);
  });
  test("an unknown error keeps its own message, or a plain fallback", () => {
    expect(authProblem({ code: "SOMETHING_NEW", message: "Odd thing" }, "signin").text).toBe("Odd thing");
    expect(authProblem({}, "signup").text).toBe("Could not create the account. Try again.");
    expect(authProblem(null, "forgot").text).toBe("Could not send the email. Try again.");
  });
});

describe("emailSuggestion", () => {
  test("near misses of common domains", () => {
    expect(emailSuggestion("ann@gmial.com")).toBe("ann@gmail.com");
    expect(emailSuggestion("ann@gmail.con")).toBe("ann@gmail.com");
    expect(emailSuggestion("ann@hotmial.com")).toBe("ann@hotmail.com");
    expect(emailSuggestion("Ann.Lee@yaho.com")).toBe("Ann.Lee@yahoo.com");
  });
  test("leaves right and unrelated addresses alone", () => {
    expect(emailSuggestion("ann@gmail.com")).toBeNull();
    expect(emailSuggestion("ann@sscisd.net")).toBeNull();
    expect(emailSuggestion("ann@houstonisd.org")).toBeNull();
    expect(emailSuggestion("ann@")).toBeNull();
    expect(emailSuggestion("ann")).toBeNull();
    expect(emailSuggestion("ann@me.com")).toBeNull();
  });
});

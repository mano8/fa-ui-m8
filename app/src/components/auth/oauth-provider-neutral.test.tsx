import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const plugin = vi.hoisted(() => ({
  getServiceMeta: vi.fn(),
  getGoogleLoginUrl: vi.fn(),
  exchangeGoogleCode: vi.fn(),
  request: vi.fn(),
  setToken: vi.fn(),
  refresh: vi.fn(),
  takePkceVerifier: vi.fn(),
}));

vi.mock("@mano8/astro-auth-m8/api", () => ({
  createPkcePair: async () => ({ verifier: "v", challenge: "c" }),
  savePkceVerifier: vi.fn(),
  takePkceVerifier: plugin.takePkceVerifier,
  getServiceMeta: plugin.getServiceMeta,
  getGoogleLoginUrl: plugin.getGoogleLoginUrl,
  exchangeGoogleCode: plugin.exchangeGoogleCode,
}));

vi.mock("@mano8/astro-auth-m8/client", () => ({
  request: plugin.request,
  setToken: plugin.setToken,
}));

vi.mock("@mano8/astro-auth-m8/default-ui", () => ({
  LoginForm(props: {
    googleEnabled?: boolean;
    signinWithGoogleButtonText?: string;
    onGoogleLogin?: () => void;
    after?: ReactNode;
  }) {
    return (
      <section>
        {props.googleEnabled ? (
          <button type="button" onClick={props.onGoogleLogin}>
            {props.signinWithGoogleButtonText ?? "Continue with Google"}
          </button>
        ) : null}
        {props.after}
      </section>
    );
  },
}));

vi.mock("../../hooks/auth/useAuth", () => ({
  useAuth: () => ({ refresh: plugin.refresh }),
}));

vi.mock("./AuthProvider", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import { LoginForm } from "./LoginForm";
import { OAuthCallback } from "./OAuthCallback";

const assign = vi.fn();
const replace = vi.fn();

function setLocation(path: string, hash = "") {
  window.history.replaceState(null, "", path + hash);
}

beforeEach(() => {
  vi.clearAllMocks();
  setLocation("/en/auth/login");
  vi.spyOn(window.location, "assign").mockImplementation(assign);
  vi.spyOn(window.location, "replace").mockImplementation(replace);
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sign-in page: one button per provider from /meta", () => {
  it("renders Google and a test provider the issuer publishes", async () => {
    plugin.getServiceMeta.mockResolvedValue({ oauth_providers: ["google", "testprov"] });
    render(<LoginForm />);
    expect(await screen.findByText("Continue with Testprov")).toBeTruthy();
    expect(screen.getByText("Continue with Google")).toBeTruthy();
  });

  it("starts the test provider on its generic login-url route", async () => {
    plugin.getServiceMeta.mockResolvedValue({ oauth_providers: ["testprov"] });
    plugin.request.mockResolvedValue({ url: "https://idp.example/authorize?x=1" });
    render(<LoginForm />);
    fireEvent.click(await screen.findByText("Continue with Testprov"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://idp.example/authorize?x=1"));
    expect(plugin.request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "GET",
        path: "/oauth/testprov/login-url/",
        query: {
          redirect_target: "http://localhost:3000/en/auth/callback",
          code_challenge: "c",
        },
      }),
    );
    expect(plugin.getGoogleLoginUrl).not.toHaveBeenCalled();
    // Google is not published, so the form draws its own divider.
    expect(screen.queryByText("Continue with Google")).toBeNull();
    expect(screen.getByText("or")).toBeTruthy();
  });

  it("starts Google on the path every issuer serves", async () => {
    plugin.getServiceMeta.mockResolvedValue({ oauth_providers: ["google"] });
    plugin.getGoogleLoginUrl.mockResolvedValue({ url: "https://accounts.google.com/o" });
    render(<LoginForm />);
    fireEvent.click(await screen.findByText("Continue with Google"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://accounts.google.com/o"));
    expect(plugin.request).not.toHaveBeenCalled();
  });

  it("PUBLIC_AUTH_GOOGLE_ENABLED=false still hides Google", async () => {
    vi.stubEnv("PUBLIC_AUTH_GOOGLE_ENABLED", "false");
    plugin.getServiceMeta.mockResolvedValue({ oauth_providers: ["google", "testprov"] });
    render(<LoginForm />);
    expect(await screen.findByText("Continue with Testprov")).toBeTruthy();
    expect(screen.queryByText("Continue with Google")).toBeNull();
  });

  it("falls back to Google when /meta lists no providers or fails", async () => {
    plugin.getServiceMeta.mockRejectedValue(new Error("offline"));
    render(<LoginForm />);
    expect(await screen.findByText("Continue with Google")).toBeTruthy();
  });

  it("an issuer that enables no provider shows no OAuth button", async () => {
    plugin.getServiceMeta.mockResolvedValue({ oauth_providers: [] });
    render(<LoginForm />);
    await waitFor(() => expect(plugin.getServiceMeta).toHaveBeenCalled());
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says so when a provider's sign-in cannot start", async () => {
    plugin.getServiceMeta.mockResolvedValue({ oauth_providers: ["github"] });
    plugin.request.mockRejectedValue(new Error("404"));
    render(<LoginForm />);
    fireEvent.click(await screen.findByText("Continue with GitHub"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Sign-in with GitHub is not available.",
    );
  });
});

describe("callback page is provider-neutral", () => {
  it("redeems the auth code whatever the provider", async () => {
    setLocation("/en/auth/callback", "#auth_code=abc");
    plugin.takePkceVerifier.mockReturnValue("v");
    plugin.exchangeGoogleCode.mockResolvedValue({ access_token: "tok", auth_provider: "testprov" });
    render(<OAuthCallback locale="en" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/en/user/account"));
    expect(plugin.exchangeGoogleCode).toHaveBeenCalledWith({ code: "abc", code_verifier: "v" });
    expect(plugin.setToken).toHaveBeenCalledWith("tok");
    expect(plugin.refresh).toHaveBeenCalled();
  });

  it.each(["google_signin_failed", "oauth_signin_failed"])(
    "shows one neutral message for %s",
    async (code) => {
      // The fragment fa-auth-m8 sends (`routes/oauth.py`): `#auth_error=<code>`.
      setLocation("/en/auth/callback", `#auth_error=${code}`);
      render(<OAuthCallback locale="en" />);
      expect(
        await screen.findByText("Sign-in with this provider failed. Please try again."),
      ).toBeTruthy();
      expect(screen.queryByText(/execution code is missing/)).toBeNull();
      expect(plugin.exchangeGoogleCode).not.toHaveBeenCalled();
    },
  );

  it("still shows a provider's own error parameter", async () => {
    setLocation("/en/auth/callback", "#error=access_denied");
    render(<OAuthCallback locale="en" />);
    expect(await screen.findByText("access_denied")).toBeTruthy();
    expect(plugin.exchangeGoogleCode).not.toHaveBeenCalled();
  });
});

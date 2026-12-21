/** Lazy Clerk loader (@clerk/clerk-js core, custom flows only) [S6]. The publishable key comes from /api/v1/auth-config. */
import type { Clerk as ClerkType } from "@clerk/clerk-js";
import { api, setTokenGetter } from "./client";

let clerkPromise: Promise<ClerkType> | null = null;

/**
 * clerk-js keeps a `__client_uat` cookie (optionally suffixed) on the site's domain: 0/absent when signed out, a timestamp
 * when signed in. Pages that only *might* need Clerk check it first so signed-out visitors don't download the bundle.
 */
export const mayBeSignedIn = () => /(?:^|;\s*)__client_uat(?:_[^=]+)?=[1-9]\d*/.test(document.cookie);

/** Whether sign-in is configured at all (tiny request; no Clerk bundle). */
export async function authAvailable(): Promise<boolean> {
  const cfg = await api<{ clerkPublishableKey: string | null }>("auth-config");
  return cfg.ok && !!cfg.data.clerkPublishableKey;
}

export class AuthUnavailable extends Error {}

export function getClerk(): Promise<ClerkType> {
  clerkPromise ??= (async () => {
    const cfg = await api<{ clerkPublishableKey: string | null }>("auth-config");
    if (!cfg.ok || !cfg.data.clerkPublishableKey) throw new AuthUnavailable("Sign-in isn't available right now.");
    const { Clerk } = await import("@clerk/clerk-js");
    const clerk = new Clerk(cfg.data.clerkPublishableKey);
    await clerk.load();
    setTokenGetter(async () => (clerk.session ? await clerk.session.getToken() : null));
    return clerk;
  })();
  clerkPromise.catch(() => (clerkPromise = null));
  return clerkPromise;
}

type ClerkErr = { errors?: Array<{ code?: string; message?: string; longMessage?: string }> };

export function clerkMessage(e: unknown): { code: string; text: string } {
  const first = (e as ClerkErr)?.errors?.[0];
  const code = first?.code ?? "";
  if (/incorrect|invalid/.test(code)) return { code, text: "That code doesn't match. Try again." };
  if (/expired/.test(code)) return { code, text: "That code expired. Send a new one." };
  if (code === "form_identifier_not_found") return { code, text: "We don't have an account for that email." };
  if (e instanceof AuthUnavailable) return { code: "unavailable", text: e.message };
  return { code, text: first?.longMessage ?? first?.message ?? "Couldn't reach the club. Check your connection and try again." };
}

/** Email-code sign-in; falls back to sign-up when `allowSignUp` and the email is new (S7 step 1). */
export async function startEmailCode(email: string, allowSignUp: boolean): Promise<"sign_in" | "sign_up"> {
  const clerk = await getClerk();
  try {
    const si = await clerk.client!.signIn.create({ identifier: email });
    const factor = si.supportedFirstFactors?.find((f) => f.strategy === "email_code") as { emailAddressId: string } | undefined;
    if (!factor) throw { errors: [{ code: "no_email_code", message: "Email codes aren't enabled for this account." }] };
    await si.prepareFirstFactor({ strategy: "email_code", emailAddressId: factor.emailAddressId });
    return "sign_in";
  } catch (e) {
    if (!allowSignUp || clerkMessage(e).code !== "form_identifier_not_found") throw e;
    const su = await clerk.client!.signUp.create({ emailAddress: email });
    await su.prepareEmailAddressVerification({ strategy: "email_code" });
    return "sign_up";
  }
}

export async function finishEmailCode(mode: "sign_in" | "sign_up", code: string) {
  const clerk = await getClerk();
  if (mode === "sign_in") {
    const si = await clerk.client!.signIn.attemptFirstFactor({ strategy: "email_code", code });
    if (si.status !== "complete") throw { errors: [{ code: "incomplete", message: "Sign-in needs another step." }] };
    await clerk.setActive({ session: si.createdSessionId });
  } else {
    const su = await clerk.client!.signUp.attemptEmailAddressVerification({ code });
    if (su.status !== "complete") throw { errors: [{ code: "incomplete", message: "Sign-up needs another step." }] };
    await clerk.setActive({ session: su.createdSessionId });
  }
}

export async function passkeySignIn() {
  const clerk = await getClerk();
  const si = await clerk.client!.signIn.authenticateWithPasskey();
  if (si.status !== "complete") throw { errors: [{ code: "incomplete", message: "Passkey sign-in didn't finish." }] };
  await clerk.setActive({ session: si.createdSessionId });
}

export const passkeysSupported = () => typeof window !== "undefined" && "PublicKeyCredential" in window;

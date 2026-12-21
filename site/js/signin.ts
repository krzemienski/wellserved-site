import { $, emailOk, initNav } from "./common";
import { api } from "../../shared/client";
import { authAvailable, clerkMessage, finishEmailCode, getClerk, mayBeSignedIn, passkeySignIn, passkeysSupported, startEmailCode } from "../../shared/clerk";

initNav();
const emailForm = $<HTMLFormElement>("#email-step")!;
const codeForm = $<HTMLFormElement>("#code-step")!;
const emailErr = $(".form-error", emailForm)!;
const codeErr = $(".form-error", codeForm)!;
let email = "";

function busy(btn: HTMLButtonElement, on: boolean, label: string) {
  btn.disabled = on;
  btn.textContent = on ? "Sending…" : label;
}

async function routeByRole() {
  const s = await api<{ signedIn: boolean; home?: string }>("session");
  const next = new URLSearchParams(location.search).get("next");
  const safeNext = next && /^\/(app|admin|status|apply)(\/|$|\?)/.test(next) && !next.startsWith("//") ? next : null;
  if (s.ok && s.data.signedIn) location.assign(safeNext ?? s.data.home ?? "/");
  else codeErr.textContent = "Signed in, but we couldn't load your account. Refresh to try again.";
}

async function send() {
  const btn = $<HTMLButtonElement>("button[type=submit]", emailForm)!;
  emailErr.textContent = "";
  email = ($<HTMLInputElement>("#email")!).value.trim();
  if (!emailOk(email)) {
    emailErr.textContent = "Enter the email you applied with.";
    return;
  }
  busy(btn, true, "Send code");
  try {
    await startEmailCode(email, false);
    emailForm.hidden = true;
    codeForm.hidden = false;
    $("#code-sent")!.textContent = `We sent a 6-digit code to ${email}`;
    $<HTMLInputElement>("#code")!.focus();
  } catch (e) {
    const m = clerkMessage(e);
    emailErr.replaceChildren();
    emailErr.append(m.text);
    if (m.code === "form_identifier_not_found") {
      const a = document.createElement("a");
      a.href = "/apply/";
      a.textContent = " New here? Apply";
      emailErr.append(a);
    }
  } finally {
    busy(btn, false, "Send code");
  }
}

emailForm.addEventListener("submit", (e) => {
  e.preventDefault();
  void send();
});
codeForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $<HTMLButtonElement>("button[type=submit]", codeForm)!;
  const code = ($<HTMLInputElement>("#code")!).value.trim();
  codeErr.textContent = "";
  if (!/^\d{6}$/.test(code)) {
    codeErr.textContent = "Enter the 6-digit code.";
    return;
  }
  busy(btn, true, "Sign in");
  try {
    await finishEmailCode("sign_in", code);
    await routeByRole();
  } catch (err) {
    codeErr.textContent = clerkMessage(err).text;
  } finally {
    busy(btn, false, "Sign in");
  }
});
$("#resend")!.addEventListener("click", () => {
  codeForm.hidden = true;
  emailForm.hidden = false;
  void send();
});
$("#change-email")!.addEventListener("click", () => {
  codeForm.hidden = true;
  emailForm.hidden = false;
  $<HTMLInputElement>("#email")!.focus();
});

const pk = $<HTMLButtonElement>("#passkey")!;
if (passkeysSupported()) {
  pk.hidden = false;
  pk.addEventListener("click", async () => {
    emailErr.textContent = "";
    try {
      await passkeySignIn();
      await routeByRole();
    } catch (e) {
      emailErr.textContent = clerkMessage(e).text;
    }
  });
}

// Already signed in → go home. Signed-out visitors don't download Clerk until they ask for a code.
if (mayBeSignedIn())
  void getClerk()
    .then((c) => (c.isSignedIn ? routeByRole() : undefined))
    .catch((e) => {
      emailErr.textContent = clerkMessage(e).text;
    });
else void authAvailable().then((ok) => (ok ? undefined : (emailErr.textContent = "Sign-in isn't available right now.")));

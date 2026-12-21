import { $, emailOk, initNav, mountTurnstile, validateOnBlur, wireForm } from "./common";
import { api } from "../../shared/client";
import { html, render } from "../../shared/html";

initNav();
const form = $<HTMLFormElement>("#contact-form")!;
validateOnBlur(form, {
  name: (v) => (v.trim() ? null : "Tell us your name."),
  email: (v) => (emailOk(v) ? null : "Enter an email address we can reply to."),
  message: (v) => (v.trim() ? null : "Write a message."),
});
void mountTurnstile($("#ts")!).then((turnstile) =>
  wireForm<{ replyBusinessDays: number }>({
    form,
    turnstile,
    validate: (v) => {
      const f: Record<string, string> = {};
      if (!v.name?.trim()) f.name = "Tell us your name.";
      if (!emailOk(v.email ?? "")) f.email = "Enter an email address we can reply to.";
      if (!v.message?.trim()) f.message = "Write a message.";
      else if (v.message.length > 2000) f.message = "Keep this under 2000 characters.";
      return f;
    },
    submit: (v, token) => api("contact", { body: { ...v, turnstileToken: token } }),
    onSuccess: (d) => {
      render($("#contact-box")!, html`<p class="form-success" role="status" tabindex="-1">Thanks. We reply within ${d.replyBusinessDays ?? 3} business days.</p>`);
      $<HTMLElement>("#contact-box .form-success")!.focus();
    },
  }),
);

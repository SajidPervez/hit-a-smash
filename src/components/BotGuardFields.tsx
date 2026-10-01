import { FORM_ISSUED_AT_FIELD, HONEYPOT_FIELD } from "@/lib/botGuardFields";

/**
 * The visible-to-bots-only half of the hidden captcha. Render inside the
 * <form> it protects; the submit handler reads the values out of FormData and
 * posts them so the server can run checkBotGuard.
 *
 * The honeypot is a real text input hidden with CSS (not type="hidden" — spam
 * scripts skip type="hidden" fields but fill every visible-looking input), out
 * of the tab order and aria-hidden so keyboards and screen readers never meet
 * it. The issued-at field is a server-minted timestamp the timing check uses.
 */
export default function BotGuardFields({ issuedAt }: { issuedAt: number }) {
  return (
    <div aria-hidden="true" className="hidden">
      <label>
        Leave this field empty
        <input
          type="text"
          name={HONEYPOT_FIELD}
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </label>
      <input type="hidden" name={FORM_ISSUED_AT_FIELD} value={issuedAt} />
    </div>
  );
}

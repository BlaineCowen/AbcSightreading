<!--
  Sign in, create an account, sign in as a student, or ask for a reset link.
  Creating an account sits beside what it gives: a code carried in from a link
  (/account?code=X, named with its plan and days by login.astro), else the free
  month of Pro while it is on, else the free plan. On a phone the form comes
  first and the pitch follows, so the keyboard never hides the button.

  Forms follow the web.dev sign-up and sign-in patterns (modern-web-guidance:
  autofill-sign-up-form, validate-input-after-interaction): stable id and
  name on every field, autocomplete="username" on the email, one password
  input whose type the eye toggles, errors only after a field is left
  (:user-invalid, mirrored into aria-invalid by `validity`), and Better Auth's
  refusals in plain words with the button that fixes them
  (src/lib/auth-messages.ts).
-->
<script lang="ts">
  import { tick } from "svelte";
  import Eye from "lucide-svelte/icons/eye";
  import EyeOff from "lucide-svelte/icons/eye-off";
  import InfinityIcon from "lucide-svelte/icons/infinity";
  import Mic from "lucide-svelte/icons/mic";
  import Gauge from "lucide-svelte/icons/gauge";
  import Cloud from "lucide-svelte/icons/cloud";
  import Ticket from "lucide-svelte/icons/ticket";
  import Sparkles from "lucide-svelte/icons/sparkles";
  import Users from "lucide-svelte/icons/users";
  import ClipboardCheck from "lucide-svelte/icons/clipboard-check";
  import CircleAlert from "lucide-svelte/icons/circle-alert";
  import Check from "lucide-svelte/icons/check";
  import ArrowUp from "lucide-svelte/icons/arrow-big-up";
  import { authClient } from "../lib/auth-client";
  import { safeNext } from "../lib/safe-next";
  import { normalizeJoinCode, isJoinCode } from "../lib/join-code";
  import { studentLoginName } from "../lib/roster";
  import { GENERATION_LIMITS } from "../lib/plan";
  import { authProblem, emailSuggestion, type AuthMode, type AuthProblem } from "../lib/auth-messages";

  export let googleEnabled = false;
  export let classlinkEnabled = false;
  export let mode: AuthMode = "signin";
  /** The free month of Pro is on offer (src/lib/free-month.ts), and until when, if it has an end. */
  export let freeMonth = false;
  export let freeMonthUntil: number | null = null;
  /** An access code waiting in the `next` link (/account?code=X), used once the account is here. */
  export let code: string | null = null;
  /** What that code gives, when it can still be used (codeOffer in server/codes.ts). */
  export let codePlan: "pro" | "educator" | null = null;
  export let codeDays: number | null = null;

  const params = new URLSearchParams(window.location.search);
  // Home is where a signed-in visit starts (the dashboard); a link that sent
  // someone here takes them back to it.
  const next = safeNext(params.get("next"), "/");

  let name = "";
  let email = "";
  let password = "";
  let showPassword = false;
  let capsLock = false;
  let busy = false;
  // Students: the class code and username from their login card.
  let classCode = "";
  let username = "";
  let problem: AuthProblem | null = oauthProblem();
  let notice = "";
  let suggestion: string | null = null;
  let form: HTMLFormElement;
  let problemBox: HTMLElement;

  /** Back from Google or ClassLink with an error (Better Auth adds ?error=). */
  function oauthProblem(): AuthProblem | null {
    const err = params.get("error");
    if (!err) return null;
    if (mode === "student" && /signup/i.test(err)) {
      return { text: "Your teacher has not brought your Google account into a class yet. Use the login card from your teacher, or ask them to import your class from Google Classroom." };
    }
    if (/signup/i.test(err)) return { text: "There is no account for that Google account yet.", action: { label: "Create an account", mode: "signup" } };
    // Better Auth will not join Google to an account made with a password whose
    // email was never confirmed (someone else could have made it): a teacher tried
    // three times on 17 November 2026 with only "did not work" to go on.
    if (/account_not_linked/i.test(err)) return { text: "This email already has an account with a password. Sign in with your email and password below." };
    return { text: "That sign-in did not work. Try again, or use your email and password." };
  }

  async function setMode(m: AuthMode, focusField = false) {
    mode = m;
    problem = null;
    notice = "";
    suggestion = null;
    const url = new URL(location.href);
    if (m === "signin") url.searchParams.delete("mode");
    else url.searchParams.set("mode", m);
    url.searchParams.delete("error");
    history.replaceState(null, "", url);
    if (focusField) {
      await tick();
      // The email stays typed in: land on the first field still empty, else on
      // the password (selected, to check or retype it).
      const empty = [...form.querySelectorAll<HTMLInputElement>("input")].find((i) => !i.value);
      const pw = form.querySelector<HTMLInputElement>("#password");
      if (empty) empty.focus();
      else if (pw) { pw.focus(); pw.select(); }
      else form.querySelector("input")?.focus();
    }
  }

  /** `path` with ?welcome=1 added: the page it lands on says hello once (WelcomeNote). */
  function withWelcome(path: string) {
    const url = new URL(path, location.origin);
    url.searchParams.set("welcome", "1");
    return url.pathname + url.search + url.hash;
  }

  async function fail(p: AuthProblem) {
    problem = p;
    await tick();
    problemBox?.focus();
  }

  async function submit() {
    // The browser has already checked the fields (required, type, minlength) and
    // focused the first one wrong; this runs only once they pass.
    busy = true;
    problem = null;
    notice = "";
    try {
      if (mode === "student") {
        const joinCode = normalizeJoinCode(classCode);
        if (!isJoinCode(joinCode)) return await fail({ text: "Check your class code. It looks like KTZ-482." });
        const { error } = await authClient.signIn.username({
          username: studentLoginName(joinCode, username.trim().toLowerCase()),
          password,
        });
        if (error) await fail({ text: "That class code, username and password do not match. Check your login card." });
        // A student starts from their assignments, unless they were sent somewhere.
        else window.location.href = safeNext(params.get("next"), "/account");
      } else if (mode === "signin") {
        const { error } = await authClient.signIn.email({ email: email.trim(), password, callbackURL: next });
        if (error) await fail(authProblem(error, mode));
        else window.location.href = next;
      } else if (mode === "signup") {
        const { error } = await authClient.signUp.email({
          name: name.trim() || email.trim().split("@")[0],
          email: email.trim(),
          password,
          // Where the confirmation link lands: the plan, where the free month starts.
          callbackURL: "/account?confirmed=1#plan",
        });
        if (error) await fail(authProblem(error, mode));
        else {
          // A welcome on the page it lands on (WelcomeNote), with the address the link went to.
          try { sessionStorage.setItem("sr-welcome", email.trim()); } catch {}
          window.location.href = next;
        }
      } else {
        const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: "/reset-password" });
        // Same answer whether or not the address has an account, so the form
        // cannot be used to find out who does.
        if (error) await fail(authProblem(error, mode));
        else notice = "If that address has an account, a reset link is on its way. It works for an hour.";
      }
    } catch (e) {
      await fail({ text: e instanceof Error ? e.message : "Something went wrong. Try again." });
    } finally {
      busy = false;
    }
  }

  /**
   * Google or ClassLink. On the student tab a Google sign-in never makes an
   * account: it finds the one a teacher's Google Classroom import made.
   */
  async function social(provider: "google" | "classlink") {
    busy = true;
    problem = null;
    const student = mode === "student";
    const to = student ? safeNext(params.get("next"), "/account") : next;
    const { error } = await authClient.signIn.social({
      provider: provider as "google",
      callbackURL: to,
      // A new account says hello on arrival, as an email sign-up does.
      newUserCallbackURL: student ? to : withWelcome(to),
      errorCallbackURL: `/login?mode=${mode}`,
      requestSignUp: provider === "classlink" || !student,
    });
    // On success the browser is already on its way.
    if (error) {
      await fail({ text: error.message ?? "Could not reach the sign-in page." });
      busy = false;
    }
  }

  /**
   * aria-invalid and the error message's place in aria-describedby follow
   * :user-invalid, which CSS can see and screen readers cannot: after the
   * field is left, on every change after that, and after a submit attempt.
   */
  function validity(input: HTMLInputElement, errorId: string) {
    const sync = () => {
      const bad = input.matches(":user-invalid");
      input.setAttribute("aria-invalid", bad ? "true" : "false");
      // Read each time: a tab switch changes the hint the field points at.
      const ids = (input.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id && id !== errorId);
      if (bad) ids.push(errorId);
      if (ids.length) input.setAttribute("aria-describedby", ids.join(" "));
      else input.removeAttribute("aria-describedby");
    };
    // :user-invalid updates after the event, so read it a frame later.
    const later = () => requestAnimationFrame(sync);
    const events = ["blur", "input", "invalid"];
    events.forEach((e) => input.addEventListener(e, later));
    sync();
    return { destroy: () => events.forEach((e) => input.removeEventListener(e, later)) };
  }

  /**
   * A submit with a field wrong: the field's own message (shown by
   * :user-invalid) says what to fix, so the browser's bubble, which would sit
   * on top of it, is turned off, and focus goes to the first wrong field.
   */
  let focusQueued = false;
  function onInvalid(e: Event) {
    e.preventDefault();
    if (focusQueued) return;
    focusQueued = true;
    // Two frames: the fields' own aria sync (one frame) runs first, so the
    // error is read out with the field that takes focus.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        focusQueued = false;
        form.querySelector<HTMLInputElement>("input:invalid")?.focus();
      })
    );
  }

  function caps(e: KeyboardEvent) {
    capsLock = e.getModifierState?.("CapsLock") ?? false;
  }

  function useSuggestion() {
    if (suggestion) email = suggestion;
    suggestion = null;
  }

  $: until = freeMonthUntil
    ? new Date(freeMonthUntil).toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: "UTC" })
    : null;
  $: codeGift = code && codePlan && codeDays ? `${codeDays} days of ${codePlan === "educator" ? "Educator" : "Pro"}, free` : null;
  $: longEnough = password.length >= 8;

  const heading = {
    signin: ["Welcome back", "Sign in to pick up where you left off."],
    signup: ["Create your free account", "Takes a minute. No card needed."],
    student: ["Student sign in", "Use the login card from your teacher."],
    forgot: ["Reset your password", "We will email you a link to choose a new one."],
  } as const;

  const tabs = [
    { id: "signin", label: "Sign in" },
    { id: "signup", label: "Create account" },
    { id: "student", label: "Student" },
  ] as const;

  /** Tabs pattern (docs/claude/components.md): one Tab stop, arrows move and select, Home and End. */
  function onTabKey(e: KeyboardEvent, i: number) {
    const moves: Record<string, number> = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const j = (moves[e.key] + tabs.length) % tabs.length;
    setMode(tabs[j].id);
    tick().then(() => (e.currentTarget as HTMLElement)?.parentElement?.querySelectorAll<HTMLElement>("[role=tab]")[j]?.focus());
  }

  $: submitLabel = busy
    ? mode === "signup" ? "Creating your account…" : mode === "forgot" ? "Sending…" : "Signing in…"
    : mode === "signin" || mode === "student" ? "Sign in" : mode === "signup" ? "Create my free account" : "Send reset link";
</script>

<div class="wrap" class:split={mode === "signup"}>
  <div class="card">
    <header class="flex flex-col gap-1">
      <h1 class="font-display text-[26px] leading-tight font-bold text-sr-ink">{heading[mode][0]}</h1>
      <p class="text-sm text-sr-muted">{heading[mode][1]}</p>
    </header>

    {#if code && mode !== "student"}
      <p class="codebox">
        <Ticket size={18} aria-hidden="true" class="shrink-0 mt-0.5" />
        <span>
          Code <strong class="tracking-wide">{code}</strong>{codeGift ? `: ${codeGift}.` : "."}
          {mode === "signin" ? "Sign in" : "Create your account"} and it is applied straight away.
        </span>
      </p>
    {/if}

    {#if mode !== "forgot"}
      <div class="tabs" role="tablist" aria-label="How to sign in">
        {#each tabs as t, i}
          <button
            type="button"
            role="tab"
            id="tab-{t.id}"
            aria-selected={mode === t.id}
            aria-controls="auth-panel"
            tabindex={mode === t.id ? 0 : -1}
            data-state={mode === t.id ? "active" : "inactive"}
            on:click={() => setMode(t.id)}
            on:keydown={(e) => onTabKey(e, i)}>{t.label}</button
          >
        {/each}
      </div>
    {/if}

    <div id="auth-panel" class="flex flex-col gap-4" role={mode === "forgot" ? undefined : "tabpanel"} aria-labelledby={mode === "forgot" ? undefined : `tab-${mode}`}>
      {#if (googleEnabled || classlinkEnabled) && mode !== "forgot"}
        <div class="flex flex-col gap-2">
          {#if googleEnabled}
            <button type="button" class="social" on:click={() => social("google")} disabled={busy}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
              {mode === "student" ? "Sign in with Google" : mode === "signup" ? "Sign up with Google" : "Continue with Google"}
            </button>
          {/if}
          {#if classlinkEnabled}
            <button type="button" class="social" on:click={() => social("classlink")} disabled={busy}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#2c8bd1" /><path d="M8.5 12a3.5 3.5 0 0 1 6-2.45M15.5 12a3.5 3.5 0 0 1-6 2.45" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" /></svg>
              Sign in with ClassLink
            </button>
          {/if}
        </div>
        <div class="or" aria-hidden="true">{mode === "student" ? "or use your login card" : "or with email"}</div>
      {/if}

      <form bind:this={form} class="flex flex-col gap-4" on:submit|preventDefault={submit} on:invalid|capture={onInvalid} aria-busy={busy}>
        {#if mode === "student"}
          <div class="field">
            <label for="class-code">Class code</label>
            <input id="class-code" name="class-code" class="input uppercase tracking-widest" type="text" bind:value={classCode} placeholder="KTZ-482" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="9" required enterkeyhint="next" use:validity={"class-code-error"} />
            <p id="class-code-error" class="error"><CircleAlert size={16} aria-hidden="true" /><span><span class="sr-only">Error: </span>Enter the class code from your login card.</span></p>
          </div>
          <div class="field">
            <label for="username">Username</label>
            <input id="username" name="username" class="input" type="text" bind:value={username} autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" required enterkeyhint="next" use:validity={"username-error"} />
            <p id="username-error" class="error"><CircleAlert size={16} aria-hidden="true" /><span><span class="sr-only">Error: </span>Enter the username from your login card.</span></p>
          </div>
        {/if}

        {#if mode === "signup"}
          <div class="field">
            <label for="name">Your name <em>optional</em></label>
            <input id="name" name="name" class="input" type="text" bind:value={name} autocomplete="name" maxlength="80" enterkeyhint="next" />
          </div>
        {/if}

        {#if mode !== "student"}
          <div class="field">
            <label for="email">Email</label>
            <input
              id="email"
              name="email"
              class="input"
              type="email"
              bind:value={email}
              autocomplete="username"
              spellcheck="false"
              required
              enterkeyhint={mode === "forgot" ? "send" : "next"}
              on:blur={() => (suggestion = emailSuggestion(email))}
              on:input={() => (suggestion = null)}
              use:validity={"email-error"}
            />
            <p id="email-error" class="error"><CircleAlert size={16} aria-hidden="true" /><span><span class="sr-only">Error: </span>Enter an email address like you@school.org.</span></p>
            {#if suggestion}
              <p class="hint" role="status">Did you mean <button type="button" class="link" on:click={useSuggestion}>{suggestion}</button>?</p>
            {/if}
          </div>
        {/if}

        {#if mode !== "forgot"}
          <div class="field">
            <label for="password">Password</label>
            {#if mode === "signup"}
              <p id="password-rule" class="rule" data-state={longEnough ? "met" : "unmet"}>
                {#if longEnough}<Check size={14} aria-hidden="true" />{/if}At least 8 characters
              </p>
            {/if}
            <span class="relative">
              <input
                id="password"
                name="password"
                class="input pr-12"
                type={showPassword ? "text" : "password"}
                value={password}
                on:input={(e) => (password = e.currentTarget.value)}
                on:keydown={caps}
                on:keyup={caps}
                on:blur={() => (capsLock = false)}
                autocomplete={mode === "signup" ? "new-password" : "current-password"}
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                minlength={mode === "signup" ? 8 : undefined}
                maxlength="128"
                required
                enterkeyhint="go"
                aria-describedby={mode === "signup" ? "password-rule" : undefined}
                use:validity={"password-error"}
              />
              <button type="button" class="peek" on:click={() => (showPassword = !showPassword)} aria-label="Show password" aria-pressed={showPassword} aria-controls="password">
                {#if showPassword}<EyeOff size={18} aria-hidden="true" />{:else}<Eye size={18} aria-hidden="true" />{/if}
              </button>
            </span>
            <p id="password-error" class="error">
              <CircleAlert size={16} aria-hidden="true" /><span><span class="sr-only">Error: </span>{mode === "signup" ? "Use at least 8 characters." : "Enter your password."}</span>
            </p>
            {#if mode === "signin"}
              <!-- After the input in the page, so Tab goes email, password, then this; drawn beside the label. -->
              <button type="button" class="link forgot" on:click={() => setMode("forgot", true)}>Forgot it?</button>
            {/if}
            {#if capsLock}<p class="hint flex items-center gap-1" role="status"><ArrowUp size={14} aria-hidden="true" /> Caps Lock is on</p>{/if}
          </div>
        {/if}

        {#if problem}
          <div class="problem" role="alert" tabindex="-1" bind:this={problemBox}>
            <CircleAlert size={18} aria-hidden="true" class="shrink-0 mt-0.5" />
            <p>
              {problem.text}
              {#if problem.action}
                {@const action = problem.action}
                <button type="button" class="link font-bold" on:click={() => setMode(action.mode, true)}>{action.label}</button>
              {/if}
            </p>
          </div>
        {/if}
        {#if notice}<p class="notice" role="status"><Check size={18} aria-hidden="true" class="shrink-0" />{notice}</p>{/if}

        <button class="sr-btn w-full py-3 text-base submit" type="submit" disabled={busy}>
          {#if busy}<span class="spinner" aria-hidden="true"></span>{/if}{submitLabel}
        </button>
      </form>
    </div>

    {#if mode === "signup"}
      <p class="text-xs text-sr-muted text-center">By creating an account you agree to our <a class="underline" href="/terms">terms</a> and <a class="underline" href="/privacy">privacy policy</a>.</p>
    {:else if mode === "student"}
      <p class="text-sm text-sr-muted text-center">Forgot your password? Ask your teacher for a new one.</p>
      <a class="text-sm text-sr-muted underline self-center" href="/join">Have a class code but no account? Join a class</a>
    {:else if mode === "forgot"}
      <button type="button" class="link text-sm self-center" on:click={() => setMode("signin", true)}>Back to sign in</button>
    {:else}
      <p class="text-sm text-sr-muted text-center">New here? <button type="button" class="link font-bold text-sr-ink-2" on:click={() => setMode("signup", true)}>Create a free account</button></p>
    {/if}
  </div>

  {#if mode === "signup"}
    <!-- What the account gives: the code's plan, else the free month while it is on, else the free plan. -->
    <aside class="pitch" aria-label="What you get">
      {#if codeGift && codePlan === "educator"}
        <p class="badge"><Ticket size={14} aria-hidden="true" /> Code {code}</p>
        <h2 class="font-display text-[28px] sm:text-[34px] leading-[1.1] font-bold">Educator free for {codeDays} days</h2>
        <p class="text-[15px] leading-relaxed">Everything in Pro, plus your classes. No card, and nothing to cancel: when the {codeDays} days end you keep a free account.</p>
        <ul class="perks">
          <li><span class="ic"><Users size={18} /></span><span><strong>Classes with join codes:</strong> student accounts with no email needed</span></li>
          <li><span class="ic"><ClipboardCheck size={18} /></span><span><strong>Assignments</strong> and each student's practice time</span></li>
          <li><span class="ic"><Mic size={18} /></span><span><strong>Grading by singing:</strong> every note marked as they sing</span></li>
          <li><span class="ic"><InfinityIcon size={18} /></span><span><strong>Unlimited exercises</strong> at every NYSSMA, TMEA and UIL level</span></li>
        </ul>
        <ol class="steps" aria-label="How it works">
          <li><b>1</b>Create your account</li>
          <li><b>2</b>The code is applied</li>
          <li><b>3</b>Make your first class</li>
        </ol>
      {:else if codeGift}
        <p class="badge"><Ticket size={14} aria-hidden="true" /> Code {code}</p>
        <h2 class="font-display text-[28px] sm:text-[34px] leading-[1.1] font-bold">Pro free for {codeDays} days</h2>
        <p class="text-[15px] leading-relaxed">No card, and nothing to cancel: when the {codeDays} days end you keep a free account.</p>
        <ul class="perks">
          <li><span class="ic"><InfinityIcon size={18} /></span><span><strong>Unlimited exercises</strong> at every level, Unison and Choral</span></li>
          <li><span class="ic"><Mic size={18} /></span><span><strong>Listen and grade:</strong> sing it and see every note marked</span></li>
          <li><span class="ic"><Gauge size={18} /></span><span><strong>abcTuner</strong> and the tools beside the music</span></li>
        </ul>
      {:else if freeMonth}
        <p class="badge"><Sparkles size={14} aria-hidden="true" /> {until ? `Until ${until}` : "Limited time"}</p>
        <h2 class="font-display text-[28px] sm:text-[34px] leading-[1.1] font-bold">Pro free for a month</h2>
        <p class="text-[15px] leading-relaxed">
          Make a free account, confirm your email, and start a month of Pro. No card, nothing to cancel: after 30 days
          you simply go back to the free plan.
        </p>
        <ul class="perks">
          <li><span class="ic"><InfinityIcon size={18} /></span><span><strong>Unlimited exercises</strong> at every level, Unison and Choral</span></li>
          <li><span class="ic"><Mic size={18} /></span><span><strong>Listen and grade:</strong> sing it and see every note marked</span></li>
          <li><span class="ic"><Gauge size={18} /></span><span><strong>abcTuner</strong> and the tools beside the music: tuner, metronome, drone</span></li>
          <li><span class="ic"><Cloud size={18} /></span><span><strong>Your presets</strong> on every device you sign in on</span></li>
        </ul>
        <ol class="steps" aria-label="How it works">
          <li><b>1</b>Create your account</li>
          <li><b>2</b>Confirm your email</li>
          <li><b>3</b>Start your month</li>
        </ol>
      {:else}
        <h2 class="font-display text-[28px] sm:text-[34px] leading-[1.1] font-bold">Free, and yours everywhere</h2>
        <ul class="perks">
          <li><span class="ic"><InfinityIcon size={18} /></span><span><strong>{GENERATION_LIMITS.free} exercises a month</strong>, free for good</span></li>
          <li><span class="ic"><Cloud size={18} /></span><span><strong>Your presets</strong> on every device you sign in on</span></li>
          <li><span class="ic"><Gauge size={18} /></span><span><strong>Courses and class checklists</strong>: see which step each choir has passed</span></li>
        </ul>
      {/if}
    </aside>
  {/if}
</div>

<style>
  .wrap {
    width: 100%;
    max-width: 27rem;
    display: grid;
    gap: 1.25rem;
  }
  .wrap.split {
    max-width: 58rem;
  }
  /* Wide: the pitch on the left, the form on the right. Narrow: the form first. */
  @media (min-width: 860px) {
    .wrap.split {
      grid-template-columns: 1fr 1fr;
      align-items: stretch;
    }
    .wrap.split .pitch {
      order: -1;
    }
  }
  .pitch {
    background: var(--sr-sky);
    color: var(--sr-sky-ink);
    border-radius: var(--sr-r-lg);
    padding: 1.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .badge {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    background: var(--sr-butter);
    color: var(--sr-butter-ink);
    border-radius: 999px;
    padding: 0.25rem 0.75rem;
    font-size: 0.75rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .perks {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    margin-top: 0.25rem;
    font-size: 0.95rem;
    line-height: 1.4;
  }
  .perks li {
    display: flex;
    gap: 0.7rem;
    align-items: flex-start;
  }
  .ic {
    flex: none;
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border-radius: 999px;
    background: var(--sr-panel);
    color: var(--sr-action-fg);
  }
  .steps {
    display: none;
    margin-top: auto;
    gap: 0.5rem;
    padding-top: 1rem;
  }
  @media (min-width: 860px) {
    .steps {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
    }
  }
  .steps li {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    background: var(--sr-panel);
    color: var(--sr-ink);
    border-radius: var(--sr-r-md);
    padding: 0.75rem;
    font-size: 0.85rem;
    font-weight: 700;
    line-height: 1.25;
  }
  .steps b {
    display: grid;
    place-items: center;
    width: 1.6rem;
    height: 1.6rem;
    border-radius: 999px;
    background: var(--sr-action);
    color: var(--sr-action-ink);
    font-size: 0.8rem;
  }
  .card {
    background: var(--sr-panel);
    border-radius: var(--sr-r-lg);
    box-shadow: var(--sr-card-shadow);
    border: 1px solid var(--sr-hairline);
    padding: 1.75rem;
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }
  @media (max-width: 480px) {
    .pitch,
    .card {
      padding: 1.25rem;
    }
  }
  .codebox {
    display: flex;
    gap: 0.6rem;
    align-items: flex-start;
    background: var(--sr-butter);
    color: var(--sr-butter-ink);
    border-radius: var(--sr-r-md);
    padding: 0.75rem 0.9rem;
    font-size: 0.875rem;
    line-height: 1.4;
  }
  .tabs {
    display: flex;
    gap: 2px;
    padding: 5px;
    background: var(--sr-track);
    border-radius: 999px;
  }
  .tabs button {
    flex: 1;
    border-radius: 999px;
    padding: 0.55rem 0.5rem;
    min-height: 2.75rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--sr-muted);
    white-space: nowrap;
    transition: background-color 0.15s, color 0.15s;
  }
  .tabs button:hover {
    color: var(--sr-ink);
  }
  .tabs button[data-state="active"] {
    background: var(--sr-action);
    color: var(--sr-action-ink);
    font-weight: 800;
  }
  .tabs button:focus-visible,
  .peek:focus-visible,
  .social:focus-visible,
  .link:focus-visible,
  .problem:focus-visible {
    outline: 2px solid var(--sr-action);
    outline-offset: 2px;
  }
  .social {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.6rem;
    width: 100%;
    min-height: 2.9rem;
    padding: 0.7rem 1rem;
    border-radius: 999px;
    border: 1px solid var(--sr-hairline-2);
    background: var(--sr-raise);
    color: var(--sr-ink);
    font-weight: 700;
    font-size: 0.95rem;
    transition: background-color 0.15s;
  }
  .social:hover:not(:disabled) {
    background: var(--sr-tint);
  }
  .social:disabled {
    opacity: 0.5;
  }
  .or {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.75rem;
    color: var(--sr-faint);
  }
  .or::before,
  .or::after {
    content: "";
    flex: 1;
    border-top: 1px solid var(--sr-hairline);
  }
  .field {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .field label {
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--sr-ink-2);
  }
  .field em {
    font-style: normal;
    font-weight: 600;
    color: var(--sr-faint);
    margin-left: 0.35rem;
  }
  .input {
    width: 100%;
    min-height: 2.9rem;
    border: 1px solid var(--sr-hairline-2);
    background: var(--sr-raise);
    color: var(--sr-ink);
    border-radius: 14px;
    padding: 0.65rem 0.9rem;
    /* 16px: smaller text makes iOS zoom the page on focus. */
    font-size: 1rem;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .input:focus-visible {
    outline: none;
    border-color: var(--sr-action);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--sr-action) 25%, transparent);
  }
  /* Errors only once a field has been left wrong, or after a submit attempt. */
  .input:user-invalid {
    border-color: var(--sr-danger);
    background: var(--sr-danger-bg);
  }
  .input:user-invalid:focus-visible {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--sr-danger) 22%, transparent);
  }
  .error {
    display: none;
    align-items: flex-start;
    gap: 0.35rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--sr-danger);
  }
  .error :global(svg) {
    flex: none;
    margin-top: 0.1rem;
  }
  .field:has(.input:user-invalid) .error {
    display: flex;
  }
  .hint {
    font-size: 0.8125rem;
    color: var(--sr-muted);
  }
  .rule {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--sr-faint);
    margin-top: -0.1rem;
  }
  .rule[data-state="met"] {
    color: var(--sr-mint-ink);
  }
  .field:has(.input:user-invalid) .rule {
    color: var(--sr-danger);
  }
  .forgot {
    position: absolute;
    top: 0;
    right: 0;
    font-size: 0.8125rem;
  }
  .link {
    color: var(--sr-action-fg);
    text-decoration: underline;
    text-underline-offset: 2px;
    border-radius: 4px;
  }
  .peek {
    position: absolute;
    right: 0.3rem;
    top: 50%;
    transform: translateY(-50%);
    width: 2.75rem;
    height: 2.75rem;
    display: grid;
    place-items: center;
    border-radius: 999px;
    color: var(--sr-muted);
  }
  .peek:hover {
    color: var(--sr-ink);
    background: var(--sr-track);
  }
  .problem,
  .notice {
    display: flex;
    gap: 0.55rem;
    align-items: flex-start;
    border-radius: var(--sr-r-md);
    padding: 0.75rem 0.9rem;
    font-size: 0.875rem;
    line-height: 1.45;
  }
  .problem {
    background: var(--sr-danger-bg);
    color: var(--sr-danger);
    font-weight: 600;
  }
  .notice {
    background: var(--sr-mint);
    color: var(--sr-mint-ink);
  }
  .submit {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 3rem;
  }
  .spinner {
    width: 1rem;
    height: 1rem;
    border-radius: 999px;
    border: 2px solid currentColor;
    border-right-color: transparent;
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 2s;
    }
    .tabs button,
    .input,
    .social {
      transition: none;
    }
  }
</style>

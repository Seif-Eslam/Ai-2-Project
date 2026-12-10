// Auth screens: sign in, create account, forgot password, verify code, set new password.
import { api, session } from "./api.js";
import { $, $$, busy, errorText, html, icon, raw, toast } from "./ui.js";

const RESET = "shopintent.reset";
const resetState = {
  get: () => JSON.parse(sessionStorage.getItem(RESET) || "{}"),
  set: (v) => sessionStorage.setItem(RESET, JSON.stringify({ ...resetState.get(), ...v })),
  clear: () => sessionStorage.removeItem(RESET),
};

const brand = html`<div class="brand"><div class="logo">${icon.bag(18)}</div><div><b>ShopIntent</b><small>Purchase Intelligence</small></div></div>`;
const frame = (inner, wide = false) => html`<div class="auth">${brand}<div class="auth-card ${wide ? "wide" : ""}">${inner}</div></div>`;

const pwField = (name, label, placeholder, extra = "") => html`
  <label class="field"><span>${label}${raw(extra)}</span>
    <div class="pw-wrap"><input class="input" type="password" name="${name}" placeholder="${placeholder}" autocomplete="${name === "password" ? "current-password" : "new-password"}" required>
    <button type="button" class="eye" aria-label="Show password">${icon.eye(16)}</button></div></label>`;

const RULES = [
  ["At least 8 characters long", (p) => p.length >= 8],
  ["Contains an uppercase letter", (p) => /[A-Z]/.test(p)],
  ["Includes a number or symbol", (p) => /[^A-Za-z]/.test(p)],
];
const reqBox = () => html`<div class="reqs"><b>Password requirements</b>${RULES.map(([t]) => html`<div><span class="dot">✓</span>${t}</div>`)}</div>`;
const pwOk = (p) => RULES.every(([, f]) => f(p));

function wire(root) {
  $$(".eye", root).forEach((b) => b.addEventListener("click", () => {
    const inp = b.previousElementSibling, show = inp.type === "password";
    inp.type = show ? "text" : "password";
    b.innerHTML = String(show ? icon.eyeOff(16) : icon.eye(16));
  }));
  const pw = $("input[data-rules]", root);
  if (pw) pw.addEventListener("input", () => $$(".reqs div", root).forEach((d, i) => d.classList.toggle("ok", RULES[i][1](pw.value))));
}

function showError(root, e) {
  const box = $(".form-error", root);
  box.className = "form-error alert error";
  box.textContent = typeof e === "string" ? e : errorText(e);
}

function finishLogin(auth, remember, go) {
  session.set(auth, remember);
  toast(`Welcome, ${auth.user.fullName.split(" ")[0]}!`, "ok");
  go("#/dashboard");
}

// ------------------------------------------------------------------------- sign in
export function login(root, go) {
  root.innerHTML = frame(html`
    <h1>Sign in to your account</h1>
    <p class="lead">Access your purchase-intention models and view session analytics.</p>
    <form novalidate>
      <div class="form-error hidden"></div>
      <label class="field"><span>Work email</span><input class="input" type="email" name="email" placeholder="you@yourstore.com" autocomplete="email" required></label>
      ${pwField("password", "Password", "Enter your password", `<a href="#/forgot" style="font-weight:500">Forgot password?</a>`)}
      <label class="check"><input type="checkbox" name="remember" checked> Keep me signed in for 30 days</label>
      <button class="btn primary block" type="submit">Sign in</button>
    </form>
    <p class="auth-foot">New to ShopIntent? <a href="#/register">Create account</a></p>
    <p class="auth-foot small">Demo: <code>demo@shopintent.test</code> · <code>Demo@1234</code></p>`);
  wire(root);
  $("form", root).addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = ev.target, btn = $("button[type=submit]", f);
    if (!f.email.value || !f.password.value) return showError(root, "Enter your email and password.");
    busy(btn, true, "Signing in…");
    try {
      const auth = await api("/api/auth/login", { method: "POST", auth: false,
        body: { email: f.email.value.trim(), password: f.password.value, rememberMe: f.remember.checked } });
      finishLogin(auth, f.remember.checked, go);
    } catch (e) {
      showError(root, e.code === "account_locked" ? `${e.message}` : e);
    } finally { busy(btn, false); }
  });
}

// ------------------------------------------------------------------- create account
export function register(root, go) {
  root.innerHTML = frame(html`
    <h1>Create your account</h1>
    <p class="lead">Start scoring store visitor sessions and targeting high-intent shoppers.</p>
    <form novalidate>
      <div class="form-error hidden"></div>
      <div class="row2">
        <label class="field"><span>Full name</span><input class="input" name="fullName" placeholder="Zakarya Keshta" autocomplete="name" required></label>
        <label class="field"><span>Store name</span><input class="input" name="storeName" placeholder="TechZone Store" required></label>
      </div>
      <label class="field"><span>Work email</span><input class="input" type="email" name="email" placeholder="you@yourstore.com" autocomplete="email" required></label>
      <label class="field"><span>Password</span><div class="pw-wrap"><input class="input" type="password" name="password" data-rules placeholder="Create a strong password" autocomplete="new-password" required><button type="button" class="eye" aria-label="Show password">${icon.eye(16)}</button></div></label>
      ${reqBox()}
      <label class="check"><input type="checkbox" name="terms"><span>I agree to the <a href="#" onclick="return false">Terms of Service</a> and <a href="#" onclick="return false">Privacy Policy</a>.</span></label>
      <button class="btn primary block" type="submit">Create account</button>
    </form>
    <p class="auth-foot">Already have an account? <a href="#/login">Sign in</a></p>`, true);
  wire(root);
  $("form", root).addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = ev.target, btn = $("button[type=submit]", f);
    if (f.fullName.value.trim().length < 2 || f.storeName.value.trim().length < 2) return showError(root, "Full name and store name need at least 2 characters.");
    if (!/^\S+@\S+\.\S+$/.test(f.email.value)) return showError(root, "Enter a valid email address.");
    if (!pwOk(f.password.value)) return showError(root, "The password doesn't meet the requirements yet.");
    if (!f.terms.checked) return showError(root, "Please accept the Terms of Service and Privacy Policy.");
    busy(btn, true, "Creating account…");
    try {
      const auth = await api("/api/auth/register", { method: "POST", auth: false, body: {
        fullName: f.fullName.value.trim(), storeName: f.storeName.value.trim(), email: f.email.value.trim(),
        password: f.password.value, acceptTerms: true } });
      finishLogin(auth, true, go);
    } catch (e) {
      showError(root, e.code === "email_taken" ? "An account with this email already exists. Sign in instead." :
        e.code === "weak_password" ? e.data.map((d) => d.description).join(" ") : e);
    } finally { busy(btn, false); }
  });
}

// ------------------------------------------------------------------ forgot password
async function sendCode(email) {
  const r = await api("/api/auth/forgot-password", { method: "POST", auth: false, body: { email } });
  resetState.set({ email, resendAt: Date.now() + r.resendAfterSeconds * 1000, devCode: r.devCode });
  return r;
}

export function forgot(root, go) {
  root.innerHTML = frame(html`
    <div class="auth-icon">${icon.key(18)}</div>
    <h1>Forgot your password?</h1>
    <p class="lead">Enter your work email and we'll send you a 6-digit verification code to reset your password.</p>
    <form novalidate>
      <div class="form-error hidden"></div>
      <label class="field"><span>Work email</span><input class="input" type="email" name="email" value="${resetState.get().email || ""}" placeholder="you@yourstore.com" required></label>
      <button class="btn primary block" type="submit">Send Reset Code</button>
    </form>
    <a class="back-link" href="#/login">${icon.back(14)} Back to sign in</a>`);
  $("form", root).addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const email = ev.target.email.value.trim(), btn = $("button", ev.target);
    if (!/^\S+@\S+\.\S+$/.test(email)) return showError(root, "Enter a valid email address.");
    busy(btn, true, "Sending…");
    try { await sendCode(email); go("#/verify"); } catch (e) { showError(root, e); } finally { busy(btn, false); }
  });
}

// ---------------------------------------------------------------------- verify code
export function verify(root, go) {
  const st = resetState.get();
  if (!st.email) return go("#/forgot");
  root.innerHTML = frame(html`
    <div class="auth-icon">${icon.mail(18)}</div>
    <h1>Enter verification code</h1>
    <p class="lead">We sent a 6-digit code to <b style="color:var(--ink)">${st.email}</b>.</p>
    ${st.devCode ? html`<div class="alert info">${icon.info(16)}<span>Development mode (no SMTP configured): your code is <b>${st.devCode}</b></span></div>` : ""}
    <form novalidate>
      <div class="form-error hidden"></div>
      <div class="label">6-digit code</div>
      <div class="otp">${[0, 1, 2, 3, 4, 5].map(() => html`<input inputmode="numeric" maxlength="1" aria-label="digit">`)}</div>
      <button class="btn primary block" type="submit">Verify Code</button>
      <div class="otp-meta"><span>Didn't receive the code?</span><a href="#" class="resend"></a></div>
    </form>
    <a class="back-link" href="#/forgot">${icon.back(14)} Change email address</a>`);
  const boxes = $$(".otp input", root);
  boxes[0].focus();
  boxes.forEach((b, i) => {
    b.addEventListener("input", () => { b.value = b.value.replace(/\D/g, "").slice(-1); if (b.value && i < 5) boxes[i + 1].focus(); });
    b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && i > 0) boxes[i - 1].focus(); });
    b.addEventListener("paste", (e) => {
      const d = (e.clipboardData.getData("text").match(/\d/g) || []).slice(0, 6);
      if (d.length) { e.preventDefault(); d.forEach((c, k) => { boxes[k].value = c; }); boxes[Math.min(d.length, 5)].focus(); }
    });
  });
  const resend = $(".resend", root);
  const tick = () => {
    if (!root.contains(resend)) return clearInterval(timer);
    const left = Math.ceil((resetState.get().resendAt - Date.now()) / 1000);
    resend.textContent = left > 0 ? `Resend in 0:${String(left).padStart(2, "0")}` : "Resend code";
    resend.style.pointerEvents = left > 0 ? "none" : ""; resend.style.color = left > 0 ? "var(--muted)" : "";
  };
  const timer = setInterval(tick, 500); tick();
  resend.addEventListener("click", async (e) => {
    e.preventDefault();
    try { await sendCode(st.email); toast("A new code was sent.", "ok"); verify(root, go); } catch (err) { showError(root, err); }
  });
  $("form", root).addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const code = boxes.map((b) => b.value).join(""), btn = $("button[type=submit]", root);
    if (!/^\d{6}$/.test(code)) return showError(root, "Enter all 6 digits.");
    busy(btn, true, "Verifying…");
    try {
      const r = await api("/api/auth/verify-reset-code", { method: "POST", auth: false, body: { email: st.email, code } });
      resetState.set({ resetToken: r.resetToken, devCode: null });
      go("#/reset");
    } catch (e) {
      showError(root, e.code === "reset_code_invalid" ? `Incorrect code. ${e.data?.attemptsLeft ?? 0} attempts left.` : e);
      boxes.forEach((b) => { b.value = ""; }); boxes[0].focus();
    } finally { busy(btn, false); }
  });
}

// ----------------------------------------------------------------- set new password
export function reset(root, go) {
  const st = resetState.get();
  if (!st.resetToken) return go("#/forgot");
  root.innerHTML = frame(html`
    <div class="auth-icon">${icon.shield(18)}</div>
    <h1>Set a new password</h1>
    <p class="lead">Choose a strong password for <b style="color:var(--ink)">${st.email}</b>.</p>
    <form novalidate>
      <div class="form-error hidden"></div>
      <label class="field"><span>New password</span><div class="pw-wrap"><input class="input" type="password" name="pw" data-rules placeholder="Enter new password" autocomplete="new-password"><button type="button" class="eye" aria-label="Show password">${icon.eye(16)}</button></div></label>
      ${reqBox()}
      ${pwField("confirm", "Confirm new password", "Re-enter new password")}
      <button class="btn primary block" type="submit">Reset Password</button>
    </form>
    <a class="back-link" href="#/login">${icon.back(14)} Back to sign in</a>`);
  wire(root);
  $("form", root).addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = ev.target, btn = $("button[type=submit]", f);
    if (!pwOk(f.pw.value)) return showError(root, "The password doesn't meet the requirements yet.");
    if (f.pw.value !== f.confirm.value) return showError(root, "Passwords do not match.");
    busy(btn, true, "Saving…");
    try {
      const r = await api("/api/auth/reset-password", { method: "POST", auth: false,
        body: { email: st.email, resetToken: st.resetToken, newPassword: f.pw.value, confirmPassword: f.confirm.value } });
      resetState.clear();
      toast(r.message, "ok");
      go("#/login");
    } catch (e) {
      if (e.code === "reset_token_invalid") { resetState.clear(); toast("This reset link expired. Request a new code.", "error"); return go("#/forgot"); }
      showError(root, e);
    } finally { busy(btn, false); }
  });
}

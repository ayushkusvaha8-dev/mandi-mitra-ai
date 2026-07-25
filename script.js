/* ============================================================
   Mandi Mitra — shared prototype logic
   No backend server exists here. "Login" and "session" are
   simulated via URL query params (auth, email, role, theme)
   instead of localStorage/sessionStorage, which are unreliable
   inside sandboxed previews. API keys are entered directly on
   the page that uses them and live only in memory for that page
   load — open the files in a real browser for full functionality
   (network calls to Groq / data.gov.in won't work in a fully
   offline preview).
   ============================================================ */

/* ---------------- Session state (URL-param based) ---------------- */
function getState() {
  const p = new URLSearchParams(window.location.search);
  return {
    auth: p.get("auth") === "1",
    email: p.get("email") || "",
    role: p.get("role") || "",
    theme: p.get("theme") || "light",
  };
}

function buildQuery(overrides = {}) {
  const state = getState();
  const merged = {
    auth: state.auth ? "1" : null,
    email: state.email || null,
    role: state.role || null,
    theme: state.theme || "light",
    ...overrides,
  };
  const p = new URLSearchParams();
  Object.entries(merged).forEach(([k, v]) => { if (v) p.set(k, v); });
  return p.toString();
}

function goTo(path, overrides = {}) {
  const q = buildQuery(overrides);
  window.location.href = path + (q ? "?" + q : "");
}

function requireAuth() {
  if (!getState().auth) window.location.href = "index.html";
}

/* ---------------- Theme ---------------- */
function applyTheme() {
  document.documentElement.setAttribute("data-theme", getState().theme);
  document.querySelectorAll(".theme-toggle button").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === getState().theme);
  });
}

function setTheme(mode) {
  const q = buildQuery({ theme: mode });
  window.history.replaceState({}, "", window.location.pathname + "?" + q);
  applyTheme();
  wireNavLinks();
}

/* ---------------- Nav link rewriting (keeps session+theme on every click) ---------------- */
function wireNavLinks() {
  const q = buildQuery();
  document.querySelectorAll("a[data-nav]").forEach((a) => {
    const base = a.getAttribute("data-nav");
    a.setAttribute("href", base + (q ? "?" + q : ""));
  });
}

/* ---------------- Auth actions ---------------- */
function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value.trim();
  const errorBox = document.getElementById("loginError");

  // Prototype credential check. Email is the identifier so the same
  // display name can belong to different accounts.
  if (email === "admin@mandimitra.app" && password === "admin") {
    goTo("home.html", { auth: "1", email });
  } else {
    errorBox.textContent = "Incorrect email or password. Try admin@mandimitra.app / admin.";
    errorBox.classList.add("show");
  }
}

function handleRegister(event) {
  event.preventDefault();
  const name = document.getElementById("regName").value.trim();
  const email = document.getElementById("regEmail").value.trim().toLowerCase();
  const password = document.getElementById("regPassword").value.trim();
  const role = document.querySelector('input[name="regRole"]:checked')?.value || "farmer";
  const errorBox = document.getElementById("registerError");

  if (!name || !email || !password) {
    errorBox.textContent = "Please fill in every field.";
    errorBox.classList.add("show");
    return;
  }
  // No backend/database exists in this prototype, so the account isn't
  // actually persisted anywhere — this just logs the new email straight in.
  goTo("home.html", { auth: "1", email, role });
}

function logout() {
  window.location.href = "index.html";
}

/* ============================================================
   LIVE TRANSLATION — Google Website Translator widget.
   Page text is translated dynamically, nothing is hardcoded
   per language. Needs network access to translate.google.com.
   ============================================================ */
function googleTranslateElementInit() {
  new google.translate.TranslateElement(
    {
      pageLanguage: "en",
      includedLanguages: "hi,pa,mr,te,ta,bn,gu,kn,ml,ur,or,as,en",
      layout: google.translate.TranslateElement.InlineLayout.SIMPLE,
      autoDisplay: false,
    },
    "google_translate_element"
  );
}
function loadGoogleTranslate() {
  const script = document.createElement("script");
  script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
  script.async = true;
  document.body.appendChild(script);
}

/* ============================================================
   LIVE MANDI PRICES — real government data source.
   data.gov.in "Current Daily Price of Various Commodities from
   Various Markets (Mandi)" dataset, resource id
   9ef84268-d588-465a-a308-a864a43d0070.
   The default key below is data.gov.in's own published PUBLIC
   sample key (capped at 10 records/request) — replace it with
   your own free key from data.gov.in for full results.
   ============================================================ */
const MANDI_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";
const MANDI_SAMPLE_KEY = "579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b";

async function fetchLivePrices({ apiKey, state, commodity, limit = 10 } = {}) {
  const key = apiKey && apiKey.trim() ? apiKey.trim() : MANDI_SAMPLE_KEY;
  const url = new URL(`https://api.data.gov.in/resource/${MANDI_RESOURCE_ID}`);
  url.searchParams.set("api-key", key);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", String(limit));
  if (state) url.searchParams.set("filters[state]", state);
  if (commodity) url.searchParams.set("filters[commodity]", commodity);

  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`data.gov.in responded ${res.status}`);
  const data = await res.json();
  return data.records || [];
}

/* ============================================================
   AI CHAT — Groq, OpenAI-compatible endpoint.
   Endpoint: https://api.groq.com/openai/v1/chat/completions
   Auth: Bearer <your gsk_... key>, entered on the chat page —
   it lives only in a page-local variable, never stored on disk.
   Groq's free tier does support browser-side CORS requests, so
   this should work directly without a backend relay.
   Model catalog changes fairly often on Groq's end — if a model
   name 404s, check console.groq.com/docs/models for current ids.
   ============================================================ */
async function callGroq({ apiKey, model, messages, maxTokens = 700 }) {
  if (!apiKey || !apiKey.trim()) throw new Error("Add your Groq API key above first.");
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: maxTokens,
      temperature: 0.4,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Groq API error ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "(no response text returned)";
}

/* ---------------- Boot ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  applyTheme();
  wireNavLinks();
  document.querySelectorAll(".theme-toggle button").forEach((btn) => {
    btn.addEventListener("click", () => setTheme(btn.dataset.mode));
  });
  if (document.getElementById("google_translate_element")) {
    loadGoogleTranslate();
  }
});

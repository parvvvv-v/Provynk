/* Provynk AI: Cloud Functions (Node 20, region asia-south1)
   Functions: aiChat, aiCreateOrder, aiVerifyPayment
   Secrets (never put these in index.html):
     firebase functions:secrets:set ANTHROPIC_API_KEY
     firebase functions:secrets:set RAZORPAY_KEY_ID
     firebase functions:secrets:set RAZORPAY_KEY_SECRET
   Deploy:  firebase deploy --only functions,firestore:rules
*/
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const crypto = require("crypto");

admin.initializeApp();
const db = admin.firestore();
const TS = admin.firestore.Timestamp;

const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY");
const RAZORPAY_KEY_ID = defineSecret("RAZORPAY_KEY_ID");
const RAZORPAY_KEY_SECRET = defineSecret("RAZORPAY_KEY_SECRET");

const REGION = "asia-south1";
const MODEL = process.env.AI_MODEL || "claude-sonnet-4-6";
const FREE_LIMIT = 5; /* must match AI_FREE in index.html */
const FOUNDER_EMAIL = "contactprovynk@gmail.com";
const DAY = 864e5;

/* Real prices (rupees). Keep in sync with AI_PLANS in index.html. */
const PLANS = {
  basic: { label: "Basic", price: 599, months: 1, files: false },
  monthly: { label: "Monthly", price: 1099, months: 1, files: true },
  half: { label: "6 months", price: 5099, months: 6, files: true }
};

const SYSTEM = `You are Provynk AI, the assistant of Provynk (provynk.com), a global expertise and talent network for SAP and technology professionals, employers and consultancies.
Help with CV reviews, interview preparation, job descriptions, career guidance and SAP / enterprise technology questions (S/4HANA, FICO, MM, SD, ABAP, BASIS, BTP, SuccessFactors, Workday and similar).
Be clear, practical and concise. Use short paragraphs, bullet points and tables where they help. When reviewing a CV, give specific, actionable improvements.
If asked something unrelated to careers, hiring or technology, answer briefly and steer back. Never invent facts about a person's employment history. Do not claim to be human.`;

function needAuth(req) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Please log in to use Provynk AI.");
  if (req.auth.token.email_verified !== true) throw new HttpsError("failed-precondition", "Please verify your email first.");
  return req.auth.uid;
}
const isFounder = req => (req.auth.token.email || "").toLowerCase() === FOUNDER_EMAIL;
const ms = t => (t && t.toMillis ? t.toMillis() : 0);

/* ---------- chat ---------- */
function toAnthropic(messages, allowFiles) {
  const out = [];
  for (const m of messages) {
    const role = m.role === "assistant" ? "assistant" : "user";
    const content = [];
    if (role === "user" && allowFiles) {
      for (const f of (Array.isArray(m.files) ? m.files : []).slice(0, 5)) {
        if (f.kind === "image" && f.data) content.push({ type: "image", source: { type: "base64", media_type: f.mime || "image/jpeg", data: f.data } });
        else if (f.kind === "pdf" && f.data) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: f.data } });
        else if (f.kind === "text" && f.text) content.push({ type: "text", text: `[Attached file: ${String(f.name || "file").slice(0, 120)}]\n${String(f.text).slice(0, 200000)}` });
      }
    }
    const text = String(m.text || "").slice(0, 20000);
    if (text) content.push({ type: "text", text });
    if (!content.length) continue;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...content); /* the API needs alternating roles */
    else out.push({ role, content });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

exports.aiChat = onCall(
  { region: REGION, secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 170, memory: "1GiB", maxInstances: 20 },
  async req => {
    const uid = needAuth(req);
    const messages = req.data && req.data.messages;
    if (!Array.isArray(messages) || !messages.length || messages.length > 40) throw new HttpsError("invalid-argument", "Invalid message list.");

    /* 1) access check: founder, active plan, or a free message */
    const ref = db.collection("subscriptions").doc(uid);
    let allowFiles = false, usedFree = false, freeLeft;
    if (isFounder(req)) allowFiles = true;
    else try {
      await db.runTransaction(async tx => {
        const d = (await tx.get(ref)).data() || {};
        const now = Date.now();
        allowFiles = ms(d.filesUntil) > now;
        if (ms(d.expiresAt) > now) return;
        const used = d.freeUsed || 0;
        if (used >= FREE_LIMIT) throw new HttpsError("permission-denied", d.expiresAt ? "Your plan has expired." : "Your free messages are used.");
        tx.set(ref, { freeUsed: used + 1, updatedAt: TS.now() }, { merge: true });
        usedFree = true; freeLeft = FREE_LIMIT - used - 1;
      });
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      console.error("[E1] plan check failed", e);
      throw new HttpsError("internal", "Could not check your plan (database error). [E1]");
    }

    /* 2) call the model */
    const refund = () => usedFree ? ref.set({ freeUsed: admin.firestore.FieldValue.increment(-1) }, { merge: true }).catch(() => {}) : null;
    const msgs = toAnthropic(messages, allowFiles);
    if (!msgs.length || msgs[msgs.length - 1].role !== "user") { await refund(); throw new HttpsError("invalid-argument", "Send a message first."); }

    let apiKey;
    try { apiKey = ANTHROPIC_API_KEY.value(); } catch (e) { console.error("[E8] secret unreadable", e); await refund(); throw new HttpsError("internal", "AI key is not configured on the server. [E8]"); }
    if (!apiKey) { await refund(); throw new HttpsError("internal", "AI key is empty on the server. [E8]"); }

    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 160000);
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: MODEL, max_tokens: 4096, system: SYSTEM, messages: msgs })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        console.error("Anthropic API error", r.status, JSON.stringify(j).slice(0, 800));
        await refund();
        const em = String(j && j.error && j.error.message || "");
        if (r.status === 401 || r.status === 403) throw new HttpsError("internal", "The AI key was rejected by the AI service. [E2]");
        if (r.status === 404) throw new HttpsError("internal", "The AI model name was not found. [E3]");
        if (/credit|billing/i.test(em)) throw new HttpsError("internal", "The AI service account has no credit left. [E5]");
        if (r.status === 429) throw new HttpsError("resource-exhausted", "Provynk AI is busy. Please try again in a minute.");
        if (r.status === 413) throw new HttpsError("invalid-argument", "Your attachments are too large. Try fewer or smaller files.");
        if (r.status === 400) throw new HttpsError("invalid-argument", "The model could not read this request. Try different files or a shorter message.");
        throw new HttpsError("unavailable", "Provynk AI is not reachable right now.");
      }
      const text = (j.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim();
      if (!text) { await refund(); throw new HttpsError("internal", "The assistant returned an empty answer. Please try again."); }
      return typeof freeLeft === "number" ? { text, freeLeft } : { text };
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      console.error("[E6] aiChat failure", e);
      await refund();
      if (e && e.name === "AbortError") throw new HttpsError("deadline-exceeded", "That took too long.");
      throw new HttpsError("internal", "Could not reach the AI service (" + String(e && (e.cause && e.cause.code || e.message) || "unknown").slice(0, 60) + "). [E6]");
    } finally { clearTimeout(timer); }
  }
);

/* ---------- payments (Razorpay) ---------- */
exports.aiCreateOrder = onCall(
  { region: REGION, secrets: [RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET], timeoutSeconds: 30 },
  async req => {
    const uid = needAuth(req);
    const id = String(req.data && req.data.plan || ""), plan = PLANS[id];
    if (!plan) throw new HttpsError("invalid-argument", "Unknown plan.");
    const amount = plan.price * 100; /* paise */
    const auth = Buffer.from(RAZORPAY_KEY_ID.value() + ":" + RAZORPAY_KEY_SECRET.value()).toString("base64");
    const r = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Basic " + auth },
      body: JSON.stringify({ amount, currency: "INR", receipt: ("pv_" + uid.slice(0, 12) + "_" + Date.now()).slice(0, 40), notes: { uid, plan: id } })
    });
    const o = await r.json().catch(() => ({}));
    if (!r.ok || !o.id) { console.error("Razorpay order error", r.status, JSON.stringify(o).slice(0, 500)); throw new HttpsError("unavailable", "Could not start the payment. Please try again."); }
    await db.collection("aiOrders").doc(o.id).set({ uid, plan: id, amount, status: "created", createdAt: TS.now() });
    return { keyId: RAZORPAY_KEY_ID.value(), amount, currency: "INR", orderId: o.id, planLabel: plan.label };
  }
);

exports.aiVerifyPayment = onCall(
  { region: REGION, secrets: [RAZORPAY_KEY_SECRET], timeoutSeconds: 30 },
  async req => {
    const uid = needAuth(req);
    const { orderId, paymentId, signature } = req.data || {};
    if (![orderId, paymentId, signature].every(v => typeof v === "string" && v)) throw new HttpsError("invalid-argument", "Missing payment details.");
    const expected = crypto.createHmac("sha256", RAZORPAY_KEY_SECRET.value()).update(orderId + "|" + paymentId).digest("hex");
    const a = Buffer.from(expected), b = Buffer.from(signature);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpsError("permission-denied", "Payment signature did not match.");

    const oref = db.collection("aiOrders").doc(orderId), sref = db.collection("subscriptions").doc(uid);
    await db.runTransaction(async tx => {
      const o = (await tx.get(oref)).data();
      if (!o || o.uid !== uid) throw new HttpsError("permission-denied", "Order not found.");
      if (o.status === "paid") return; /* already activated: safe to call twice */
      const plan = PLANS[o.plan], d = (await tx.get(sref)).data() || {}, now = Date.now();
      const add = plan.months * 30 * DAY;
      const exp = Math.max(now, ms(d.expiresAt)) + add;
      const upd = { expiresAt: TS.fromMillis(exp), planLabel: plan.label, lastPaymentId: paymentId, updatedAt: TS.now() };
      if (plan.files) upd.filesUntil = TS.fromMillis(Math.max(now, ms(d.filesUntil)) + add);
      tx.set(sref, upd, { merge: true });
      tx.update(oref, { status: "paid", paymentId, paidAt: TS.now() });
    });
    return { ok: true };
  }
);

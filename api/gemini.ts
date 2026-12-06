// Server-side Gemini proxy. The key lives only in the GEMINI_API_KEY Vercel
// environment variable (never prefixed VITE_, never injected into the bundle).
import { GoogleGenAI } from "@google/genai";

const ALLOWED_MODELS = new Set(["gemini-3-flash-preview", "gemini-3.1-pro-preview"]);
const MAX_BASE64_CHARS = 4_000_000; // Vercel request body limit is ~4.5 MB
const RATE_LIMIT = 20; // requests per window per IP (best effort, per instance)
const RATE_WINDOW_MS = 10 * 60 * 1000;

const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_LIMIT;
}

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || "");
  return err?.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg);
}

function isKeyError(err: any): boolean {
  const msg = String(err?.message || "");
  return err?.status === 401 || err?.status === 403 || /API key|PERMISSION_DENIED|leaked/i.test(msg);
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "shared_key_unavailable" });

  const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  if (rateLimited(ip)) return res.status(429).json({ error: "rate_limited" });

  const { model, prompt, mimeType, base64Data, responseSchema } = req.body || {};
  if (
    !ALLOWED_MODELS.has(model) ||
    typeof prompt !== "string" ||
    typeof mimeType !== "string" ||
    typeof base64Data !== "string" ||
    !(mimeType.startsWith("image/") || mimeType === "application/pdf")
  ) {
    return res.status(400).json({ error: "bad_request" });
  }
  if (base64Data.length > MAX_BASE64_CHARS) {
    return res.status(413).json({ error: "file_too_large" });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: [{ parts: [{ text: prompt }, { inlineData: { data: base64Data, mimeType } }] }],
      config: { responseMimeType: "application/json", responseSchema },
    });
    return res.status(200).json({ text: response.text });
  } catch (err: any) {
    if (isQuotaError(err)) return res.status(429).json({ error: "quota_exhausted" });
    if (isKeyError(err)) return res.status(503).json({ error: "shared_key_unavailable" });
    console.error("Gemini proxy error:", err?.message);
    return res.status(502).json({ error: "upstream_error", message: String(err?.message || "") });
  }
}

// @ts-check
import { setLine, PASTE } from "./http.mjs";

// answers: ai-answers.mjs uses it; fetch doesn't. Each answer searches Google first, so it gets 2 minutes, not the
// usual 30 seconds. The model sits in the address, so GEMINI_ENDPOINT can point at another one.
// https://ai.google.dev/gemini-api/docs/api-key
// https://ai.google.dev/gemini-api/docs/google-search
export const gemini = {
  name: "Gemini",
  env: "GEMINI_API_KEY",
  endpointEnv: "GEMINI_ENDPOINT",
  endpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
  optional: true,
  answers: true,
  timeout: 120000,
  adds: "whether Gemini, searching Google, cites your site when it answers your customers' questions (node ai-answers.mjs)",
  where: "aistudio.google.com/apikey",
  guide: [
    "Google's Gemini API lets ai-answers.mjs ask Gemini, grounded in Google Search, the questions your customers ask, and count how often its answers cite your site. It uses your own key, and Google bills your account for use past the free tier.",
    "1. Sign in at https://aistudio.google.com with a Google account.",
    "2. Open https://aistudio.google.com/apikey and click Create API key. Copy it and keep it private.",
    `3. In your own terminal run: ${setLine("gemini")}`,
    PASTE,
    "Then node ai-answers.mjs --site <your address> --questions <file> --engines gemini shows what it would send and how many requests that is. Nothing is sent until you add --yes.",
  ],
};

// Minimal client for the Ollama running on this PC. Free and local; nothing leaves the machine.
const HOST = (process.env.OLLAMA_HOST_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const TIMEOUT_MS = 10 * 60_000; // the first answer waits for the model to load

export async function installedModels() {
  try {
    const response = await fetch(`${HOST}/api/tags`, { signal: AbortSignal.timeout(5_000) });
    return response.ok ? (await response.json()).models.map((m) => m.name) : null;
  } catch {
    return null;
  }
}

// Structured answer: `schema` is enforced by Ollama, but a cut answer can still be invalid, hence the null.
export async function ask(model, { prompt, schema, images, seed = 1, contextSize = 4096, unload = false }) {
  const response = await fetch(`${HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model, stream: false, format: schema,
      keep_alive: unload ? 0 : "5m", // frees the 6 GB card when the last question is done
      options: { temperature: 0.2, seed, num_ctx: contextSize, num_predict: 900 },
      messages: [{ role: "user", content: prompt, ...(images ? { images: images.map((i) => i.toString("base64")) } : {}) }],
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Ollama: ${body?.error ?? `HTTP ${response.status}`}`);
  try {
    return JSON.parse(body.message.content);
  } catch {
    return null;
  }
}

import { timingSafeEqual } from "node:crypto";
import { handleUpdate } from "./bot";
import { runCronTasks } from "./cron";

type Bindings = {
  BOT_TOKEN?: string;
  OWNER_ID?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  WEBHOOK_PATH?: string;
};
type WorkerContext = { waitUntil(task: Promise<unknown>): void };
type Update = Parameters<typeof handleUpdate>[0];
const MAX_BODY = 2 * 1024 * 1024;
const textEncoder = new TextEncoder();
const webhookSecretPattern = /^[A-Za-z0-9_-]{1,256}$/;

function hasBackend(env: Bindings): boolean {
  return Boolean(env.BOT_TOKEN && env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

function webhookBindingIssues(env: Bindings) {
  const required = ["BOT_TOKEN", "OWNER_ID", "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY", "TELEGRAM_WEBHOOK_SECRET"] as const;
  const missing = required.filter(name => !env[name]);
  const invalid: (typeof required)[number][] = [];
  if (env.TELEGRAM_WEBHOOK_SECRET && !webhookSecretPattern.test(env.TELEGRAM_WEBHOOK_SECRET)) {
    invalid.push("TELEGRAM_WEBHOOK_SECRET");
  }
  if (env.OWNER_ID && (!Number.isSafeInteger(Number(env.OWNER_ID)) || Number(env.OWNER_ID) <= 0)) {
    invalid.push("OWNER_ID");
  }
  return { missing, invalid };
}

function authenticated(request: Request, secret: string): boolean {
  const token = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
  if (!webhookSecretPattern.test(token)) return false;
  const provided = textEncoder.encode(token);
  const expected = textEncoder.encode(secret);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function readUpdate(request: Request): Promise<Update | Response> {
  if (Number(request.headers.get("Content-Length")) > MAX_BODY) {
    return new Response("Payload too large", { status: 413 });
  }
  if (!request.body) return new Response("Invalid JSON", { status: 400 });
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let body = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > MAX_BODY) {
        await reader.cancel();
        return new Response("Payload too large", { status: 413 });
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    const value: unknown = JSON.parse(body + decoder.decode());
    if (!value || typeof value !== "object" || !("update_id" in value) ||
        typeof value.update_id !== "number" || !Number.isSafeInteger(value.update_id)) {
      return new Response("Invalid Telegram update", { status: 400 });
    }
    return value as Update;
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  } finally {
    reader.releaseLock();
  }
}

export default {
  async fetch(request: Request, env: Bindings, ctx: WorkerContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/health" && request.method === "GET") return Response.json({ ok: true });
    // TEMPORARY: remove this route after diagnosing the production bindings.
    if (pathname === "/health/bindings" && request.method === "GET") {
      const { missing, invalid } = webhookBindingIssues(env);
      return Response.json({ ok: !missing.length && !invalid.length, missing, invalid }, {
        headers: { "Cache-Control": "no-store" },
      });
    }
    const webhookPath = env.WEBHOOK_PATH || "/telegram/webhook";
    if (pathname !== webhookPath) return new Response("Not found", { status: 404 });
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
    }

    // Never accept a webhook without Telegram's shared secret in production.
    const secret = env.TELEGRAM_WEBHOOK_SECRET;
    const { missing, invalid } = webhookBindingIssues(env);
    if (!secret || missing.length || invalid.length) {
      return new Response("Webhook not configured", { status: 503 });
    }
    if (!authenticated(request, secret)) return new Response("Unauthorized", { status: 401 });
    const update = await readUpdate(request);
    if (update instanceof Response) return update;
    ctx.waitUntil(handleUpdate(update));
    return Response.json({ ok: true });
  },

  async scheduled(_event: unknown, env: Bindings): Promise<void> {
    if (!hasBackend(env)) throw new Error("Scheduled tasks are not configured");
    await runCronTasks();
  },
};

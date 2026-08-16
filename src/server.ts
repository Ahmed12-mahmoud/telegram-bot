import "dotenv/config";
import express from "express";
import { handleUpdate } from "./bot";
import { runCronTasks } from "./cron";

const app = express();
app.use(express.json({ limit: "2mb" }));

const WEBHOOK_PATH = process.env.WEBHOOK_PATH || "/telegram/webhook";
const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || "";

app.get("/health", (_req, res) => res.json({ ok: true }));

app.post(WEBHOOK_PATH, async (req, res) => {
  if (SECRET && req.header("X-Telegram-Bot-Api-Secret-Token") !== SECRET) {
    return res.status(401).send("Unauthorized");
  }

  // أجب فورًا حتى لا يعيد تليجرام الإرسال
  res.json({ ok: true });

  try {
    await handleUpdate(req.body);
  } catch (e) {
    console.error("handleUpdate error", e);
  }
});
const WEBHOOK_URL = https://telegram-bot-1-pt8q.onrender.com${WEBHOOK_PATH};

fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/setWebhook`, {
const PORT = Number(process.env.PORT || 3000);

const WEBHOOK_URL = https://telegram-bot-1-pt8q.onrender.com${WEBHOOK_PATH};

fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/setWebhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    url: WEBHOOK_URL,
    secret_token: SECRET || undefined,
  }),
})
  .then((r) => r.json())
  .then((data) => console.log("Webhook setup:", data))
  .catch((err) => console.error("Webhook setup error:", err));

app.listen(PORT, () =>
  console.log(`Bot server listening on :${PORT}${WEBHOOK_PATH}`)
);

// مهام مجدولة كل دقيقة (فك التثبيت الموقوت)
setInterval(() => {
  runCronTasks().catch((e) => console.error("cron error", e));
}, 60_000);

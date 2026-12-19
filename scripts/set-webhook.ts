import "dotenv/config";

async function main() {
  const token = process.env.BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const input = process.argv[2];

  if (!token) throw new Error("BOT_TOKEN مفقود");
  if (!secret || !/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
    throw new Error("TELEGRAM_WEBHOOK_SECRET مفقود أو غير صالح");
  }
  let url: URL | undefined;
  try { if (input) url = new URL(input); } catch { /* Report usage below. */ }
  if (!url || url.protocol !== "https:" || url.username || url.password) {
    throw new Error("الاستخدام: npm run set-webhook -- https://your-domain.com/telegram/webhook");
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: url.href,
      secret_token: secret,
      allowed_updates: ["message", "edited_message"],
      drop_pending_updates: false,
    }),
  }).catch(() => { throw new Error("تعذّر الاتصال بواجهة Telegram"); });
  const data = await res.json().catch(() => null) as { ok?: boolean } | null;
  if (!res.ok || !data?.ok) throw new Error(`رفض Telegram إعداد الـ webhook (HTTP ${res.status})`);
  console.log("تم ربط webhook بنجاح.");
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "تعذّر ربط webhook.");
  process.exitCode = 1;
});

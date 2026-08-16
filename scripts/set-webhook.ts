import "dotenv/config";

async function main() {
  const token = process.env.BOT_TOKEN;
  const url = process.argv[2];

  if (!token) throw new Error("BOT_TOKEN مفقود");
  if (!url) {
    throw new Error(
      "الاستخدام: npm run set-webhook -- https://your-domain.com/telegram/webhook"
    );
  }

  const res = await fetch(
    "https://api.telegram.org/bot${token}/setWebhook",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        secret_token: process.env.TELEGRAM_WEBHOOK_SECRET || undefined,
        allowed_updates: ["message", "edited_message"],
        drop_pending_updates: true,
      }),
    }
  );

  console.log(await res.json());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


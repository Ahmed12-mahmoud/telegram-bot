# بوت تليجرام — نسخة مستقلة للرفع على أي سيرفر

## المتطلبات
- Node.js 18 فأحدث
- قاعدة بيانات PostgreSQL عبر Supabase (أو أي مشروع Supabase خاص بك)
- توكن بوت من @BotFather

## خطوات التشغيل

1) تثبيت الحزم:
```bash
npm install
```

2) إنشاء الجداول: نفّذ محتوى `schema.sql` على قاعدة بياناتك (SQL Editor في Supabase).

3) نسخ ملف البيئة وتعبئته:
```bash
cp .env.example .env
```
| المتغيّر | الوصف |
|---|---|
| `BOT_TOKEN` | توكن البوت من BotFather |
| `OWNER_ID` | معرّف المالك الرقمي في تليجرام |
| `SUPABASE_URL` | رابط مشروع Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | مفتاح service role (سرّي، للسيرفر فقط) |
| `PORT` | منفذ الخادم (افتراضي 3000) |
| `WEBHOOK_PATH` | مسار الويب هوك (افتراضي `/telegram/webhook`) |
| `TELEGRAM_WEBHOOK_SECRET` | نص عشوائي للتحقق من صحة الطلبات |

4) التشغيل:
```bash
npm run build && npm start     # للإنتاج
npm run dev                    # للتطوير
```

5) ربط الويب هوك (يجب أن يكون الرابط HTTPS):
```bash
npm run set-webhook -- https://your-domain.com/telegram/webhook
```

## البنية
```
src/server.ts        خادم Express + مؤقّت المهام كل دقيقة
src/bot.ts           منطق البوت بالكامل (handleUpdate)
src/cron.ts          المهام المجدولة (فك التثبيت الموقوت)
src/lib/telegram.ts  عميل Telegram Bot API
schema.sql           مخطط قاعدة البيانات
```

## ملاحظات
- الخادم يردّ على تليجرام فورًا ثم يعالج التحديث، لتفادي إعادة الإرسال.
- المهام المجدولة تعمل داخليًا كل 60 ثانية؛ إن استخدمت أكثر من نسخة (instance) شغّل المؤقّت في نسخة واحدة فقط.
- تأكد من رفع `.env` كمتغيرات بيئة على السيرفر وعدم مشاركتها.

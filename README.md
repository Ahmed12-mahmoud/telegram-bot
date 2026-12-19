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

## النشر على Cloudflare Workers

هذا المسار يشغّل البوت دون خادم Express دائم. اربط المستودع بعامل اسمه `telegram-bot`، واضبط أوامر البناء والنشر من جذر المستودع:

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`

يحدد `wrangler.jsonc` نقطة التشغيل ويجدول فحص فك التثبيت كل دقيقة. لا يلزم مجلد ملفات ثابتة. للتحقق من البناء دون نشر:

```bash
npm install
npm run build
npx wrangler deploy --dry-run
```

في **Workers & Pages → telegram-bot → Settings → Variables and Secrets**، راجع القيم على العامل نفسه، لا في بيئة البناء فقط:

| المتغير | النوع |
|---|---|
| `BOT_TOKEN` | Secret: توكن BotFather |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret: مفتاح الخادم لمشروع Supabase القائم |
| `TELEGRAM_WEBHOOK_SECRET` | Secret: نص عشوائي فريد من الأحرف الإنجليزية والأرقام و`_` و`-`، من 1 إلى 256 حرفًا |
| `OWNER_ID` | Variable: رقم حساب مالك البوت |
| `SUPABASE_URL` | Variable: رابط مشروع Supabase القائم |
| `WEBHOOK_PATH` | اختياري؛ الافتراضي `/telegram/webhook` |

لا تضع القيم السرية في GitHub أو في إعدادات `wrangler.jsonc`. لا يستخدم العامل `PORT`. للتطوير المحلي فقط استخدم `.dev.vars` أو `.env` (اختر واحدًا)، وكلاهما مستبعد من Git.

بعد أن يردّ مسار `/health` بـ `{"ok":true}` على عنوان العامل المنشور، اربط تليجرام بعنوان العامل نفسه، من جهازك. أضف `BOT_TOKEN` ونسخة مطابقة من `TELEGRAM_WEBHOOK_SECRET` إلى ملف `.env` المحلي غير المتتبّع، ثم شغّل:

```bash
npm run set-webhook -- https://telegram-bot.<your-workers-subdomain>.workers.dev/telegram/webhook
```

استخدم العنوان الفعلي الذي تعرضه لوحة Cloudflare، والمسار المطابق لـ `WEBHOOK_PATH` إن غيّرته. لا يشطب أمر الربط التحديثات المعلّقة. يرفض العامل طلبات الويب هوك دون السر المطابق، أو إذا كانت إعدادات التشغيل ناقصة. بعد الربط أرسل `/start` للبوت من حساب المالك للتحقق من الرد.

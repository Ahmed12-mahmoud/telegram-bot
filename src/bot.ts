import { createClient } from "@supabase/supabase-js";
import {
  sendMessage,
  tg,
  isChatAdmin,
  getAdmins,
  displayName,
  htmlMention,
  escapeHtml,
} from "./lib/telegram";

const OWNER_ID = Number(process.env.OWNER_ID ?? 5279675911);

function db() {
  async function testSupabase() {
  const { data, error } = await db()
    .from("mention_users")
    .select("telegram_user_id")
    .limit(1);

  console.log("SUPABASE TEST:", error ?? {
    ok: true,
    rows: data?.length ?? 0,
  });
}

testSupabase();

  console.log("SUPABASE_URL exists:", !!process.env.SUPABASE_URL);
console.log(
  "SUPABASE_SERVICE_ROLE_KEY exists:",
  !!process.env.SUPABASE_SERVICE_ROLE_KEY
);
console.log(
  "SUPABASE_SERVICE_ROLE_KEY length:",
  process.env.SUPABASE_SERVICE_ROLE_KEY?.length
);
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type TGUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  is_bot?: boolean;
};
type TGChat = { id: number; type: string; title?: string };
type TGEntity = {
  type: string;
  offset: number;
  length: number;
  user?: TGUser;
};
type TGMessage = {
  message_id: number;
  from?: TGUser;
  chat: TGChat;
  date: number;
  text?: string;
  caption?: string;
  reply_to_message?: TGMessage;
  entities?: TGEntity[];
  new_chat_members?: TGUser[];
  video_chat_started?: Record<string, unknown>;
  video_chat_ended?: { duration: number };
  photo?: Array<{ file_id: string; width: number; height: number }>;
  sticker?: { file_id: string };
  document?: { file_id: string };
  voice?: { file_id: string };
  video?: { file_id: string };
  video_note?: { file_id: string };
  animation?: { file_id: string };
  audio?: { file_id: string };
};
type TGUpdate = {
  update_id: number;
  message?: TGMessage;
  edited_message?: TGMessage;
};

// --- helpers -------------------------------------------------------

function isOwner(userId?: number) {
  return userId === OWNER_ID;
}

// Every bot reply should reply to the triggering message.
async function reply(
  chatId: number,
  sourceMsgId: number,
  text: string,
  extra: Record<string, unknown> = {},
) {
  return sendMessage(chatId, text, {
    reply_parameters: { message_id: sourceMsgId, allow_sending_without_reply: true },
    ...extra,
  });
}

// Try to find a user targeted by an admin command:
//  1. Reply target
//  2. text_mention entity (embedded user)
//  3. @username in text -> lookup in local moderation tables (best-effort)
async function resolveTarget(
  msg: TGMessage,
  chatId: number,
): Promise<TGUser | null> {
  if (msg.reply_to_message?.from) return msg.reply_to_message.from;
  const text = msg.text ?? "";
  const entities = msg.entities ?? [];
  for (const e of entities) {
    if (e.type === "text_mention" && e.user) return e.user;
  }
  const m = text.match(/@([A-Za-z][A-Za-z0-9_]{4,})/);
  if (!m) return null;
  const uname = m[1];
  const supabase = db();
  // Look in muted/banned/warnings first — display_name usually contains @username
  const tables = ["muted_users", "banned_users", "warnings"] as const;
  for (const t of tables) {
    const { data } = await supabase
      .from(t)
      .select("telegram_user_id, display_name")
      .eq("chat_id", chatId)
      .ilike("display_name", `%@${uname}%`)
      .limit(1);
    if (data && data.length > 0) {
      return {
        id: data[0].telegram_user_id as number,
        username: uname,
        first_name: (data[0].display_name as string) ?? undefined,
      };
    }
  }
  // mention_users table (may have telegram_user_id)
  const lookup = async () => {
   const { data } = await supabase
  .from("mention_users")
  .select("telegram_user_id, first_name, username")
  .limit(1); 
    if (data && data.length > 0 && data[0].telegram_user_id) {
      return {
        id: data[0].telegram_user_id as number,
        username: (data[0].username as string) ?? uname,
        first_name: (data[0].first_name as string) ?? undefined,
      } as TGUser;
    }
    return null;
  };
  const first = await lookup();
  if (first) return first;
  // Fallback: refresh admin roster (covers admins/owners who never spoke)
  await cacheAdmins(chatId);
  return await lookup();
}

function targetUsernameFromText(msg: TGMessage) {
  const text = msg.text ?? "";
  return text.match(/@([A-Za-z][A-Za-z0-9_]{4,})/)?.[1] ?? null;
}

// Cache one telegram user in mention_users so later @username commands resolve
// to their numeric id even if they never spoke after the bot joined.
async function cacheUser(u?: TGUser | null) {
  if (!u || u.is_bot || !u.username) return;
  try {
    await db()
      .from("mention_users")
      .upsert(
        {
          telegram_user_id: u.id,
          username: u.username,
          username_lower: u.username.toLowerCase(),
          first_name: u.first_name ?? ("@" + u.username),
        },
        { onConflict: "username_lower" },
      );
  } catch (e) {
    console.error("cacheUser failed", e);
  }
}

// Refresh cache from the group's admin roster — cheap and covers admins/owners
// who haven't spoken yet.
async function cacheAdmins(chatId: number) {
  try {
    const admins = await getAdmins(chatId);
    for (const a of admins) await cacheUser(a.user);
  } catch (e) {
    console.error("cacheAdmins failed", e);
  }
}

async function replyTargetNotResolved(chatId: number, msgId: number, msg: TGMessage) {
  const username = targetUsernameFromText(msg);
  if (username) {
    await reply(
      chatId,
      msgId,
      `مش قادر أحدد صاحب @${username}.\n\nTelegram ما بيبعتش رقم المستخدم مع اليوزر فقط، حتى لو كان في الجروب.\nالحل: رد على أي رسالة ليه واكتب الأمر، أو خلّيه يكتب أي رسالة مرة واحدة بعد إضافة البوت، وبعدها الأمر هيشتغل بـ @اليوزر عادي.`,
    );
    return;
  }
  await reply(chatId, msgId, "قم بالرد على رسالة المستخدم أو أضف @اليوزر.");
}

// Normalize Arabic text: strip leading "ال" from words, collapse whitespace,
// remove common diacritics/tatweel. Lets us accept "فك كتم" == "فك الكتم"
// and "حذف انذار" == "حذف الإنذار".
function normalizeAr(s: string) {
  return s
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "") // diacritics + tatweel
    .replace(/[إأآا]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => (w.length > 2 && w.startsWith("ال") ? w.slice(2) : w))
    .join(" ");
}

// Match a command that may optionally be followed by args (e.g. @username).
// Compares on normalized Arabic so users can drop the leading "ال".
function isCmd(text: string, cmd: string) {
  const nt = normalizeAr(text);
  const nc = normalizeAr(cmd);
  if (nt === nc) return true;
  return nt.startsWith(nc + " ");
}

async function isTargetAdmin(chatId: number, user: TGUser) {
  if (isOwner(user.id)) return true;
  return await isChatAdmin(chatId, user.id);
}

function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} ساعة`);
  if (m > 0) parts.push(`${m} دقيقة`);
  if (s > 0 || parts.length === 0) parts.push(`${s} ثانية`);
  return parts.join(" ");
}

async function sendInChunks(
  chatId: number,
  sourceMsgId: number,
  items: string[],
  chunkSize: number,
  extra: Record<string, unknown> = {},
) {
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    await reply(chatId, sourceMsgId, slice.join("\n"), extra);
  }
}

function parsePinDuration(text: string): { label: string; seconds: number } | null {
  // ثبت 1 د | ثبت 1 س | ثبت 3 ي
  const m = text.trim().match(/^ثبت\s+(\d+)\s*([دسي])$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  const unit = m[2];
  const seconds =
    unit === "د" ? n * 60 : unit === "س" ? n * 3600 : n * 86400;
  return { label: `${n} ${unit}`, seconds };
}

// --- DM (owner-only) handlers -------------------------------------

async function handlePrivate(msg: TGMessage) {
  const from = msg.from;
  if (!from || !isOwner(from.id)) {
    if (from) {
      await sendMessage(msg.chat.id, "⛔ هذا البوت خاص بالمالك فقط.");
    }
    return;
  }
  const text = (msg.text ?? "").trim();
  const supabase = db();

  // Check pending state (waiting for a forwarded user / contact)
  const { data: state } = await supabase
    .from("bot_state")
    .select("awaiting")
    .eq("telegram_user_id", from.id)
    .maybeSingle();

  if (state?.awaiting === "add_user") {
    // Accept one or more @username values (space or newline separated)
    const usernames = Array.from(text.matchAll(/@?([A-Za-z][A-Za-z0-9_]{4,})/g)).map(
      (m) => m[1],
    );
    if (usernames.length === 0) {
      await sendMessage(
        msg.chat.id,
        "أرسل اليوزر الخاص بالمستخدم بهذا الشكل: @username\nيمكنك إرسال أكثر من يوزر مفصولين بمسافة.",
      );
      return;
    }
    // إزالة التكرار داخل نفس الرسالة
    const unique = Array.from(
      new Map(usernames.map((u) => [u.toLowerCase(), u])).values(),
    );
   const rows = unique.map((u) => ({
  username: u,
  username_lower: u.toLowerCase(),
  first_name: "@" + u,
}));

    // الحفظ على دفعات لدعم أعداد كبيرة من اليوزرات
    const CHUNK = 200;
    let saved = 0;
    let lastError: string | null = null;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const slice = rows.slice(i, i + CHUNK);
      const { error } = await supabase
        .from("mention_users")
        .upsert(slice, { onConflict: "username_lower", ignoreDuplicates: false });
      if (error) {
        lastError = error.message;
        // محاولة احتياطية: إدخال كل صف على حدة لتجاوز الصفوف المتعارضة
        for (const row of slice) {
          const { error: rowErr } = await supabase
            .from("mention_users")
            .upsert(row, { onConflict: "username_lower" });
          if (!rowErr) saved += 1;
        }
      } else {
        saved += slice.length;
      }
    }

    if (saved === 0) {
      await sendMessage(
        msg.chat.id,
        "تعذّر الحفظ حالياً" + (lastError ? ": " + lastError : "."),
      );
      return;
    }

    const preview = unique.slice(0, 30).map((u) => "• @" + u).join("\n");
    await sendMessage(
      msg.chat.id,
      `✅ تم تسجيل ${saved} مستخدماً:\n${preview}` +
        (unique.length > 30 ? `\n… و${unique.length - 30} غيرهم.` : "") +
        "\n\nيمكنك متابعة إرسال المزيد من اليوزرات، أو /list للعرض.",
    );
    return;
  }

  if (text === "/start") {
    await sendMessage(
      msg.chat.id,
      [
        "👋 أهلاً بك يا مالك.",
        "",
        "هذا البوت يساعدك في إدارة المجموعة ومنشنة الأعضاء المسجّلين.",
        "",
        "الآن أرسل لي اليوزر الخاص بالشخص الذي تريد إضافته للمنشن بهذا الشكل:",
        "@username",
        "",
        "يمكنك إرسال عدة يوزرات في رسالة واحدة مفصولين بمسافة.",
        "",
        "بعد ذلك أضِفني إلى المجموعة كمشرف، وسيعمل الأمر @all و@admin وكل أوامر الإدارة تلقائياً.",
        "",
        "استخدم /add لإضافة مستخدم جديد في أي وقت.",
        "استخدم /list لعرض المسجّلين.",
      ].join("\n"),
    );
    await supabase
      .from("bot_state")
      .upsert({ telegram_user_id: from.id, awaiting: "add_user", updated_at: new Date().toISOString() });
    return;
  }

  if (text === "/add") {
    await supabase
      .from("bot_state")
      .upsert({ telegram_user_id: from.id, awaiting: "add_user", updated_at: new Date().toISOString() });
    await sendMessage(
      msg.chat.id,
      "أرسل الآن اليوزر الخاص بالمستخدم بهذا الشكل: @username\nيمكنك إرسال أكثر من يوزر في نفس الرسالة.",
    );
    return;
  }

  if (text === "/list") {
    const { data: list } = await supabase
      .from("mention_users")
      .select("first_name, username, telegram_user_id")
      .order("created_at", { ascending: true });
    if (!list || list.length === 0) {
      await sendMessage(msg.chat.id, "لا يوجد مستخدمون مسجّلون بعد.");
      return;
    }
    const lines = list.map((u, i) => `${i + 1}. @${u.username ?? "—"}`);
    await sendMessage(msg.chat.id, `👥 المسجّلون (${list.length}):\n\n${lines.join("\n")}`);
    return;
  }

  if (text.startsWith("/remove")) {
    const parts = text.split(/\s+/);
    const raw = (parts[1] ?? "").replace(/^@/, "").toLowerCase();
    if (!raw) {
      await sendMessage(msg.chat.id, "الاستخدام: /remove @username");
      return;
    }
    await supabase.from("mention_users").delete().eq("username_lower", raw);
    await sendMessage(msg.chat.id, `✅ تم حذف @${raw} من قائمة المنشن.`);
    return;
  }

  await sendMessage(
    msg.chat.id,
    "الأوامر المتاحة:\n/start – بدء\n/add – إضافة مستخدم للمنشن\n/list – عرض المسجّلين\n/remove <id> – حذف مستخدم",
  );
}

// --- Group handlers -----------------------------------------------

const MUTE_PERMS = {
  can_send_messages: false,
  can_send_audios: false,
  can_send_documents: false,
  can_send_photos: false,
  can_send_videos: false,
  can_send_video_notes: false,
  can_send_voice_notes: false,
  can_send_polls: false,
  can_send_other_messages: false,
  can_add_web_page_previews: false,
};
const OPEN_PERMS = {
  can_send_messages: true,
  can_send_audios: true,
  can_send_documents: true,
  can_send_photos: true,
  can_send_videos: true,
  can_send_video_notes: true,
  can_send_voice_notes: true,
  can_send_polls: true,
  can_send_other_messages: true,
  can_add_web_page_previews: true,
};

const ADMIN_COMMAND_KEYWORDS = [
  "انذار",
  "حذف انذار",
  "حظر",
  "فك الحظر",
  "كتم",
  "فك الكتم",
  "المكتومين",
  "قفل الدردشه",
  "قفل الدردشة",
  "فتح الدردشه",
  "فتح الدردشة",
  "إضافه رد",
  "إضافة رد",
  "حذف رد",
  "اضافه ختمه",
  "اضافة ختمة",
  "إضافه ختمه",
  "إضافة ختمة",
  "حذف ختمه",
  "حذف ختمة",
];

function mediaFrom(msg: TGMessage): { media_type: string; file_id: string } | null {
  if (msg.sticker) return { media_type: "sticker", file_id: msg.sticker.file_id };
  if (msg.photo && msg.photo.length) {
    const largest = msg.photo[msg.photo.length - 1];
    return { media_type: "photo", file_id: largest.file_id };
  }
  if (msg.animation) return { media_type: "animation", file_id: msg.animation.file_id };
  if (msg.video) return { media_type: "video", file_id: msg.video.file_id };
  if (msg.video_note) return { media_type: "video_note", file_id: msg.video_note.file_id };
  if (msg.voice) return { media_type: "voice", file_id: msg.voice.file_id };
  if (msg.audio) return { media_type: "audio", file_id: msg.audio.file_id };
  if (msg.document) return { media_type: "document", file_id: msg.document.file_id };
  return null;
}

async function sendCustomReply(
  chatId: number,
  sourceMsgId: number,
  row: { response: string | null; media_type: string | null; file_id: string | null },
) {
  const replyParams = {
    reply_parameters: { message_id: sourceMsgId, allow_sending_without_reply: true },
  };
  if (row.media_type && row.file_id) {
    const methodMap: Record<string, string> = {
      sticker: "sendSticker",
      photo: "sendPhoto",
      animation: "sendAnimation",
      video: "sendVideo",
      video_note: "sendVideoNote",
      voice: "sendVoice",
      audio: "sendAudio",
      document: "sendDocument",
    };
    const method = methodMap[row.media_type];
    if (method) {
      const fieldMap: Record<string, string> = {
        sendSticker: "sticker",
        sendPhoto: "photo",
        sendAnimation: "animation",
        sendVideo: "video",
        sendVideoNote: "video_note",
        sendVoice: "voice",
        sendAudio: "audio",
        sendDocument: "document",
      };
      const body: Record<string, unknown> = {
        chat_id: chatId,
        [fieldMap[method]]: row.file_id,
        ...replyParams,
      };
      if (row.response) body.caption = row.response;
      await tg(method, body);
      return;
    }
  }
  if (row.response) {
    await sendMessage(chatId, row.response, replyParams);
  }
}

async function handleGroup(msg: TGMessage) {
  const chatId = msg.chat.id;
  const msgId = msg.message_id;

  if (msg.video_chat_started) {
    await db().from("active_calls").upsert({ chat_id: chatId, started_at: new Date().toISOString() });
    await reply(chatId, msgId, "- تم بدء المكالمة .");
    return;
  }
  if (msg.video_chat_ended) {
    const seconds = msg.video_chat_ended.duration;
    await db().from("active_calls").delete().eq("chat_id", chatId);
    await reply(chatId, msgId, `- تم إغلاق المكالمة ومدتها:\n\n⌯ ${formatDuration(seconds)} .`);
    return;
  }

  if (!msg.from) return;
  const from = msg.from;
  const text = (msg.text ?? "").trim();
  const replied = msg.reply_to_message;
  const isAdminHere = isOwner(from.id) || (await isChatAdmin(chatId, from.id));

  // Remember every speaker's telegram_user_id so later "@username" mentions resolve.
  await cacheUser(from);
  if (msg.reply_to_message?.from) await cacheUser(msg.reply_to_message.from);
  if (msg.new_chat_members) {
    for (const u of msg.new_chat_members) await cacheUser(u);
  }
  // When an admin issues a command that targets @username, refresh the admin
  // roster first so admin/owner targets resolve without needing them to speak.
  if (isAdminHere && /@[A-Za-z][A-Za-z0-9_]{4,}/.test(text)) {
    await cacheAdmins(chatId);
  }

  // ---- Stateful add/delete-reply flow (admin-only). Runs BEFORE text check
  //      so media replies (sticker/photo/etc.) can be captured as responses.
  if (isAdminHere) {
    const supabase = db();
    const { data: st } = await supabase
      .from("bot_state")
      .select("awaiting")
      .eq("telegram_user_id", from.id)
      .maybeSingle();
    const awaiting = st?.awaiting ?? "";

    // Cancel any in-progress creation with "إلغاء"
    if (awaiting && text === "إلغاء") {
      await supabase.from("bot_state").delete().eq("telegram_user_id", from.id);
      await reply(chatId, msgId, "❎ تم إلغاء العملية.");
      return;
    }

    if (awaiting.startsWith(`add_reply_trigger:${chatId}`)) {
      const trig = text;
      if (!trig) {
        await reply(chatId, msgId, "أرسل كلمة صحيحة كاسم للرد. (أو أرسل إلغاء)");
        return;
      }
      // Reject duplicates
      const { data: existing } = await supabase
        .from("custom_replies")
        .select("id")
        .eq("chat_id", chatId)
        .eq("trigger_lower", trig.toLowerCase())
        .maybeSingle();
      if (existing) {
        await supabase.from("bot_state").delete().eq("telegram_user_id", from.id);
        await reply(chatId, msgId, `⚠️ الرد "${trig}" موجود مسبقاً. لا يمكن إضافته مرة أخرى.`);
        return;
      }
      await supabase.from("bot_state").upsert({
        telegram_user_id: from.id,
        awaiting: `add_reply_response:${chatId}:${trig}`,
        updated_at: new Date().toISOString(),
      });
      await reply(chatId, msgId, "ما هو ردك؟ (نص، صورة، ملصق، أو ملف — أو أرسل إلغاء)");
      return;
    }

    if (awaiting.startsWith(`add_reply_response:${chatId}:`)) {
      const trig = awaiting.slice(`add_reply_response:${chatId}:`.length);
      const media = mediaFrom(msg);
      const responseText = (msg.text ?? msg.caption ?? "").trim();
      if (!media && !responseText) {
        await reply(chatId, msgId, "أرسل نص الرد أو صورة/ملصق/ملف. (أو إلغاء)");
        return;
      }
      const { error } = await supabase.from("custom_replies").insert({
        chat_id: chatId,
        trigger: trig,
        trigger_lower: trig.toLowerCase(),
        response: responseText || null,
        media_type: media?.media_type ?? null,
        file_id: media?.file_id ?? null,
        created_by: from.id,
      });
      await supabase.from("bot_state").delete().eq("telegram_user_id", from.id);
      if (error) {
        await reply(chatId, msgId, "حدث خطأ أثناء الحفظ: " + error.message);
        return;
      }
      await reply(chatId, msgId, `✅ تم إضافة الرد على كلمة: ${trig}`);
      return;
    }

    if (awaiting === `del_reply:${chatId}` && text) {
      const trig = text.toLowerCase();
      await supabase.from("custom_replies").delete().eq("chat_id", chatId).eq("trigger_lower", trig);
      await supabase.from("bot_state").delete().eq("telegram_user_id", from.id);
      await reply(chatId, msgId, `✅ تم حذف الرد: ${text}`);
      return;
    }

    if (text === "إضافه رد" || text === "إضافة رد") {
      await supabase.from("bot_state").upsert({
        telegram_user_id: from.id,
        awaiting: `add_reply_trigger:${chatId}`,
        updated_at: new Date().toISOString(),
      });
      await reply(chatId, msgId, "ما هو اسم الرد؟ (أو أرسل إلغاء)");
      return;
    }

    if (text === "حذف رد") {
      await supabase.from("bot_state").upsert({
        telegram_user_id: from.id,
        awaiting: `del_reply:${chatId}`,
        updated_at: new Date().toISOString(),
      });
      await reply(chatId, msgId, "أرسل اسم الرد المراد حذفه. (أو إلغاء)");
      return;
    }
  }

  if (!text) return;

  // ---- Custom reply lookup (anyone triggers) ----
  {
    const { data: cr } = await db()
      .from("custom_replies")
      .select("response, media_type, file_id")
      .eq("chat_id", chatId)
      .eq("trigger_lower", text.toLowerCase())
      .maybeSingle();
    if (cr && (cr.response || cr.file_id)) {
      await sendCustomReply(chatId, msgId, cr);
      return;
    }
  }

  // ---- @all — admins only ----
  if (text === "@all" || text.startsWith("@all ") || text.startsWith("@all\n")) {
    if (!isAdminHere) {
      await reply(chatId, msgId, "هذا الأمر غير مخصص للأعضاء");
      return;
    }
    const { data: users } = await db()
      .from("mention_users")
      .select("telegram_user_id, first_name, username");
    if (!users || users.length === 0) {
      await reply(chatId, msgId, "لا يوجد مستخدمون مسجّلون بعد.");
      return;
    }
    const mentions = users.filter((u) => u.username).map((u) => "@" + u.username);
    if (mentions.length === 0) {
      await reply(chatId, msgId, "لا يوجد مستخدمون مسجّلون بيوزر صالح.");
      return;
    }
    await sendInChunks(chatId, msgId, mentions, 6);

    // Wait 5 seconds then send the reader/listener poll and pin it.
    await new Promise((r) => setTimeout(r, 5000));
    const pollRes = await tg("sendPoll", {
      chat_id: chatId,
      question: "قارئ ام مستمع",
      options: ["قارئ", "مستمع"],
      is_anonymous: false,
      allows_multiple_answers: false,
      type: "regular",
    });
    const pollMsg = (pollRes.result as { message_id?: number } | undefined)?.message_id;
    if (pollMsg) {
      await tg("pinChatMessage", {
        chat_id: chatId,
        message_id: pollMsg,
        disable_notification: false,
      });
      await db().from("scheduled_unpins").insert({
        chat_id: chatId,
        message_id: pollMsg,
        unpin_at: new Date(Date.now() + 3600 * 1000).toISOString(),
      });
    }
    return;
  }

  // ---- @admin — mention chat admins ----
  if (text === "@admin" || text.startsWith("@admin ") || text.startsWith("@admin\n")) {
    const admins = await getAdmins(chatId);
    const mentions = admins.filter((a) => !a.user.is_bot).map((a) => `الأدمن ${htmlMention(a.user)}`);
    if (mentions.length === 0) {
      await reply(chatId, msgId, "لا يوجد مشرفون قابلون للمنشن.");
      return;
    }
    await sendInChunks(chatId, msgId, mentions, 4, { parse_mode: "HTML" });
    return;
  }

  // ---- الردود — everyone (copyable) ----
  if (text === "الردود") {
    const { data: crs } = await db()
      .from("custom_replies")
      .select("trigger")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });
    const items = ["@admin", "عدد الختمات", ...((crs ?? []).map((r) => r.trigger as string))];
    const lines = items.map((t, i) => `${i + 1}. <code>${escapeHtml(t)}</code>`);
    await reply(chatId, msgId, "📋 قائمة الردود:\n\n" + lines.join("\n"), { parse_mode: "HTML" });
    return;
  }

  // ---- الأوامر — admin-only, copyable ----
  if (text === "الأوامر") {
    if (!isAdminHere) {
      await reply(chatId, msgId, "هذا الأمر غير مخصص للأعضاء");
      return;
    }
    const cmds = [
      "انذار",
      "حذف انذار",
      "حظر",
      "فك الحظر",
      "كتم",
      "المكتومين",
      "فك الكتم",
      "قفل الدردشه",
      "فتح الدردشه",
      "@all",
      "إضافه رد",
      "حذف رد",
      "اضافه ختمه",
      "حذف ختمه",
      "حذف 10",
    ];
    const lines = cmds.map((c, i) => `${i + 1}. <code>${escapeHtml(c)}</code>`);
    await reply(chatId, msgId, "📋 قائمة الأوامر للأدمن:\n\n" + lines.join("\n"), { parse_mode: "HTML" });
    return;
  }

  // ---- Non-admin using an admin command ----
  const isAdminCmd = ADMIN_COMMAND_KEYWORDS.some((k) => isCmd(text, k));

  // ---- عدد الختمات — everyone ----
  if (text === "عدد الختمات" || text === "عدد الختمه" || text === "عدد الختمة") {
    const { data: row } = await db()
      .from("khatmat_counters")
      .select("count")
      .eq("chat_id", chatId)
      .maybeSingle();
    const c = row?.count ?? 0;
    await reply(chatId, msgId, `📖 عدد الختمات الحاليه ${c}`);
    return;
  }

  if (!isAdminHere) {
    if (isAdminCmd) await reply(chatId, msgId, "هذا الأمر غير مخصص للأعضاء");
    return;
  }

  // ---- عدد الختمات — everyone reached here as admin; count check moved below is fine ----
  // (handled after so both admins and members can call it — see block below)

  // ---- اضافه/حذف ختمه — admin ----
  if (
    text === "اضافه ختمه" || text === "اضافة ختمة" ||
    text === "إضافه ختمه" || text === "إضافة ختمة"
  ) {
    const supabase = db();
    const { data: row } = await supabase
      .from("khatmat_counters")
      .select("count")
      .eq("chat_id", chatId)
      .maybeSingle();
    const next = (row?.count ?? 0) + 1;
    await supabase.from("khatmat_counters").upsert(
      { chat_id: chatId, count: next, updated_at: new Date().toISOString() },
      { onConflict: "chat_id" },
    );
    await reply(chatId, msgId, `✅ تم إضافة ختمة. العدد الحالي: ${next}`);
    return;
  }

  if (text === "حذف ختمه" || text === "حذف ختمة") {
    const supabase = db();
    const { data: row } = await supabase
      .from("khatmat_counters")
      .select("count")
      .eq("chat_id", chatId)
      .maybeSingle();
    const cur = row?.count ?? 0;
    if (cur === 0) {
      await reply(chatId, msgId, "لا يوجد ختمات لحذفها. العدد الحالي: 0");
      return;
    }
    const next = cur - 1;
    await supabase.from("khatmat_counters").upsert(
      { chat_id: chatId, count: next, updated_at: new Date().toISOString() },
      { onConflict: "chat_id" },
    );
    await reply(chatId, msgId, `✅ تم حذف ختمة. العدد الحالي: ${next}`);
    return;
  }

  // ---- Moderation commands ----
  if (isCmd(text, "حظر")) {
    const target = await resolveTarget(msg, chatId);
    if (!target) {
      await replyTargetNotResolved(chatId, msgId, msg);
      return;
    }
    if (await isTargetAdmin(chatId, target)) {
      await reply(chatId, msgId, "لا يمكن حظر أدمن.");
      return;
    }
    await tg("banChatMember", { chat_id: chatId, user_id: target.id });
    await db().from("banned_users").upsert(
      { chat_id: chatId, telegram_user_id: target.id, display_name: displayName(target) },
      { onConflict: "chat_id,telegram_user_id" },
    );
    await reply(chatId, msgId, `تم حظر المستخدم ${displayName(target)}`);
    return;
  }

  if (isCmd(text, "فك الحظر")) {
    const target = await resolveTarget(msg, chatId);
    if (!target) {
      await replyTargetNotResolved(chatId, msgId, msg);
      return;
    }
    const { data: banned } = await db()
      .from("banned_users")
      .select("telegram_user_id")
      .eq("chat_id", chatId)
      .eq("telegram_user_id", target.id)
      .maybeSingle();
    if (!banned) {
      await reply(chatId, msgId, `المستخدم ${displayName(target)} ليس محظوراً.`);
      return;
    }
    await tg("unbanChatMember", { chat_id: chatId, user_id: target.id, only_if_banned: true });
    await db().from("banned_users").delete().eq("chat_id", chatId).eq("telegram_user_id", target.id);
    await reply(chatId, msgId, `تم فك حظر ${displayName(target)}`);
    return;
  }

  if (isCmd(text, "كتم")) {
    const target = await resolveTarget(msg, chatId);
    if (!target) {
      await replyTargetNotResolved(chatId, msgId, msg);
      return;
    }
    if (await isTargetAdmin(chatId, target)) {
      await reply(chatId, msgId, "لا يمكن كتم أدمن.");
      return;
    }
    await tg("restrictChatMember", { chat_id: chatId, user_id: target.id, permissions: MUTE_PERMS });
    await db().from("muted_users").upsert(
      { chat_id: chatId, telegram_user_id: target.id, display_name: displayName(target) },
      { onConflict: "chat_id,telegram_user_id" },
    );
    await reply(chatId, msgId, `تم كتم المستخدم ${displayName(target)}`);
    return;
  }

  if (isCmd(text, "فك الكتم")) {
    const target = await resolveTarget(msg, chatId);
    if (!target) {
      await replyTargetNotResolved(chatId, msgId, msg);
      return;
    }
    const { data: muted } = await db()
      .from("muted_users")
      .select("telegram_user_id")
      .eq("chat_id", chatId)
      .eq("telegram_user_id", target.id)
      .maybeSingle();
    if (!muted) {
      await reply(chatId, msgId, `المستخدم ${displayName(target)} ليس مكتوماً.`);
      return;
    }
    await tg("restrictChatMember", { chat_id: chatId, user_id: target.id, permissions: OPEN_PERMS });
    await db().from("muted_users").delete().eq("chat_id", chatId).eq("telegram_user_id", target.id);
    await reply(chatId, msgId, `تم فك كتم ${displayName(target)}`);
    return;
  }

  if (text === "المكتومين") {
    const { data: list } = await db()
      .from("muted_users")
      .select("display_name, telegram_user_id")
      .eq("chat_id", chatId);
    if (!list || list.length === 0) {
      await reply(chatId, msgId, "لا يوجد مكتومون في هذه المجموعة.");
      return;
    }
    const lines = list.map((u, i) => `${i + 1}. ${u.display_name || "#" + u.telegram_user_id}`);
    await reply(chatId, msgId, `🔇 قائمة المكتومين (${list.length}):\n\n${lines.join("\n")}`);
    return;
  }

  if (isCmd(text, "انذار")) {
    const target = await resolveTarget(msg, chatId);
    if (!target) {
      await replyTargetNotResolved(chatId, msgId, msg);
      return;
    }
    if (await isTargetAdmin(chatId, target)) {
      await reply(chatId, msgId, "لا يمكن إنذار أدمن.");
      return;
    }
    const supabase = db();
    const { data: existing } = await supabase
      .from("warnings")
      .select("count")
      .eq("chat_id", chatId)
      .eq("telegram_user_id", target.id)
      .maybeSingle();
    const nextCount = Math.min(3, (existing?.count ?? 0) + 1);
    await supabase.from("warnings").upsert(
      {
        chat_id: chatId,
        telegram_user_id: target.id,
        display_name: displayName(target),
        count: nextCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "chat_id,telegram_user_id" },
    );
    await reply(
      chatId,
      msgId,
      `🚨الإنذار [${nextCount}/3] لـ(${displayName(target)})، التزم بقوانين المجموعة وإلا ستُقيَّد بعد الإنذار الثالث.`,
    );
    if (nextCount >= 3) {
      await tg("restrictChatMember", { chat_id: chatId, user_id: target.id, permissions: MUTE_PERMS });
      await supabase.from("muted_users").upsert(
        { chat_id: chatId, telegram_user_id: target.id, display_name: displayName(target) },
        { onConflict: "chat_id,telegram_user_id" },
      );
      await reply(chatId, msgId, `تم كتم المستخدم ${displayName(target)} لبلوغه 3 إنذارات.`);
    }
    return;
  }

  if (isCmd(text, "حذف انذار")) {
    const target = await resolveTarget(msg, chatId);
    if (!target) {
      await replyTargetNotResolved(chatId, msgId, msg);
      return;
    }
    const supabase = db();
    const { data: existing } = await supabase
      .from("warnings")
      .select("count")
      .eq("chat_id", chatId)
      .eq("telegram_user_id", target.id)
      .maybeSingle();
    if (!existing || (existing.count ?? 0) === 0) {
      await reply(chatId, msgId, `المستخدم ${displayName(target)} ليس لديه إنذارات.`);
      return;
    }
    const next = Math.max(0, (existing.count ?? 0) - 1);
    if (next === 0) {
      await supabase.from("warnings").delete().eq("chat_id", chatId).eq("telegram_user_id", target.id);
    } else {
      await supabase
        .from("warnings")
        .update({ count: next, updated_at: new Date().toISOString() })
        .eq("chat_id", chatId)
        .eq("telegram_user_id", target.id);
    }
    await reply(
      chatId,
      msgId,
      `تم إزالة إنذار من العضو ${htmlMention(target)}،\nأصبح عدد إنذاراته [${next}/3].`,
      { parse_mode: "HTML" },
    );
    return;
  }

  if (text === "قفل الدردشه" || text === "قفل الدردشة") {
    // Ensure the bot owner is exempt from the lock by promoting him to admin
    // first (Telegram's chat-wide restrictions only apply to non-admins).
    await tg("promoteChatMember", {
      chat_id: chatId,
      user_id: OWNER_ID,
      is_anonymous: false,
      can_manage_chat: true,
      can_delete_messages: true,
      can_manage_video_chats: true,
      can_restrict_members: true,
      can_promote_members: false,
      can_change_info: true,
      can_invite_users: true,
      can_pin_messages: true,
    });
    await tg("setChatPermissions", { chat_id: chatId, permissions: MUTE_PERMS });
    await reply(chatId, msgId, "-› تم قفل الدردشة\n\n-تواصل مع أحد المشرفين للضرورة");
    return;
  }

  if (text === "فتح الدردشه" || text === "فتح الدردشة") {
    await tg("setChatPermissions", { chat_id: chatId, permissions: OPEN_PERMS });
    await reply(chatId, msgId, "تم فتح الدردشة");
    return;
  }

  // ---- حذف N — delete last N messages (admin) ----
  {
    // Reply + "حذف" alone → delete the replied-to message
    if ((text === "حذف" || text === "حذف الرساله" || text === "حذف الرسالة") && replied) {
      await tg("deleteMessage", { chat_id: chatId, message_id: replied.message_id });
      await tg("deleteMessage", { chat_id: chatId, message_id: msgId });
      return;
    }
    const normalized = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    const m = /^حذف\s+(\d{1,3})$/.exec(normalized);
    if (m) {
      const n = Math.min(100, Math.max(1, parseInt(m[1], 10)));
      // Delete the command message itself, then walk backwards from the
      // previous message id. Telegram has no "get history" endpoint for bots,
      // so we probe consecutive ids and ignore failures (already-deleted /
      // service messages).
      await tg("deleteMessage", { chat_id: chatId, message_id: msgId });
      let deleted = 0;
      let id = msgId - 1;
      let attempts = 0;
      const maxAttempts = n * 5 + 20;
      while (deleted < n && attempts < maxAttempts && id > 0) {
        const res = await tg("deleteMessage", { chat_id: chatId, message_id: id });
        if (res.ok) deleted++;
        id--;
        attempts++;
      }
      return;
    }
  }

  // pin: ثبت 1 د | ثبت 1 س | ثبت 1 ي (auto-unpin after duration)
  const pin = parsePinDuration(text);
  if (pin) {
    if (!replied) {
      await reply(chatId, msgId, "قم بالرد على الرسالة التي تريد تثبيتها.");
      return;
    }
    await tg("pinChatMessage", {
      chat_id: chatId,
      message_id: replied.message_id,
      disable_notification: false,
    });
    const unpinAt = new Date(Date.now() + pin.seconds * 1000).toISOString();
    await db().from("scheduled_unpins").insert({
      chat_id: chatId,
      message_id: replied.message_id,
      unpin_at: unpinAt,
    });
    await reply(chatId, msgId, `📌 تم تثبيت الرسالة لمدة ${pin.label}`);
    return;
  }

}

// --- Route ---------------------------------------------------------

export async function handleUpdate(update: TGUpdate) {
  const msg = update.message ?? update.edited_message;
  if (!msg) return;
  try {
    if (msg.chat.type === "private") {
      await handlePrivate(msg);
    } else {
      await handleGroup(msg);
    }
  } catch (err) {
    console.error("webhook error", err);
  }
}

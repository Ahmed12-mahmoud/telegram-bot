import { createClient } from "@supabase/supabase-js";
import { tg } from "./lib/telegram";

function db() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function processDueUnpins() {
  const supabase = db();
  const nowIso = new Date().toISOString();
  const { data } = await supabase
    .from("scheduled_unpins")
    .select("id, chat_id, message_id")
    .lte("unpin_at", nowIso);
  let done = 0;
  for (const row of data ?? []) {
    try {
      const res = await tg("unpinChatMessage", {
        chat_id: row.chat_id,
        message_id: row.message_id,
      });
      if (res?.ok === false) {
        console.error("unpin rejected", row.chat_id, row.message_id, res.description);
      } else {
        done++;
      }
    } catch (e) {
      console.error("unpin failed", e);
    }
    await supabase.from("scheduled_unpins").delete().eq("id", row.id);
  }
  return done;
}

export async function runCronTasks() {
  const unpins = await processDueUnpins();
  return { ok: true, unpins };
}


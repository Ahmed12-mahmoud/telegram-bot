// Telegram Bot API client (direct, using BOT_TOKEN).

function apiUrl(method: string) {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new Error("BOT_TOKEN is not configured");
  return `https://api.telegram.org/bot${token}/${method}`;
}

export async function tg(method: string, body: Record<string, unknown> = {}) {
  const res = await fetch(apiUrl(method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || (data && data.ok === false)) {
    console.error(`Telegram ${method} failed`, res.status, data);
  }
  return data as { ok?: boolean; result?: unknown; description?: string };
}

export async function sendMessage(
  chatId: number,
  text: string,
  extra: Record<string, unknown> = {},
) {
  return tg("sendMessage", { chat_id: chatId, text, ...extra });
}

export async function isChatAdmin(chatId: number, userId: number): Promise<boolean> {
  const res = await tg("getChatMember", { chat_id: chatId, user_id: userId });
  const status = (res.result as { status?: string } | undefined)?.status;
  return status === "administrator" || status === "creator";
}

export async function getAdmins(chatId: number) {
  const res = await tg("getChatAdministrators", { chat_id: chatId });
  return (
    (res.result as Array<{
      user: { id: number; first_name?: string; username?: string; is_bot?: boolean };
    }> | undefined) ?? []
  );
}

export function displayName(user: {
  first_name?: string;
  last_name?: string;
  username?: string;
  id: number;
}) {
  return (
    [user.first_name, user.last_name].filter(Boolean).join(" ").trim() ||
    (user.username ? "@" + user.username : `#${user.id}`)
  );
}

export function htmlMention(user: {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}) {
  const name = escapeHtml(displayName(user));
  return `<a href="tg://user?id=${user.id}">${name}</a>`;
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

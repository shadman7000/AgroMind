import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { translateChatMessages } from "@/lib/agents/chat";
import type { AgentLocale } from "@/lib/agents/types";

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let locale: AgentLocale;
  let messages: { id: string; content: string }[];

  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null) {
      return privateJson({ error: "Invalid request body" }, 400);
    }
    const record = body as Record<string, unknown>;
    if (record.locale !== "en" && record.locale !== "bn") {
      return privateJson({ error: "Invalid locale" }, 400);
    }
    if (!Array.isArray(record.messages) || record.messages.length > 30) {
      return privateJson({ error: "Invalid messages array" }, 400);
    }

    const parsed: { id: string; content: string }[] = [];
    for (const item of record.messages) {
      if (
        typeof item === "object" &&
        item !== null &&
        "id" in item &&
        "content" in item &&
        typeof item.id === "string" &&
        item.id.trim() &&
        typeof item.content === "string" &&
        item.content.trim()
      ) {
        parsed.push({
          id: item.id.trim().slice(0, 120),
          content: item.content.trim().slice(0, 2000),
        });
      }
    }
    locale = record.locale;
    messages = parsed;
  } catch {
    return privateJson({ error: "Invalid JSON body" }, 400);
  }

  if (messages.length === 0) {
    return privateJson({ translations: {} });
  }

  try {
    const translations = await translateChatMessages(messages, locale);
    if (!translations) {
      return privateJson({ error: "Unable to translate chat messages" }, 503);
    }
    return privateJson({ translations });
  } catch (error) {
    logApiFailure("POST /api/chat/translate", error);
    return privateJson({ error: "Unable to translate chat messages" }, 503);
  }
}

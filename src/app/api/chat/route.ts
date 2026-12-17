import crypto from "node:crypto";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { generateChatReply } from "@/lib/agents/chat";
import { buildFieldState } from "@/lib/agents/fieldState";
import type { AgentLocale, ChatMessage } from "@/lib/agents/types";

function normalizeRole(value: unknown): ChatMessage["role"] {
  return value === "assistant" ? "assistant" : "user";
}

function normalizeSource(value: unknown): ChatMessage["source"] {
  if (value === "gemini" || value === "fallback") return value;
  return "user";
}

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    const rows = await sql`
      SELECT id, role, content, source, created_at
      FROM chat_messages
      WHERE user_id = ${user.userId}
      ORDER BY created_at DESC
      LIMIT 30
    `;

    const messages: ChatMessage[] = rows.reverse().map((row) => ({
      id: String(row.id),
      role: normalizeRole(row.role),
      content: String(row.content),
      source: normalizeSource(row.source),
      createdAt: new Date(row.created_at as string | Date).toISOString(),
    }));

    return privateJson({ messages });
  } catch (error) {
    logApiFailure("GET /api/chat", error);
    return privateJson({ error: "Unable to load chat messages" }, 503);
  }
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let message = "";
  let locale: AgentLocale = "en";

  try {
    const body: unknown = await request.json();
    if (
      typeof body !== "object" ||
      body === null ||
      !("message" in body) ||
      typeof body.message !== "string" ||
      !body.message.trim() ||
      body.message.length > 1000
    ) {
      return privateJson({ error: "Message must be 1 to 1000 characters" }, 400);
    }
    message = body.message.trim();
    if ("locale" in body && body.locale === "bn") {
      locale = "bn";
    }
  } catch {
    return privateJson({ error: "Invalid JSON body" }, 400);
  }

  try {
    const sql = await getDatabase();

    const historyRows = await sql`
      SELECT id, role, content, source, created_at
      FROM chat_messages
      WHERE user_id = ${user.userId}
      ORDER BY created_at DESC
      LIMIT 8
    `;
    const history: ChatMessage[] = historyRows.reverse().map((row) => ({
      id: String(row.id),
      role: normalizeRole(row.role),
      content: String(row.content),
      source: normalizeSource(row.source),
      createdAt: new Date(row.created_at as string | Date).toISOString(),
    }));

    const state = await buildFieldState(sql, user.userId);
    const reply = await generateChatReply(state, history, message, locale);

    const userMsgId = `msg-${crypto.randomUUID()}`;
    const assistantMsgId = `msg-${crypto.randomUUID()}`;
    const now = Date.now();
    const userCreatedAt = new Date(now).toISOString();
    const assistantCreatedAt = new Date(now + 1).toISOString();

    await sql`
      INSERT INTO chat_messages (id, user_id, role, content, source, created_at)
      VALUES (${userMsgId}, ${user.userId}, 'user', ${message}, 'user', ${userCreatedAt})
    `;

    await sql`
      INSERT INTO chat_messages (id, user_id, role, content, source, created_at)
      VALUES (${assistantMsgId}, ${user.userId}, 'assistant', ${reply.content}, ${reply.source}, ${assistantCreatedAt})
    `;

    const userMessage: ChatMessage = {
      id: userMsgId,
      role: "user",
      content: message,
      source: "user",
      createdAt: userCreatedAt,
    };

    const assistantMessage: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: reply.content,
      source: reply.source,
      createdAt: assistantCreatedAt,
    };

    return privateJson(
      {
        userMessage,
        assistantMessage,
        source: reply.source,
        model: reply.model,
      },
      201,
    );
  } catch (error) {
    logApiFailure("POST /api/chat", error);
    return privateJson({ error: "Unable to send chat message" }, 503);
  }
}

export async function DELETE() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    await sql`DELETE FROM chat_messages WHERE user_id = ${user.userId}`;
    return privateJson({ success: true });
  } catch (error) {
    logApiFailure("DELETE /api/chat", error);
    return privateJson({ error: "Unable to clear chat history" }, 503);
  }
}

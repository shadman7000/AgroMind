const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function getErrorMessage(body: unknown, status: number) {
  if (typeof body === "object" && body !== null) {
    if ("error" in body && typeof body.error === "string") return body.error;
    if ("message" in body && typeof body.message === "string") return body.message;
  }
  return `Request failed with status ${status}`;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  let body: unknown;
  let validJson = false;
  if (response.status !== 204) {
    try {
      body = await response.json();
      validJson = true;
    } catch {
      validJson = false;
    }
  }

  if (!response.ok) {
    throw new ApiError(getErrorMessage(body, response.status), response.status, body);
  }
  if (response.status !== 204 && !validJson) {
    throw new ApiError("The API returned an invalid JSON response", response.status);
  }

  return body as T;
}

export type SafeJsonResult<T> =
  | { ok: true; status: number; data: T; errorText: "" }
  | { ok: false; status: number; data: T | null; errorText: string };

export async function safeFetchJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  const res = await fetch(input, init);
  const rawText = await res.text();
  const trimmed = rawText.trim();

  let parsed: T | null = null;
  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed) as T;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const jsonError =
      parsed &&
      typeof parsed === "object" &&
      "error" in parsed &&
      typeof (parsed as { error?: unknown }).error === "string"
        ? (parsed as { error: string }).error.trim()
        : "";

    const fallbackMsg =
      jsonError ||
      (trimmed && !trimmed.startsWith("<") && trimmed.length <= 160
        ? trimmed
        : `HTTP ${res.status}`);

    return {
      ok: false,
      status: res.status,
      data: parsed,
      errorText: fallbackMsg,
    };
  }

  if (parsed === null) {
    return {
      ok: false,
      status: res.status,
      data: null,
      errorText: "Received an invalid response from the server.",
    };
  }

  return {
    ok: true,
    status: res.status,
    data: parsed,
    errorText: "",
  };
}

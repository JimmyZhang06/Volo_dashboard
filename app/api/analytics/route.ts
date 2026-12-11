export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const windows = new Set([7, 30, 90]);
const aggregateSections = new Set(["daily", "summary", "adoption", "retention", "funnel"]);
const postHogOrigins = new Set(["https://us.posthog.com", "https://eu.posthog.com"]);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const endpointPath = /^\/api\/(?:projects|environments)\/\d+\/endpoints\/[a-zA-Z0-9_-]+\/run\/?$/;
const dashboardPath = /^\/project\/\d+\/dashboard\/\d+\/?$/;

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function postHogUrl(value: string | undefined, path: RegExp) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (postHogOrigins.has(url.origin) && !url.username && !url.password && path.test(url.pathname)) {
      return url;
    }
  } catch {
    return;
  }
}

function normalizeRows(results: unknown) {
  if (!Array.isArray(results) || results.length > 1100) throw new Error("Invalid endpoint result");
  return results.map((row: unknown) => {
    if (!Array.isArray(row) || row.length !== 6) throw new Error("Invalid metric row");
    const [section, lookback, label, bucket, value, base] = row as unknown[];
    if (typeof section !== "string" || !aggregateSections.has(section)
      || typeof lookback !== "number" || (lookback !== 0 && !windows.has(lookback))
      || typeof label !== "string" || !/^[a-z0-9_]+$/.test(label)
      || typeof bucket !== "string" || !/^[\d-]*$/.test(bucket)
      || typeof value !== "number" || !Number.isFinite(value)
      || typeof base !== "number" || !Number.isFinite(base)) {
      throw new Error("Invalid metric fields");
    }
    return { section, lookback, label, bucket, value, base };
  });
}

function selectWindow(rows: ReturnType<typeof normalizeRows>, days: number) {
  const timeline = rows.filter(row => row.section === "daily" && row.label === "dau")
    .map(row => row.bucket).sort();
  if (timeline.length !== 90 || new Set(timeline).size !== 90 || !timeline.every(day => datePattern.test(day))) {
    throw new Error("Incomplete endpoint result");
  }
  const selected = new Set(timeline.slice(-days));
  const result = rows.filter(row => row.section === "daily"
    ? selected.has(row.bucket)
    : row.lookback === days || row.lookback === 0);
  return { days, through: timeline.at(-1), rows: result };
}

export async function GET(request: Request) {
  if (process.env.ANALYTICS_PRIVATE_ACCESS !== "true") return json({ error: "access_not_configured" }, 503);

  const rawDays = new URL(request.url).searchParams.get("days") ?? "30";
  if (!["7", "30", "90"].includes(rawDays)) return json({ error: "invalid_range" }, 400);

  const key = process.env.POSTHOG_ENDPOINT_KEY?.trim();
  const endpoint = postHogUrl(process.env.POSTHOG_ENDPOINT_URL, endpointPath);
  if (!key || !endpoint) return json({ error: "not_configured" }, 503);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ limit: 1100, offset: 0 }),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    console.warn("PostHog endpoint request failed");
    return json({ error: "upstream_failed" }, 502);
  }
  if (!response.ok) {
    console.warn("PostHog endpoint returned an error", response.status);
    if (response.status === 401 || response.status === 403) return json({ error: "upstream_unauthorized" }, 502);
    if (response.status === 429) return json({ error: "upstream_rate_limit" }, 503);
    return json({ error: "upstream_failed" }, 502);
  }

  try {
    const payload = await response.json();
    if (payload.hasMore === true || payload.has_more === true) throw new Error("Unexpected pagination");
    const result = selectWindow(normalizeRows(payload.results), Number(rawDays));
    const dashboard = postHogUrl(process.env.POSTHOG_DASHBOARD_URL, dashboardPath);
    const dashboardUrl = dashboard ? dashboard.origin + dashboard.pathname : undefined;
    return json({ ...result, readAt: new Date().toISOString(), dashboardUrl });
  } catch {
    console.warn("PostHog endpoint returned incomplete or invalid metrics");
    return json({ error: "incomplete_result" }, 502);
  }
}

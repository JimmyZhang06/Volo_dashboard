"use client";

import { useEffect, useState } from "react";

const ranges = [7, 30, 90] as const;
const refreshInterval = 30 * 60 * 1000;
const navigation = [
  ["overview", "Overview"], ["acquisition", "Acquisition"], ["engagement", "Engagement"],
  ["retention", "Retention"], ["conversion", "Conversion"], ["quality", "Product Quality"],
] as const;
const featureNames: Record<string, string> = {
  coach_opened: "打开 Coach", coach_sent: "成功发送 Coach 消息", moves_opened: "打开 Moves",
  move_checked: "完成 Move 打卡", portrait_opened: "打开 Portrait", review_opened: "打开 Review",
  reflection_started: "启动 Reflection", reflection_saved: "确认 Reflection 卡片",
};
const qualityKeys = [
  ["disconnected", "连接中断"], ["timeout", "上游超时"], ["ai_failed", "AI 处理失败"], ["cancelled", "取消"],
] as const;
const errors: Record<string, string> = {
  access_not_configured: "该部署尚未启用受保护的数据访问。",
  not_configured: "服务端尚未配置 PostHog 端点地址或只读密钥。",
  upstream_unauthorized: "PostHog 拒绝了读取请求。请检查密钥是否属于此项目，并具备 endpoint:read 权限。",
  upstream_rate_limit: "PostHog 请求暂时受限，请稍后刷新。",
  incomplete_result: "PostHog 返回了不完整的数据，请稍后刷新。",
  upstream_failed: "暂时无法读取 PostHog 数据，请重新加载。",
};

type Days = typeof ranges[number];
type Row = { section: string; lookback: number; label: string; bucket: string; value: number; base: number };
type Dataset = { days: Days; through: string; readAt: string; rows: Row[]; dashboardUrl?: string };

const formatCount = new Intl.NumberFormat("zh-CN");
const formatTime = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "short", timeStyle: "medium",
});
const number = (value: number | undefined) => value === undefined ? "—" : formatCount.format(value);
const percentage = (numerator: number, denominator: number) => denominator
  ? `${(100 * numerator / denominator).toFixed(1)}%` : "—";

function DailyChart({ title, rows, value, unit = "", color = "blue" }: {
  title: string;
  rows: Row[];
  value: (row: Row) => number | null;
  unit?: string;
  color?: "blue" | "teal" | "orange";
}) {
  const points = rows.map(row => ({ day: row.bucket, value: value(row) }));
  const readings = points.filter(point => point.value !== null);
  const maximum = Math.max(1, ...readings.map(point => point.value ?? 0));
  const latest = readings.at(-1);

  return (
    <article className="metric-panel">
      <h3>{title}</h3>
      {latest ? (
        <>
          <div className="chart-readout"><strong>{formatCount.format(Math.round((latest.value ?? 0) * 10) / 10)}{unit}</strong><span>{latest.day} UTC</span></div>
          <div className="chart-bars" data-color={color} aria-hidden="true">
            {points.map(point => (
              <span key={point.day} title={point.value === null ? `${point.day} · 暂无样本` : `${point.day} · ${point.value.toFixed(1)}${unit}`}>
                {point.value !== null && <i style={{ height: point.value > 0 ? `${Math.max(3, point.value * 100 / maximum)}%` : "2px" }} />}
              </span>
            ))}
          </div>
          <div className="chart-axis"><span>{points[0]?.day}</span><span>{points.at(-1)?.day}</span></div>
        </>
      ) : <p className="metric-empty">此时段暂无有效数据。</p>}
    </article>
  );
}

function Funnel({ title, rows, stages }: { title: string; rows: Row[]; stages: string[] }) {
  return (
    <article className="metric-panel">
      <h3>{title}</h3>
      {rows.length ? <ol className="funnel">
        {stages.map((stage, i) => {
          const metric = rows.find(row => row.bucket === String(i + 1));
          return <li key={stage}>
            <div><span>{stage}</span><strong>{number(metric?.value)}</strong></div>
            <progress aria-label={stage} max={metric?.base || 1} value={metric?.value || 0} />
          </li>;
        })}
      </ol> : <p className="metric-empty">此时段暂无进入漏斗的用户。</p>}
    </article>
  );
}

function MetricSections({ dataset }: { dataset: Dataset }) {
  const rows = dataset.rows;
  const summary = (key: string) => rows.find(row => row.section === "summary" && row.label === key)?.value;
  const daily = (key: string) => rows.filter(row => row.section === "daily" && row.label === key)
    .sort((a, b) => a.bucket.localeCompare(b.bucket));
  const active = daily("dau");
  const newUsers = daily("new_users");
  const adoption = rows.filter(row => row.section === "adoption").sort((a, b) => b.value - a.value);
  const retention = rows.filter(row => row.section === "retention");
  const funnel = (key: string) => rows.filter(row => row.section === "funnel" && row.label === key);
  const kpis: [string, number | undefined, string][] = [
    ["DAU", active.at(-1)?.value, "最近完整日"], ["WAU", summary("wau"), "滚动 7 天"],
    ["MAU", summary("mau"), "滚动 30 天"], ["活跃用户", summary("foreground_people"), `${dataset.days} 天去重`],
    ["产品事件", summary("product_events"), "去重事件数"], ["已追踪会话", summary("sessions"), "PostHog SDK 会话"],
  ];

  return (
    <>
      <section id="overview" className="metric-section">
        <h2>Overview</h2>
        <div className="kpi-grid">
          {kpis.map(([name, value, detail]) => <article className="kpi" key={name}>
            <h3>{name}</h3><strong>{number(value)}</strong><span>{detail}</span>
          </article>)}
        </div>
        <DailyChart title="每日前台活跃用户" rows={active} value={row => row.value} />
      </section>
      <section id="acquisition" className="metric-section">
        <h2>Acquisition</h2>
        <DailyChart title="每日首次记录到的 App 用户" rows={newUsers} value={row => row.value} color="teal" />
        <p className="metric-note">按首次被记录的前台启动统计。当前暂无可用的来源渠道和 UTM 数据。</p>
      </section>
      <section id="engagement" className="metric-section">
        <h2>Engagement</h2>
        <div className="metric-grid">
          <DailyChart title="日均每位事件用户产生的事件数" rows={daily("events_per_person")} value={row => row.base ? row.value / row.base : null} />
          <article className="metric-panel">
            <h3>功能采用率</h3>
            {adoption.length ? <table>
              <thead><tr><th scope="col">功能</th><th scope="col">用户</th><th scope="col">采用率</th></tr></thead>
              <tbody>{adoption.map(row => <tr key={row.label}><th scope="row">{featureNames[row.label] || row.label}</th><td>{number(row.value)} / {number(row.base)}</td><td>{percentage(row.value, row.base)}</td></tr>)}</tbody>
            </table> : <p className="metric-empty">此时段暂无前台活跃用户。</p>}
          </article>
        </div>
      </section>
      <section id="retention" className="metric-section">
        <h2>Retention</h2>
        <article className="metric-panel">
          <h3>完成引导后的自然日回访</h3>
          <table>
            <thead><tr><th scope="col">激活批次</th><th scope="col">D1</th><th scope="col">D7</th><th scope="col">D30</th></tr></thead>
            <tbody>{[["all", "全部激活用户"], ["coach", "激活日发送 Coach 消息"], ["no_coach", "激活日未发送"]].map(([key, label]) => (
              <tr key={key}><th scope="row">{label}</th>{["1", "7", "30"].map(day => {
                const row = retention.find(item => item.label === key && item.bucket === day);
                return <td key={day}>{row?.base ? <>{percentage(row.value, row.base)}<small>{row.value} / {row.base}</small></> : "—"}</td>;
              })}</tr>
            ))}</tbody>
          </table>
          <p className="metric-note">分母只包含已满对应观察期的用户。横线表示暂无可计算样本。</p>
        </article>
      </section>
      <section id="conversion" className="metric-section">
        <h2>Conversion</h2>
        <div className="metric-grid">
          <Funnel title="引导至首次 App 页面" rows={funnel("onboarding")} stages={["触发引导", "开始引导", "完成引导", "到达首次页面"]} />
          <Funnel title="首次页面至成功收到 Coach 回复" rows={funnel("coach")} stages={["到达首次页面", "打开 Coach", "成功发送消息", "成功收到回复"]} />
        </div>
        <p className="metric-note">按用户统计进入后 7 天内的有序事件。近期进入的用户仍可能完成后续步骤。</p>
      </section>
      <section id="quality" className="metric-section">
        <h2>Product Quality</h2>
        <div className="metric-grid">
          <DailyChart title="Coach 技术失败率" rows={daily("coach_fail")} value={row => row.base ? row.value * 100 / row.base : null} unit="%" color="orange" />
          <DailyChart title="Reflection 结果失败率" rows={daily("reflection_fail")} value={row => row.base ? row.value * 100 / row.base : null} unit="%" color="orange" />
          <DailyChart title="Coach 成功回复耗时 P50" rows={daily("p50")} value={row => row.base ? row.value / 1000 : null} unit=" 秒" color="teal" />
          <DailyChart title="Coach 成功回复耗时 P95" rows={daily("p95")} value={row => row.base ? row.value / 1000 : null} unit=" 秒" color="teal" />
        </div>
        <article className="metric-panel">
          <h3>Coach 失败与取消原因</h3>
          <dl className="quality-summary">{qualityKeys.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{number(summary(key))}</dd></div>)}</dl>
          <p className="metric-note">Coach 技术失败率的分母排除取消。</p>
        </article>
      </section>
    </>
  );
}

export function LiveAnalytics() {
  const [days, setDays] = useState<Days>(30);
  const [requestCount, setRequestCount] = useState(0);
  const [state, setState] = useState<{ status: "loading" | "ready" | "error"; data?: Dataset; error?: string }>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    setState(previous => ({ status: "loading", data: previous.data?.days === days ? previous.data : undefined }));

    async function load() {
      try {
        const response = await fetch(`/api/analytics/?days=${days}`, { signal: controller.signal, cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error);
        if (payload.days !== days || !Array.isArray(payload.rows) || !payload.through || !payload.readAt) throw new Error("incomplete_result");
        if (!controller.signal.aborted) setState({ status: "ready", data: payload });
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : "";
          setState(previous => ({
            status: "error",
            data: message === "access_not_configured" ? undefined : previous.data,
            error: Object.hasOwn(errors, message) ? message : "upstream_failed",
          }));
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [days, requestCount]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setRequestCount(count => count + 1);
    }, refreshInterval);
    return () => window.clearInterval(timer);
  }, []);

  const dataset = state.data?.days === days ? state.data : undefined;

  return (
    <div className="workspace min-h-dvh">
      <a className="skip-link" href="#main">跳到内容</a>
      <aside className="sidebar">
        <div className="wordmark"><span className="brand-mark" aria-hidden="true">V</span><span>VOLO</span></div>
        <nav aria-label="分析分区">
          {(dataset ? navigation : navigation.slice(0, 1)).map(([id, name]) => <a key={id} className="nav-item" href={dataset ? `#${id}` : "#main"}>{name}</a>)}
        </nav>
        <div className="sidebar-source"><span className="sidebar-source-mark" aria-hidden="true" /><div><strong>PostHog</strong></div></div>
      </aside>
      <main className="main min-w-0" id="main">
        <header className="page-heading">
          <div><p className="heading-path">VOLO <span aria-hidden="true">/</span> 产品数据</p><h1>Analytics</h1><p className="heading-subtitle">Product Intelligence Dashboard</p></div>
          <div className="heading-side">
            {dataset?.dashboardUrl && <a className="action" href={dataset.dashboardUrl} target="_blank" rel="noopener noreferrer">在 PostHog 打开</a>}
            {dataset && <dl className="heading-times">
              <div><dt>数据截至</dt><dd>{dataset.through} UTC</dd></div>
              <div><dt>最近读取</dt><dd><time dateTime={dataset.readAt}>{formatTime.format(new Date(dataset.readAt))}</time></dd></div>
            </dl>}
          </div>
        </header>
        <section className="panel dashboard-controls" aria-label="数据设置">
          <div className="panel-toolbar">
            <div className="range-buttons" role="group" aria-label="时间范围">
              {ranges.map(range => <button key={range} type="button" aria-pressed={days === range} onClick={() => setDays(range)}>{range} 天</button>)}
            </div>
            <button type="button" className="action" onClick={() => setRequestCount(count => count + 1)} disabled={state.status === "loading"}>重新读取</button>
          </div>
        </section>
        {state.status === "loading" && <p className="analytics-status" role="status">正在读取 PostHog 数据…</p>}
        {state.status === "error" && (
          <div className="analytics-status" data-error>
            <p role="status">{errors[state.error ?? "upstream_failed"]}{dataset && " 下方为上次成功读取的数据。"}</p>
          </div>
        )}
        {dataset && <MetricSections dataset={dataset} />}
        <footer className="page-footer"><span>数据来源 <strong>PostHog · VOLO 生产环境</strong></span><span>统计使用完整 UTC 自然日。</span></footer>
      </main>
    </div>
  );
}

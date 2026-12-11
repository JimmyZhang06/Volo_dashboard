# VOLO Analytics

独立运行的 Next.js 数据看板。从 PostHog 读取 VOLO 生产环境的聚合指标，支持 7、30 和 90 天窗口。入口为 `/` 或 `/analytics/`。

## 本地启动

需要 Node.js 20.9 或更新版本。

```bash
npm ci
cp .env.example .env.local
```

| 环境变量 | 用途 |
| --- | --- |
| `ANALYTICS_PRIVATE_ACCESS` | 仅在本机使用或已配好受保护的部署入口时设为 `true`，否则 API 返回 503。 |
| `POSTHOG_ENDPOINT_URL` | PostHog Endpoints 的完整运行地址。现有 VOLO 端点使用 v2，给地址保留 `?version=2`。 |
| `POSTHOG_ENDPOINT_KEY` | 对应 PostHog 项目的服务端密钥，权限限定为 `endpoint:read`。 |
| `POSTHOG_DASHBOARD_URL` | 可选。配置原生 PostHog Dashboard 地址后，可从看板打开。 |

在 PostHog 的 Endpoints 页面复制现有 `volo_product_analytics` 的运行地址。将环境变量填写到 `.env.local` 后启动。

```bash
npm run dev
```

打开 [http://127.0.0.1:3000/analytics/](http://127.0.0.1:3000/analytics/)。

## 部署

```bash
npm ci
npm run typecheck
npm run build
npm start
```

`npm start` 默认监听本机回环地址。团队访问时，可在同一台主机上通过 HTTPS 反向代理提供受保护的入口，也可使用限制访客访问的 Next.js 托管平台。先保护页面及 `/api/analytics/` 的访问路径，再在部署端设置 `ANALYTICS_PRIVATE_ACCESS=true`。这个开关由部署者确认入口已受保护，应用依赖部署入口实施访问控制。

把 PostHog 密钥设置为部署平台的服务端 Secret。本地 `.env.local` 已被 Git 忽略。GitHub Pages 仅支持静态站点，运行此看板需要能执行 Next.js 服务端路由的环境。

## 数据口径

- `app/analytics/page.tsx` 是看板入口，`components/live-analytics.tsx` 负责图表和刷新，`app/api/analytics/route.ts` 负责服务端取数。
- 端点按 `section, lookback, label, bucket, value, base` 返回聚合行，包含 90 天日趋势及各窗口的汇总、采用、留存和转化指标。分页查询以外层 `SELECT` 包裹 `UNION ALL`。
- 统计截至最后一个完整的 UTC 自然日。活跃用户和会话分别按 PostHog 人员 ID 和 SDK 会话标识去重。首次打开以 2026-11-26 后项目可见的历史为基准。
- 标签页可见时每 30 分钟重新读取，也可手动刷新。页面分别显示统计截止日和最近读取时间。

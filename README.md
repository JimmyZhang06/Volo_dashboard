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

## 自有服务器部署

### Docker Compose

在装有 Docker Engine 28 或更新版本及 Compose 插件的服务器上，从 GitHub 拉取本仓库。首次部署时，以仅当前用户可读写的权限创建配置文件。

```bash
(umask 077 && cp -n .env.example .env.server)
```

在 `.env.server` 填入上表中的 PostHog 地址和只读密钥。确认只从本机、SSH 隧道或受保护的代理访问后，设置 `ANALYTICS_PRIVATE_ACCESS=true`，再启动服务。

```bash
docker compose up -d --build
docker compose ps
```

容器端口发布到服务器的 `127.0.0.1:3000`。个人访问可以在自己的电脑上建立 SSH 隧道，再打开 [http://127.0.0.1:3000/analytics/](http://127.0.0.1:3000/analytics/)。

```bash
ssh -N -L 3000:127.0.0.1:3000 user@your-server
```

团队访问可将已有的 HTTPS 反向代理指向 `http://127.0.0.1:3000`，在代理上对整个站点启用访问验证，包括 `/api/analytics/`。应用的环境开关只负责启用取数，访问限制由部署入口实施。

`.env.server` 只在容器启动时加载。Git 和 Docker 构建上下文均排除该文件。更新代码后重新运行 `docker compose up -d --build`。

### 直接运行 Node.js

也可在服务器上把配置填入 `.env.local`，然后运行以下命令。

```bash
npm ci
npm run typecheck
npm run build
npm start
```

`npm start` 默认监听 `127.0.0.1:3000`，可复用上述 SSH 隧道或反向代理。

## 数据口径

- `app/analytics/page.tsx` 是看板入口，`components/live-analytics.tsx` 负责图表和刷新，`app/api/analytics/route.ts` 负责服务端取数。
- 端点按 `section, lookback, label, bucket, value, base` 返回聚合行，包含 90 天日趋势及各窗口的汇总、采用、留存和转化指标。分页查询以外层 `SELECT` 包裹 `UNION ALL`。
- 统计截至最后一个完整的 UTC 自然日。活跃用户和会话分别按 PostHog 人员 ID 和 SDK 会话标识去重。首次打开以 2026-11-26 后项目可见的历史为基准。
- 标签页可见时每 30 分钟重新读取，也可手动刷新。页面分别显示统计截止日和最近读取时间。

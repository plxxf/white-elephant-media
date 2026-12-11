# Stripe 付款 → Telegram 通知

一个独立的 Cloudflare Worker：Stripe 发来事件 → 校验签名 → 发消息到你的 Telegram。
它和网站引擎完全分开，只读事件、只发消息，不碰订单、积分和网站。

## 会推送哪些消息

| Stripe 事件 | TG 里显示 |
|---|---|
| `invoice.paid`（首次订阅） | 🎉 New subscription $9.90 + 套餐 + 客户邮箱 |
| `invoice.paid`（续费） | 🔁 Renewal paid $9.90 |
| `checkout.session.completed`（一次性付款，如积分包） | 💰 New payment |
| `invoice.payment_failed` | ⚠️ Payment failed（续费扣款失败） |
| `charge.refunded` | ↩️ Refund |
| `charge.dispute.created` | 🚨 Dispute opened（拒付，带截止日期，要尽快处理） |
| `customer.subscription.deleted` | 👋 Subscription ended |

测试模式的事件末尾会带 `[TEST]`。订阅的首次付款只推一条（由 `invoice.paid` 推，`checkout.session.completed` 里的订阅会跳过）。

## 部署（全程在网页上点，约 10 分钟）

### 1. 准备 Telegram 机器人
- 在 Telegram 找 **@BotFather** → `/newbot` → 记下 token（`123456789:AAH...`）。
- 打开你的机器人点 **Start**，随便发一句话。
- 浏览器打开 `https://api.telegram.org/bot<token>/getUpdates`，找到 `"chat":{"id":...}`，这个数字就是 chat_id。

### 2. 建 Worker
1. Cloudflare 后台 → **Workers & Pages** → **Create** → **Create Worker**，名字例如 `stripe-tg-notify` → **Deploy**。
2. 点 **Edit code**，把 `worker.js` 的全部内容粘贴进去，替换原来的代码 → **Deploy**。
3. 记下 Worker 地址，形如 `https://stripe-tg-notify.<你的子域>.workers.dev`。

### 3. 在 Stripe 加回调地址
1. Stripe 后台（正式模式）→ **Developers → Webhooks** → **Add endpoint**（新版界面叫 *Add destination*）。
2. Endpoint URL 填第 2 步的 Worker 地址。
3. 选这些事件：
   `invoice.paid`、`checkout.session.completed`、`invoice.payment_failed`、`charge.refunded`、`charge.dispute.created`、`customer.subscription.deleted`
4. 保存后，在这个回调的详情页点 **Reveal signing secret**，复制 `whsec_...`。

> **不要改、不要删** 已有的那个指向 `gefeisites...workers.dev/pay/stripe/webhook/...` 的回调，那是网站收款用的。这里是**新加**一个。

### 4. 给 Worker 填密钥
Worker → **Settings → Variables and Secrets** → **Add**，类型选 **Secret**，加三个：

| 名字 | 值 |
|---|---|
| `STRIPE_WEBHOOK_SECRET` | 第 3 步的 `whsec_...` |
| `TG_BOT_TOKEN` | 机器人 token |
| `TG_CHAT_ID` | chat_id（群的话带负号） |
| `STRIPE_WEBHOOK_SECRET_TEST`（可选） | 测试模式回调的 `whsec_...`，见第 5 步 |

保存后会自动重新部署。

### 5. 测试
Stripe 正式模式下没有「发送测试事件」按钮，用测试模式（沙盒）测：
1. Stripe 后台切到 **测试模式 / Sandbox**，同样在 Webhooks 里加一个指向同一个 Worker 地址的回调，勾同样的事件，复制它的 `whsec_...`。
2. Worker 里再加一个 Secret：`STRIPE_WEBHOOK_SECRET_TEST` = 这个测试回调的 `whsec_...`。
3. 在测试模式下触发事件：Stripe 后台右下角打开 **Shell**（Workbench 里的命令行），输入 `stripe trigger invoice.paid`。
4. TG 收到一条带 `[TEST]` 的消息就说明通了。测试回调可以留着，也可以删掉。

没收到的话，在回调详情页看 Worker 返回的状态码：
- `400 bad signature`：secret 填错了（每个回调的 secret 都不一样，要和对应的变量名配对）。
- `502 telegram failed`：token 或 chat_id 不对，或者你没给机器人点过 Start。Stripe 会自动重试。

## 用 wrangler 命令行部署（可选）
```bash
npx wrangler deploy worker.js --name stripe-tg-notify --compatibility-date 2026-12-01
npx wrangler secret put STRIPE_WEBHOOK_SECRET --name stripe-tg-notify
npx wrangler secret put TG_BOT_TOKEN --name stripe-tg-notify
npx wrangler secret put TG_CHAT_ID --name stripe-tg-notify
```

## 安全说明
- 没有正确 Stripe 签名、或签名时间超过 5 分钟的请求一律拒绝，别人伪造不了付款通知。
- 所有密钥只存在 Worker 的 Secret 里，代码里没有任何密钥。
- 免费版 Worker 额度足够：每笔付款只有一两次请求。

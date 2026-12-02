# Pressed · 多商家唱片订单簿

Pressed 是一个个人唱片订单工具：从 QQ 邮箱读取 iMusic、HMV Japan、Mutant、Black Screen Records 与 Laced Records 的订单邮件，由你选择要导入的订单，以唱片封面网格展示有效购买，并按原始币种统计真实实付。

## 功能

- 只读取所选时间范围及之后新增的五个受支持商家订单邮件，不改变邮件已读状态。
- 每个订单号在订单页汇总下单、发货和取消邮件；下单邮件需要手动导入，发货和整单取消邮件会自动更新已导入订单。
- HMV 付款确认邮件缺少艺人和封面时先显示中性占位；后续配送或取消邮件会自动补全空缺，且不会覆盖用户编辑的艺人或手动封面。
- Mutant 支持确认邮件；Black Screen Records 支持确认、准备发货和已送达；Laced Records 支持确认、运输中、派送中和已送达。三家独立站的所有物流邮件统一显示为“已发货”，收货仍需手动确认。
- 独立站确认邮件导入全部商品行，不根据 Vinyl、CD、服饰等名称自动过滤；缺少稳定艺人字段时显示“未知艺人”。
- 第一版不读取 Mutant 发货邮件或三家独立站取消邮件，因为邮箱中尚无可验证样本。
- 首页按唱片搜索和展示；取消的订单或单项立即隐藏，恢复后重新出现。
- 订单支持未发货、已发货、已收到状态，以及整单/单项取消与恢复。
- 订单详情保存唱片费用、邮费、优惠、配送方式、已含税费、订单总额和当前实付。
- 多币种分别统计；部分取消或恢复时手动填写调整后的实付总额。
- 封面复制到 Supabase 私有 Storage；数据库不保存原始邮件正文。

## 本地启动

要求 Node.js 22+、pnpm 10+ 和一个 Supabase 项目。

```bash
pnpm install
cp .env.example .env.local
```

填写 `.env.local` 中的全部变量。`OWNER_USERNAME` 是登录页使用的账号，`OWNER_EMAIL` 是 Supabase Auth 内部使用的所有者邮箱；密码不要写入环境变量或任何项目文件。

将 `supabase/migrations` 中的迁移按顺序应用到 Supabase：

```bash
supabase link --project-ref <project-ref>
supabase db push
```

如果本机没有 Supabase CLI，也可以在 Supabase SQL Editor 中按文件名顺序执行所有迁移文件。

从旧版本升级时，必须先应用迁移再部署应用。部署完成后在订单页将同步时间范围选择为“一年”并执行同步，以导入此前未被旧筛选条件读取的 HMV Japan 与三家独立站邮件。

## Supabase 配置

1. 配置相同的 `OWNER_USERNAME` 和 `OWNER_EMAIL`。
2. 完成数据库迁移；迁移会创建唯一所有者绑定、RLS、同步锁和私有 `album-covers` bucket。
3. 在本地项目目录运行 `pnpm owner:set-password`，私密输入一个新的、至少 12 个字符的密码两次。命令会创建或更新 Supabase Auth 用户，并绑定唯一 owner。
4. 初始化成功后，在 Supabase Authentication 设置中关闭 “Allow new users to sign up”。
5. 运行 `pnpm dev`，打开 `/login`，使用 `OWNER_USERNAME` 和刚设置的密码登录。

忘记密码时重新运行 `pnpm owner:set-password` 即可。应用没有注册、邮件登录或找回密码页面，密码只保存在 Supabase Auth。

## QQ 邮箱配置

在 QQ 邮箱网页版进入“设置 → 账户”，开启 IMAP/SMTP 并生成授权码。授权码不是 QQ 密码。

服务端使用：

```text
imap.qq.com:993 (TLS)
```

所需环境变量见 [.env.example](./.env.example)。`SUPABASE_SECRET_KEY`、`QQ_IMAP_AUTH_CODE` 和 `CRON_SECRET` 只能配置在服务端。

## Vercel 部署

1. 导入仓库并配置 `.env.example` 中的全部变量，包括与本地一致的 `OWNER_USERNAME`；不要配置密码环境变量。
2. 选择与 Supabase 相近的 Function 区域。
3. 确认本地执行 `pnpm owner:set-password` 已成功，再使用账号密码登录部署后的 `/login` 并测试手动邮箱同步。
4. `vercel.json` 每天 UTC 02:00（北京时间 10:00 左右）调用一次同步接口。
5. Vercel 会把 `CRON_SECRET` 自动作为 Bearer Token 发送；同步接口会进行恒定时间比较。

## 验证

```bash
pnpm test
pnpm lint
pnpm typecheck
pnpm build
pnpm test:e2e
```

默认 Playwright 只运行登录页冒烟测试。要在部署环境验证完整页面，设置：

```text
PLAYWRIGHT_BASE_URL=https://你的域名
E2E_AUTH_STORAGE=/absolute/path/to/auth-storage.json
E2E_EVENT_ID=<预置邮件事件 ID，可选>
E2E_ORDER_EXTERNAL_ID=<预置订单的外部订单 ID，可选>
```

测试夹具位于 `src/features/mail/fixtures`，只保留五个商家邮件的必要模板结构，不会提交姓名、地址、真实订单号、追踪号、真实商品名或原始邮件正文。

## 浏览器购买查重插件

新增 Chrome / Edge 扩展，在支持的商品页和购物车提示已有订单。使用前需部署订单摘要接口，再加载本地构建的扩展。安装、匹配规则及验证范围见 [插件说明](extension/README.md)。

```bash
pnpm build:extension
```

加载目录：`dist/extension`。同条码或可靠商品编号提示“已购买”，同专辑但版本不确定提示“可能重复”；已取消商品排除。

## 取消邮件的确认流程

应用 `202612020001_cancellation_review.sql` 后再部署对应应用代码：

- iMusic 仅在正文明示对应订单已经取消且不会发货，并通过发件人认证时自动取消整单。
- HMV 按商品行的 `Status: Cancelled` 和明确数量提取取消候选，不再把邮件标题或商品列表视为整单取消证据。
- 部分取消、范围不明或未通过认证的邮件进入“取消待确认”。订单列表可筛选；详情页按商品标识或精确名称、艺人、数量唯一匹配进行预勾选，必须核对最终实付后确认。选中商品、金额、邮件状态和审核记录在一个数据库事务中保存。
- 待导入订单遇到商品级或范围不明的取消通知，仍允许先导入，再处理取消；明确整单取消仍阻止导入。
- 同一商品行只取消部分数量暂不自动处理，也不会按部分数量误勾选整行。可手动调整该行保留数量和订单实付，再忽略对应通知。
- 已处理的旧取消不会自动恢复。无明确整单依据、也没有新版审核记录的历史事件会显示核查提示。全量重扫也不会重复应用已处理的取消。
- 当前仍只识别已有 iMusic / HMV 取消邮件模板；其他商家的取消通知需真实样本后再适配。常规邮件同步不会重新解析已知历史事件；历史范围不明通知可直接在详情页人工核对。

`pnpm test` 包含 PGlite PostgreSQL 事务回归，验证部分取消不会自动取消整单、跨订单/跨用户拒绝、金额必填、重复确认拒绝、导入守卫和整笔事务更新。它使用独立内存数据库，不读取或更改线上数据。

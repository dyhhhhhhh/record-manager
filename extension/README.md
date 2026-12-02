# Pressed · 购买查重（Chrome / Edge）

在商品详情页和购物车里对照个人订单簿。未发货、已发货、已收到的有效商品均会参与比对，整单或单项取消的商品排除。待导入的确认邮件仅作“可能重复”提醒。

## 安装

线上用户可在订单簿的“插件”页面下载 ZIP，解压后按下方第 3 步安装。每次网页构建都会生成 `/downloads/pressed-purchase-check.zip`。

1. **先部署本分支的 Next.js 更新**，其中新增 `/api/extension/library`。插件接口本身无需数据库迁移；本次同时发布的取消邮件优化必须先应用 `202612020001_cancellation_review.sql`。接口只接受已有订单簿的所有者登录状态，不开放公共查询或跨站 CORS。
2. 在仓库运行 `pnpm install` 和 `pnpm build:extension`。
3. 在 Chrome 的扩展程序管理页（或 Edge 的扩展管理页）开启开发者模式，选择“加载已解压的扩展程序”，选中仓库内的 `dist/extension` 文件夹。
4. 打开插件，点击“打开订单簿”，完成已有账号登录。在订单页先同步邮件，然后回到插件点击“同步购买记录”。安装扩展之前已打开的订单簿标签页需要刷新一次。
5. 刷新商品页或购物车。绿色“已购买”表示可靠标识相同，棕色“可能重复”需要核对版本。展开提醒查看商家、订单号、数量、状态与日期。

默认连接 `https://record-manager-three.vercel.app`，弹窗可切换到 `http://localhost:3000` 本地测试。其他部署域名需要同时修改 `extension/src/config.ts` 与 `extension/manifest.json` 的应用匹配域名和 host_permissions，再重新构建、加载。

## 支持范围与准确性

| 网站 | 确切匹配依据 | 版本不足时 |
| --- | --- | --- |
| iMusic（co、dk、de、uk、fr） | 商品 URL 中的条码；历史订单封面路径中可验证的 GTIN | 专辑名候选 |
| HMV Japan | 商品编号；商品 JSON-LD 的 GTIN | 专辑名候选 |
| CDJapan | 商品 URL / 已保存的目录编号；页面 GTIN | 专辑名候选 |
| Mutant、Black Screen、Laced | 同商品页且明确相同 variant 参数 | 同页面或专辑名只提示可能重复 |

跨站确切匹配需要两边都有相同且校验通过的 GTIN；UPC/EAN 的前导零会归一化。历史订单不是每条都有条码或商品 URL，因此跨站结果可能仅为名称候选，也可能漏掉。标题匹配会去除常见格式、年份和版本后缀；已知艺人冲突时不会因同名专辑而提醒。

商品页读取当前商品的标题和结构化数据。购物车读取商品链接，支持常见 cart/basket/checkout 页面及购物车抽屉，并监听动态 DOM 更新。不会点击购买、提交购物车或取消订单。商品推荐区会尽量排除。

**当前验证范围：** 匹配单元测试、合成的商店 DOM、真实 Chromium 中加载 MV3 扩展的完整同步与提醒链路。尚未逐一验证六家网站当前所有已登录购物车、地区跳转、结账 iframe 或自定义抽屉；网站改版后可能需要补充适配。没有提醒或“未找到购买记录”不表示从未购买。

## 同步与隐私

- 扩展不保存邮箱授权码、Supabase 密钥、账号密码、邮件正文、收件地址或支付资料。
- 使用你已打开的订单簿标签页，在其登录会话内读取最小订单摘要。订单摘要只保存在扩展本机存储，不使用 Chrome Sync。
- 首次必须手动同步。之后在检查商品时，如果快照超过 5 分钟且订单簿标签页仍打开，会尝试自动刷新；不会替你扫描邮箱。
- 没有订单簿标签页或网络失败时保留上一次完整快照，显示快照时间、邮箱扫描时间，超过 24 小时提示更新。同步失败不会用空数据覆盖成功结果。
- 提醒只插入当前商品的匹配结果，使用隔离样式的 Shadow DOM，不将完整订单库交给购物页脚本。页面内展示并不等价于保密边界；其他具备高权限的扩展仍可能读取屏幕或页面。
- “清除本机购买记录”会移除快照，直到再次手动同步才恢复匹配。在共用浏览器上退出网站登录不会自动清除扩展快照，请使用此按钮。
- 无遥测、无远程执行脚本。权限限于本机存储、指定订单簿与支持的购物网站。未申请浏览历史、cookies、邮箱、所有网站或剪贴板权限。

## 开发验证

```bash
pnpm test
pnpm lint
pnpm typecheck
pnpm build
pnpm build:extension
node scripts/test-extension.mjs
```

最后一个脚本需要 Playwright Chromium；若本机未安装，运行 `pnpm exec playwright install chromium`。它用独立临时浏览器配置和合成数据验证同步、确切/可能匹配、购物车、失败保留旧快照、取消移除和清除缓存。不会访问或修改真实订单。测试截图在 `dist/extension-preview`，仅用于开发演示。

扩展架构参考 Chrome 官方文档：[Content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)、[Storage](https://developer.chrome.com/docs/extensions/reference/api/storage)、[Message passing](https://developer.chrome.com/docs/extensions/develop/concepts/messaging)。

## Chrome 商店发布

运行 `node scripts/build-extension.mjs --store` 生成 `dist/pressed-chrome-store-0.1.1.zip`。商店包只连接线上订单簿，移除 localhost 权限与本地环境选项。普通 `pnpm build:extension` 保留本地开发支持。两种构建均包含图标、隐私政策入口与固定示例数据演示。

运行 `PRESSED_TEST_STORE=1 node scripts/test-extension.mjs` 验证商店包，并生成 `dist/store-assets` 下的 1280×800 商品、购物车和演示截图。截图只使用明确标注的合成数据。提交说明与权限声明见 `extension/store`。可见性为非公开列出；仍需通过 Chrome 商店审核。

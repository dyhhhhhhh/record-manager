# Chrome Web Store 提交材料

- 名称：Pressed · 购买查重
- 语言：中文（简体）
- 分类：Shopping / 购物（若后台提供）
- 可见性：Unlisted / 非公开列出（用户已确认）
- 包：`dist/pressed-chrome-store-0.1.1.zip`
- 图标：`extension/icons/icon-128.png`
- 截图：`dist/store-assets/demo.png`、`dist/store-assets/product.png`、`dist/store-assets/cart.png`，均为 1280×800，示例数据
- 详细说明：`extension/store/listing.zh-CN.txt`
- 隐私政策：https://record-manager-three.vercel.app/extension-privacy.html
- 支持：https://github.com/dyhhhhhhh/record-manager/issues

## 单一用途

在支持的唱片商品详情页与购物车中，本机比对用户已有 Pressed 购买记录，提醒重复购买。

## 权限理由

storage：仅在扩展本机存储购买摘要、同步时间及连接设置，以便离线比对。用户可清除，不使用 Chrome Sync。

Host permissions / content scripts：订单簿域名用于找到用户已经打开的已登录标签页，由隔离内容脚本调用该站的 /api/extension/library。明确列举的购物网站内容脚本用于读取当前商品标题、标识与购物车商品链接，并在对应位置展示结果。不会读取其他网站、浏览历史或 cookies API。商店包不含 localhost 权限。

Remote code：No。所有 JavaScript 均打包在扩展内；远端仅返回 JSON 数据，不加载或执行远程脚本。

## 数据使用声明（与后台实际选项核对）

使用购买历史（Financial and payment information 中的 purchase history，不处理卡号）、当前支持网站的商品 URL（Web history 类别中 URLs，不访问历史 API）、页面商品标题/标识（Website content）。这些数据仅用于用户请求的查重功能，本地匹配；商品浏览数据不上报。购买摘要由用户已登录的私人网站经 HTTPS 下发。

不出售，不用于无关用途，不用于信用或贷款；无遥测。不要因不向广告商上传而勾选“不处理任何用户数据”。

## Reviewer instructions

This unlisted extension is a companion to an existing private, owner-only Pressed order book; there is no public sign-up. Do not use the account owner's private credentials or real orders for review.

A bundled, login-free demonstration is available: open the extension popup and click “查看演示（示例数据）” (View demo). It runs the same bundled matching function against fixed synthetic records and shows exact, possible, and no-match cases. It does not fetch, store, or change personal data. The screenshots use clearly labeled synthetic examples.

The real sync flow requires an already-open authenticated tab at https://record-manager-three.vercel.app. The isolated bridge requests /api/extension/library with that tab's existing session; unauthorized requests redirect to login. This private authentication path is not bypassed by the demonstration. If end-to-end authenticated access is needed by review, request an isolated test environment; no production credentials are supplied.

For matching: exact matches require equal validated GTIN or reliable same-product identifiers. Shopify pages without a verified same variant and unimported email confirmations only yield possible matches. Cancelled records are omitted by the authenticated API. No checkout or order mutation is performed by the extension.

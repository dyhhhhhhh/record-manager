# Pressed

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

在多家网站购买唱片的个人收藏者，需要在下单之前发现重复购买，减少取消订单的麻烦。

## Product Purpose

把邮件中的订单汇总为个人唱片簿，并在购物时提供已有购买记录。

## Capabilities and Constraints

- 现有 Next.js / Supabase 应用管理订单与单项取消。
- 本次确认开发 Chrome / Edge 扩展，在商品详情页和购物车显示提醒。
- 同条码或可靠商品标识显示已购买；同专辑但版本不确定显示可能重复。
- 已取消商品不计入已购买。尚未发货的有效订单仍计入。
- 缺少标识、邮件尚未同步时不能保证发现所有重复购买。

## Product Principles

- 区分确切匹配与待核对版本，不把推测展示为事实。
- 保留购买网站、订单号和状态，便于核实。
- 插件匹配在浏览器本地执行，不向购物网站发送订单库。

import { describe, expect, it } from "vitest";
import { parseOrderMessage } from "./order-mail-parser";
const source = (text: string, from = "info@cdjapan.co.jp") => Buffer.from(`From: ${from}\r\nSubject: Re:cancel order number 12345\r\nDate: Thu, 03 Dec 2026 10:00:00 +0000\r\n\r\n${text}`);
describe("CDJapan cancellation replies", () => {
  it("recognizes an explicit cancellation and refund for the same order", async () => {
    expect(await parseOrderMessage(source("As you requested, we canceled your order 12345 and refunded it."))).toMatchObject({ payload: { type: "cancellation", externalOrderId: "12345", cancellationScope: "full" } });
  });
  it("ignores a declined cancellation without marking the order cancelled", async () => {
    expect(await parseOrderMessage(source("Unfortunately, your order 12345 has already been handed over to the shipping carrier and will be shipped very soon so it cannot be canceled at this point."))).toMatchObject({ payload: { cancellationScope: "unknown" }, ignoreReason: "客服明确拒绝取消，保留原订单" });
  });
  it("does not accept another order or quoted text as confirmation", async () => {
    for (const text of ["We canceled your order 99999 and refunded it.", "> We canceled your order 12345 and refunded it.", "Please cancel order number 12345."]) {
      expect(await parseOrderMessage(source(text))).toMatchObject({ payload: { cancellationScope: "unknown" } });
    }
  });
  it("accepts a reply title without the word number", async () => {
    const mail = source("We canceled your order 12345 and refunded it.").toString().replace("cancel order number", "cancel order");
    expect(await parseOrderMessage(Buffer.from(mail))).toMatchObject({ payload: { cancellationScope: "full" } });
  });
  it("rejects unrelated senders", async () => {
    expect(await parseOrderMessage(source("We canceled your order 12345 and refunded it.", "info@example.com"))).toBeNull();
  });
});

import { NextResponse } from "next/server";
import { simpleParser } from "mailparser";
import { requireOwner } from "@/features/auth/require-owner";
import { QqImapGateway } from "@/features/mail/imap-gateway";
import { classifyOrderHeaders, parseOrderMessage } from "@/features/mail/order-mail-parser";
import { getServerEnv } from "@/lib/env";

export const runtime = "nodejs";
export const maxDuration = 300;

// Owner-only, read-only audit. Page by UID so large mailboxes can be inspected
// without losing progress to the function time limit. Never changes mail flags.
export async function POST(request: Request) {
  await requireOwner();
  const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
  if (!Number.isSafeInteger(after) || after < 0) {
    return NextResponse.json({ error: "Invalid UID cursor" }, { status: 400 });
  }
  const env = getServerEnv();
  const gateway = new QqImapGateway(env.QQ_IMAP_EMAIL, env.QQ_IMAP_AUTH_CODE);
  try {
    await gateway.connect();
    const uidValidity = String(await gateway.openInbox());
    const all = await gateway.searchCancellationCandidates();
    const remaining = all.filter((uid) => uid > after);
    const page = remaining.slice(0, 100);
    const headers = page.length ? await gateway.fetchHeaders(page) : [];
    const messages = [];
    for (const header of headers) {
      // QQ may return broader results for combined SEARCH/OR expressions.
      // Check the actual sender before reading any message body.
      const domain = header.from.toLowerCase().split("@").at(-1) ?? "";
      if (!["imusic.dk", "hmv.co.jp", "madebymutant.com", "blackscreenrecords.com", "lacedmusic.com", "cdjapan.co.jp"].some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`))) continue;
      const classification = classifyOrderHeaders(header);
      // Existing confirmation/shipment templates often contain a generic
      // cancellation footer; include them in the inventory without reparsing.
      if (classification && classification.type !== "cancellation") {
        messages.push({ uid: header.uid, subject: header.subject, classification });
        continue;
      }
      const source = await gateway.fetchSource(header.uid);
      const message = await simpleParser(source);
      const text = message.text ?? "";
      const excerpts = text.split(/\r?\n/).filter((line) => /cancel|キャンセル/i.test(line)).map((line) => line.trim().slice(0, 400)).slice(0, 12);
      const itemLines = classification?.type === "cancellation"
        ? text.split(/\r?\n/).filter((line) => /^\s*(?:Artist|Title|Quantity|Unit Price|Status)\s*:/i.test(line)).slice(0, 100)
        : [];
      const reviewText = !classification && /キャンセルとさせて|we cancel(?:ed|led) your order/i.test(text)
        ? text.slice(0, 8000) : undefined;
      let payload = null;
      let error = null;
      try { payload = (await parseOrderMessage(source))?.payload ?? null; }
      catch (cause) { error = cause instanceof Error ? cause.message : "Parse failed"; }
      messages.push({ uid: header.uid, messageId: header.messageId, subject: header.subject, receivedAt: header.receivedAt, classification, excerpts, itemLines, reviewText, payload, error });
    }
    return NextResponse.json({ uidValidity, total: all.length, messages, next: remaining.length > page.length ? page.at(-1) : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    return NextResponse.json({ error: cause instanceof Error ? cause.message : "Audit failed" }, { status: 502 });
  } finally {
    await gateway.close();
  }
}

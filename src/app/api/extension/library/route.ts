import { readAllRows } from "@/features/purchase-check/read-all";
import { NextResponse } from "next/server";
import { requireOwner } from "@/features/auth/require-owner";
import { buildPurchaseSnapshot, type SnapshotItem, type SnapshotOrder } from "@/features/purchase-check/snapshot";
import type { UnifiedMailEvent } from "@/features/orders/unified-orders";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireOwner();
  const supabase = await createSupabaseServerClient();
  const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie" };
  try {
    const [orders, items, events, sync] = await Promise.all([
      readAllRows<SnapshotOrder>((from, to) => supabase.from("orders")
        .select("id,merchant,external_order_id,ordered_at,currency,effective_total,fulfillment_status,cancelled_at")
        .eq("user_id", user.id).order("id").range(from, to)),
      // order_items is protected by the existing owner/order RLS policies.
      readAllRows<SnapshotItem>((from, to) => supabase.from("order_items")
        .select("id,order_id,album_title,artist_name,quantity,cancelled_at,product_url,source_image_url,merchant_item_id")
        .order("id").range(from, to)),
      readAllRows<UnifiedMailEvent>((from, to) => supabase.from("mail_events")
        .select("id,merchant,event_type,status,external_order_id,received_at,parsed_payload,parse_errors,authentication_verified,related_order_id,manually_cancelled_at")
        .eq("user_id", user.id).order("id").range(from, to)),
      supabase.from("mail_sync_state").select("last_synced_at").eq("user_id", user.id)
        .order("last_synced_at", { ascending: false }).limit(1)
    ]);
    if (sync.error) throw new Error("读取邮箱同步时间失败");
    return NextResponse.json(buildPurchaseSnapshot(orders, items, events, sync.data?.[0]?.last_synced_at ?? null), { headers });
  } catch {
    return NextResponse.json({ error: "无法读取完整订单摘要，请稍后重试。" }, { status: 503, headers });
  }
}

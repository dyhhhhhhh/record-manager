"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "@/features/auth/require-owner";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { orderDetailHref } from "@/lib/merchant";
import { moneySchema, type Merchant } from "@/types/domain";

async function resolve(eventId: string, orderId: string | null, merchant: Merchant, externalOrderId: string, values: {
  mode: "full" | "items" | "ignore"; ids: string[]; total: string | null;
}) {
  await requireOwner();
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("resolve_cancellation_event", {
      p_event_id: eventId, p_order_id: orderId, p_mode: values.mode,
      p_item_ids: values.ids, p_effective_total: values.total
    });
    if (error) throw new Error("取消处理未保存，请检查订单是否已变更、是否选中了全部商品，以及最终金额是否正确。");
  } catch (error) {
    redirect(`${orderDetailHref(merchant, externalOrderId)}?error=${encodeURIComponent(error instanceof Error ? error.message : "取消处理失败")}`);
  }
  revalidatePath("/");
  revalidatePath("/orders");
  revalidatePath(orderDetailHref(merchant, externalOrderId));
}

export async function confirmMailCancellationAction(eventId: string, orderId: string, merchant: Merchant, externalOrderId: string, data: FormData) {
  await requireOwner();
  const parsed = z.object({
    mode: z.enum(["full", "items"]), ids: z.array(z.uuid()), total: moneySchema, reviewed: z.literal("on")
  }).safeParse({ mode: data.get("mode"), ids: data.getAll("itemId"), total: data.get("effectiveTotal"), reviewed: data.get("reviewed") });
  if (!parsed.success || (parsed.data.mode === "items" && !parsed.data.ids.length)) {
    redirect(`${orderDetailHref(merchant, externalOrderId)}?error=${encodeURIComponent("请选择取消范围、核对商品，并填写最终实付金额。")}`);
  }
  await resolve(eventId, orderId, merchant, externalOrderId, {
    mode: parsed.data.mode, ids: parsed.data.mode === "full" ? [] : parsed.data.ids, total: parsed.data.total
  });
}

export async function ignoreMailCancellationAction(eventId: string, merchant: Merchant, externalOrderId: string) {
  await resolve(eventId, null, merchant, externalOrderId, { mode: "ignore", ids: [], total: null });
}

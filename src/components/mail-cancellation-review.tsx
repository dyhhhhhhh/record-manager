"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

type Props = {
  action: (data: FormData) => Promise<void>;
  items: Array<{ id: string; title: string; artist: string; quantity: number }>;
  selectedIds: string[];
  currency: string;
  currentTotal: string;
};

function Submit() {
  const { pending } = useFormStatus();
  return <button className="rounded-lg bg-[var(--green)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={pending}>
    {pending ? "正在保存…" : "确认取消范围与金额"}
  </button>;
}

export function MailCancellationReview({ action, items, selectedIds, currency, currentTotal }: Props) {
  const [mode, setMode] = useState("items");
  return <form action={action} className="mt-4 space-y-4">
    <fieldset className="flex flex-wrap gap-5 text-sm">
      <legend className="mb-2 font-semibold">取消范围</legend>
      <label className="flex items-center gap-2"><input checked={mode === "items"} name="mode" onChange={() => setMode("items")} type="radio" value="items" />部分商品</label>
      <label className="flex items-center gap-2"><input checked={mode === "full"} name="mode" onChange={() => setMode("full")} type="radio" value="full" />整笔订单</label>
    </fieldset>
    {mode === "items" ? <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold">核对要取消的商品</legend>
      {items.map((item) => <label className="flex items-start gap-3 rounded-lg border border-[var(--line)] bg-white p-3 text-sm" key={item.id}>
        <input className="mt-1 shrink-0" defaultChecked={selectedIds.includes(item.id)} name="itemId" type="checkbox" value={item.id} />
        <span className="min-w-0 break-words">{item.artist} · {item.title}<span className="ml-2 text-[var(--muted)]">× {item.quantity}</span></span>
      </label>)}
      <p className="text-xs leading-5 text-[var(--muted)]">每个勾选项会取消该商品行的全部数量。全部剩余商品都取消时，请选“整笔订单”。同一行只退部分数量时，请先手动调整保留数量和订单实付，再忽略此通知，不要直接勾选整行。</p>
    </fieldset> : <p className="text-sm text-red-800">确认后整笔订单将标为已取消，所有商品将从有效收藏中排除。</p>}
    <label className="block max-w-sm text-sm font-semibold">取消后的订单实付（{currency}）
      <input className="mt-2 block h-11 w-full rounded-lg border border-[var(--line)] bg-white px-3 font-normal" inputMode="decimal" name="effectiveTotal" placeholder={`当前记录 ${currentTotal}，请填写最终金额`} required />
    </label>
    <p className="text-xs text-[var(--muted)]">请根据商家的最终金额填写，包含取消后仍需支付的运费和费用；系统不会按商品单价猜测退款。</p>
    <label className="flex items-start gap-2 text-sm"><input className="mt-1" name="reviewed" required type="checkbox" />我已核对原邮件、取消商品和最终金额</label>
    <Submit />
  </form>;
}

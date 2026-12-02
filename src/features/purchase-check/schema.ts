import { z } from "zod";
import { merchantSchema } from "@/types/domain";

export const purchaseSchema = z.object({
  id: z.string().max(200),
  merchant: merchantSchema,
  orderNumber: z.string().min(1).max(200),
  orderedAt: z.string().max(100),
  status: z.enum(["ordered", "shipped", "received", "pending_import"]),
  title: z.string().min(1).max(2000),
  artist: z.string().max(1000),
  quantity: z.number().int().positive(),
  productUrl: z.string().max(4000).nullable(),
  barcode: z.string().nullable(),
  merchantItemId: z.string().max(200).nullable()
});
export const purchaseSnapshotSchema = z.object({
  version: z.literal(1),
  generatedAt: z.iso.datetime(),
  mailSyncedAt: z.string().nullable(),
  purchases: z.array(purchaseSchema).max(50000)
});
export type Purchase = z.infer<typeof purchaseSchema>;
export type PurchaseSnapshot = z.infer<typeof purchaseSnapshotSchema>;

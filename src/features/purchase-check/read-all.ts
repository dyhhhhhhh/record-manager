// Keep each page below Supabase's default limit; never silently export only the first 1,000 rows.
export async function readAllRows<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const result: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await read(from, from + 499);
    if (error || !data) throw new Error("读取订单摘要失败");
    result.push(...data);
    if (data.length < 500) return result;
    if (result.length >= 50000) throw new Error("订单摘要超过插件容量，请联系维护者");
  }
}

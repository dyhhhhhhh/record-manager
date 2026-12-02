export default function ExtensionPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 py-6">
      <header>
        <p className="text-sm font-bold text-[var(--accent)]">PRESSED · 浏览器插件</p>
        <h1 className="mt-3 text-3xl font-semibold">下单前，看看是否已经买过</h1>
        <p className="mt-4 leading-7 text-[var(--muted)]">在支持的商品详情页和购物车中查看购买记录。相同商品显示“已购买”，版本不确定时显示“可能重复”；已取消的订单和商品不计入。</p>
      </header>
      <section className="rounded-3xl border border-[var(--line)] bg-white/80 p-6 sm:p-8">
        <h2 className="text-xl font-semibold">安装到 Chrome 或 Edge</h2>
        <p className="mt-3 leading-7 text-[var(--muted)]">当前提供手动安装版，尚未上架扩展商店。安装包不包含你的订单或登录信息。</p>
        <a className="mt-5 inline-flex min-h-12 items-center rounded-full bg-[var(--green)] px-6 font-bold text-white" href="/downloads/pressed-purchase-check.zip" download>下载安装包 · v0.1.1</a>
        <ol className="mt-6 list-decimal space-y-4 pl-5 leading-7">
          <li>下载并解压 ZIP，保留解压后的文件夹。</li>
          <li>打开 <code>chrome://extensions</code>（Edge 使用 <code>edge://extensions</code>），开启“开发者模式”。</li>
          <li>点击“加载已解压的扩展程序”，选择包含 <code>manifest.json</code> 的文件夹。</li>
          <li>保持此网站已登录并打开，点击浏览器工具栏中的 Pressed 插件，再点击同步按钮。</li>
        </ol>
      </section>
      <section className="space-y-3 leading-7">
        <h2 className="text-xl font-semibold">使用与更新</h2>
        <p><a className="underline underline-offset-4" href="/extension-privacy.html">阅读插件隐私政策</a></p>
        <p>支持 iMusic、HMV Japan、CDJapan、Mutant、Black Screen Records 和 Laced。不同网站的页面结构可能变化，未找到记录不代表从未购买。</p>
        <p className="text-[var(--muted)]">取消订单或更新记录后，请打开此网站并重新同步插件。购买索引保存在当前浏览器；插件中可清除缓存。更新插件时，下载新安装包替换原文件夹，并在扩展管理页点击重新加载。</p>
      </section>
    </div>
  );
}

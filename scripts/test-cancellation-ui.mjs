import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('dist/cancellation-preview');
await mkdir(output, { recursive: true });
const cssFiles = (await readdir('.next/static', { recursive: true })).filter((name) => name.endsWith('.css'));
const css = (await Promise.all(cssFiles.map((name) => readFile(`.next/static/${name}`, 'utf8')))).join('\n');
const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MailCancellationReview } from './src/components/mail-cancellation-review';
createRoot(document.getElementById('root')).render(<section className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
<h1 className="text-2xl font-semibold">取消邮件待核对</h1><p className="mt-2 text-sm">演示数据 · HMV 商品取消通知</p>
<p className="mt-2 text-sm">这封邮件没有可靠的整单取消依据，不会自动取消整单。</p>
<MailCancellationReview action={async data => { window.reviewed = Object.fromEntries(data.entries()); }} currency="JPY" currentTotal="6000" selectedIds={['one']}
items={[{id:'one',title:'示例专辑 A（限定版）',artist:'示例艺人',quantity:1},{id:'two',title:'示例专辑 B',artist:'另一位艺人',quantity:2}]} />
</section>);
` }, bundle: true, format: 'iife', write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.setContent('<html lang="zh-CN"><head><meta charset="utf-8"></head><body><main style="padding:24px" id="root"></main></body></html>');
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.getByText('确认取消范围与金额', { exact: true }).waitFor();
  await expect(page.getByLabel(/示例专辑 A/)).toBeChecked();
  await expect(page.getByLabel(/示例专辑 B/)).not.toBeChecked();
  await page.screenshot({ path: `${output}/desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${output}/mobile.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByLabel(/取消后的订单实付/).fill('4000');
  await page.getByLabel(/我已核对/).check();
  await page.getByRole('button', { name: '确认取消范围与金额' }).click();
  await expect.poll(() => page.evaluate(() => window.reviewed)).toMatchObject({ mode: 'items', itemId: 'one', effectiveTotal: '4000', reviewed: 'on' });
  await page.getByLabel('整笔订单', { exact: true }).check();
  await expect(page.getByRole('checkbox', { name: /示例专辑 A/ })).toHaveCount(0);
  console.log('PASS: desktop/mobile layout, unique-item preselection, explicit amount/review, form submission, and whole-order mode.');
} finally { await browser.close(); }

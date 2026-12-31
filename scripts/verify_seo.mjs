#!/usr/bin/env node
// SEO 전수 검증 — every static /b/{slug}/index.html must carry unique, complete:
//   <title> · <meta name="description"> · og:title · og:description · og:url · <link rel="canonical">
// Also checks the prerendered home (dist/index.html) meta.
//
// Usage:  npm run build && npm run verify:seo   (or: node scripts/verify_seo.mjs)

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE_URL = 'https://brand-wordchain.vercel.app';

function pick(html, re) {
  const m = html.match(re);
  return m ? m[1].trim() : null;
}

const FIELDS = {
  title: /<title>([^<]+)<\/title>/,
  description: /<meta\s+name="description"\s+content="([^"]*)"/,
  ogTitle: /<meta\s+property="og:title"\s+content="([^"]*)"/,
  ogDescription: /<meta\s+property="og:description"\s+content="([^"]*)"/,
  ogUrl: /<meta\s+property="og:url"\s+content="([^"]*)"/,
  canonical: /<link\s+rel="canonical"\s+href="([^"]*)"/,
};

export function extractSeo(html) {
  const out = {};
  for (const [key, re] of Object.entries(FIELDS)) out[key] = pick(html, re);
  return out;
}

/**
 * Audit every brand page (and the home) under `distDir`.
 * Returns { total, checked, home, failures, samples }.
 */
export function auditSeo(distDir, { siteUrl = SITE_URL, limitSamples = 5, dataset = null } = {}) {
  const data = dataset || JSON.parse(readFileSync(path.join(distDir, 'data', 'brands.json'), 'utf-8'));
  const bRoot = path.join(distDir, 'b');
  const failures = [];
  const titleSeen = new Map();
  const descSeen = new Map();
  const canonicalSeen = new Map();
  const ogUrlSeen = new Map();
  const samples = [];
  let checked = 0;

  for (const brand of data.brands) {
    const file = path.join(bRoot, brand.slug, 'index.html');
    if (!existsSync(file)) {
      failures.push(`${brand.slug}: missing page`);
      continue;
    }
    checked += 1;
    const html = readFileSync(file, 'utf-8');
    const seo = extractSeo(html);
    const expectedUrl = `${siteUrl}/b/${encodeURIComponent(brand.slug)}`;
    const problems = [];

    for (const [key, value] of Object.entries(seo)) {
      if (!value) problems.push(`missing ${key}`);
    }
    if (seo.title && !seo.title.includes(brand.name)) problems.push('title lacks brand name');
    if (seo.description && !seo.description.includes(brand.name)) problems.push('description lacks brand name');
    if (seo.description && seo.description.length < 40) problems.push('description too short');
    if (seo.ogTitle && seo.title && seo.ogTitle !== seo.title) problems.push('og:title differs from <title>');
    if (seo.ogDescription && seo.description && seo.ogDescription !== seo.description) problems.push('og:description differs from description');
    if (seo.canonical && seo.canonical !== expectedUrl) problems.push(`canonical mismatch (${seo.canonical})`);
    if (seo.ogUrl && seo.ogUrl !== expectedUrl) problems.push(`og:url mismatch (${seo.ogUrl})`);
    for (const key of ['title', 'description', 'ogTitle', 'ogDescription']) {
      if (seo[key] && /NaN|undefined/.test(seo[key])) problems.push(`NaN/undefined in ${key}`);
    }

    if (seo.title) {
      if (titleSeen.has(seo.title)) problems.push(`duplicate title with ${titleSeen.get(seo.title)}`);
      else titleSeen.set(seo.title, brand.name);
    }
    if (seo.description) {
      if (descSeen.has(seo.description)) problems.push(`duplicate description with ${descSeen.get(seo.description)}`);
      else descSeen.set(seo.description, brand.name);
    }
    if (seo.canonical) {
      if (canonicalSeen.has(seo.canonical)) problems.push(`duplicate canonical with ${canonicalSeen.get(seo.canonical)}`);
      else canonicalSeen.set(seo.canonical, brand.name);
    }
    if (seo.ogUrl) {
      if (ogUrlSeen.has(seo.ogUrl)) problems.push(`duplicate og:url with ${ogUrlSeen.get(seo.ogUrl)}`);
      else ogUrlSeen.set(seo.ogUrl, brand.name);
    }

    if (problems.length) failures.push(`${brand.name}: ${problems.join('; ')}`);
    if (samples.length < limitSamples && ['다이소', '토스', '스타벅스', '무신사', '이케아'].includes(brand.name)) {
      samples.push({ name: brand.name, url: expectedUrl, ...seo });
    }
  }

  // Home page meta
  const homePath = path.join(distDir, 'index.html');
  let home = null;
  if (!existsSync(homePath)) {
    failures.push('home: missing dist/index.html');
  } else {
    const homeHtml = readFileSync(homePath, 'utf-8');
    const seo = extractSeo(homeHtml);
    const problems = [];
    for (const [key, value] of Object.entries(seo)) if (!value) problems.push(`missing ${key}`);
    if (seo.canonical && seo.canonical !== `${siteUrl}/`) problems.push(`canonical mismatch (${seo.canonical})`);
    if (seo.ogUrl && seo.ogUrl !== `${siteUrl}/`) problems.push(`og:url mismatch (${seo.ogUrl})`);
    if (problems.length) failures.push(`home: ${problems.join('; ')}`);
    home = seo;
  }

  return { total: data.brands.length, checked, home, failures, samples };
}

function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const distDir = path.join(here, '..', 'dist');
  if (!existsSync(path.join(distDir, 'data', 'brands.json'))) {
    console.error('verify_seo: dist/ not built. Run `npm run build` first.');
    process.exit(2);
  }
  const result = auditSeo(distDir);
  console.log(`verify_seo: checked ${result.checked}/${result.total} brand pages + home`);
  for (const s of result.samples) {
    console.log(`\n  [${s.name}] ${s.url}`);
    console.log(`    title        : ${s.title}`);
    console.log(`    description  : ${s.description.slice(0, 90)}…`);
    console.log(`    og:title     : ${s.ogTitle === s.title ? '= title ✓' : s.ogTitle}`);
    console.log(`    og:description: ${s.ogDescription === s.description ? '= description ✓' : 'DIFF'}`);
    console.log(`    og:url       : ${s.ogUrl}`);
    console.log(`    canonical    : ${s.canonical}`);
  }
  if (result.failures.length) {
    console.error(`\nverify_seo: ${result.failures.length} page(s) with problems`);
    for (const f of result.failures.slice(0, 20)) console.error(`  FAIL ${f}`);
    process.exit(1);
  }
  console.log(`\nverify_seo: PASS — all ${result.checked} brand pages carry unique title/description/og:title/og:description/og:url/canonical (+ home meta).`);
}

const isCli = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isCli) main();

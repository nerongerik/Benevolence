import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const origin = (process.env.EXPO_PUBLIC_SITE_ORIGIN || 'https://www.dobrotoljublje.com').replace(/\/$/, '');
const publicIndexing = process.env.EXPO_PUBLIC_WEB_INDEXING === 'public';
const pages = [
  ['index.html', 'Benevolence'],
  ['contact.html', 'Contact — Benevolence'],
  ['privacy.html', 'Privacy — Benevolence'],
  ['login.html', 'Sign In — Benevolence'],
  ['dashboard.html', 'Dashboard — Benevolence'],
];

await assert.rejects(access(resolve('dist/+not-found.html')));
for (const asset of ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'android-chrome-192x192.png', 'android-chrome-512x512.png', 'site.webmanifest', 'robots.txt']) {
  await access(resolve('dist', asset));
}
for (const font of ['Regular', 'Medium', 'SemiBold', 'Bold', 'Italic']) await access(resolve('dist/fonts', `Literata-${font}.ttf`));

for (const [file, title] of pages) {
  const html = await readFile(resolve('dist', file), 'utf8');
  assert.match(html, new RegExp(`<title>${title}</title>`));
  assert.match(html, /<meta name="description" content="[^"]+"/);
  assert.match(html, /<meta property="og:title" content="[^"]+"/);
  assert.match(html, /<link rel="manifest" href="\/site\.webmanifest"/);
  assert.match(html, /fonts-loading/);
  assert.match(html, /benevolence-fresco\.png/);
  if (file === 'dashboard.html') {
    assert.match(html, /name="robots" content="noindex, nofollow, noarchive"/);
    assert.doesNotMatch(html, /accessToken|refreshToken|fcmToken/i);
  } else if (publicIndexing) {
    assert.match(html, new RegExp(`rel="canonical" href="${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  } else {
    assert.match(html, /name="robots" content="noindex, nofollow, noarchive"/);
    assert.doesNotMatch(html, /rel="canonical"/);
  }
}

const robots = await readFile(resolve('dist/robots.txt'), 'utf8');
if (publicIndexing) {
  assert.match(robots, new RegExp(`Sitemap: ${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/sitemap\\.xml`));
  const sitemap = await readFile(resolve('dist/sitemap.xml'), 'utf8');
  for (const path of ['/', '/contact', '/privacy', '/login']) assert.match(sitemap, new RegExp(`<loc>${origin}${path}</loc>`));
  for (const excluded of ['/dashboard', '/settings', '/contributing', '/onboarding', '/preferences', '/submissions', '/wisdom', '/_layout']) assert.doesNotMatch(sitemap, new RegExp(`<loc>[^<]*${excluded.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</loc>`));
} else {
  assert.equal(robots, 'User-agent: *\nDisallow: /\n');
}

console.log(`Static export verified (${publicIndexing ? 'public' : 'noindex'} policy).`);

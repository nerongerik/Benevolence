import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const origin = (process.env.EXPO_PUBLIC_SITE_ORIGIN || 'https://www.dobrotoljublje.com').replace(/\/$/, '');
const publicIndexing = process.env.EXPO_PUBLIC_WEB_INDEXING === 'public';
const routes = ['/', '/contact', '/privacy', '/login'];
const output = resolve('dist');

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map(route => `  <url><loc>${origin}${route === '/' ? '/' : route}</loc></url>`).join('\n')}
</urlset>
`;
const robots = publicIndexing
  ? `User-agent: *\nAllow: /\nDisallow: /dashboard\nSitemap: ${origin}/sitemap.xml\n`
  : 'User-agent: *\nDisallow: /\n';

await mkdir(output, { recursive: true });
await rm(resolve(output, '+not-found.html'), { force: true });
await writeFile(resolve(output, 'site.webmanifest'), `${JSON.stringify({
  name: 'Benevolence',
  short_name: 'Benevolence',
  description: 'An open-source, ad-free collection of daily wisdom.',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  theme_color: '#453b31',
  background_color: '#453b31',
  icons: [
    { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  ],
}, null, 2)}\n`);
await writeFile(resolve(output, 'robots.txt'), robots);
if (publicIndexing) await writeFile(resolve(output, 'sitemap.xml'), sitemap);

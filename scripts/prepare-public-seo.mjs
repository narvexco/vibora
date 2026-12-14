import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const distDirectory = resolve(scriptDirectory, '..', 'dist');
const defaultOrigin = 'https://vibora-psi.vercel.app';
const configuredUrl = (process.env.VITE_PUBLIC_APP_URL || defaultOrigin).trim();
let publicUrl;

try {
  publicUrl = new URL(configuredUrl);
} catch {
  throw new Error('VITE_PUBLIC_APP_URL must be a valid HTTPS origin.');
}

if (publicUrl.protocol !== 'https:' || publicUrl.username || publicUrl.password || publicUrl.search || publicUrl.hash || !['', '/'].includes(publicUrl.pathname)) {
  throw new Error('VITE_PUBLIC_APP_URL must be an HTTPS origin only, without credentials, path, query, or hash.');
}

const origin = publicUrl.origin;
const publicFiles = ['index.html', 'robots.txt', 'sitemap.xml', 'llms.txt'];
for (const filename of publicFiles) {
  const path = resolve(distDirectory, filename);
  const source = await readFile(path, 'utf8');
  const rendered = source.replaceAll(defaultOrigin, origin);
  if (origin !== defaultOrigin && rendered.includes(defaultOrigin)) throw new Error(`${filename} still contains the old canonical origin.`);
  await writeFile(path, rendered, 'utf8');
}

const sitemap = await readFile(resolve(distDirectory, 'sitemap.xml'), 'utf8');
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, value]) => value.trim());
const allowedPaths = new Set(['/', '/marketplace', '/ai-tools']);
if (!locations.length || new Set(locations).size !== locations.length) throw new Error('Sitemap must contain at least one unique public URL.');
for (const location of locations) {
  const url = new URL(location);
  if (url.origin !== origin || !allowedPaths.has(url.pathname) || url.search || url.hash) {
    throw new Error(`Unexpected or non-canonical sitemap URL: ${location}`);
  }
}

const indexHtml = await readFile(resolve(distDirectory, 'index.html'), 'utf8');
if (!indexHtml.includes(`href="${origin}/"`) || !indexHtml.includes(`content="${origin}/og-image.png"`)) {
  throw new Error('Canonical URL or PNG social image metadata is missing from the built HTML.');
}
const jsonLdBlock = indexHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i)?.[1];
if (!jsonLdBlock || !JSON.stringify(JSON.parse(jsonLdBlock)).includes(origin)) {
  throw new Error('JSON-LD is missing or does not use the configured public origin.');
}
const robots = await readFile(resolve(distDirectory, 'robots.txt'), 'utf8');
if (!robots.includes(`Sitemap: ${origin}/sitemap.xml`)) throw new Error('robots.txt sitemap URL does not match the configured origin.');
const llms = await readFile(resolve(distDirectory, 'llms.txt'), 'utf8');
if (!llms.includes(`${origin}/marketplace`) || !llms.includes(`${origin}/ai-tools`)) {
  throw new Error('llms.txt public links do not match the configured origin.');
}
console.info(`Public SEO assets prepared for ${origin}; validated ${locations.length} sitemap URLs.`);

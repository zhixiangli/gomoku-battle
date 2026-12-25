import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const distDir = path.join(repoRoot, 'dist');
const webDir = path.join(repoRoot, 'web');

const SITE_URL = 'https://zhixiangli.github.io/gomoku-battle/';
const OG_IMAGE_URL = 'https://zhixiangli.github.io/gomoku-battle/og.png';
const REPO_URL = 'https://github.com/zhixiangli/gomoku-battle';

function readMeta(html, attrName, attrValue) {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const attrRe = new RegExp(`\\b${attrName}\\s*=\\s*"([^"]*)"`, 'i');
  const contentRe = /\bcontent\s*=\s*"([^"]*)"/i;
  for (const tag of tags) {
    const match = tag.match(attrRe);
    if (match && match[1].toLowerCase() === attrValue.toLowerCase()) {
      const content = tag.match(contentRe);
      return content ? content[1] : null;
    }
  }
  return null;
}

describe('dist build output and SEO/GEO bundle', () => {
  it('contains all required static site files and omits tests/build scripts', () => {
    const required = [
      'index.html',
      'styles.css',
      'app.js',
      'replay.js',
      'default-game.js',
      'favicon.svg',
      'og.svg',
      'og.png',
      'robots.txt',
      'sitemap.xml',
      'llms.txt',
    ];
    for (const file of required) {
      assert.equal(fs.existsSync(path.join(distDir, file)), true, `missing dist/${file}`);
    }
    assert.equal(fs.existsSync(path.join(distDir, 'tests')), false, 'dist must not ship tests/');
    assert.equal(fs.existsSync(path.join(distDir, 'build.mjs')), false, 'dist must not ship build.mjs');
    assert.equal(fs.existsSync(path.join(webDir, 'og.png')), false, 'web/og.png binary must not exist');
  });

  it('renders dist/og.png as a valid 1280x640 PNG', () => {
    const buf = fs.readFileSync(path.join(distDir, 'og.png'));
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(buf.subarray(0, 8).equals(sig), true, 'invalid PNG signature');
    assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR');
    assert.equal(buf.readUInt32BE(16), 1280, 'og.png width must be 1280');
    assert.equal(buf.readUInt32BE(20), 640, 'og.png height must be 640');
    assert.ok(buf.length > 4000, 'og.png looks unexpectedly tiny/blank');
  });

  it('has compliant title, description, canonical, OpenGraph, and Twitter tags', () => {
    const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');

    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    assert.ok(titleMatch, 'missing <title>');
    const title = titleMatch[1].trim();
    assert.ok(title.length > 0 && title.length <= 60, `title length ${title.length} > 60: ${title}`);

    const description = readMeta(html, 'name', 'description');
    assert.ok(description, 'missing meta description');
    assert.ok(
      description.length > 0 && description.length <= 155,
      `description length ${description.length} > 155: ${description}`,
    );

    assert.match(html, new RegExp(`<link\\b[^>]*rel="canonical"[^>]*href="${SITE_URL}"`, 'i'));

    assert.equal(readMeta(html, 'property', 'og:title'), title);
    assert.equal(readMeta(html, 'property', 'og:description'), description);
    assert.equal(readMeta(html, 'property', 'og:image'), OG_IMAGE_URL);
    assert.equal(readMeta(html, 'property', 'og:url'), SITE_URL);
    assert.equal(readMeta(html, 'property', 'og:type'), 'website');

    assert.equal(readMeta(html, 'name', 'twitter:card'), 'summary_large_image');
    assert.equal(readMeta(html, 'name', 'twitter:title'), title);
    assert.equal(readMeta(html, 'name', 'twitter:description'), description);
    assert.equal(readMeta(html, 'name', 'twitter:image'), OG_IMAGE_URL);
  });

  it('embeds valid JSON-LD with SoftwareSourceCode and WebApplication', () => {
    const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    const match = html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
    assert.ok(match, 'missing JSON-LD script');
    const data = JSON.parse(match[1]);
    assert.equal(data['@context'], 'https://schema.org');
    assert.ok(Array.isArray(data['@graph']), 'expected @graph array');

    const source = data['@graph'].find((n) => n['@type'] === 'SoftwareSourceCode');
    const app = data['@graph'].find((n) => n['@type'] === 'WebApplication');
    assert.ok(source, 'missing SoftwareSourceCode JSON-LD node');
    assert.ok(app, 'missing WebApplication JSON-LD node');

    assert.equal(source.codeRepository, REPO_URL);
    assert.match(source.license, /Apache/i);
    assert.ok(source.programmingLanguage);
    assert.equal(source.author.name, 'Zhixiang Li');

    assert.equal(app.url, SITE_URL);
    assert.equal(app.image, OG_IMAGE_URL);
    assert.match(app.license, /Apache/i);
    assert.equal(app.author.name, 'Zhixiang Li');
  });

  it('provides valid robots.txt, sitemap.xml, and concise llms.txt', () => {
    const robots = fs.readFileSync(path.join(distDir, 'robots.txt'), 'utf8');
    assert.match(robots, /^User-agent:\s*\*/m);
    assert.match(robots, /^Allow:\s*\//m);
    assert.match(robots, new RegExp(`^Sitemap:\\s*${SITE_URL}sitemap\\.xml$`, 'm'));

    const sitemap = fs.readFileSync(path.join(distDir, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(sitemap, /<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    assert.ok(sitemap.includes(`<loc>${SITE_URL}</loc>`));

    const llms = fs.readFileSync(path.join(distDir, 'llms.txt'), 'utf8');
    assert.match(llms, /^#\s+Gomoku Battle/m);
    assert.ok(llms.includes(REPO_URL));
    assert.ok(llms.includes(SITE_URL));
    assert.ok(llms.length < 2500, 'llms.txt should stay concise');
  });

  it('ignores /dist/ in .gitignore', () => {
    const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
    assert.match(gitignore, /^\/?dist\/?$/m);
  });
});

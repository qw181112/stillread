import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { parseHTML } from '../worker/node_modules/linkedom/esm/index.js';
import {
  cleanUrl,
  extractJsonLdArticle,
  plainTextToHtml,
  isContentRelevantToTitle,
  pruneExtraArticles,
  markdownToSimpleHtml,
} from '../worker/worker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('cleanUrl strips tracking parameters and preserves core query params', () => {
  const dirty =
    'https://news.tvbs.com.tw/money/4068015?id=99&utm_source=facebook&utm_medium=fbarticlepic&fbclid=IwZXh0bg';
  assert.equal(cleanUrl(dirty), 'https://news.tvbs.com.tw/money/4068015?id=99');
});

test('cleanUrl unwraps Facebook l.php redirect and strips utm params', () => {
  const fbLink =
    'https://l.facebook.com/l.php?u=' +
    encodeURIComponent('https://www.bnext.com.tw/article/93597/0056-dividend-q1-2027?utm_source=Facebook&fbclid=abc');
  assert.equal(cleanUrl(fbLink), 'https://www.bnext.com.tw/article/93597/0056-dividend-q1-2027');
});

test('pruneExtraArticles keeps first top-level article and removes infinite-scroll siblings', () => {
  const html = `
    <html><body>
      <main>
        <article id="main-art"><p>0056 配息分析正文</p><article id="nested">內嵌引用</article></article>
        <article id="next-art"><p>2027 AI TAIWAN 未來商務展廣編</p></article>
        <article id="third-art"><p>第三篇推薦文章</p></article>
      </main>
    </body></html>
  `;
  const { document } = parseHTML(html);
  pruneExtraArticles(document);
  assert.ok(document.getElementById('main-art'));
  assert.ok(document.getElementById('nested'));
  assert.equal(document.getElementById('next-art'), null);
  assert.equal(document.getElementById('third-art'), null);
});

test('isContentRelevantToTitle catches mismatched advertorial body (0056 regression)', () => {
  const title = '0056配息恐縮水，2027第一季剩1元？除息日、發放日一次看';
  const advertorial =
    '企業想導入 AI，卻不知道市場上有哪些合適的解決方案，這正是 AI TAIWAN 未來商務展希望解決的問題，展區規劃涵蓋行銷與製造。';
  const realBody =
    '元大高股息（0056）2026年第4季配息1.72元，但2027第一季配息恐縮水至1元，除息日與發放日整理如下。';

  assert.equal(isContentRelevantToTitle(title, advertorial), false);
  assert.equal(isContentRelevantToTitle(title, realBody), true);
});

test('extractJsonLdArticle extracts NewsArticle body from @graph and standalone JSON-LD', () => {
  const longBody = '元大高股息0056配息最新試算與除息日整理。'.repeat(12);
  const html = `
    <html><head>
      <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "NewsArticle",
              "headline": "0056 配息恐縮水？",
              "author": { "name": "測試記者" },
              "publisher": { "name": "數位時代" },
              "articleBody": "${longBody}"
            }
          ]
        }
      </script>
    </head><body></body></html>
  `;
  const { document } = parseHTML(html);
  const extracted = extractJsonLdArticle(document);
  assert.ok(extracted);
  assert.equal(extracted.title, '0056 配息恐縮水？');
  assert.equal(extracted.byline, '測試記者');
  assert.equal(extracted.siteName, '數位時代');
  assert.ok(extracted.articleBody.includes('0056'));
});

test('plainTextToHtml and markdownToSimpleHtml escape HTML injection safely', () => {
  const xss = '<script>alert(1)</script>\n\n## 標題';
  const plainOut = plainTextToHtml(xss);
  const mdOut = markdownToSimpleHtml(xss);
  assert.equal(plainOut.includes('<script>'), false);
  assert.ok(plainOut.includes('&lt;script&gt;'));
  assert.equal(mdOut.includes('<script>'), false);
  assert.ok(mdOut.includes('<h2>標題</h2>'));
});

test('web/index.html static integrity: valid inline JS, required DOM IDs, and no leaked secrets', () => {
  const htmlPath = path.join(ROOT, 'web', 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'inline <script> block must exist');
  assert.doesNotThrow(() => new vm.Script(scriptMatch[1]), 'inline JS must have valid syntax');

  assert.ok(
    html.includes("const WORKER_URL = 'https://clean-reader-worker.stillread.workers.dev'"),
    'WORKER_URL must point to deployed Cloudflare Worker'
  );

  for (const id of ['urlInput', 'loadBtn', 'pasteGoBtn', 'aiBtn', 'keyBtn', 'autoAiCheck', 'aiBox', 'welcomeView']) {
    assert.ok(html.includes(`id="${id}"`), `Missing required element id="${id}"`);
  }

  assert.equal(html.includes('AI_PASSCODE'), false, 'Frontend must not contain server secret names');
});

test('web/manifest.json is valid PWA manifest with share_target', () => {
  const manifestPath = path.join(ROOT, 'web', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.share_target?.method, 'GET');
  assert.equal(manifest.share_target?.params?.url, 'url');
});

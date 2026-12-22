import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function cleanUrl(rawUrl) {
  let u = new URL(rawUrl.trim());
  if (u.hostname.endsWith('facebook.com') && u.pathname === '/l.php') {
    const target = u.searchParams.get('u');
    if (target) u = new URL(target);
  }
  const stripParams = [
    'fbclid', 'gclid', 'igshid', 'openExternalBrowser',
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'ref', 's', 't'
  ];
  stripParams.forEach((p) => u.searchParams.delete(p));
  return u.toString();
}

function fixImagesAndLinks(document, baseUrl) {
  document.querySelectorAll('img').forEach((img) => {
    const lazySrc =
      img.getAttribute('data-src') ||
      img.getAttribute('data-original') ||
      img.getAttribute('data-lazy-src') ||
      img.getAttribute('data-url');
    if (lazySrc) img.setAttribute('src', lazySrc);

    const src = img.getAttribute('src');
    if (src) {
      try {
        img.setAttribute('src', new URL(src, baseUrl).toString());
      } catch {}
    }
    img.removeAttribute('srcset');
    img.removeAttribute('loading');
    img.setAttribute('referrerpolicy', 'no-referrer');
  });

  document.querySelectorAll('a').forEach((a) => {
    const href = a.getAttribute('href');
    if (href) {
      try {
        a.setAttribute('href', new URL(href, baseUrl).toString());
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      } catch {}
    }
  });

  const noiseSelectors = [
    'script', 'style', 'noscript', 'iframe', 'ins.adsbygoogle',
    '[class*="ad-"]', '[id*="ad-"]', '[class*="banner"]',
    '[class*="popup"]', '[class*="modal"]', '[class*="cookie"]',
    '[class*="recommend"]', '[class*="related"]', 'aside'
  ];
  noiseSelectors.forEach((sel) => {
    try {
      document.querySelectorAll(sel).forEach((el) => el.remove());
    } catch {}
  });
}

function markdownToSimpleHtml(md) {
  return md
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const escaped = block
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      if (escaped.startsWith('### ')) return `<h3>${escaped.slice(4)}</h3>`;
      if (escaped.startsWith('## ')) return `<h2>${escaped.slice(3)}</h2>`;
      if (escaped.startsWith('# ')) return `<h1>${escaped.slice(2)}</h1>`;
      return `<p>${escaped.replace(/\n/g, '<br>')}</p>`;
    })
    .join('\n');
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const reqUrl = new URL(request.url);
    const targetParam = reqUrl.searchParams.get('url');
    if (!targetParam) {
      return Response.json(
        { ok: false, error: 'Missing url parameter' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    let cleanedUrl;
    try {
      cleanedUrl = cleanUrl(targetParam);
    } catch {
      return Response.json(
        { ok: false, error: 'Invalid URL' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    // 1. 主力：Readability 解析
    try {
      const res = await fetch(cleanedUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
        },
      });

      if (res.ok) {
        const html = await res.text();
        const { document } = parseHTML(html);
        fixImagesAndLinks(document, cleanedUrl);

        const reader = new Readability(document, { charThreshold: 100 });
        const article = reader.parse();

        if (article && article.textContent && article.textContent.trim().length > 150) {
          return Response.json(
            {
              ok: true,
              source: 'readability',
              url: cleanedUrl,
              title: article.title || '無標題',
              byline: article.byline || '',
              siteName: article.siteName || new URL(cleanedUrl).hostname,
              content: article.content,
            },
            { headers: CORS_HEADERS }
          );
        }
      }
    } catch {}

    // 2. 備援：r.jina.ai
    try {
      const jinaRes = await fetch(`https://r.jina.ai/${cleanedUrl}`, {
        headers: { 'X-Return-Format': 'markdown' },
      });
      if (jinaRes.ok) {
        const rawText = await jinaRes.text();
        const titleMatch = rawText.match(/^Title:\s*(.+)$/m);
        const bodyPart = rawText.split(/Markdown Content:\s*/i)[1] || rawText;
        if (bodyPart.trim().length > 100) {
          return Response.json(
            {
              ok: true,
              source: 'jina-fallback',
              url: cleanedUrl,
              title: titleMatch ? titleMatch[1].trim() : new URL(cleanedUrl).hostname,
              byline: '',
              siteName: new URL(cleanedUrl).hostname,
              content: markdownToSimpleHtml(bodyPart),
            },
            { headers: CORS_HEADERS }
          );
        }
      }
    } catch {}

    return Response.json(
      {
        ok: false,
        url: cleanedUrl,
        error: '無法自動擷取正文，可能是網站開啟了防爬蟲驗證或屬於付費會員內容。',
      },
      { status: 502, headers: CORS_HEADERS }
    );
  },
};

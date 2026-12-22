import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Passcode',
};

const AI_MODELS = [
  '@cf/meta/llama-3.1-8b-instruct-fast',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/meta/llama-3.2-3b-instruct',
];

async function handleVerify(request, env) {
  let body = {};
  try {
    body = await request.json();
  } catch {}
  const passcode = String(body.passcode || request.headers.get('X-Passcode') || '').trim();
  if (!env.AI_PASSCODE) {
    return Response.json(
      { ok: false, error: '後端尚未設定通關密語。' },
      { status: 503, headers: CORS_HEADERS }
    );
  }
  if (!passcode || passcode !== env.AI_PASSCODE) {
    return Response.json(
      { ok: false, error: '通關密語不正確，請重新確認。' },
      { status: 401, headers: CORS_HEADERS }
    );
  }
  return Response.json({ ok: true }, { headers: CORS_HEADERS });
}

async function handleSummarize(request, env, ctx) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { ok: false, error: '無效的請求格式。' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const passcode = String(body.passcode || request.headers.get('X-Passcode') || '').trim();
  if (!env.AI_PASSCODE) {
    return Response.json(
      { ok: false, code: 'NOT_CONFIGURED', error: '後端尚未設定通關密語。' },
      { status: 503, headers: CORS_HEADERS }
    );
  }
  if (!passcode || passcode !== env.AI_PASSCODE) {
    return Response.json(
      { ok: false, code: 'UNAUTHORIZED', error: '通關密語不正確。' },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const title = String(body.title || '').trim().slice(0, 200);
  const articleUrl = String(body.url || '').trim();
  const rawText = String(body.text || '').replace(/\s+/g, ' ').trim();
  if (rawText.length < 40) {
    return Response.json(
      { ok: false, error: '文章內容過短，無法產生懶人包。' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  // 檢查 Cloudflare Edge Cache，同篇文章 24 小時內不重複消耗 AI 額度
  const cacheKeyUrl = `https://stillread-ai-cache.internal/v1?u=${encodeURIComponent(articleUrl || title)}`;
  const cacheKey = new Request(cacheKeyUrl, { method: 'GET' });
  const cache = caches.default;
  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const cachedData = await cached.json();
      return Response.json({ ...cachedData, cached: true }, { headers: CORS_HEADERS });
    }
  } catch {}

  if (!env.AI) {
    return Response.json(
      { ok: false, code: 'QUOTA_OR_ERROR', error: 'AI 服務尚未啟用。' },
      { status: 503, headers: CORS_HEADERS }
    );
  }

  const trimmedText = rawText.slice(0, 5500);
  const messages = [
    {
      role: 'system',
      content:
        '你是一位專業的台灣新聞編輯。請一律使用「繁體中文（台灣慣用語）」撰寫精煉、客觀的文章懶人包，禁止簡體字，禁止捏造原文未提及的資訊。請嚴格依照以下格式輸出：\n【一句話重點】\n（用一句話講完核心結論）\n\n【關鍵重點】\n• 重點一\n• 重點二\n• 重點三\n（共 3 到 5 點，每點簡潔明瞭）',
    },
    {
      role: 'user',
      content: `標題：${title || '無標題'}\n\n文章內容：\n${trimmedText}`,
    },
  ];

  let summaryText = '';
  let usedModel = '';
  let lastError = '';
  for (const model of AI_MODELS) {
    try {
      const aiRes = await env.AI.run(model, {
        messages,
        max_tokens: 512,
        temperature: 0.3,
      });
      const candidate =
        (typeof aiRes === 'string' && aiRes) ||
        aiRes?.response ||
        aiRes?.choices?.[0]?.message?.content ||
        '';
      if (candidate && candidate.trim().length > 20) {
        summaryText = candidate.trim();
        usedModel = model;
        break;
      }
      lastError = `${model}: empty response`;
    } catch (err) {
      lastError = `${model}: ${err?.message || String(err)}`;
    }
  }

  if (!summaryText) {
    return Response.json(
      {
        ok: false,
        code: 'QUOTA_OR_ERROR',
        error: '目前免費 AI 額度已達上限或服務暫時忙碌，建議改用「一鍵複製去問 AI」。',
        detail: lastError,
      },
      { status: 503, headers: CORS_HEADERS }
    );
  }

  const payload = {
    ok: true,
    summary: summaryText,
    model: usedModel,
    cached: false,
  };

  try {
    const cacheResp = new Response(JSON.stringify(payload), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=86400',
      },
    });
    ctx.waitUntil(cache.put(cacheKey, cacheResp));
  } catch {}

  return Response.json(payload, { headers: CORS_HEADERS });
}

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
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const reqUrl = new URL(request.url);

    if (request.method === 'POST' && reqUrl.pathname === '/verify') {
      return handleVerify(request, env);
    }

    if (request.method === 'POST' && reqUrl.pathname === '/summarize') {
      return handleSummarize(request, env, ctx);
    }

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

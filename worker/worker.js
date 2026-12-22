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

function extractJsonLdArticle(document) {
  const candidates = [];
  const collect = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(collect);
      return;
    }
    if (Array.isArray(node['@graph'])) {
      node['@graph'].forEach(collect);
    }
    const rawType = node['@type'];
    const types = Array.isArray(rawType) ? rawType : [rawType];
    const isArticle = types.some((t) =>
      typeof t === 'string' && /Article|BlogPosting|NewsArticle/i.test(t)
    );
    if (isArticle && typeof node.articleBody === 'string' && node.articleBody.trim().length > 150) {
      let byline = '';
      if (typeof node.author === 'string') byline = node.author;
      else if (Array.isArray(node.author)) {
        byline = node.author.map((a) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean).join('、');
      } else if (node.author && typeof node.author.name === 'string') {
        byline = node.author.name;
      }
      candidates.push({
        title: String(node.headline || node.name || '').trim(),
        byline: byline.trim(),
        siteName: String(node.publisher?.name || '').trim(),
        articleBody: node.articleBody.replace(/\r\n/g, '\n').trim(),
      });
    }
  };

  document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
    try {
      const parsed = JSON.parse(script.textContent || '');
      collect(parsed);
    } catch {}
  });
  return candidates[0] || null;
}

function plainTextToHtml(text) {
  const decoded = String(text || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\r\n/g, '\n')
    .trim();
  const blocks = decoded.split(/\n+/).map((b) => b.trim()).filter(Boolean);
  return blocks
    .map((b) => {
      const escaped = b
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<p>${escaped}</p>`;
    })
    .join('\n');
}

function isContentRelevantToTitle(title, contentText) {
  const cleanTitle = String(title || '').trim();
  const cleanBody = String(contentText || '').toLowerCase();
  if (!cleanTitle || cleanTitle.length < 4 || !cleanBody) return true;

  const tokens = [];
  const alphaNums = cleanTitle.match(/[A-Za-z0-9]{2,}/g) || [];
  alphaNums.forEach((t) => tokens.push(t.toLowerCase()));

  const cjkRuns = cleanTitle.match(/[\u4e00-\u9fff]{2,}/g) || [];
  cjkRuns.forEach((run) => {
    for (let i = 0; i <= run.length - 2; i += 2) {
      tokens.push(run.slice(i, i + 2));
    }
  });

  const uniqueTokens = [...new Set(tokens)];
  if (uniqueTokens.length === 0) return true;

  let hits = 0;
  for (const tok of uniqueTokens) {
    if (cleanBody.includes(tok)) hits += 1;
  }
  return hits >= Math.min(2, uniqueTokens.length) || hits / uniqueTokens.length >= 0.25;
}

function pruneExtraArticles(document) {
  const all = Array.from(document.querySelectorAll('article'));
  if (all.length <= 1) return;
  const topLevel = all.filter((el) => {
    let p = el.parentElement;
    while (p) {
      if (p.tagName && p.tagName.toLowerCase() === 'article') return false;
      p = p.parentElement;
    }
    return true;
  });
  if (topLevel.length > 1) {
    topLevel.slice(1).forEach((el) => el.remove());
  }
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

    // 1. 主力：Readability 解析（搭配多篇文章過濾、標題相關性檢查與 JSON-LD 救援）
    let finalUrl = cleanedUrl;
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
        if (res.url) {
          try {
            finalUrl = cleanUrl(res.url);
          } catch {
            finalUrl = res.url;
          }
        }
        const html = await res.text();
        const { document } = parseHTML(html);
        const jsonLd = extractJsonLdArticle(document);
        const pageTitle =
          document.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
          document.querySelector('title')?.textContent ||
          jsonLd?.title ||
          '';

        pruneExtraArticles(document);
        fixImagesAndLinks(document, finalUrl);

        const reader = new Readability(document, { charThreshold: 100 });
        const article = reader.parse();

        const resolvedTitle = (article?.title || pageTitle || jsonLd?.title || '無標題').trim();
        const readabilityOk =
          article &&
          article.textContent &&
          article.textContent.trim().length > 150 &&
          isContentRelevantToTitle(resolvedTitle, article.textContent);

        if (readabilityOk) {
          return Response.json(
            {
              ok: true,
              source: 'readability',
              url: finalUrl,
              title: resolvedTitle,
              byline: article.byline || jsonLd?.byline || '',
              siteName: article.siteName || jsonLd?.siteName || new URL(finalUrl).hostname,
              content: article.content,
            },
            { headers: CORS_HEADERS }
          );
        }

        if (jsonLd && isContentRelevantToTitle(jsonLd.title || pageTitle, jsonLd.articleBody)) {
          return Response.json(
            {
              ok: true,
              source: 'json-ld',
              url: finalUrl,
              title: jsonLd.title || pageTitle || '無標題',
              byline: jsonLd.byline || '',
              siteName: jsonLd.siteName || new URL(finalUrl).hostname,
              content: plainTextToHtml(jsonLd.articleBody),
            },
            { headers: CORS_HEADERS }
          );
        }
      }
    } catch {}

    // 2. 備援：r.jina.ai
    try {
      const jinaRes = await fetch(`https://r.jina.ai/${finalUrl}`, {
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
              url: finalUrl,
              title: titleMatch ? titleMatch[1].trim() : new URL(finalUrl).hostname,
              byline: '',
              siteName: new URL(finalUrl).hostname,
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

export {
  cleanUrl,
  extractJsonLdArticle,
  plainTextToHtml,
  isContentRelevantToTitle,
  pruneExtraArticles,
  markdownToSimpleHtml,
};

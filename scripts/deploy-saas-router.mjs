const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || 'c9bd81d548281ed42de6ced9c0eaa9cd';
const zoneId = process.env.CLOUDFLARE_ZONE_ID || 'd53d54725e828f4effd7d17d3be806e2';
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) {
  console.error('Missing CLOUDFLARE_API_TOKEN environment variable');
  process.exit(1);
}
const workerName = 'jingcang-saas-router';

const workerScript = `
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();

    // 1. Direct API proxy to local control plane via Cloudflare Tunnel
    if (url.pathname.startsWith('/api/')) {
      try {
        const apiTarget = new URL(url.pathname + url.search, 'https://api.jingguohua.cc.cd');
        const headers = new Headers(request.headers);
        headers.set('Host', apiTarget.host);
        headers.set('X-Forwarded-Host', url.host);
        headers.set('X-Forwarded-Proto', 'https');

        const apiRes = await fetch(new Request(apiTarget.toString(), {
          method: request.method,
          headers,
          body: ['GET', 'HEAD'].includes(request.method.toUpperCase()) ? undefined : request.body,
          redirect: 'manual'
        }));

        const resHeaders = new Headers(apiRes.headers);
        resHeaders.set('Access-Control-Allow-Origin', url.origin);
        resHeaders.set('Access-Control-Allow-Credentials', 'true');

        return new Response(apiRes.body, {
          status: apiRes.status,
          statusText: apiRes.statusText,
          headers: resHeaders
        });
      } catch (err) {
        // Fallback to Pages worker mock if local tunnel is offline
      }
    }

    // 2. Route static assets & SPA to respective Cloudflare Pages origin
    const isPc = host === 'pc.jingguohua.cc.cd' || host === 'jingcang-pc.jingguohua.cc.cd';
    const pagesOrigin = isPc ? 'https://jingcang-pc.pages.dev' : 'https://jingcang-mobile.pages.dev';
    const targetUrl = new URL(url.pathname + url.search, pagesOrigin);

    const headers = new Headers(request.headers);
    headers.set('Host', targetUrl.host);

    const upstreamRes = await fetch(new Request(targetUrl.toString(), {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method.toUpperCase()) ? undefined : request.body,
      redirect: 'manual'
    }));

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: upstreamRes.headers
    });
  }
};
`;

async function cfFetch(path, options = {}) {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  return res.json();
}

async function main() {
  console.log('1. Uploading Cloudflare Worker:', workerName);
  const form = new FormData();
  form.append('metadata', JSON.stringify({
    main_module: 'index.js',
    compatibility_date: '2024-11-01'
  }));
  form.append('index.js', new Blob([workerScript], { type: 'application/javascript+module' }), 'index.js');

  const uploadRes = await cfFetch(`/accounts/${accountId}/workers/scripts/${workerName}`, {
    method: 'PUT',
    body: form
  });
  console.log('   Upload Worker:', uploadRes.success ? 'OK' : JSON.stringify(uploadRes.errors));
  if (!uploadRes.success) process.exit(1);

  console.log('2. Updating fallback.jingguohua.cc.cd DNS to AAAA 100:: (Proxied)...');
  const fbRecords = await cfFetch(`/zones/${zoneId}/dns_records?name=fallback.jingguohua.cc.cd`);
  for (const r of fbRecords.result || []) {
    await cfFetch(`/zones/${zoneId}/dns_records/${r.id}`, { method: 'DELETE' });
  }
  const createFb = await cfFetch(`/zones/${zoneId}/dns_records`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'AAAA',
      name: 'fallback.jingguohua.cc.cd',
      content: '100::',
      proxied: true,
      ttl: 1
    })
  });
  console.log('   Create fallback AAAA 100:: ->', createFb.success ? 'OK' : JSON.stringify(createFb.errors));

  console.log('3. Binding Worker Routes for all SaaS domains...');
  const routesToBind = [
    'fallback.jingguohua.cc.cd/*',
    'mobile.jingguohua.cc.cd/*',
    'pc.jingguohua.cc.cd/*',
    'jingcang-mobile.jingguohua.cc.cd/*',
    'jingcang-pc.jingguohua.cc.cd/*'
  ];

  const existingRoutes = await cfFetch(`/zones/${zoneId}/workers/routes`);
  const existingMap = new Map((existingRoutes.result || []).map(r => [r.pattern, r]));

  for (const pattern of routesToBind) {
    const existing = existingMap.get(pattern);
    if (existing) {
      if (existing.script !== workerName) {
        const upd = await cfFetch(`/zones/${zoneId}/workers/routes/${existing.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pattern, script: workerName })
        });
        console.log(`   Updated route ${pattern}:`, upd.success ? 'OK' : JSON.stringify(upd.errors));
      } else {
        console.log(`   Route already bound: ${pattern}`);
      }
    } else {
      const add = await cfFetch(`/zones/${zoneId}/workers/routes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pattern, script: workerName })
      });
      console.log(`   Added route ${pattern}:`, add.success ? 'OK' : JSON.stringify(add.errors));
    }
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});

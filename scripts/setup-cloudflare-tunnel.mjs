import crypto from 'node:crypto';

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || 'c9bd81d548281ed42de6ced9c0eaa9cd';
const zoneId = process.env.CLOUDFLARE_ZONE_ID || 'd53d54725e828f4effd7d17d3be806e2';
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) {
  console.error('Missing CLOUDFLARE_API_TOKEN environment variable');
  process.exit(1);
}
const tunnelName = 'jingcang-local-control';
const subdomain = 'api.jingguohua.cc.cd';

async function requestWithRetry(url, options, retries = 5) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, options);
      const data = await res.json();
      return data;
    } catch (err) {
      console.log(`[Attempt ${i + 1}/${retries}] Fetch failed: ${err.message}, retrying in 2s...`);
      if (i === retries - 1) throw err;
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

async function main() {
  console.log('1. Checking existing tunnels...');
  const tunnelsRes = await requestWithRetry(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/cfd_tunnel?is_deleted=false`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  let tunnel = tunnelsRes.result?.find(t => t.name === tunnelName);

  if (!tunnel) {
    console.log(`2. Creating tunnel '${tunnelName}'...`);
    const secret = crypto.randomBytes(32).toString('base64');
    const createRes = await requestWithRetry(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/cfd_tunnel`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: tunnelName,
          tunnel_secret: secret
        })
      }
    );
    if (!createRes.success) {
      console.error('Failed to create tunnel:', JSON.stringify(createRes));
      process.exit(1);
    }
    tunnel = createRes.result;
    console.log('Tunnel created with ID:', tunnel.id);
  } else {
    console.log('Tunnel already exists with ID:', tunnel.id);
  }

  const tunnelId = tunnel.id;

  console.log('3. Fetching tunnel token...');
  const tokenRes = await requestWithRetry(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/cfd_tunnel/${tunnelId}/token`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const tunnelToken = tokenRes.result;
  console.log('Tunnel Token acquired successfully.');

  console.log('4. Configuring Tunnel Ingress...');
  const configRes = await requestWithRetry(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        config: {
          ingress: [
            {
              hostname: subdomain,
              service: 'http://localhost:8088'
            },
            {
              service: 'http_status:404'
            }
          ]
        }
      })
    }
  );
  console.log('Ingress config result:', configRes.success ? 'OK' : JSON.stringify(configRes));

  console.log('5. Ensuring DNS CNAME record for ' + subdomain + '...');
  const dnsRes = await requestWithRetry(
    `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records?name=${subdomain}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  const targetHost = `${tunnelId}.cfargotunnel.com`;
  const existingDns = dnsRes.result?.[0];

  if (!existingDns) {
    const addDnsRes = await requestWithRetry(
      `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: 'CNAME',
          name: subdomain,
          content: targetHost,
          proxied: true,
          ttl: 1
        })
      }
    );
    console.log('Created DNS CNAME:', addDnsRes.success ? 'OK' : JSON.stringify(addDnsRes));
  } else if (existingDns.content !== targetHost) {
    const updateDnsRes = await requestWithRetry(
      `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records/${existingDns.id}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: 'CNAME',
          name: subdomain,
          content: targetHost,
          proxied: true,
          ttl: 1
        })
      }
    );
    console.log('Updated DNS CNAME:', updateDnsRes.success ? 'OK' : JSON.stringify(updateDnsRes));
  } else {
    console.log('DNS CNAME is already correctly pointing to', targetHost);
  }

  console.log('\n--- SETUP SUMMARY ---');
  console.log('Tunnel ID:', tunnelId);
  console.log('Public Subdomain: https://' + subdomain);
  console.log('Tunnel Token Length:', tunnelToken.length);

  // Write token to a local config file for running cloudflared
  const fs = await import('node:fs/promises');
  await fs.writeFile('deploy/.env.tunnel-token', `TUNNEL_TOKEN=${tunnelToken}\nTUNNEL_ID=${tunnelId}\n`);
  console.log('Saved token to deploy/.env.tunnel-token');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});

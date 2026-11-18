// Cloudflare Pages Worker for JingCang PC Project
const MOCK_BROWSERS = [
  {
    id: "chrome-128",
    browserName: "chrome",
    displayName: "Google Chrome",
    version: "128.0.6613.119",
    channel: "stable",
    image: "selenium/standalone-chrome:128.0",
    platform: "linux-amd64",
    enabled: true,
    isDefault: true,
    isPermitted: true,
    resourceJson: { cpus: 2, memory: "3g", shmSize: "2g" }
  },
  {
    id: "edge-128",
    browserName: "edge",
    displayName: "Microsoft Edge",
    version: "128.0.2739.67",
    channel: "stable",
    image: "selenium/standalone-edge:128.0",
    platform: "linux-amd64",
    enabled: true,
    isDefault: false,
    isPermitted: true,
    resourceJson: { cpus: 2, memory: "3g", shmSize: "2g" }
  },
  {
    id: "firefox-130",
    browserName: "firefox",
    displayName: "Mozilla Firefox",
    version: "130.0",
    channel: "stable",
    image: "selenium/standalone-firefox:130.0",
    platform: "linux-amd64",
    enabled: true,
    isDefault: false,
    isPermitted: true,
    resourceJson: { cpus: 2, memory: "3g", shmSize: "2g" }
  }
];

let mockSessions = [
  {
    id: "sess-pc-demo-01",
    userId: "admin-1",
    username: "admin",
    browserId: "chrome-128",
    browserName: "chrome",
    browserVersion: "128.0.6613.119",
    status: "READY",
    targetUrl: "https://www.google.com",
    resolution: "1920x1080",
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    idleTimeoutSeconds: 600,
    isShared: false
  }
];

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      ...headers
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (method === "OPTIONS") {
      return json({}, 204);
    }

    // Auth endpoints
    if (url.pathname === "/api/v1/auth/me") {
      return json({
        success: true,
        data: { id: "admin-1", username: "admin", role: "admin" }
      });
    }

    if (url.pathname === "/api/v1/auth/login" && method === "POST") {
      return json({
        success: true,
        data: { user: { id: "admin-1", username: "admin", role: "admin" } }
      }, 200, {
        "Set-Cookie": "auth_token=admin-token; Path=/; HttpOnly; SameSite=Lax"
      });
    }

    if (url.pathname === "/api/v1/auth/logout" && method === "POST") {
      return json({ success: true, data: null });
    }

    // Browser catalog
    if (url.pathname === "/api/v1/browsers" || url.pathname === "/api/v1/admin/browsers") {
      return json({ success: true, data: MOCK_BROWSERS });
    }

    // Sessions
    if (url.pathname === "/api/v1/sessions" && method === "GET") {
      return json({
        success: true,
        data: {
          items: mockSessions,
          total: mockSessions.length,
          page: 1,
          totalPages: 1
        }
      });
    }

    if (url.pathname === "/api/v1/sessions" && method === "POST") {
      let body = {};
      try { body = await request.json(); } catch (_) {}
      const newSession = {
        id: "sess-pc-" + Date.now().toString(36),
        userId: "admin-1",
        username: "admin",
        browserId: body.browserId || "chrome-128",
        browserName: body.browserName || "chrome",
        browserVersion: body.browserVersion || "128.0",
        status: "READY",
        targetUrl: body.targetUrl || "https://example.com",
        resolution: body.resolution || "1920x1080",
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        idleTimeoutSeconds: 600
      };
      mockSessions.unshift(newSession);
      return json({ success: true, data: newSession }, 201);
    }

    if (url.pathname.startsWith("/api/v1/sessions/") && method === "DELETE") {
      const parts = url.pathname.split("/");
      const id = parts[4];
      mockSessions = mockSessions.filter(s => s.id !== id);
      return json({ success: true, data: { deleted: true } });
    }

    if (url.pathname.startsWith("/api/v1/sessions/") && url.pathname.endsWith("/viewer-token")) {
      return json({
        success: true,
        data: { token: "demo-viewer-token", viewerUrl: "wss://echo.websocket.events" }
      });
    }

    // Admin endpoints
    if (url.pathname === "/api/v1/admin/status") {
      return json({
        success: true,
        data: {
          version: "1.3.0",
          platform: "PC Browser Grid",
          uptime: 86400,
          activeSessions: mockSessions.length,
          maxSessions: 10,
          activeUsers: 1,
          totalBrowsers: MOCK_BROWSERS.length,
          systemLoad: { cpuPercent: 12.5, memoryUsage: "3.8GB / 32GB" }
        }
      });
    }

    if (url.pathname === "/api/v1/admin/users") {
      return json({
        success: true,
        data: [
          { id: "admin-1", username: "admin", role: "admin", enabled: true, createdAt: new Date().toISOString() },
          { id: "tester-1", username: "tester", role: "tester", enabled: true, createdAt: new Date().toISOString() }
        ]
      });
    }

    if (url.pathname === "/api/v1/admin/audit-events") {
      return json({
        success: true,
        data: [
          { id: "evt-1", type: "SESSION_CREATE", userId: "admin-1", username: "admin", timestamp: new Date().toISOString(), details: "Created Chrome session" }
        ]
      });
    }

    if (url.pathname === "/api/v1/admin/approvals" || url.pathname === "/api/v1/approvals" || url.pathname === "/api/v1/approvals/my") {
      return json({ success: true, data: [] });
    }

    // Fallback to static assets
    const response = await env.ASSETS.fetch(request);
    if (response.status === 404 && !url.pathname.includes(".")) {
      return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
    }
    return response;
  }
};

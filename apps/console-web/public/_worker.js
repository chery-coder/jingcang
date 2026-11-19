// Cloudflare Pages Worker for JingCang Mobile-Enabled Project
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
    id: "sess-mobile-pc-01",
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

let mockMobileDevices = [
  { id: "emulator-5598", kind: "android-emulator", state: "device", booted: true, available: true, leased: false, nodeId: "windows-local-dev", model: "Pixel_2", osVersion: "14" },
  { id: "emulator-5596", kind: "android-emulator", state: "device", booted: false, available: false, leased: false, nodeId: "windows-local-dev", model: "Pixel_2", osVersion: "15" },
  { id: "emulator-5594", kind: "android-emulator", state: "device", booted: true, available: false, leased: true, nodeId: "windows-local-dev", model: "Pixel_2", osVersion: "11" },
  { id: "honor-100-pro-01", kind: "real-device", state: "device", booted: true, available: true, leased: false, nodeId: "windows-local-dev", model: "Honor 100 Pro", osVersion: "14" }
];

let mockMobileProfiles = [
  { id: "JingCang_Test_API34_google_apis_x86_64", model: "Pixel_2", apiLevel: 34, systemImage: "system-images/android-34/google_apis/x86_64/", managed: true, lifecycle: { status: "ready", serial: "emulator-5598" } },
  { id: "JingCang_Test_API35_default_x86_64", model: "Pixel_2", apiLevel: 35, systemImage: "system-images/android-35/default/x86_64/", managed: true, lifecycle: { status: "starting", serial: "emulator-5596" } },
  { id: "JingCang_Test_API29_google_apis_x86_64", model: "Pixel_2", apiLevel: 29, systemImage: "system-images/android-29/google_apis/x86_64/", managed: true, lifecycle: { status: "external", serial: "emulator-5590" } }
];

let mockMobileSessions = [
  {
    id: "sess-mobile-active-01",
    deviceId: "emulator-5598",
    nodeId: "windows-local-dev",
    mode: "interactive",
    status: "READY",
    createdAt: new Date().toISOString()
  }
];

// Minimal 1x1 transparent PNG bytes
const TRANSPARENT_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
]);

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

    // Proxy API traffic to local control plane via Cloudflare Tunnel
    const BACKEND_ORIGIN = env?.BACKEND_URL || "https://api.jingguohua.cc.cd";
    if (url.pathname.startsWith("/api/")) {
      try {
        const targetUrl = new URL(url.pathname + url.search, BACKEND_ORIGIN);
        const headers = new Headers(request.headers);
        headers.set("Host", targetUrl.host);
        headers.set("X-Forwarded-Host", url.host);
        headers.set("X-Forwarded-Proto", url.protocol.replace(":", ""));

        const proxyRequest = new Request(targetUrl.toString(), {
          method: request.method,
          headers: headers,
          body: ["GET", "HEAD"].includes(method) ? undefined : request.body,
          redirect: "manual"
        });

        const response = await fetch(proxyRequest);
        const responseHeaders = new Headers(response.headers);
        responseHeaders.set("Access-Control-Allow-Origin", url.origin || "*");
        responseHeaders.set("Access-Control-Allow-Credentials", "true");

        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: responseHeaders
        });
      } catch (proxyError) {
        console.warn("Backend proxy to " + BACKEND_ORIGIN + " failed, falling back to mock:", proxyError);
      }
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

    // Sessions (PC)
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
          version: "1.3.0-mobile",
          platform: "PC + Mobile Hybrid Cloud",
          uptime: 86400,
          activeSessions: mockSessions.length + mockMobileSessions.length,
          maxSessions: 10,
          activeUsers: 1,
          totalBrowsers: MOCK_BROWSERS.length,
          totalMobileDevices: mockMobileDevices.length,
          systemLoad: { cpuPercent: 18.5, memoryUsage: "6.2GB / 32GB" }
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
          { id: "evt-1", type: "SESSION_CREATE", userId: "admin-1", username: "admin", timestamp: new Date().toISOString(), details: "Created Chrome session" },
          { id: "evt-2", type: "MOBILE_SESSION_CREATE", userId: "admin-1", username: "admin", timestamp: new Date().toISOString(), details: "Connected to Pixel_2 Android 14" }
        ]
      });
    }

    if (url.pathname === "/api/v1/admin/approvals" || url.pathname === "/api/v1/approvals" || url.pathname === "/api/v1/approvals/my") {
      return json({ success: true, data: [] });
    }

    // ============================================
    // Mobile Endpoints
    // ============================================
    if (url.pathname === "/api/v1/mobile/devices") {
      return json({
        success: true,
        data: { status: "online", devices: mockMobileDevices }
      });
    }

    if (url.pathname === "/api/v1/mobile/profiles") {
      return json({
        success: true,
        data: {
          profiles: mockMobileProfiles,
          capacity: {
            allowed: true,
            code: null,
            runningCount: 2,
            managedCount: 2,
            maxTotal: 5,
            maxManaged: 5,
            freeGb: 24,
            reserveGb: 4,
            requiredGb: 3
          }
        }
      });
    }

    if (url.pathname === "/api/v1/mobile/sessions" && method === "GET") {
      return json({ success: true, data: mockMobileSessions });
    }

    if (url.pathname === "/api/v1/mobile/sessions" && method === "POST") {
      let body = {};
      try { body = await request.json(); } catch (_) {}
      const newSession = {
        id: "sess-mobile-" + Date.now().toString(36),
        deviceId: body.deviceId || "emulator-5598",
        nodeId: body.nodeId || "windows-local-dev",
        mode: body.mode || "interactive",
        status: "READY",
        createdAt: new Date().toISOString()
      };
      mockMobileSessions.unshift(newSession);
      return json({ success: true, data: newSession }, 201);
    }

    if (url.pathname.startsWith("/api/v1/mobile/sessions/") && method === "DELETE") {
      const parts = url.pathname.split("/");
      const id = parts[5];
      mockMobileSessions = mockMobileSessions.filter(s => s.id !== id);
      return json({ success: true, data: { deleted: true } });
    }

    if (url.pathname.includes("/api/v1/mobile/sessions/") && url.pathname.endsWith("/heartbeat")) {
      return json({ success: true, data: { status: "READY" } });
    }

    if (url.pathname.includes("/api/v1/mobile/sessions/") && url.pathname.endsWith("/screenshot")) {
      return new Response(TRANSPARENT_PNG, {
        status: 200,
        headers: { "Content-Type": "image/png" }
      });
    }

    if (url.pathname.includes("/api/v1/mobile/sessions/") && url.pathname.endsWith("/apps")) {
      return json({
        success: true,
        data: [
          { packageName: "com.android.chrome", appName: "Chrome", version: "128.0" },
          { packageName: "com.android.browser", appName: "AOSP Browser", version: "14.0" },
          { packageName: "com.example.smoke", appName: "Smoke Test App", version: "1.0" }
        ]
      });
    }

    if (url.pathname.includes("/api/v1/mobile/sessions/") && url.pathname.endsWith("/screenshots")) {
      return json({ success: true, data: [] });
    }

    if (url.pathname.includes("/api/v1/mobile/sessions/") && url.pathname.endsWith("/actions")) {
      return json({ success: true, data: { result: "ok" } });
    }

    if (url.pathname === "/api/v1/mobile/capabilities") {
      return json({
        success: true,
        data: {
          hostKvm: true,
          adbAvailable: true,
          emulatorAvailable: true,
          appiumAvailable: true
        }
      });
    }

    if (url.pathname === "/api/v1/mobile/system-images") {
      return json({
        success: true,
        data: {
          images: [
            { packageId: "system-images;android-34;google_apis;x86_64", apiLevel: 34, flavor: "google_apis", variant: "google_apis", abi: "x86_64", installed: true, sizeMb: 2850 },
            { packageId: "system-images;android-35;default;x86_64", apiLevel: 35, flavor: "default", variant: "default", abi: "x86_64", installed: true, sizeMb: 2600 }
          ]
        }
      });
    }

    if (url.pathname === "/api/v1/mobile/system-images/catalog") {
      return json({
        success: true,
        data: {
          images: [
            { packageId: "system-images;android-34;google_apis;x86_64", apiLevel: 34, tag: "google_apis", abi: "x86_64", downloaded: true },
            { packageId: "system-images;android-35;default;x86_64", apiLevel: 35, tag: "default", abi: "x86_64", downloaded: true },
            { packageId: "system-images;android-29;google_apis;x86_64", apiLevel: 29, tag: "google_apis", abi: "x86_64", downloaded: true }
          ]
        }
      });
    }

    if (url.pathname === "/api/v1/mobile/system-images/licenses") {
      return json({
        success: true,
        data: {
          licenses: { "android-sdk-license": { accepted: true } }
        }
      });
    }

    if (url.pathname === "/api/v1/mobile/system-images/licenses/accept") {
      return json({
        success: true,
        data: { accepted: true }
      });
    }

    if (url.pathname === "/api/v1/mobile/system-images/download") {
      return json({
        success: true,
        data: { download: { status: "complete", percent: 100 } }
      });
    }

    if (url.pathname === "/api/v1/mobile/agent-health") {
      return json({
        success: true,
        data: { status: "healthy", version: "1.3.0", nodes: 1, devices: 4 }
      });
    }

    if (url.pathname === "/api/v1/mobile/nodes") {
      return json({
        success: true,
        data: [
          { id: "windows-local-dev", name: "Local Dev Agent", status: "ONLINE", ip: "127.0.0.1", deviceCount: 4 }
        ]
      });
    }

    if (url.pathname === "/api/v1/mobile/node-devices") {
      return json({
        success: true,
        data: [
          { nodeId: "windows-local-dev", deviceId: "emulator-5598", state: "device", model: "Pixel_2" },
          { nodeId: "windows-local-dev", deviceId: "honor-100-pro-01", state: "device", model: "Honor 100 Pro" }
        ]
      });
    }

    if (url.pathname === "/api/v1/mobile/oem/skins") {
      return json({
        success: true,
        data: {
          models: [
            { id: "pixel-7-pro", name: "Google Pixel 7 Pro", resolution: "1440x3120", density: 512, hasSkin: true },
            { id: "galaxy-s24", name: "Samsung Galaxy S24", resolution: "1080x2340", density: 416, hasSkin: true },
            { id: "honor-100", name: "Honor 100", resolution: "1200x2664", density: 436, hasSkin: true }
          ]
        }
      });
    }

    if (url.pathname === "/api/v1/mobile/oem-catalog") {
      return json({
        success: true,
        data: {
          brands: ["Honor", "Samsung", "Xiaomi", "Google", "Huawei"],
          totalModels: 28
        }
      });
    }

    if (url.pathname.startsWith("/api/v1/mobile/oem-brands")) {
      return json({
        success: true,
        data: [
          { id: "honor", name: "Honor (荣耀)", modelCount: 8 },
          { id: "samsung", name: "Samsung (三星)", modelCount: 10 },
          { id: "xiaomi", name: "Xiaomi (小米)", modelCount: 12 },
          { id: "google", name: "Google (谷歌)", modelCount: 6 }
        ]
      });
    }

    if (url.pathname.startsWith("/api/v1/mobile/oem-models")) {
      return json({
        success: true,
        data: [
          { id: "honor-100", brand: "honor", name: "Honor 100", releaseYear: 2023, chipset: "Snapdragon 7 Gen 3" },
          { id: "galaxy-s24", brand: "samsung", name: "Galaxy S24", releaseYear: 2024, chipset: "Snapdragon 8 Gen 3" }
        ]
      });
    }

    if (url.pathname.startsWith("/api/v1/mobile/firmware/model-resources")) {
      return json({
        success: true,
        data: { available: true, items: [] }
      });
    }

    if (url.pathname.startsWith("/api/v1/mobile/firmware/releases")) {
      return json({
        success: true,
        data: { releases: [] }
      });
    }

    if (url.pathname.startsWith("/api/v1/mobile/firmware/downloads")) {
      return json({
        success: true,
        data: { downloads: [] }
      });
    }

    // Fallback to static assets
    const response = await env.ASSETS.fetch(request);
    if (response.status === 404 && !url.pathname.includes(".")) {
      return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
    }
    return response;
  }
};

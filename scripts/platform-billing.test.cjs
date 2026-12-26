/* Integration tests use compiled NestJS code and an isolated, explicitly named database. */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac, randomUUID } = require("node:crypto");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
require("reflect-metadata");
const database = new URL(
  process.env.ORION_TEST_DATABASE_URL ||
    "postgresql://orion_test@127.0.0.1:55439/orion_platform_test",
);
if (
  database.hostname !== "127.0.0.1" ||
  database.pathname !== "/orion_platform_test"
)
  throw new Error("Tests require localhost /orion_platform_test");
process.env.DATABASE_URL = database.href;
process.env.JWT_SECRET = "isolated-test-jwt-secret-not-for-deployment";
process.env.ORION_BILLING_TEST_ENABLED = "true";
process.env.ORION_BILLING_TEST_SECRET =
  "isolated-test-provider-secret-32-characters";
process.env.S3_USE_LOCAL_STORAGE = "true";
process.env.CLOUDWATCH_METRICS = "false";
process.env.ORION_ENV = "test";
process.env.NODE_ENV = "test";
const { NestFactory } = require("@nestjs/core");
const { ValidationPipe } = require("@nestjs/common");
const { AppModule } = require("../apps/api/dist/app.module");
const { PrismaService } = require("../apps/api/dist/prisma/prisma.service");
const {
  configuredCorsOrigins,
  corsOriginAllowed,
} = require("../apps/api/dist/common/config/cors");
const bcrypt = require("bcryptjs");
let app, prisma, base, orgA, orgB, plan, manual, providerSub, uploadDir;
const suffix = randomUUID().slice(0, 8);
const password = "TestStaff!2026";
const users = {},
  tokens = {},
  legacy = {};
async function call(path, method = "GET", token, body, extraHeaders = {}) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...extraHeaders,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    result = text;
  }
  return { status: response.status, body: result, headers: response.headers };
}
async function ok(
  path,
  method,
  token,
  body,
  status = method === "POST" ? 201 : 200,
  extraHeaders,
) {
  const response = await call(path, method, token, body, extraHeaders);
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
}
function snapshot(status = "ACTIVE", customerRef = "customer_test") {
  return {
    subscriptionRef: `sub_${suffix}`,
    customerRef,
    status,
    currentPeriodStart: "2026-12-01T00:00:00Z",
    currentPeriodEnd: "2027-01-01T00:00:00Z",
    cancelAtPeriodEnd: false,
    invoices: [
      {
        id: `invoice_${suffix}`,
        status: "PAID",
        currency: "INR",
        amountDueMinor: 5000,
        amountPaidMinor: 5000,
        payments: [
          { id: `payment_${suffix}`, status: "SUCCEEDED", amountMinor: 5000 },
        ],
      },
    ],
  };
}
function fixture(value) {
  process.env.ORION_BILLING_TEST_SNAPSHOTS = JSON.stringify({
    [`account_test:sub_${suffix}`]: value,
  });
}
async function webhook(eventRef, overrides = {}, signatureOverride) {
  const raw = JSON.stringify({
    eventRef,
    accountRef: "account_test",
    subscriptionRef: `sub_${suffix}`,
    ...overrides,
  });
  const time = Math.floor(Date.now() / 1000);
  const signature =
    signatureOverride ||
    `t=${time},v1=${createHmac("sha256", process.env.ORION_BILLING_TEST_SECRET).update(`${time}.${raw}`).digest("hex")}`;
  const response = await fetch(`${base}/api/platform/billing/webhooks/test`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-orion-test-signature": signature,
    },
    body: raw,
  });
  return { status: response.status, body: await response.json() };
}
before(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), "orion-test-uploads-"));
  process.env.ASSET_UPLOAD_DIR = uploadDir;
  app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const origins = configuredCorsOrigins(
    "https://orion-spectra.com,https://staff.orion-spectra.com",
    true,
  );
  app.enableCors({
    origin: (origin, cb) => cb(null, corsOriginAllowed(origin, origins)),
    credentials: false,
  });
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
  prisma = app.get(PrismaService);
  const hash = await bcrypt.hash(password, 4);
  orgA = await prisma.organization.create({
    data: {
      name: "Tenant A",
      slug: `test-a-${suffix}`,
      status: "ACTIVE",
      deviceLimit: 5,
    },
  });
  orgB = await prisma.organization.create({
    data: {
      name: "Tenant B",
      slug: `test-b-${suffix}`,
      status: "ACTIVE",
      deviceLimit: 5,
    },
  });
  for (const role of [
    "SUPER_ADMIN",
    "PLATFORM_ADMIN",
    "SALES",
    "SUPPORT",
    "CUSTOMER",
  ]) {
    users[role] = await prisma.user.create({
      data: {
        fullName: role,
        email: `${role.toLowerCase()}-${suffix}@test.invalid`,
        passwordHash: hash,
        ...(role === "CUSTOMER" ? {} : { platformRole: role }),
      },
    });
    if (role === "CUSTOMER")
      await prisma.organizationMembership.create({
        data: {
          userId: users[role].id,
          organizationId: orgA.id,
          role: "ORG_ADMIN",
        },
      });
    const session = await ok("/auth/login", "POST", null, {
      email: users[role].email,
      password,
    });
    legacy[role] = session.accessToken;
    if (role !== "CUSTOMER")
      tokens[role] = (
        await ok("/platform/auth/login", "POST", null, {
          email: users[role].email,
          password,
        })
      ).accessToken;
  }
});
after(async () => {
  if (app) await app.close();
  if (prisma) await prisma.$disconnect();
  if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
});
test("API authorization, tenant isolation, billing and webhook workflows", async (t) => {
  await t.test("organization storage quota reserves space and checks stored file sizes", async () => {
    const path = `/organizations/${orgA.id}/assets`;
    const org = `/platform/organizations/${orgA.id}`;
    const admin = tokens.PLATFORM_ADMIN;
    const customer = legacy.CUSTOMER;
    const setLimit = value => ok(org, "PATCH", admin, { storageLimitBytes: value });
    const quota = () => ok(`${path}/quota`, "GET", customer);
    const request = (bytes) => call(`${path}/upload-url`, "POST", customer, {
      filename: "test.png", mimeType: "image/png", fileSize: bytes,
    });
    const put = async (id, bytes) => (await fetch(`${base}/api${path}/${id}/upload`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${customer}`, "Content-Type": "image/png" },
      body: Buffer.alloc(bytes),
    })).status;

    assert.equal((await quota()).limitBytes, null);
    assert.equal((await call(org, "PATCH", tokens.SALES, { storageLimitBytes: "10" })).status, 403);
    assert.equal((await call(org, "PATCH", customer, { storageLimitBytes: "10" })).status, 403);
    assert.equal((await call(`/organizations/${orgB.id}/assets/quota`, "GET", customer)).status, 403);
    assert.equal((await setLimit("9007199254740993")).storageLimitBytes, "9007199254740993");
    await setLimit("10");
    try {
      const submissions = await Promise.all([request(6), request(6)]);
      assert.deepEqual(submissions.map(result => result.status).sort(), [201, 409]);
      const id = submissions.find(result => result.status === 201).body.asset.id;
      assert.deepEqual(await quota(), { limitBytes: "10", usedBytes: "0", reservedBytes: "6", remainingBytes: "4" });
      assert.equal(await put(id, 6), 200);
      await ok(`${path}/${id}/confirm`, "PATCH", customer);
      assert.equal(await put(id, 8), 400);
      assert.equal((await quota()).usedBytes, "6");
      assert.equal((await ok(org, "GET", admin)).storageUsedBytes, "6");

      const excess = (await request(4)).body.asset.id;
      assert.equal(await put(excess, 5), 200);
      assert.equal((await call(`${path}/${excess}/confirm`, "PATCH", customer)).status, 409);
      const rejected = await prisma.asset.findUnique({ where: { id: excess } });
      const { S3Service } = require("../apps/api/dist/s3/s3.service");
      assert.equal(await app.get(S3Service).headObject(rejected.s3Key), null);
      assert.equal((await quota()).reservedBytes, "0");

      await setLimit("5");
      assert.equal((await request(1)).status, 409);
      const link = await ok(`${path}/url`, "POST", customer, { name: "Link", url: "https://example.com" });
      await ok(`${path}/${id}`, "DELETE", customer);
      assert.equal((await quota()).remainingBytes, "5");
      const abandoned = (await request(5)).body.asset.id;
      assert.equal(await put(abandoned, 5), 200);
      const expired = await prisma.asset.update({ where: { id: abandoned }, data: { createdAt: new Date(0) } });
      assert.equal((await quota()).remainingBytes, "5");
      const { AssetsService } = require("../apps/api/dist/assets/assets.service");
      await app.get(AssetsService).cleanupExpiredUploads();
      assert.equal(await app.get(S3Service).headObject(expired.s3Key), null);
      const canceled = (await request(5)).body.asset.id;
      await ok(`${path}/${canceled}/upload`, "DELETE", customer);
      assert.equal((await quota()).reservedBytes, "0");
      await ok(`${path}/${link.id}`, "DELETE", customer);
    } finally {
      await setLimit(null);
    }
    assert.equal((await quota()).remainingBytes, null);
  });
  await t.test("an S3-compatible upload only publishes verified media bytes", async () => {
    const S3rver = require("s3rver");
    const { S3Service } = require("../apps/api/dist/s3/s3.service");
    const { AssetsService } = require("../apps/api/dist/assets/assets.service");
    const { AuditService } = require("../apps/api/dist/audit/audit.service");
    const { PlaylistSyncService } = require("../apps/api/dist/sync/playlist-sync.service");
    const server = new S3rver({
      address: "127.0.0.1", port: 0, silent: true, directory: uploadDir,
      configureBuckets: [{ name: "orion-quota-test" }],
    });
    const { port } = await server.run();
    const env = {
      S3_ENDPOINT: `http://127.0.0.1:${port}`,
      S3_USE_LOCAL_STORAGE: "false",
      S3_FORCE_PATH_STYLE: "true",
      S3_ACCESS_KEY_ID: "S3RVER",
      S3_SECRET_ACCESS_KEY: "S3RVER",
      S3_BUCKET: "orion-quota-test",
    };
    const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
    Object.assign(process.env, env);
    try {
      const storage = new S3Service();
      const assets = new AssetsService(prisma, storage, app.get(AuditService), app.get(PlaylistSyncService));
      const actor = { userId: users.PLATFORM_ADMIN.id, email: users.PLATFORM_ADMIN.email, platformRole: "PLATFORM_ADMIN" };
      await ok(`/platform/organizations/${orgB.id}`, "PATCH", tokens.PLATFORM_ADMIN, { storageLimitBytes: "5" });
      const upload = await assets.requestUpload(actor, orgB.id, { filename: "media.png", mimeType: "image/png", fileSize: 5 });
      const put = (size) => fetch(upload.uploadUrl, {
        method: "PUT", headers: { "Content-Type": "image/png", ...upload.uploadHeaders }, body: Buffer.alloc(size),
      });
      assert.equal((await put(5)).status, 200);
      const asset = await assets.confirmUpload(actor, orgB.id, upload.asset.id);
      const stored = await prisma.asset.findUnique({ where: { id: asset.id } });
      assert.equal(stored.fileSize, 5);
      assert.equal((await put(8)).status, 200);
      assert.equal((await storage.headObject(stored.s3Key)).contentLength, 5);
      await assets.deleteAsset(actor, orgB.id, asset.id);
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await server.close();
      await ok(`/platform/organizations/${orgB.id}`, "PATCH", tokens.PLATFORM_ADMIN, { storageLimitBytes: null });
    }
  });
  await t.test(
    "staff login excludes customers and never grants a customer scope",
    async () => {
      assert.equal(
        (
          await call("/platform/auth/login", "POST", null, {
            email: users.CUSTOMER.email,
            password,
          })
        ).status,
        401,
      );
      await ok(
        "/platform/organizations",
        "GET",
        legacy.CUSTOMER,
        undefined,
        403,
      );
      await ok(
        "/client-data/devices",
        "GET",
        tokens.SUPER_ADMIN,
        undefined,
        403,
        { "x-organization-id": orgA.id },
      );
      const me = await ok("/platform/auth/me", "GET", tokens.SUPPORT);
      assert.equal(me.platformRole, "SUPPORT");
      assert.equal(me.activeOrganization, undefined);
    },
  );
  await t.test(
    "fleet monitoring is staff-only, spans tenants and redacts device credentials",
    async () => {
      const prefix = `fleet-monitor-${suffix}-`;
      const recent = new Date();
      const stale = new Date(Date.now() - 4 * 60 * 1000);
      try {
        await prisma.device.createMany({
          data: [
            {
              name: prefix + "A-online",
              organizationId: orgA.id,
              isPaired: true,
              status: "ONLINE",
              lastSeenAt: recent,
              playerVersion: "1.8.0",
              deviceToken: "fixture-private-device-token-" + suffix,
            },
            {
              name: prefix + "B-stale",
              organizationId: orgB.id,
              isPaired: true,
              status: "ONLINE",
              lastSeenAt: stale,
            },
            {
              name: prefix + "C-warning",
              organizationId: orgB.id,
              isPaired: true,
              status: "WARNING",
              lastSeenAt: recent,
            },
            {
              name: prefix + "D-never",
              organizationId: orgA.id,
              isPaired: true,
              status: "ONLINE",
            },
            {
              name: prefix + "E-unpaired",
              pairingSecret: "fixture-private-pairing-secret-" + suffix,
            },
          ],
        });
        const path = "/platform/devices?q=" + encodeURIComponent(prefix);
        for (const role of Object.keys(tokens)) {
          const fleet = await ok(path, "GET", tokens[role]);
          assert.equal(fleet.total, 5);
          assert.equal(fleet.items.length, 5);
          assert.ok(
            fleet.items.some((device) => device.organization?.id === orgA.id),
          );
          assert.ok(
            fleet.items.some((device) => device.organization?.id === orgB.id),
          );
          assert.ok(fleet.summary.total >= 5);
          assert.equal(
            fleet.summary.total,
            fleet.summary.online +
              fleet.summary.offline +
              fleet.summary.warning +
              fleet.summary.unpaired,
          );
          for (const device of fleet.items) {
            for (const key of [
              "deviceToken",
              "pairingSecret",
              "pairingCode",
              "lastScreenshotUrl",
            ])
              assert.equal(key in device, false);
          }
          assert.equal(
            JSON.stringify(fleet).includes("fixture-private-"),
            false,
          );
        }
        await ok(path, "GET", undefined, undefined, 401);
        await ok(path, "GET", legacy.CUSTOMER, undefined, 403);
        const offline = await ok(
          path + "&status=offline",
          "GET",
          tokens.SUPPORT,
        );
        assert.equal(offline.total, 2);
        assert.ok(offline.items.every((device) => device.status === "offline"));
        const tenant = await ok(
          path + "&organizationId=" + orgB.id,
          "GET",
          tokens.SALES,
        );
        assert.equal(tenant.total, 2);
        assert.ok(
          tenant.items.every((device) => device.organization.id === orgB.id),
        );
        const unassigned = await ok(
          path + "&organizationId=unassigned",
          "GET",
          tokens.SUPPORT,
        );
        assert.equal(unassigned.total, 1);
        assert.equal(unassigned.items[0].status, "unpaired");
        const online = await ok(path + "&status=online", "GET", tokens.SUPPORT);
        assert.equal(online.total, 1);
        const warning = await ok(
          path + "&status=warning",
          "GET",
          tokens.SUPPORT,
        );
        assert.equal(warning.total, 1);
        const first = await ok(path + "&pageSize=2", "GET", tokens.SUPPORT);
        const second = await ok(
          path + "&pageSize=2&page=2",
          "GET",
          tokens.SUPPORT,
        );
        assert.equal(first.total, 5);
        assert.equal(first.items.length, 2);
        assert.equal(second.items.length, 2);
        assert.ok(
          !first.items.some((device) =>
            second.items.some((other) => other.id === device.id),
          ),
        );
        for (const invalid of ["page=0", "pageSize=101", "status=invalid"])
          await ok(path + "&" + invalid, "GET", tokens.SUPPORT, undefined, 400);
        await ok("/platform/devices", "POST", tokens.SUPER_ADMIN, {}, 404);
      } finally {
        await prisma.device.deleteMany({
          where: { name: { startsWith: prefix } },
        });
      }
    },
  );
  await t.test("all roles are enforced server-side", async () => {
    for (const role of Object.keys(tokens)) {
      await ok("/platform/organizations", "GET", tokens[role]);
      await ok("/platform/billing/plans", "GET", tokens[role]);
      await ok(
        "/platform/users",
        "GET",
        tokens[role],
        undefined,
        ["SUPER_ADMIN", "PLATFORM_ADMIN"].includes(role) ? 200 : 403,
      );
      await ok(
        `/platform/organizations/${orgA.id}/members`,
        "GET",
        tokens[role],
        undefined,
        role === "SALES" ? 403 : 200,
      );
      await ok(
        "/platform/users",
        "POST",
        tokens[role],
        {
          fullName: "Test Staff",
          email: `created-${role}-${suffix}@test.invalid`,
          password,
          platformRole: "SUPPORT",
        },
        role === "SUPER_ADMIN" ? 201 : 403,
      );
      if (["SALES", "SUPPORT"].includes(role)) {
        await ok(
          `/platform/organizations/${orgA.id}/activate`,
          "PATCH",
          tokens[role],
          {},
          403,
        );
        await ok("/platform/billing/plans", "POST", tokens[role], {}, 403);
        assert.notEqual(
          (
            await call("/client-data/devices", "GET", legacy[role], undefined, {
              "x-organization-id": orgB.id,
            })
          ).status,
          200,
        );
      }
    }
  });
  await t.test(
    "customer membership and nested member ownership stay isolated",
    async () => {
      await ok(`/organizations/${orgA.id}`, "GET", legacy.CUSTOMER);
      await ok(
        `/organizations/${orgB.id}`,
        "GET",
        legacy.CUSTOMER,
        undefined,
        403,
      );
      const member = await prisma.organizationMembership.findFirst({
        where: { userId: users.CUSTOMER.id },
      });
      await ok(
        `/platform/organizations/${orgB.id}/members/${member.id}/permissions`,
        "PATCH",
        tokens.SUPER_ADMIN,
        { permissions: [{ featureKey: "DASHBOARD", accessLevel: "VIEW" }] },
        404,
      );
      assert.equal(
        (
          await prisma.organizationMembership.findUnique({
            where: { id: member.id },
          })
        ).organizationId,
        orgA.id,
      );
    },
  );
  await t.test(
    "organization onboarding, first-admin links and member permissions work",
    async () => {
      const created = await ok(
        "/platform/organizations",
        "POST",
        tokens.SALES,
        { name: "New Client", slug: `onboard-${suffix}`, deviceLimit: 3 },
        201,
      );
      const invite = await ok(
        `/platform/organizations/${created.id}/first-admin-invitations`,
        "POST",
        tokens.SALES,
        { fullName: "First Admin", email: `admin-${suffix}@test.invalid` },
        201,
      );
      assert.equal(typeof invite.token, "string");
      const visible = await ok(
        `/platform/organizations/${created.id}/members`,
        "GET",
        tokens.SUPPORT,
      );
      assert.equal(visible.invitations[0].token, undefined);
      const legacyVisible = await ok(
        `/organizations/${created.id}`,
        "GET",
        legacy.SUPPORT,
      );
      assert.equal(legacyVisible.invitations[0].token, undefined);
      await ok(
        `/platform/organizations/${created.id}/activate`,
        "PATCH",
        tokens.PLATFORM_ADMIN,
        {},
      );
      const member = await ok(
        `/platform/organizations/${created.id}/members`,
        "POST",
        tokens.PLATFORM_ADMIN,
        {
          fullName: "Editor",
          email: `editor-${suffix}@test.invalid`,
          password,
          permissions: [{ featureKey: "DASHBOARD", accessLevel: "VIEW" }],
        },
        201,
      );
      await ok(
        `/platform/organizations/${created.id}/members/${member.id}/permissions`,
        "PATCH",
        tokens.PLATFORM_ADMIN,
        { permissions: [{ featureKey: "ASSETS", accessLevel: "EDIT" }] },
      );
      assert.equal(
        (
          await prisma.membershipFeaturePermission.findFirst({
            where: { membershipId: member.id },
          })
        ).accessLevel,
        "EDIT",
      );
      await ok(
        `/platform/organizations/${created.id}/members`,
        "POST",
        tokens.SUPER_ADMIN,
        {
          fullName: "Staff Hijack",
          email: users.SUPER_ADMIN.email,
          password: "Different!2026",
          permissions: [],
        },
        409,
      );
      assert.ok(
        await bcrypt.compare(
          password,
          (
            await prisma.user.findUnique({
              where: { id: users.SUPER_ADMIN.id },
            })
          ).passwordHash,
        ),
      );
    },
  );
  await t.test(
    "role changes and suspension take effect on existing tokens",
    async () => {
      await prisma.user.update({
        where: { id: users.PLATFORM_ADMIN.id },
        data: { platformRole: "SUPPORT" },
      });
      await ok("/platform/users", "GET", tokens.PLATFORM_ADMIN, undefined, 403);
      await prisma.user.update({
        where: { id: users.PLATFORM_ADMIN.id },
        data: { platformRole: "PLATFORM_ADMIN", status: "SUSPENDED" },
      });
      await ok(
        "/platform/auth/me",
        "GET",
        tokens.PLATFORM_ADMIN,
        undefined,
        401,
      );
      await prisma.user.update({
        where: { id: users.PLATFORM_ADMIN.id },
        data: { status: "ACTIVE" },
      });
    },
  );
  await t.test(
    "CORS permits configured origins and native requests only",
    async () => {
      const allowed = await call(
        "/platform/auth/me",
        "GET",
        tokens.SUPPORT,
        undefined,
        { Origin: "https://staff.orion-spectra.com" },
      );
      assert.equal(
        allowed.headers.get("access-control-allow-origin"),
        "https://staff.orion-spectra.com",
      );
      const blocked = await call(
        "/platform/auth/me",
        "GET",
        tokens.SUPPORT,
        undefined,
        { Origin: "https://untrusted.invalid" },
      );
      assert.equal(blocked.headers.get("access-control-allow-origin"), null);
      await ok("/platform/auth/me", "GET", tokens.SUPPORT);
    },
  );
  await t.test(
    "concurrent legacy device creation and pairing obey the same quota lock",
    async () => {
      const org = await prisma.organization.create({
        data: {
          name: "Quota",
          slug: `quota-${suffix}`,
          status: "ACTIVE",
          deviceLimit: 1,
        },
      });
      const headers = { "x-organization-id": org.id };
      const created = await Promise.all(
        ["one", "two"].map((name) =>
          call(
            "/client-data/devices",
            "POST",
            legacy.SUPER_ADMIN,
            { name, location: "Test" },
            headers,
          ),
        ),
      );
      assert.deepEqual(created.map((r) => r.status).sort(), [201, 403]);
      assert.equal(
        await prisma.device.count({ where: { organizationId: org.id } }),
        1,
      );
      await prisma.device.deleteMany({ where: { organizationId: org.id } });
      const codes = [
        suffix.slice(0, 5).toUpperCase() + "A",
        suffix.slice(0, 5).toUpperCase() + "B",
      ];
      await prisma.device.createMany({
        data: codes.map((pairingCode) => ({
          name: `Unpaired ${pairingCode} ${suffix}`,
          pairingCode,
          isPaired: false,
        })),
      });
      const paired = await Promise.all(
        codes.map((pairingCode, i) =>
          call(
            "/client-data/devices/pair",
            "POST",
            legacy.SUPER_ADMIN,
            { pairingCode, name: `Paired ${i}` },
            headers,
          ),
        ),
      );
      assert.deepEqual(paired.map((r) => r.status).sort(), [201, 403]);
      assert.equal(
        await prisma.device.count({ where: { organizationId: org.id } }),
        1,
      );
    },
  );
  await t.test(
    "plans, manual subscriptions and entitlements are transactional",
    async () => {
      const planBody = {
        code: `business-${suffix}`,
        version: 1,
        name: "Business",
        currency: "INR",
        amountMinor: 5000,
        interval: "MONTH",
        deviceLimit: 2,
        features: { support: true },
      };
      plan = await ok(
        "/platform/billing/plans",
        "POST",
        tokens.PLATFORM_ADMIN,
        planBody,
        201,
      );
      manual = await ok(
        "/platform/billing/subscriptions",
        "POST",
        tokens.SUPER_ADMIN,
        {
          organizationId: orgA.id,
          planId: plan.id,
          status: "TRIALING",
          reason: "Explicit test enrollment",
        },
        201,
      );
      assert.equal(
        (await prisma.organization.findUnique({ where: { id: orgA.id } }))
          .deviceLimit,
        2,
      );
      assert.equal(
        (await prisma.organization.findUnique({ where: { id: orgB.id } }))
          .deviceLimit,
        5,
      );
      await ok(
        "/platform/billing/subscriptions",
        "POST",
        tokens.SUPER_ADMIN,
        {
          organizationId: orgA.id,
          planId: plan.id,
          status: "ACTIVE",
          reason: "Duplicate",
        },
        409,
      );
      await ok(
        `/platform/billing/subscriptions/${manual.id}`,
        "PATCH",
        tokens.PLATFORM_ADMIN,
        { status: "ACTIVE", deviceLimit: 3, reason: "Upgrade test" },
      );
      await ok(
        `/platform/organizations/${orgA.id}`,
        "PATCH",
        tokens.PLATFORM_ADMIN,
        { deviceLimit: 4 },
      );
      assert.equal(
        (
          await prisma.organizationSubscription.findUnique({
            where: { id: manual.id },
          })
        ).deviceLimit,
        4,
      );
      await ok(
        `/platform/billing/subscriptions/${manual.id}`,
        "PATCH",
        tokens.PLATFORM_ADMIN,
        { status: "CANCELED", reason: "Cancel test" },
      );
      assert.equal(
        (await prisma.organization.findUnique({ where: { id: orgA.id } }))
          .status,
        "ACTIVE",
      );
      assert.equal(
        (await prisma.organization.findUnique({ where: { id: orgA.id } }))
          .deviceLimit,
        4,
      );
      await ok(
        `/platform/billing/subscriptions/${manual.id}`,
        "PATCH",
        tokens.PLATFORM_ADMIN,
        { status: "ACTIVE", reason: "Reopen" },
        409,
      );
      assert.ok(
        await prisma.auditLog.count({
          where: {
            organizationId: orgA.id,
            action: { startsWith: "billing." },
          },
        }),
      );
    },
  );
  await t.test(
    "verified webhooks converge provider state and deduplicate concurrent retries",
    async () => {
      providerSub = await ok(
        "/platform/billing/subscriptions",
        "POST",
        tokens.SUPER_ADMIN,
        {
          organizationId: orgB.id,
          planId: plan.id,
          status: "ACTIVE",
          mode: "TEST",
          providerAccountRef: "account_test",
          providerCustomerRef: "customer_test",
          providerSubscriptionRef: `sub_${suffix}`,
          reason: "Bind fixture provider",
        },
        201,
      );
      fixture(snapshot());
      const count = await prisma.billingWebhookEvent.count();
      assert.equal((await webhook(`bad_${suffix}`, {}, "invalid")).status, 401);
      assert.equal(await prisma.billingWebhookEvent.count(), count);
      const deliveries = await Promise.all([
        webhook(`paid_${suffix}`),
        webhook(`paid_${suffix}`),
      ]);
      assert.deepEqual(
        deliveries.map((r) => r.status),
        [200, 200],
      );
      assert.equal(
        await prisma.billingInvoice.count({
          where: { subscriptionId: providerSub.id },
        }),
        1,
      );
      assert.equal(
        await prisma.billingPayment.count({
          where: { organizationId: orgB.id },
        }),
        1,
      );
      assert.equal(
        await prisma.auditLog.count({
          where: {
            targetId: providerSub.id,
            action: "billing.subscription.reconciled",
          },
        }),
        1,
      );
      const receipt = await prisma.billingWebhookEvent.findFirst({
        where: { providerEventRef: `paid_${suffix}` },
      });
      assert.equal(receipt.status, "PROCESSED");
      assert.equal(receipt.attempts, 1);
      assert.equal(
        (await webhook(`paid_${suffix}`, { subscriptionRef: "different" }))
          .status,
        409,
      );
    },
  );
  await t.test(
    "failed events can retry and reordered events fetch authoritative current state",
    async () => {
      delete process.env.ORION_BILLING_TEST_SNAPSHOTS;
      assert.equal((await webhook(`retry_${suffix}`)).status, 503);
      fixture(snapshot("PAST_DUE"));
      assert.equal((await webhook(`retry_${suffix}`)).status, 200);
      assert.equal(
        (
          await prisma.organizationSubscription.findUnique({
            where: { id: providerSub.id },
          })
        ).status,
        "PAST_DUE",
      );
      const event = await prisma.billingWebhookEvent.findFirst({
        where: { providerEventRef: `retry_${suffix}` },
      });
      assert.equal(event.attempts, 2);
      fixture(snapshot("ACTIVE"));
      assert.equal((await webhook(`older_notification_${suffix}`)).status, 200);
      assert.equal(
        (
          await prisma.organizationSubscription.findUnique({
            where: { id: providerSub.id },
          })
        ).status,
        "ACTIVE",
      );
    },
  );
  await t.test(
    "provider tenant mismatches roll back invoices, payments and lifecycle changes",
    async () => {
      fixture(snapshot("CANCELED", "foreign_customer"));
      assert.equal((await webhook(`mismatch_${suffix}`)).status, 409);
      assert.equal(
        (
          await prisma.organizationSubscription.findUnique({
            where: { id: providerSub.id },
          })
        ).status,
        "ACTIVE",
      );
      fixture(snapshot("UNPAID"));
      await ok(
        `/platform/billing/subscriptions/${providerSub.id}/reconcile`,
        "POST",
        tokens.PLATFORM_ADMIN,
        undefined,
        201,
      );
      assert.equal(
        (
          await prisma.billingWebhookEvent.findFirst({
            where: { providerEventRef: `mismatch_${suffix}` },
          })
        ).status,
        "PROCESSED",
      );
      assert.equal(
        (
          await prisma.organizationSubscription.findUnique({
            where: { id: providerSub.id },
          })
        ).status,
        "UNPAID",
      );
      assert.equal(
        (await prisma.organization.findUnique({ where: { id: orgB.id } }))
          .status,
        "ACTIVE",
      );
    },
  );
  await t.test(
    "enrollment below existing usage rolls back all billing and allowance changes",
    async () => {
      const org = await prisma.organization.create({
        data: {
          name: "Usage lock",
          slug: `usage-${suffix}`,
          status: "ACTIVE",
          deviceLimit: 5,
        },
      });
      await prisma.device.createMany({
        data: [1, 2, 3].map((i) => ({
          name: `Usage ${i}`,
          organizationId: org.id,
        })),
      });
      await ok(
        "/platform/billing/subscriptions",
        "POST",
        tokens.SUPER_ADMIN,
        {
          organizationId: org.id,
          planId: plan.id,
          status: "ACTIVE",
          reason: "Below usage",
        },
        400,
      );
      assert.equal(
        await prisma.organizationSubscription.count({
          where: { organizationId: org.id },
        }),
        0,
      );
      assert.equal(
        (await prisma.organization.findUnique({ where: { id: org.id } }))
          .deviceLimit,
        5,
      );
    },
  );
  await t.test(
    "a provider invoice cannot be reassigned to another tenant",
    async () => {
      const org = await prisma.organization.create({
        data: {
          name: "Invoice isolation",
          slug: `invoice-${suffix}`,
          status: "ACTIVE",
        },
      });
      const ref = `sub_collision_${suffix}`;
      const sub = await ok(
        "/platform/billing/subscriptions",
        "POST",
        tokens.SUPER_ADMIN,
        {
          organizationId: org.id,
          planId: plan.id,
          status: "ACTIVE",
          mode: "TEST",
          providerAccountRef: "account_test",
          providerCustomerRef: "collision_customer",
          providerSubscriptionRef: ref,
          reason: "Collision test",
        },
        201,
      );
      process.env.ORION_BILLING_TEST_SNAPSHOTS = JSON.stringify({
        [`account_test:${ref}`]: {
          ...snapshot(),
          subscriptionRef: ref,
          customerRef: "collision_customer",
        },
      });
      assert.equal(
        (await webhook(`invoice_collision_${suffix}`, { subscriptionRef: ref }))
          .status,
        409,
      );
      assert.equal(
        await prisma.billingInvoice.count({
          where: { subscriptionId: sub.id },
        }),
        0,
      );
      assert.equal(
        (
          await prisma.billingInvoice.findFirst({
            where: { providerInvoiceRef: `invoice_${suffix}` },
          })
        ).subscriptionId,
        providerSub.id,
      );
    },
  );
  await t.test(
    "test provider is disabled in production even if enabled by configuration",
    async () => {
      process.env.NODE_ENV = "production";
      assert.equal((await webhook(`production_${suffix}`)).status, 503);
      process.env.NODE_ENV = "test";
      process.env.ORION_ENV = "production";
      assert.equal((await webhook(`production_env_${suffix}`)).status, 503);
      process.env.ORION_ENV = "test";
    },
  );
});

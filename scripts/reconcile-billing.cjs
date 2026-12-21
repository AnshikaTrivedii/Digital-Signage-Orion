require("reflect-metadata");
require("../apps/api/dist/load-env");
const { NestFactory } = require("@nestjs/core");
const { AppModule } = require("../apps/api/dist/app.module");
const { PrismaService } = require("../apps/api/dist/prisma/prisma.service");
const { BillingService } = require("../apps/api/dist/billing/billing.service");
function arg(name) {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}
async function main() {
  const email = arg("--actor-email");
  const id = arg("--subscription");
  const all = process.argv.includes("--all");
  if (!email || (!id && !all) || (id && all))
    throw new Error(
      "Usage: npm run billing:reconcile -- --actor-email staff@example.com (--subscription ID | --all)",
    );
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ["error", "warn"],
  });
  try {
    const prisma = app.get(PrismaService);
    const billing = app.get(BillingService);
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    if (
      !user ||
      user.status !== "ACTIVE" ||
      !["SUPER_ADMIN", "PLATFORM_ADMIN"].includes(user.platformRole)
    )
      throw new Error(
        "An active platform administrator is required for audit attribution",
      );
    const actor = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      platformRole: user.platformRole,
    };
    const rows = id
      ? [{ id }]
      : await prisma.organizationSubscription.findMany({
          where: { mode: { not: "MANUAL" }, current: true },
          select: { id: true },
        });
    let failed = 0;
    for (const row of rows) {
      try {
        await billing.reconcile(actor, row.id);
        console.log(`Reconciled ${row.id}`);
      } catch (error) {
        failed++;
        console.error(`Failed ${row.id}: ${error.message}`);
      }
    }
    if (failed) process.exitCode = 1;
  } finally {
    await app.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

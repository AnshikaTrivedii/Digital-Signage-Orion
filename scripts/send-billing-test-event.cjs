const { createHmac } = require("node:crypto");
function arg(name) {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}
async function main() {
  const api = new URL(process.env.API_PUBLIC_URL || "http://localhost:3001");
  if (!["localhost", "127.0.0.1"].includes(api.hostname))
    throw new Error("Test events may only be sent to a local API");
  const secret = process.env.ORION_BILLING_TEST_SECRET;
  if (!secret || secret.length < 32)
    throw new Error(
      "Set ORION_BILLING_TEST_SECRET to the same test secret as the API",
    );
  const event = {
    eventRef: arg("--event"),
    accountRef: arg("--account"),
    subscriptionRef: arg("--subscription"),
  };
  if (Object.values(event).some((v) => !v))
    throw new Error(
      "Provide --event EVENT --account ACCOUNT --subscription PROVIDER_SUBSCRIPTION",
    );
  const raw = JSON.stringify(event);
  const time = Math.floor(Date.now() / 1000);
  const signature = `t=${time},v1=${createHmac("sha256", secret).update(`${time}.${raw}`).digest("hex")}`;
  const response = await fetch(
    new URL("/api/platform/billing/webhooks/test", api),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-orion-test-signature": signature,
      },
      body: raw,
    },
  );
  console.log(response.status, await response.text());
  if (!response.ok) process.exitCode = 1;
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

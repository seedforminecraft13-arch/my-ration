const assert = require("node:assert/strict");
const test = require("node:test");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs/promises");
const Sync = require("../local-sync.js");
const Agent = require("../agent/market-agent.cjs");

const now = Date.parse("2026-12-07T10:00:00Z");
const input = {
  region: "Москва",
  budget: 1500,
  items: [{ id: "7", name: "Гречка", unit: "ст. л.", quantity: 8 }],
};

test("authenticated file exchange rejects tampering, foreign keys, expiry and unknown fields", async () => {
  const request = Sync.request(input, now);
  const secret = Sync.secret();
  const file = await Sync.seal("request", request, secret, now);
  assert.ok(!file.includes("Гречка"));
  assert.deepEqual(await Sync.open("request", file, secret, now), request);
  assert.notEqual(await Sync.seal("request", request, secret, now), file);
  await assert.rejects(Sync.open("request", file, Sync.secret(), now), /ключ/);
  const altered = JSON.parse(file);
  altered.payload =
    (altered.payload[0] === "f" ? "e" : "f") + altered.payload.slice(1);
  await assert.rejects(
    Sync.open("request", JSON.stringify(altered), secret, now),
    /изменён/,
  );
  await assert.rejects(Sync.open("result", file, secret, now), /формат/);
  await assert.rejects(
    Sync.open("request", file, secret, request.expires),
    /просроченный/,
  );
  await assert.rejects(
    Sync.seal("request", { ...request, command: "ignored" }, secret, now),
    /Некорректный/,
  );
  await assert.rejects(
    Sync.open("request", "0".repeat(Sync.MAX_FILE + 1), secret, now),
    /слишком большой/,
  );
});

test("local agent processes a request once, reports no configured source, and respects lockdown", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "savor-agent-test-"));
  try {
    const secret = Sync.secret();
    const file = path.join(dir, "request.savor");
    const destination = path.join(dir, "result.savor");
    const options = { dir, file, destination, secret, now };
    const request = Sync.request(input, now);
    await fs.writeFile(file, await Sync.seal("request", request, secret, now));
    assert.equal(await Agent.analyze(options), "no-approved-source");
    assert.deepEqual(
      await Sync.open(
        "result",
        await fs.readFile(destination, "utf8"),
        secret,
        now,
      ),
      {
        id: request.id,
        created: now,
        status: "no-approved-source",
        offers: [],
      },
    );
    await assert.rejects(Agent.analyze(options), /уже обработан/);
    const next = Sync.request(input, now);
    await fs.writeFile(file, await Sync.seal("request", next, secret, now));
    await fs.writeFile(path.join(dir, "lockdown"), "");
    await assert.rejects(Agent.analyze(options), /заблокирован/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

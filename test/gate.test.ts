import test from "node:test";
import assert from "node:assert/strict";
import {
  ForbiddenError,
  PrincipalGate,
  UnauthenticatedError,
  type AccessPolicy,
  type AuditEvent,
  type Principal,
} from "../src/index.js";

const policy: AccessPolicy = {
  allow: {
    employee: ["expense.read", "expense.submit"],
  },
  deny: { employee: ["expense.delete"] },
};

const alice: Principal = { id: "alice", roles: ["employee"], tenant: "acme" };
const fixedClock = () => new Date("2026-01-02T03:04:05.000Z");

test("listTools returns only allowed tools", async () => {
  const gate = new PrincipalGate<Principal>({
    policy,
    resolve: (principal) => principal,
  });
  const visible = await gate.listTools(alice, [
    { name: "expense.read" },
    { name: "expense.approve" },
    { name: "expense.submit" },
  ]);
  assert.deepEqual(
    visible.map((tool) => tool.name),
    ["expense.read", "expense.submit"],
  );
});

test("call runs the handler with the verified principal", async () => {
  const gate = new PrincipalGate<Principal>({
    policy,
    resolve: (principal) => principal,
  });
  const result = await gate.call(
    alice,
    "expense.submit",
    (principal) => `${principal.id} submitted`,
  );
  assert.equal(result, "alice submitted");
});

test("a denied call throws ForbiddenError and never runs the handler", async () => {
  const gate = new PrincipalGate<Principal>({
    policy,
    resolve: (principal) => principal,
  });
  let ran = false;
  await assert.rejects(
    gate.call(alice, "expense.approve", () => {
      ran = true;
    }),
    (error: unknown) =>
      error instanceof ForbiddenError &&
      error.code === "FORBIDDEN" &&
      error.tool === "expense.approve",
  );
  assert.equal(ran, false);
});

test("an unauthenticated caller is rejected for list and call", async () => {
  const gate = new PrincipalGate<null>({ policy, resolve: () => null });
  await assert.rejects(
    gate.listTools(null, [{ name: "expense.read" }]),
    UnauthenticatedError,
  );
  await assert.rejects(gate.call(null, "expense.read", () => "x"), UnauthenticatedError);
});

test("audit records every allow, deny, and unauthenticated attempt", async () => {
  const events: AuditEvent[] = [];
  const gate = new PrincipalGate<Principal | null>({
    policy,
    resolve: (principal) => principal,
    audit: { record: (event) => void events.push(event) },
    now: fixedClock,
  });
  await gate.call(alice, "expense.read", () => "ok");
  await assert.rejects(gate.call(alice, "expense.approve", () => "no"));
  await assert.rejects(gate.listTools(null, []), UnauthenticatedError);

  assert.equal(events.length, 3);
  assert.deepEqual(
    events.map((event) => event.outcome),
    ["allow", "deny", "unauthenticated"],
  );
  assert.equal(events[0]!.at, "2026-01-02T03:04:05.000Z");
  assert.equal(events[0]!.principalId, "alice");
  assert.equal(events[0]!.tenant, "acme");
  assert.deepEqual(events[0]!.roles, ["employee"]);
  assert.equal(events[0]!.tool, "expense.read");
  assert.equal(events[1]!.reason, "no-matching-allow-rule");
});

test("a throwing audit sink does not break the request", async () => {
  const errors: unknown[] = [];
  const gate = new PrincipalGate<Principal>({
    policy,
    resolve: (principal) => principal,
    audit: {
      record: () => {
        throw new Error("sink down");
      },
    },
    onAuditError: (error) => void errors.push(error),
  });
  const result = await gate.call(alice, "expense.read", () => "ok");
  assert.equal(result, "ok");
  assert.equal(errors.length, 1);
});

test("an async resolver is awaited", async () => {
  const gate = new PrincipalGate<string>({
    policy,
    resolve: async (name) => (name === "alice" ? alice : null),
  });
  const visible = await gate.listTools("alice", [{ name: "expense.read" }]);
  assert.equal(visible.length, 1);
  await assert.rejects(
    gate.listTools("mallory", [{ name: "expense.read" }]),
    UnauthenticatedError,
  );
});

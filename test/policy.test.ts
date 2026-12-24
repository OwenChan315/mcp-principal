import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateAccess,
  filterTools,
  matchesToolPattern,
  type AccessPolicy,
  type Principal,
} from "../src/index.js";

const policy: AccessPolicy = {
  allow: {
    "*": ["catalog.read"],
    employee: ["expense.read", "expense.prepare", "expense.submit"],
    manager: ["expense.*", "report.team"],
    it_admin: ["*"],
  },
  deny: { manager: ["expense.delete"] },
};

const alice: Principal = { id: "alice", roles: ["employee"] };
const bob: Principal = { id: "bob", roles: ["manager"] };
const dave: Principal = { id: "dave", roles: ["contractor"] };

test("wildcard patterns match literal text everywhere else", () => {
  assert.equal(matchesToolPattern("*", "anything.at.all"), true);
  assert.equal(matchesToolPattern("expense.*", "expense.read"), true);
  assert.equal(matchesToolPattern("expense.*", "expense"), false);
  assert.equal(matchesToolPattern("expense.read", "expense.read"), true);
  assert.equal(matchesToolPattern("expense.read", "expense.prepare"), false);
  assert.equal(matchesToolPattern("a*b*c", "aXXbYYc"), true);
  assert.equal(matchesToolPattern("a.b", "axb"), false);
  assert.equal(matchesToolPattern("a.b", "a.b"), true);
});

test("allow rules grant only what they name", () => {
  const decision = evaluateAccess(policy, alice, "expense.submit");
  assert.equal(decision.allowed, true);
  assert.equal(decision.reason, "allowed");
  assert.equal(decision.role, "employee");
  assert.equal(decision.pattern, "expense.submit");
});

test("default deny: no allow rule means no access", () => {
  const decision = evaluateAccess(policy, alice, "expense.approve");
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "no-matching-allow-rule");
  assert.equal(decision.role, undefined);
});

test("the * role applies to every authenticated principal", () => {
  assert.equal(evaluateAccess(policy, dave, "catalog.read").allowed, true);
  assert.equal(evaluateAccess(policy, dave, "expense.read").allowed, false);
});

test("an explicit deny beats a wildcard allow", () => {
  const decision = evaluateAccess(policy, bob, "expense.delete");
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "denied-by-deny-rule");
  assert.equal(decision.role, "manager");
  assert.equal(decision.pattern, "expense.delete");
  assert.equal(evaluateAccess(policy, bob, "expense.approve").allowed, true);
});

test("a deny held by one role overrides an allow held by another", () => {
  const both: Principal = { id: "eve", roles: ["manager", "employee"] };
  const tightened: AccessPolicy = {
    allow: {
      employee: ["expense.delete"],
      manager: ["expense.*"],
    },
    deny: { employee: ["expense.delete"] },
  };
  assert.equal(evaluateAccess(tightened, both, "expense.delete").allowed, false);
});

test("filterTools preserves order and drops everything not allowed", () => {
  const tools = [
    { name: "catalog.read" },
    { name: "expense.read" },
    { name: "expense.submit" },
    { name: "admin.users" },
  ];
  assert.deepEqual(
    filterTools(policy, alice, tools).map((tool) => tool.name),
    ["catalog.read", "expense.read", "expense.submit"],
  );
  assert.deepEqual(filterTools(policy, dave, tools).map((tool) => tool.name), [
    "catalog.read",
  ]);
});

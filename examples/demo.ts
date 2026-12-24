/**
 * A no-dependency walk through the gate: who sees which tools,
 * which calls are allowed, and what lands in the audit trail.
 *
 *   npm run demo
 */
import {
  PrincipalGate,
  type AccessPolicy,
  type AuditEvent,
  type Principal,
} from "../src/index.js";

const policy: AccessPolicy = {
  allow: {
    "*": ["catalog.read"],
    employee: ["expense.read", "expense.prepare", "expense.submit"],
    manager: ["expense.*", "report.team"],
    it_admin: ["*"],
  },
  deny: {
    manager: ["expense.delete"],
  },
};

const tools = [
  { name: "catalog.read" },
  { name: "expense.read" },
  { name: "expense.prepare" },
  { name: "expense.submit" },
  { name: "expense.approve" },
  { name: "expense.delete" },
  { name: "report.team" },
  { name: "admin.users" },
];

const principals: Principal[] = [
  { id: "alice", roles: ["employee"] },
  { id: "bob", roles: ["manager"] },
  { id: "carol", roles: ["it_admin"] },
  { id: "dave", roles: ["contractor"] },
];

const audit: AuditEvent[] = [];
const gate = new PrincipalGate<Principal>({
  policy,
  resolve: (principal) => principal,
  audit: { record: (event) => void audit.push(event) },
});

console.log("== tools/list, per principal ==");
for (const principal of principals) {
  const visible = await gate.listTools(principal, tools);
  console.log(
    `${principal.id.padEnd(6)} ${principal.roles.join(",").padEnd(10)} -> ` +
      (visible.map((tool) => tool.name).join(", ") || "(none)"),
  );
}

console.log("\n== tools/call ==");
const attempts: Array<[Principal, string]> = [
  [principals[0]!, "expense.submit"],
  [principals[0]!, "expense.approve"],
  [principals[1]!, "expense.approve"],
  [principals[1]!, "expense.delete"],
  [principals[2]!, "admin.users"],
  [principals[3]!, "expense.read"],
];

for (const [principal, tool] of attempts) {
  try {
    await gate.call(principal, tool, () => "ok");
    console.log(`ALLOW  ${principal.id.padEnd(6)} ${tool}`);
  } catch (error) {
    const code = (error as { code?: string }).code ?? String(error);
    console.log(`DENY   ${principal.id.padEnd(6)} ${tool}  (${code})`);
  }
}

console.log("\n== audit trail ==");
for (const event of audit) {
  console.log(
    `${event.outcome.padEnd(6)} ${String(event.principalId).padEnd(6)} ` +
      `${String(event.tool).padEnd(16)} ${event.reason ?? ""}`,
  );
}

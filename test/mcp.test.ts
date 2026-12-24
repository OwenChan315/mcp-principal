import test from "node:test";
import assert from "node:assert/strict";
import {
  createPrincipalToolkit,
  ForbiddenError,
  PrincipalGate,
  UnauthenticatedError,
  type AuthorizationExtra,
} from "../src/index.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

const tools: Tool[] = [
  {
    name: "expense.read",
    description: "Read an expense report",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "expense.approve",
    description: "Approve an expense report",
    inputSchema: { type: "object", properties: {} },
  },
];

const gate = new PrincipalGate<AuthorizationExtra>({
  policy: { allow: { employee: ["expense.read"], manager: ["expense.*"] } },
  resolve: (extra) => {
    const roles = (extra.authInfo?.scopes ?? []).filter(
      (scope) => scope !== "openid",
    );
    return roles.length > 0 ? { id: "u-" + roles[0], roles } : null;
  },
});

const toolkit = createPrincipalToolkit({
  gate,
  tools,
  context: (extra) => extra,
  handle: ({ name, args, principal }) => ({
    content: [
      { type: "text", text: `${principal.id}|${name}|${JSON.stringify(args)}` },
    ],
  }),
});

const employee: AuthorizationExtra = { authInfo: { scopes: ["employee"] } };
const manager: AuthorizationExtra = { authInfo: { scopes: ["manager"] } };
const anonymous: AuthorizationExtra = {};

test("listTools adapts the gate result to the MCP shape", async () => {
  const result = await toolkit.listTools(employee);
  assert.deepEqual(
    result.tools.map((tool) => tool.name),
    ["expense.read"],
  );
  assert.deepEqual(
    (await toolkit.listTools(manager)).tools.map((tool) => tool.name),
    ["expense.read", "expense.approve"],
  );
});

test("callTool passes name, arguments, and principal to the handler", async () => {
  const result = await toolkit.callTool(
    { params: { name: "expense.read", arguments: { id: "e-1" } } },
    employee,
  );
  const content = result.content[0] as { text?: string } | undefined;
  assert.equal(content?.text, 'u-employee|expense.read|{"id":"e-1"}');
});

test("callTool rejects a hidden tool even when called without listing", async () => {
  await assert.rejects(
    toolkit.callTool({ params: { name: "expense.approve", arguments: {} } }, employee),
    ForbiddenError,
  );
});

test("callTool rejects an unknown tool name", async () => {
  await assert.rejects(
    toolkit.callTool({ params: { name: "does.not.exist" } }, employee),
    /Unknown tool: does\.not\.exist/,
  );
});

test("callTool requires an authenticated context", async () => {
  await assert.rejects(toolkit.listTools(anonymous), UnauthenticatedError);
  await assert.rejects(
    toolkit.callTool({ params: { name: "expense.read" } }, anonymous),
    UnauthenticatedError,
  );
});

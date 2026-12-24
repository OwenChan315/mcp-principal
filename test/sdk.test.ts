import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import {
  createPrincipalToolkit,
  PrincipalGate,
  type Principal,
} from "../src/index.js";

test("a real MCP client sees only the tools its principal may call", async (t) => {
  const tools: Tool[] = [
    {
      name: "expense.read",
      description: "read",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "expense.approve",
      description: "approve",
      inputSchema: { type: "object", properties: {} },
    },
  ];

  let current: Principal = { id: "alice", roles: ["employee"] };

  const gate = new PrincipalGate<undefined>({
    policy: { allow: { employee: ["expense.read"], manager: ["expense.*"] } },
    resolve: () => current,
  });

  const toolkit = createPrincipalToolkit({
    gate,
    tools,
    context: () => undefined,
    handle: ({ name, args, principal }) => ({
      content: [
        {
          type: "text",
          text: `${principal.id}:${name}:${JSON.stringify(args)}`,
        },
      ],
    }),
  });

  const server = new Server(
    { name: "test-server", version: "0.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, (_request, extra) =>
    toolkit.listTools(extra),
  );
  server.setRequestHandler(CallToolRequestSchema, (request, extra) =>
    toolkit.callTool(request, extra),
  );

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await client.connect(clientTransport);
  t.after(async () => {
    await client.close();
    await server.close();
  });

  const asEmployee = await client.listTools();
  assert.deepEqual(
    asEmployee.tools.map((tool) => tool.name),
    ["expense.read"],
  );

  const read = await client.callTool({
    name: "expense.read",
    arguments: { id: "e-1" },
  });
  const readText = (read.content as Array<{ text?: string }>)[0]?.text;
  assert.equal(readText, 'alice:expense.read:{"id":"e-1"}');

  await assert.rejects(() =>
    client.callTool({ name: "expense.approve", arguments: {} }),
  );

  current = { id: "bob", roles: ["manager"] };
  const asManager = await client.listTools();
  assert.deepEqual(
    asManager.tools.map((tool) => tool.name),
    ["expense.read", "expense.approve"],
  );

  const approved = await client.callTool({
    name: "expense.approve",
    arguments: {},
  });
  const approvedText = (approved.content as Array<{ text?: string }>)[0]?.text;
  assert.equal(approvedText, "bob:expense.approve:{}");
});

/**
 * A stdio MCP server that serves the same tool set under a demo policy.
 * The caller is taken from environment variables because stdio has a single
 * client; a shared HTTP server should resolve the principal from `authInfo`.
 *
 *   DEMO_PRINCIPAL=alice DEMO_ROLES=employee npx tsx examples/sdk-server.ts
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import {
  createPrincipalToolkit,
  PrincipalGate,
  type AccessPolicy,
} from "../src/index.js";

const tools: Tool[] = [
  {
    name: "expense.read",
    description: "Read an expense report by id",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "expense.submit",
    description: "Submit a draft expense report",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "expense.approve",
    description: "Approve an expense report (managers only)",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "admin.users",
    description: "List users (administrators only)",
    inputSchema: { type: "object", properties: {} },
  },
];

const policy: AccessPolicy = {
  allow: {
    employee: ["expense.read", "expense.submit"],
    manager: ["expense.read", "expense.approve"],
    it_admin: ["*"],
  },
};

const gate = new PrincipalGate<undefined>({
  policy,
  resolve: () => ({
    id: process.env.DEMO_PRINCIPAL ?? "alice",
    roles: (process.env.DEMO_ROLES ?? "employee")
      .split(",")
      .map((role) => role.trim())
      .filter(Boolean),
  }),
  audit: { record: (event) => console.error(JSON.stringify(event)) },
});

const toolkit = createPrincipalToolkit({
  gate,
  tools,
  context: () => undefined,
  handle: ({ name, args, principal }) => ({
    content: [
      {
        type: "text",
        text: `${principal.id} called ${name} with ${JSON.stringify(args)}`,
      },
    ],
  }),
});

const server = new Server(
  { name: "mcp-principal-demo", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, (_request, extra) =>
  toolkit.listTools(extra),
);
server.setRequestHandler(CallToolRequestSchema, (request, extra) =>
  toolkit.callTool(request, extra),
);

await server.connect(new StdioServerTransport());

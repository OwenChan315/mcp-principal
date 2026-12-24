import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { PrincipalGate } from "./gate.js";
import type { Principal } from "./types.js";

/**
 * The fields this adapter reads from an MCP request handler's `extra`
 * argument. It is structurally compatible with the SDK's
 * `RequestHandlerExtra`, whose `authInfo` is filled by an authenticated
 * HTTP (OAuth) transport.
 */
export interface AuthorizationExtra {
  readonly authInfo?: {
    readonly token?: string;
    readonly clientId?: string;
    readonly scopes?: readonly string[];
  };
  readonly sessionId?: string;
}

export interface PrincipalToolkitOptions<C> {
  readonly gate: PrincipalGate<C>;
  /** Every tool this server exposes, before authorization. */
  readonly tools: readonly Tool[];
  /** Adapter-specific context handed to the gate's resolver. */
  readonly context: (extra: AuthorizationExtra) => C;
  /** Business handler, called only after the gate allows the tool. */
  readonly handle: (input: {
    readonly name: string;
    readonly args: Record<string, unknown>;
    readonly principal: Principal;
  }) => CallToolResult | Promise<CallToolResult>;
}

export interface PrincipalToolkit {
  /** Result for an MCP `tools/list` request. */
  listTools(extra: AuthorizationExtra): Promise<{ tools: Tool[] }>;
  /** Result for an MCP `tools/call` request; throws when denied. */
  callTool(
    request: {
      readonly params: {
        readonly name: string;
        readonly arguments?: Record<string, unknown>;
      };
    },
    extra: AuthorizationExtra,
  ): Promise<CallToolResult>;
}

/**
 * Wrap a tool set with a {@link PrincipalGate} and return handlers shaped
 * for an MCP server's `tools/list` and `tools/call` request handlers:
 *
 * ```ts
 * server.setRequestHandler(ListToolsRequestSchema, (_req, extra) => toolkit.listTools(extra));
 * server.setRequestHandler(CallToolRequestSchema, (req, extra) => toolkit.callTool(req, extra));
 * ```
 */
export function createPrincipalToolkit<C>(
  options: PrincipalToolkitOptions<C>,
): PrincipalToolkit {
  const known = new Set(options.tools.map((tool) => tool.name));

  return {
    async listTools(extra) {
      const tools = await options.gate.listTools(
        options.context(extra),
        options.tools,
      );
      return { tools: [...tools] };
    },

    async callTool(request, extra) {
      const name = request.params.name;
      if (!known.has(name)) throw new Error(`Unknown tool: ${name}`);
      const args = request.params.arguments ?? {};
      return options.gate.call(options.context(extra), name, (principal) =>
        options.handle({ name, args, principal }),
      );
    },
  };
}

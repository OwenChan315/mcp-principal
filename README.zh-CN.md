# mcp-principal

**调用的人是谁，他能用哪些工具？**——给 MCP 服务器加上按角色的工具授权。

一个 MCP（Model Context Protocol，模型上下文协议）服务器如果同时服务很多人，默认情况下所有人看到的 `tools/list` 一样，能调的 `tools/call` 也一样。`mcp-principal` 补上「认证之后、授权之前」这一步：

1. 从传输层上下文解析出调用者，得到 `Principal`（`id`、`roles`，可选 `tenant`）。
2. 用角色策略过滤 `tools/list`。
3. 对 `tools/call` 执行同一条判定——没有出现在列表里的工具，直接调用照样会被拒。
4. 每一次允许 / 拒绝 / 未认证都产出一条审计事件。

没有运行时依赖；配合官方 `@modelcontextprotocol/sdk` 的底层 `Server` 使用。

## 为什么不能只写在提示词里

在系统提示里写「只有管理员能调 `admin.users`」不是访问控制：模型可能被说服，客户端也可以绕过 `tools/list` 直接调 `tools/call`。

`mcp-principal` 在业务代码之前、在服务端判定。工具列表和工具调用走同一个判定函数，两者不会出现不一致。

## 安装

```bash
npm install github:OwenChan315/mcp-principal
```

需要 Node.js 20 及以上。`@modelcontextprotocol/sdk` 是可选的对等依赖：核心没有运行时依赖，只有在真实 MCP 服务器里用 `createPrincipalToolkit` 时才需要它。

## 快速开始

```ts
import { PrincipalGate, createPrincipalToolkit } from "mcp-principal";

const gate = new PrincipalGate<Ctx>({
  policy: {
    allow: {
      "*": ["catalog.read"],                       // 所有已认证用户
      employee: ["expense.read", "expense.submit"],
      manager: ["expense.*", "report.team"],
      it_admin: ["*"],
    },
    deny: { manager: ["expense.delete"] },         // 显式拒绝优先于允许
  },
  // 必须验证凭证；未登录时返回 null
  resolve: async (ctx) => {
    const user = await verifyToken(ctx.authInfo?.token);
    return user ? { id: user.id, roles: user.roles } : null;
  },
  audit: { record: (event) => auditLog.write(event) },
});
```

接入 MCP 服务器：

```ts
const toolkit = createPrincipalToolkit({
  gate,
  tools,                                  // 该服务器暴露的全部工具
  context: (extra) => ({ authInfo: extra.authInfo }),
  handle: async ({ name, args, principal }) => runBusinessTool(name, args, principal),
});

server.setRequestHandler(ListToolsRequestSchema, (_req, extra) => toolkit.listTools(extra));
server.setRequestHandler(CallToolRequestSchema, (req, extra) => toolkit.callTool(req, extra));
```

## 策略语义

| 规则 | 行为 |
|---|---|
| 默认 | 拒绝。只有 `allow` 中某条模式命中该调用者的某个角色时才允许。 |
| 角色键 `"*"` | 适用于所有已认证的调用者。 |
| 模式里的 `*` | 匹配任意字符。`expense.*` 匹配 `expense.read` 和 `expense.delete`；`*` 匹配全部。其他字符按字面匹配。 |
| `deny` 与 `allow` | 调用者任一角色命中 `deny`，就压过所有 `allow`。 |
| 未认证 | `resolve` 返回 `null` → 抛 `UnauthenticatedError`（`listTools` 和 `call` 都一样）。 |
| 未知角色 | 没有规则命中；只能看到 `"*"` 授予的工具。 |

完整示例与运行输出见 `npm run demo`；英文 README 有全部 API、设计说明与限制。

## 它不做什么

- 不做认证。`resolve` 必须自己验证 token / 会话。
- 只检查工具名，不检查参数（「能调 `expense.read`」还不等于「只能读自己的报销单」）。
- 不持久化审计，也不防宿主被攻破。
- 不是 OAuth 服务器。

路线图：参数级条件、两段式写操作审批（`prepare_*` → 确认 token → `submit_*`）、属性条件、审计导出器、带 `authInfo` 的 Streamable HTTP 示例。

## 开发

```bash
npm install
npm test        # 20 个测试，含一次真实 MCP 客户端往返
npm run build
npm run demo
```

## 许可

MIT © 2026 Owen Chan。见 [LICENSE](LICENSE)。

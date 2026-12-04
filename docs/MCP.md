# MCP 服务器（stdio 与 HTTP）

Frond 的 MCP 是最小面：`initialize` / `tools/list` / `tools/call`。工具会进入
Launcher 搜索，也会在 AI 任务模式里作为 Agent 工具出现。

## 配置位置

设置 → MCP 服务器，编辑 JSON：

```json
[
  {
    "id": "local-fs",
    "label": "本地文件系统",
    "transport": "stdio",
    "command": "npx",
    "args": ["-y", "@modelcontextprotocol/server-filesystem", "F:\\publish"],
    "enabled": true,
    "toolPolicy": { "default": "ask" }
  },
  {
    "id": "remote-demo",
    "label": "远程示例",
    "transport": "http",
    "url": "https://mcp.example.com/mcp",
    "headers": { "Authorization": "Bearer <token>" },
    "enabled": true,
    "toolPolicy": {
      "default": "ask",
      "tools": { "search": "allow", "delete_item": "disable" }
    }
  }
]
```

- `transport` 缺省为 `stdio`；HTTP 只接受 `http(s)`，URL 不允许内嵌用户名/密码。
- `headers` 的值只保存在本机，读接口只回键名；保存配置时按 `id` 沿用旧值，
  改 label 不会把 token 洗掉。
- stdio 的 `command` 必须是可执行文件本身，参数放 `args`，不经过 shell。
- 单机最多 12 个服务器；配置变更后首次连接会弹系统级差分确认。

## 工具策略与审批

MCP `tools/list` 的 `annotations` 决定默认风险：

| annotations | 默认风险 | 默认行为 |
| --- | --- | --- |
| `readOnlyHint: true` 且非 destructive | 只读 | 自动执行 |
| 无标注 / 标注不认识 | 写入 | 需要逐次审批 |
| `destructiveHint: true` | 删除 | 永远需要审批，`allow` 也不能绕过 |

`toolPolicy` 可以按服务器或单工具覆盖：

- `allow`：自动执行（destructive 除外）
- `ask`：即使工具标注只读，也强制审批
- `disable`：不交给模型，搜索与 Agent 都看不到

审批卡会显示服务器、原始工具名、参数、风险与目标（本机进程 / 远程 HTTP）。
拒绝后该步骤记为 `denied` 并写入任务记录，任务终止。

## 连接与排错

- 只暴露**当前已连接**的服务器工具；断开或连接失败的工具不会进入 Agent。
- HTTP 会话会记住服务端签发的 `mcp-session-id`；响应支持 `application/json`
  与 `text/event-stream`。
- 超时：握手/列工具 12 秒，工具调用 60 秒；响应体上限 4MB。
- 设置页每行显示状态、工具列表与最近错误（最多 5 条）。

## 未实现

- OAuth 授权流程（当前用 `headers` 配 Bearer token）。
- MCP resources / prompts / sampling / 进度通知。

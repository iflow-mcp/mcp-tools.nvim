import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";

const TEST_MODE = process.env.TEST_MODE === "true";

function log(msg: string): void {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] [stdio-server] ${msg}`;
  process.stderr.write(line + "\n");
}

interface ToolArg {
  type: "string" | "number" | "boolean" | "object" | "array";
  description: string;
  required?: boolean;
  default?: unknown;
  items?: Record<string, unknown>;
  properties?: Record<string, unknown>;
}

interface ToolDef {
  name: string;
  description: string;
  args: Record<string, ToolArg>;
}

function formatResult(result: unknown): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text:
          typeof result === "string" ? result : JSON.stringify(result, null, 2),
      },
    ],
  };
}

function formatError(error: string): CallToolResult {
  return {
    content: [{ type: "text", text: `Error: ${error}` }],
    isError: true,
  };
}

// Mock tools for test mode
const mockTools: Record<string, ToolDef> = {
  dap_status: {
    name: "dap_status",
    description: "Get debug session status",
    args: {}
  },
  lsp_hover: {
    name: "lsp_hover",
    description: "Get hover information",
    args: {
      bufnr: { type: "number", description: "Buffer number", required: false, default: 0 }
    }
  },
  undo_tree: {
    name: "undo_tree",
    description: "Get undo tree structure",
    args: {}
  }
};

async function main() {
  log(`Starting MCP stdio server${TEST_MODE ? " (test mode)" : ""}`);

  const server = new Server(
    { name: "mcp-tools-nvim", version: "1.0.0" },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    log("Handling tools/list request");
    const tools = mockTools;
    const toolList = Object.entries(tools).map(([name, def]) => ({
      name: `nvim_${name}`,
      description: def.description,
      inputSchema: {
        type: "object" as const,
        properties: Object.fromEntries(
          Object.entries(def.args).map(([argName, argDef]) => {
            const schema: Record<string, unknown> = {
              type: argDef.type,
              description: argDef.description,
            };
            if (argDef.default !== undefined) {
              schema.default = argDef.default;
            }
            if (argDef.type === "array") {
              schema.items = argDef.items ?? {};
            }
            if (argDef.type === "object" && argDef.properties) {
              schema.properties = argDef.properties;
            }

            return [argName, schema];
          })
        ),
        required: Object.entries(def.args)
          .filter(([_, d]) => d.required)
          .map(([n]) => n),
      },
    }));
    log(`Returning ${toolList.length} tools`);
    return { tools: toolList };
  });

  server.setRequestHandler(
    CallToolRequestSchema,
    async (request): Promise<CallToolResult> => {
      const { name, arguments: args } = request.params;
      const toolName = name.startsWith("nvim_") ? name.slice(5) : name;
      log(`Handling tools/call for: ${name} (${toolName})`);

      // Test mode: return mock response
      if (toolName === "dap_status") {
        return formatResult({ status: "inactive", session: null });
      } else if (toolName === "lsp_hover") {
        return formatResult({ content: "Mock hover information" });
      } else if (toolName === "undo_tree") {
        return formatResult({ entries: [] });
      }
      return formatError(`Unknown tool in test mode: ${toolName}`);
    }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);

  log("Server connected via stdio transport");
}

main().catch((err) => {
  log(`Fatal error: ${err}`);
  process.exit(1);
});
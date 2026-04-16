#!/usr/bin/env node

/**
 * Arkiv MCP Server
 *
 * A Model Context Protocol server that exposes Arkiv database chain querying capabilities.
 * This server allows AI agents and applications to query entities from Arkiv chains.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequest, CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createPublicClient, http, type Entity } from "@arkiv-network/sdk";
import { kaolin } from "@arkiv-network/sdk/chains";

interface QueryToolArgs {
  /** Raw filter expression, e.g. 'status = "active" && score > 100' */
  filter?: string;
  /** Limit the number of results */
  limit?: number;
  /** Cursor for pagination (from a previous response) */
  cursor?: string;
  /** Include attributes in results */
  withAttributes?: boolean;
  /** Include metadata (owner, creator, expiry) in results */
  withMetadata?: boolean;
  /** Include payload in results */
  withPayload?: boolean;
  /** Block number to query state at */
  validAtBlock?: number;
}

let client: ReturnType<typeof createPublicClient> | null = null;

function getClient(nodeUrl?: string): ReturnType<typeof createPublicClient> {
  if (!client || nodeUrl) {
    const url = nodeUrl || process.env.ARKIV_NODE_URL || kaolin.rpcUrls.default.http[0];
    client = createPublicClient({
      chain: kaolin,
      transport: http(url),
    });
  }
  return client;
}

async function executeQuery(args: QueryToolArgs) {
  const c = getClient();

  const result = await c.query(args.filter ?? "$all", {
    includeData: {
      attributes: args.withAttributes ?? true,
      payload: args.withPayload ?? true,
      metadata: args.withMetadata ?? true,
    },
    resultsPerPage: args.limit,
    cursor: args.cursor,
    atBlock: args.validAtBlock !== undefined ? BigInt(args.validAtBlock) : undefined,
  });

  return {
    entities: result.entities.map((e: Entity) => ({
      key: e.key,
      owner: e.owner,
      creator: e.creator,
      createdAtBlock: e.createdAtBlock?.toString(),
      lastModifiedAtBlock: e.lastModifiedAtBlock?.toString(),
      expiresAtBlock: e.expiresAtBlock?.toString(),
      contentType: e.contentType,
      payload: e.payload ? Buffer.from(e.payload).toString("base64") : null,
      attributes: e.attributes || {},
    })),
    cursor: result.cursor,
    blockNumber: result.blockNumber?.toString(),
    count: result.entities.length,
  };
}

const server = new Server(
  { name: "arkiv-mcp-server", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "query_entities",
        description:
          "Query entities from an Arkiv database chain using a filter expression. " +
          "The filter uses a SQL-like syntax: comparisons (=, !=, <, >, <=, >=), " +
          "logical operators (&& and ||), negation (!), and glob matching (~). " +
          "Special attributes: $all (match everything), $owner (current owner address), " +
          "$creator (original creator address, immutable), $key (entity key). " +
          'Examples: \'$all\', \'status = "active"\', \'score > 100\', ' +
          '\'project = "myapp" && status = "active"\', ' +
          '\'$owner = "0x1234..."\', \'name ~ "test*"\'',
        inputSchema: {
          type: "object",
          properties: {
            filter: {
              type: "string",
              description:
                'Filter expression. Defaults to "$all" if omitted. ' +
                'Examples: \'status = "active"\', \'score > 100 && type = "post"\', ' +
                '\'$owner = "0xAbc..."\', \'$creator = "0xDef..."\', \'name ~ "prefix*"\'',
            },
            limit: {
              type: "number",
              description: "Maximum number of entities to return (max 200)",
            },
            cursor: {
              type: "string",
              description: "Pagination cursor returned by a previous query",
            },
            withAttributes: {
              type: "boolean",
              description: "Include attributes in results (default: true)",
              default: true,
            },
            withMetadata: {
              type: "boolean",
              description:
                "Include metadata (owner, creator, expiry) in results (default: true)",
              default: true,
            },
            withPayload: {
              type: "boolean",
              description:
                "Include payload in results as base64 (default: true)",
              default: true,
            },
            validAtBlock: {
              type: "number",
              description: "Query state at a specific block number",
            },
          },
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request: CallToolRequest) => {
  const { name, arguments: args } = request.params;

  if (name === "query_entities") {
    try {
      const result = await executeQuery(args as QueryToolArgs);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error executing query: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  }

  throw new Error(`Unknown tool: ${name}`);
});

async function initializeServer(nodeUrl?: string) {
  getClient(nodeUrl);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

function parseArgs() {
  const args = process.argv.slice(2);
  const options: { nodeUrl?: string; help?: boolean } = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--node-url" && args[i + 1]) {
      options.nodeUrl = args[++i];
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    }
  }

  return options;
}

const args = parseArgs();

if (args.help) {
  process.stdout.write(`
Arkiv MCP Server

Usage: arkiv-mcp [options]

Options:
  --node-url <url>    Arkiv node URL (default: ${kaolin.rpcUrls.default.http[0]})

Environment Variables:
  ARKIV_NODE_URL      Arkiv node RPC URL

Description:
  Exposes a 'query_entities' tool for querying Arkiv database chains.
  Filters use a SQL-like expression syntax, e.g. 'status = "active" && score > 100'.
`);
  process.exit(0);
}

initializeServer(args.nodeUrl).catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});

export { server, getClient, executeQuery };

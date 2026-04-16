#!/usr/bin/env node

/**
 * Arkiv MCP Server
 * 
 * A Model Context Protocol server that exposes Arkiv database chain querying capabilities.
 * This server allows AI agents and applications to query entities from Arkiv chains.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createPublicClient, http } from "@arkiv-network/sdk";
import { kaolin } from "@arkiv-network/sdk/chains";
import type { ArkivRpcSchema } from "@arkiv-network/sdk/types";

// Import query predicates
import { eq, neq, gt, gte, lt, lte, and, or, not } from "@arkiv-network/sdk/query";

// Type for tool arguments
interface QueryToolArgs {
  /** The query predicates as a JSON string */
  predicates?: string;
  /** Filter by owner address */
  ownedBy?: string;
  /** Filter by creator address */
  createdBy?: string;
  /** Limit the number of results */
  limit?: number;
  /** Cursor for pagination */
  cursor?: string;
  /** Include attributes in results */
  withAttributes?: boolean;
  /** Include metadata in results */
  withMetadata?: boolean;
  /** Include payload in results */
  withPayload?: boolean;
  /** Block number to query at */
  validAtBlock?: number;
}

// Global client cache
let client: ReturnType<typeof createPublicClient> | null = null;

/**
 * Get or create the Arkiv public client
 */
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

/**
 * Parse predicates from JSON string
 */
function parsePredicates(predicatesJson?: string) {
  if (!predicatesJson) return [];
  
  try {
    const parsed = JSON.parse(predicatesJson);
    return parsed;
  } catch {
    return [];
  }
}

/**
 * Build a query from arguments and execute it
 */
async function executeQuery(args: QueryToolArgs) {
  const client = getClient();
  
  const query = client.buildQuery();
  
  // Apply predicates if provided
  const predicates = parsePredicates(args.predicates);
  if (predicates.length > 0) {
    query.where(predicates);
  }
  
  // Apply filters
  if (args.ownedBy) {
    query.ownedBy(args.ownedBy as `0x${string}`);
  }
  
  if (args.createdBy) {
    query.createdBy(args.createdBy as `0x${string}`);
  }
  
  if (args.limit) {
    query.limit(args.limit);
  }
  
  if (args.cursor) {
    query.cursor(args.cursor);
  }
  
  if (args.validAtBlock) {
    query.validAtBlock(BigInt(args.validAtBlock));
  }
  
  // Configure what to return
  if (args.withAttributes !== undefined) {
    query.withAttributes(args.withAttributes);
  } else {
    query.withAttributes(true); // Default to including attributes
  }
  
  if (args.withMetadata !== undefined) {
    query.withMetadata(args.withMetadata);
  } else {
    query.withMetadata(true); // Default to including metadata
  }
  
  if (args.withPayload !== undefined) {
    query.withPayload(args.withPayload);
  } else {
    query.withPayload(true); // Default to including payload
  }
  
  // Execute the query
  const result = await query.fetch();
  
  return {
    entities: result.entities.map(e => ({
      key: e.key,
      owner: e.owner,
      creator: e.creator,
      createdAt: e.createdAt?.toString(),
      lastUpdatedAt: e.lastUpdatedAt?.toString(),
      expiresAt: e.expiresAt?.toString(),
      contentType: e.contentType,
      payload: e.payload ? Buffer.from(e.payload).toString('base64') : null,
      attributes: e.attributes || {},
    })),
    hasNextPage: result.hasNextPage(),
    cursor: result.cursor,
    count: result.entities.length,
  };
}

/**
 * MCP Server implementation
 */
const server = new Server(
  {
    name: "arkiv-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

/**
 * List available tools
 */
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "query_entities",
        description: "Query entities from an Arkiv database chain. Supports filtering by predicates, owner, creator, and other criteria.",
        inputSchema: {
          type: "object",
          properties: {
            predicates: {
              type: "string",
              description: "JSON string of query predicates (eq, neq, gt, gte, lt, lte, and, or, not)",
            },
            ownedBy: {
              type: "string",
              description: "Filter by owner address (0x...)",
            },
            createdBy: {
              type: "string",
              description: "Filter by creator address (0x...)",
            },
            limit: {
              type: "number",
              description: "Maximum number of entities to return",
            },
            cursor: {
              type: "string",
              description: "Cursor for pagination",
            },
            withAttributes: {
              type: "boolean",
              description: "Include attributes in results",
              default: true,
            },
            withMetadata: {
              type: "boolean",
              description: "Include metadata in results",
              default: true,
            },
            withPayload: {
              type: "boolean",
              description: "Include payload in results (base64 encoded)",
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

/**
 * Query entities tool
 */
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  
  if (name === "query_entities") {
    try {
      const result = await executeQuery(args as QueryToolArgs);
      return {
        content: [{
          type: "text",
          text: JSON.stringify(result, null, 2),
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: "text",
          text: `Error executing query: ${error instanceof Error ? error.message : String(error)}`,
        }],
        isError: true,
      };
    }
  }
  
  throw new Error(`Unknown tool: ${name}`);
});

/**
 * Initialize the server
 */
async function initializeServer(nodeUrl?: string) {
  // Initialize client with the specified URL
  getClient(nodeUrl);
  
  // Get private key from environment (not used for queries but available for future extensions)
  const privateKey = process.env.ARKIV_PRIVATE_KEY;
  if (privateKey) {
    console.log("Private key loaded from ARKIV_PRIVATE_KEY");
  }
  
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

/**
 * Parse command line arguments
 */
function parseArgs() {
  const args = process.argv.slice(2);
  const options: { nodeUrl?: string; help?: boolean } = {};
  
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--node-url' && args[i + 1]) {
      options.nodeUrl = args[++i];
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    }
  }
  
  return options;
}

/**
 * Main entry point
 */
const args = parseArgs();

if (args.help) {
  console.log(`
Arkiv MCP Server

Usage: arkiv-mcp [options]

Options:
  --node-url <url>    Arkiv node URL (default: ${kaolin.rpcUrls.default.http[0]})
  
Environment Variables:
  ARKIV_PRIVATE_KEY   Private key for future write operations (not used for queries)
  ARKIV_NODE_URL      Alternative way to set node URL

Description:
  Exposes a single tool 'query_entities' for querying Arkiv database chains.
`);
  process.exit(0);
}

// Start the server
initializeServer(args.nodeUrl).catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});

export { server, getClient, executeQuery };

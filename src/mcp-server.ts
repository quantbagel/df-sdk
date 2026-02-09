/**
 * MCP Server for Dwarf Fortress - Using Official SDK
 *
 * Based on Cloudflare's Code Mode: Instead of many granular tools,
 * expose a Lua execution environment and let Claude write code.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { DFHackClient } from "./dfhack-client";
import { errorJournal } from "./error-journal";
import { GAMEPLAY_GUIDE, getCriticalIssues } from "./gameplay-guide";

// Built-in wait conditions for wait_for tool
const WAIT_CONDITIONS: Record<string, string> = {
  mining_complete: `local pending = 0 for _, job in ipairs(df.global.world.jobs.list) do if job.job_type == df.job_type.Dig or job.job_type == df.job_type.CarveUpwardStaircase or job.job_type == df.job_type.CarveDownwardStaircase or job.job_type == df.job_type.CarveUpDownStaircase or job.job_type == df.job_type.CarveRamp or job.job_type == df.job_type.Channel then pending = pending + 1 end end return pending == 0`,
  construction_complete: `local pending = 0 for _, job in ipairs(df.global.world.jobs.list) do if job.job_type == df.job_type.ConstructBuilding then pending = pending + 1 end end return pending == 0`,
  no_pending_jobs: `return #df.global.world.jobs.list == 0`,
};

let dfhack: DFHackClient | null = null;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Concise context for tools
const DF_CONTEXT = `DF: 7 dwarves need food/drink/shelter. observe() first. Dig→Build→Produce→Survive.`;

// Tool definitions
const tools = [
  {
    name: "connect",
    description: "Connect to a running Dwarf Fortress instance with DFHack",
    inputSchema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Path to DF installation (optional, uses default if not specified)" },
      },
    },
  },
  {
    name: "disconnect",
    description: "Disconnect from Dwarf Fortress",
    inputSchema: { type: "object" as const, properties: {} },
  },
  {
    name: "execute",
    description: `${DF_CONTEXT}

Run Lua in DFHack. Primary interaction method.

⚠️ CRITICAL:
- print() output often NOT captured. Use dfhack tool with "lua print(...)" instead
- WALL tiles: mine with dig/stairs. FLOOR tiles: must Channel first
- Flat terrain: channel down to expose walls, then mine
- Run "prospect all" before mining to detect water/magma hazards

APIs:
  dfhack.gui.getFocusString(dfhack.gui.getCurViewscreen()) -> UI mode
  df.global.pause_state, df.global.window_x/y/z
  dfhack.units.isCitizen(unit), dfhack.isMapLoaded()

Designation:
  block = dfhack.maps.getTileBlock(x,y,z)
  block.designation[x%16][y%16].dig = df.tile_dig_designation.Default

Keys: SELECT, LEAVESCREEN, CURSOR_UP/DOWN/LEFT/RIGHT, D_DESIGNATE`,
    inputSchema: {
      type: "object" as const,
      properties: {
        code: { type: "string", description: "Lua code" },
      },
      required: ["code"],
    },
  },
  {
    name: "observe",
    description: `${DF_CONTEXT}

Get game state: screen ASCII, focus string, paused, citizens, season/year.
Returns: {focus, screen, paused, citizens, year, season, map_loaded}
ALWAYS call first to understand current state.`,
    inputSchema: { type: "object" as const, properties: {} },
  },
  {
    name: "act",
    description: `${DF_CONTEXT}

Send input sequence, return screen. Use for menu navigation.

⚠️ Use interface keys (D_DESIGNATE), NOT char keys ('d') - chars unreliable!

Actions: {type:"key", key:"SELECT"} or {type:"repeat", action:{...}, count:5}
Keys: SELECT, LEAVESCREEN, CURSOR_UP/DOWN/LEFT/RIGHT, D_DESIGNATE, D_BUILDING`,
    inputSchema: {
      type: "object" as const,
      properties: {
        actions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["key", "char", "repeat"] },
              key: { type: "string" },
              char: { type: "string" },
              action: { type: "object" },
              count: { type: "number" },
            },
          },
        },
      },
      required: ["actions"],
    },
  },
  {
    name: "dfhack",
    description: `${DF_CONTEXT}

Run DFHack command. MORE RELIABLE than execute() for output!

Essential: prospect all, quicksave, autolabor, embark-assistant
Debug: lua print(df.global.window_z), lua print(#df.global.world.jobs.list)`,
    inputSchema: {
      type: "object" as const,
      properties: {
        command: { type: "string", description: "DFHack command" },
      },
      required: ["command"],
    },
  },
  {
    name: "log_error",
    description: "Log error with optional resolution for future reference.",
    inputSchema: {
      type: "object" as const,
      properties: {
        operation: { type: "string" },
        context: { type: "string" },
        error: { type: "string" },
        resolution: { type: "string" },
      },
      required: ["operation", "context", "error"],
    },
  },
  {
    name: "check_errors",
    description: "Find similar past errors and their resolutions.",
    inputSchema: {
      type: "object" as const,
      properties: {
        context: { type: "string" },
        operation: { type: "string" },
      },
      required: ["context"],
    },
  },
  {
    name: "wait_for",
    description: `${DF_CONTEXT}

Wait for condition (token-efficient - polls server-side).

Built-in: mining_complete, construction_complete, no_pending_jobs
Custom: any Lua returning true/false

⚠️ Verify preconditions first (designations exist, labors enabled) or wastes timeout.`,
    inputSchema: {
      type: "object" as const,
      properties: {
        condition: { type: "string" },
        timeout_seconds: { type: "number" },
        check_interval: { type: "number" },
        unpause: { type: "boolean" },
      },
      required: ["condition"],
    },
  },
  {
    name: "guide",
    description: `Query gameplay guide for help with common issues.

Topics: critical, coordinates, tiles, embark, workshops, dfhack_commands, mcp_tools
Use "critical" when things aren't working (no jobs, flooding, etc.)`,
    inputSchema: {
      type: "object" as const,
      properties: {
        topic: { type: "string", description: "Guide section: critical, coordinates, tiles, embark, workshops, dfhack_commands, mcp_tools" },
      },
      required: ["topic"],
    },
  },
];

// Tool handlers
async function handleTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case "connect": {
      dfhack = new DFHackClient();
      if (args.path) dfhack.setPath(args.path as string);
      await dfhack.connect();
      return { success: true, message: "Connected to DFHack" };
    }

    case "disconnect": {
      if (dfhack) {
        await dfhack.disconnect();
        dfhack = null;
      }
      return { success: true };
    }

    case "execute": {
      if (!dfhack) throw new Error("Not connected - call connect first");
      const normalizedCode = (args.code as string).replace(/\n/g, " ").trim();
      const result = await dfhack.runCommand(`lua ${normalizedCode}`);
      try {
        return JSON.parse(result.output);
      } catch {
        return { output: result.output, success: result.success };
      }
    }

    case "observe": {
      if (!dfhack) throw new Error("Not connected");
      const result = await dfhack.runCommand(`lua
        local json = require('json')
        local scr = dfhack.gui.getCurViewscreen()
        local focus = dfhack.gui.getFocusString(scr)
        local lines = {}
        local w,h = dfhack.screen.getWindowSize()
        for y = 0, h-1 do
          local line = ''
          for x = 0, w-1 do
            local t = dfhack.screen.readTile(x, y, false)
            if t and t.ch and t.ch >= 32 and t.ch < 127 then
              line = line .. string.char(t.ch)
            else line = line .. ' ' end
          end
          lines[#lines+1] = line:gsub('%s+$', '')
        end
        local state = {
          focus = focus,
          screen = table.concat(lines, '\n'),
          paused = df.global.pause_state or false,
          map_loaded = dfhack.isMapLoaded(),
          window_w = w,
          window_h = h,
        }
        local function get_selection_index(scr)
          local fields = {'sel_idx','sel_index','cursor','selection','menu_idx','sel_row'}
          for _, name in ipairs(fields) do
            local ok, val = pcall(function() return scr[name] end)
            if ok and type(val) == 'number' then return val end
          end
          return nil
        end
        local sel = get_selection_index(scr)
        if sel then state.selection_index = sel end
        if dfhack.isMapLoaded() then
          local citizens = 0
          for _,u in ipairs(df.global.world.units.active) do
            if dfhack.units.isCitizen(u) then citizens = citizens + 1 end
          end
          state.citizens = citizens
          state.year = df.global.cur_year
          state.season = ({"Spring","Summer","Autumn","Winter"})[(df.global.cur_season or 0) + 1]
        end
        print(json.encode(state))

      `);
      try {
        return JSON.parse(result.output);
      } catch {
        return { raw: result.output };
      }
    }

    case "act": {
      if (!dfhack) throw new Error("Not connected");
      const actions = args.actions as Array<{ type: string; key?: string; char?: string; action?: unknown; count?: number }>;
      const luaLines: string[] = [];

      const processAction = (action: { type: string; key?: string; char?: string; action?: unknown; count?: number }): string[] => {
        const lines: string[] = [];
        lines.push("local scr = dfhack.gui.getCurViewscreen()");
        switch (action.type) {
          case "key":
            lines.push(`dfhack.screen._doSimulateInput(scr, {df.interface_key.${action.key}})`);
            break;
          case "char":
            const ch = action.char!;
            const code = ch.charCodeAt(0);
            // Fire both CUSTOM_<LETTER> (DF hotkey) and raw char key to maximize compatibility
            if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
              const upper = ch.toUpperCase();
              const upperCode = upper.charCodeAt(0);
              lines.push(
                `local ck = df.interface_key.CUSTOM_${upper}; if ck then dfhack.screen._doSimulateInput(scr, {ck}) end; dfhack.screen._doSimulateInput(scr, {dfhack.screen.charToKey(${upperCode})})`
              );
            } else {
              lines.push(`dfhack.screen._doSimulateInput(scr, {dfhack.screen.charToKey(${code})})`);
            }
            break;
          case "repeat":
            for (let i = 0; i < (action.count || 1); i++) {
              lines.push(...processAction(action.action as { type: string; key?: string; char?: string; action?: unknown; count?: number }));
            }
            break;
        }
        return lines;
      };

      for (const action of actions) {
        luaLines.push(...processAction(action));
      }

      luaLines.push(`
        local lines = {}
        local w,h = dfhack.screen.getWindowSize()
        for y = 0, h-1 do
          local line = ''
          for x = 0, w-1 do
            local t = dfhack.screen.readTile(x, y, false)
            if t and t.ch and t.ch >= 32 and t.ch < 127 then
              line = line .. string.char(t.ch)
            else line = line .. ' ' end
          end
          lines[#lines+1] = line:gsub('%s+$', '')
        end
        local focus = dfhack.gui.getFocusString(scr)
        local json = require('json')
        print(json.encode({screen = table.concat(lines, '\\n'), focus = focus}))
      `);

      const luaCode = luaLines.join(" ").replace(/\n/g, " ");
      const result = await dfhack.runCommand(`lua ${luaCode}`);
      try {
        return JSON.parse(result.output);
      } catch {
        return { screen: result.output, success: result.success };
      }
    }

    case "dfhack": {
      if (!dfhack) throw new Error("Not connected");
      return await dfhack.runCommand(args.command as string);
    }

    case "log_error": {
      const entry = errorJournal.log({
        operation: args.operation as string,
        context: args.context as string,
        error: args.error as string,
        resolution: args.resolution as string | undefined,
      });
      return { logged: true, timestamp: entry.timestamp, stats: errorJournal.getStats() };
    }

    case "check_errors": {
      const similar = errorJournal.checkSimilar(args.context as string, args.operation as string | undefined);
      const resolutions = args.operation ? errorJournal.getResolutions(args.operation as string) : [];
      const recent = errorJournal.getRecent(5);
      return { similar_errors: similar, known_resolutions: resolutions, recent_errors: recent, stats: errorJournal.getStats() };
    }

    case "wait_for": {
      if (!dfhack) throw new Error("Not connected");
      const condition = args.condition as string;
      const timeout = Math.min((args.timeout_seconds as number) || 60, 300) * 1000;
      const interval = Math.max((args.check_interval as number) || 5, 1) * 1000;
      const unpause = args.unpause !== false;

      let luaCondition = WAIT_CONDITIONS[condition] || condition;

      const start = Date.now();
      let iterations = 0;

      while (Date.now() - start < timeout) {
        iterations++;
        if (unpause) {
          await dfhack.runCommand("lua df.global.pause_state = false");
        }
        await sleep(interval);
        const result = await dfhack.runCommand(`lua print((function() ${luaCondition} end)())`);
        if (result.output.trim().toLowerCase() === "true") {
          return { success: true, elapsed_seconds: (Date.now() - start) / 1000, iterations };
        }
      }
      return { success: false, reason: "timeout", elapsed_seconds: (args.timeout_seconds as number) || 60, iterations };
    }

    case "guide": {
      const topic = args.topic as string;
      if (topic === "critical") {
        return { guide: getCriticalIssues() };
      }
      const section = GAMEPLAY_GUIDE[topic as keyof typeof GAMEPLAY_GUIDE];
      if (section) {
        return { guide: section };
      }
      return { error: "Unknown topic", available: Object.keys(GAMEPLAY_GUIDE) };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// Create and start server
const server = new Server(
  {
    name: "dwarf-fortress",
    version: "0.3.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  try {
    const result = await handleTool(name, args || {});
    return {
      content: [
        {
          type: "text",
          text: typeof result === "string" ? result : JSON.stringify(result, null, 2),
        },
      ],
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      content: [{ type: "text", text: `Error: ${errorMessage}` }],
      isError: true,
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("dwarf-fortress v0.3.0 MCP server started");

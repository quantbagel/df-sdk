/**
 * DFHack Client - Communicates with Dwarf Fortress via DFHack
 *
 * Uses dfhack-run command line tool for simplicity instead of the protobuf RPC.
 * This is more reliable and easier to debug.
 */

import { spawn } from "child_process";
import { Socket } from "net";

type ScreenTile = {
  character: number;
  foreground: number;
  background: number;
  bold: boolean;
};

export class ScreenData {
  constructor(
    public tiles: ScreenTile[][],
    public width: number,
    public height: number
  ) {}

  toAscii(): string {
    const lines: string[] = [];
    for (const row of this.tiles) {
      let line = "";
      for (const tile of row) {
        const char = tile.character;
        if (char >= 32 && char < 127) {
          line += String.fromCharCode(char);
        } else if (char === 0) {
          line += " ";
        } else {
          line += this.mapSpecialChar(char);
        }
      }
      lines.push(line.trimEnd());
    }
    return lines.join("\n");
  }

  private mapSpecialChar(code: number): string {
    const cp437Map: Record<number, string> = {
      1: "\u263A", 2: "\u263B", 3: "\u2665", 4: "\u2666", 5: "\u2663", 6: "\u2660",
      7: "\u2022", 176: "\u2591", 177: "\u2592", 178: "\u2593", 179: "\u2502",
      186: "\u2551", 191: "\u2510", 192: "\u2514", 196: "\u2500", 205: "\u2550",
      217: "\u2518", 218: "\u250C", 219: "\u2588", 254: "\u25A0",
    };
    return cp437Map[code] || "?";
  }
}

export class DFHackClient {
  private dfPath: string;
  private connected = false;

  constructor(host: string = "127.0.0.1", port: number = 5000) {
    // Default path, can be overridden
    this.dfPath = process.env.DF_PATH || `${process.env.HOME}/Applications/DwarfFortress/DF v0.47.05`;
  }

  setPath(path: string) {
    this.dfPath = path;
  }

  async connect(): Promise<void> {
    // Test connection by running a simple command
    const result = await this.runCommand("lua print('connected')");
    if (result.success) {
      this.connected = true;
      console.error(`Connected to DFHack at ${this.dfPath}`);
    } else {
      throw new Error(`Failed to connect: ${result.output}`);
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  async runCommand(command: string): Promise<{ output: string; success: boolean }> {
    return new Promise((resolve) => {
      const dfhackRun = `${this.dfPath}/dfhack-run`;

      // Normalize command - collapse newlines for Lua scripts
      const normalized = command.replace(/\n\s*/g, " ").trim();

      // Split command into arguments - first word is command, rest are args
      const parts = normalized.match(/^(\S+)\s*(.*)$/);
      const args = parts ? [parts[1], ...(parts[2] ? [parts[2]] : [])] : [normalized];

      const proc = spawn(dfhackRun, args, {
        cwd: this.dfPath,
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";

      proc.stdout.on("data", (data) => {
        stdout += data.toString();
      });

      proc.stderr.on("data", (data) => {
        stderr += data.toString();
      });

      proc.on("close", (code) => {
        // Strip ANSI codes
        const cleanOutput = (stdout + stderr).replace(/\x1b\[[0-9;]*m/g, "").trim();
        resolve({
          output: cleanOutput,
          success: code === 0,
        });
      });

      proc.on("error", (err) => {
        resolve({
          output: `Error: ${err.message}`,
          success: false,
        });
      });

      // Timeout after 30 seconds
      setTimeout(() => {
        proc.kill();
        resolve({
          output: "Command timed out",
          success: false,
        });
      }, 30000);
    });
  }

  async getScreenTiles(): Promise<ScreenData> {
    // Get screen dimensions and content via Lua
    const result = await this.runCommand(`lua
      local lines = {}
      local w,h = dfhack.screen.getWindowSize()
      for y = 0, h-1 do
        local line = ''
        for x = 0, w-1 do
          local t = dfhack.screen.readTile(x, y, false)
          if t and t.ch and t.ch >= 32 and t.ch < 127 then
            line = line .. string.char(t.ch)
          else
            line = line .. ' '
          end
        end
        local trimmed = line:gsub('%s+$', '')
        lines[#lines+1] = trimmed
      end
      print(table.concat(lines, '\\n'))
    `);

    if (!result.success) {
      return new ScreenData([], 0, 0);
    }

    const lines = result.output.split("\n");
    const height = lines.length;
    const width = Math.max(...lines.map(l => l.length), 80);
    const tiles: ScreenTile[][] = [];

    for (const line of lines) {
      const row: ScreenTile[] = [];
      for (let i = 0; i < width; i++) {
        row.push({
          character: line.charCodeAt(i) || 32,
          foreground: 7,
          background: 0,
          bold: false,
        });
      }
      tiles.push(row);
    }

    return new ScreenData(tiles, width, height);
  }

  async getScreenText(): Promise<string> {
    const result = await this.runCommand(`lua
      local lines = {}
      local w,h = dfhack.screen.getWindowSize()
      for y = 0, h-1 do
        local line = ''
        for x = 0, w-1 do
          local t = dfhack.screen.readTile(x, y, false)
          if t and t.ch and t.ch >= 32 and t.ch < 127 then
            line = line .. string.char(t.ch)
          else
            line = line .. ' '
          end
        end
        local trimmed = line:gsub('%s+$', '')
        lines[#lines+1] = trimmed
      end
      print(table.concat(lines, '\\n'))
    `);
    return result.output;
  }

  async sendKeys(keys: string): Promise<void> {
    // Parse special keys and send via dfhack.screen._doSimulateInput
    // This method works more reliably across different viewscreens than gui.simulateInput
    const keyMap: Record<string, string> = {
      "{Enter}": "SELECT",
      "{Escape}": "LEAVESCREEN",
      "{Up}": "STANDARDSCROLL_UP",
      "{Down}": "STANDARDSCROLL_DOWN",
      "{Left}": "STANDARDSCROLL_LEFT",
      "{Right}": "STANDARDSCROLL_RIGHT",
      "{Tab}": "CHANGETAB",
      "{Space}": "SELECT",
      "{PgUp}": "STANDARDSCROLL_PAGEUP",
      "{PgDn}": "STANDARDSCROLL_PAGEDOWN",
      "{+}": "SECONDSCROLL_DOWN",
      "{-}": "SECONDSCROLL_UP",
      "{CursorUp}": "CURSOR_UP",
      "{CursorDown}": "CURSOR_DOWN",
      "{CursorLeft}": "CURSOR_LEFT",
      "{CursorRight}": "CURSOR_RIGHT",
    };

    let remaining = keys;
    while (remaining.length > 0) {
      let matched = false;

      for (const [pattern, dfKey] of Object.entries(keyMap)) {
        if (remaining.startsWith(pattern)) {
          await this.runCommand(`lua local scr = dfhack.gui.getCurViewscreen(); dfhack.screen._doSimulateInput(scr, {df.interface_key.${dfKey}})`);
          remaining = remaining.slice(pattern.length);
          matched = true;
          break;
        }
      }

      if (!matched) {
        // Send as character using charToKey for proper key code conversion
        const char = remaining[0];
        const charCode = char.charCodeAt(0);
        if (charCode >= 32 && charCode < 127) {
          await this.runCommand(`lua local scr = dfhack.gui.getCurViewscreen(); dfhack.screen._doSimulateInput(scr, {dfhack.screen.charToKey(${charCode})})`);
        }
        remaining = remaining.slice(1);
      }
    }
  }

  async sendKey(key: string): Promise<void> {
    // Send a single DF interface key directly using _doSimulateInput for reliability
    await this.runCommand(`lua local scr = dfhack.gui.getCurViewscreen(); dfhack.screen._doSimulateInput(scr, {df.interface_key.${key}})`);
  }

  async getUnits(options: {
    filter: string;
    includeJobs: boolean;
    includeSkills: boolean;
    includeNeeds: boolean;
  }): Promise<unknown> {
    const luaScript = `lua
      local json = require('json')
      local units = {}
      for _, unit in ipairs(df.global.world.units.active) do
        local dominated = dfhack.units.isCitizen(unit)
        local dominated_animal = dfhack.units.isOwnCiv(unit) and dfhack.units.isAnimal(unit)
        local dominated_hostile = dfhack.units.isOwnCiv(unit) and not dfhack.units.isCitizen(unit)

        local dominated_type = ""
        if dominated then dominated_type = "citizens"
        elseif dominated_animal then dominated_type = "animals"
        elseif dominated_hostile then dominated_type = "invaders"
        else dominated_type = "other" end

        if "${options.filter}" == "all" or dominated_type == "${options.filter}" then
          local u = {
            id = unit.id,
            name = dfhack.TranslateName(unit.name) or "Unknown",
            profession = dfhack.units.getProfessionName(unit) or "Unknown",
            race = df.creature_raw.find(unit.race).name[0] or "Unknown",
          }
          ${options.includeJobs ? `
          if unit.job.current_job then
            u.job = dfhack.job.getName(unit.job.current_job)
          else
            u.job = "Idle"
          end` : ""}
          table.insert(units, u)
        end
      end
      print(json.encode(units))
    `;

    const result = await this.runCommand(luaScript.replace(/\n/g, " "));
    try {
      return JSON.parse(result.output);
    } catch {
      return { raw: result.output, success: result.success };
    }
  }

  async getItems(options: { category: string; location: string }): Promise<unknown> {
    const result = await this.runCommand("lua local cnt=0; for _,i in ipairs(df.global.world.items.all) do cnt=cnt+1 end; print('Total items: '..cnt)");
    return { raw: result.output };
  }

  async getBuildings(options: { type: string; includeContents: boolean }): Promise<unknown> {
    const result = await this.runCommand(`lua
      local buildings = {}
      for _, bld in ipairs(df.global.world.buildings.all) do
        local b = {
          id = bld.id,
          type = df.building_type[bld:getType()] or "Unknown",
          x = bld.x1,
          y = bld.y1,
          z = bld.z,
        }
        table.insert(buildings, b)
      end
      print(#buildings .. " buildings total")
    `);
    return { raw: result.output };
  }

  async getJobs(options: { includeWorkOrders: boolean; includeActiveJobs: boolean }): Promise<unknown> {
    const cmds = [];
    if (options.includeActiveJobs) {
      cmds.push(this.runCommand("job-list"));
    }
    if (options.includeWorkOrders) {
      cmds.push(this.runCommand("orders list"));
    }
    const results = await Promise.all(cmds);
    return { jobs: results.map((r) => r.output) };
  }

  async getFortressStatus(): Promise<unknown> {
    const result = await this.runCommand(`lua
      local json = require('json')
      local pop = 0
      if df.global.world and df.global.world.units then
        for _,u in ipairs(df.global.world.units.active) do
          if dfhack.units.isCitizen(u) then pop = pop + 1 end
        end
      end
      local status = {
        population = pop,
        year = df.global.cur_year or 0,
        season = df.global.cur_season or 0,
        season_name = ({"Spring", "Summer", "Autumn", "Winter"})[(df.global.cur_season or 0) + 1] or "Unknown",
        paused = df.global.pause_state or false,
        fortress_loaded = dfhack.isMapLoaded(),
      }
      if dfhack.isMapLoaded() and df.global.ui then
        local ok, name = pcall(function() return dfhack.TranslateName(df.global.ui.site_id) end)
      end
      print(json.encode(status))
    `);
    try {
      return JSON.parse(result.output);
    } catch {
      return { raw: result.output };
    }
  }

  async getWorldInfo(): Promise<unknown> {
    const result = await this.runCommand(`lua
      local json = require('json')
      local info = {
        year = df.global.cur_year,
        year_tick = df.global.cur_year_tick,
        season = df.global.cur_season,
        season_name = ({"Spring", "Summer", "Autumn", "Winter"})[df.global.cur_season + 1] or "Unknown",
      }
      print(json.encode(info))
    `);
    try {
      return JSON.parse(result.output);
    } catch {
      return { raw: result.output };
    }
  }

  async getAnnouncements(options: { count: number; includeReports: boolean }): Promise<unknown> {
    const result = await this.runCommand(`lua
      local json = require('json')
      local announcements = {}
      local reports = df.global.world.status.announcements
      local count = math.min(${options.count}, #reports)
      for i = #reports - count + 1, #reports do
        if reports[i] then
          table.insert(announcements, reports[i].text or "")
        end
      end
      print(json.encode(announcements))
    `);
    try {
      return JSON.parse(result.output);
    } catch {
      return { raw: result.output };
    }
  }

  async designate(options: {
    type: string;
    x1: number;
    y1: number;
    z1: number;
    x2: number;
    y2: number;
    z2: number;
  }): Promise<unknown> {
    const typeMap: Record<string, string> = {
      dig: "dig",
      channel: "channel",
      ramp: "ramp",
      stair_up: "stairup",
      stair_down: "stairdown",
      stair_updown: "stairupdown",
      chop: "chop",
      gather: "gather",
      smooth: "smooth",
      engrave: "engrave",
      remove: "undig",
    };

    const cmd = typeMap[options.type] || options.type;
    return await this.runCommand(
      `digtype ${cmd} ${options.x1} ${options.y1} ${options.z1} ${options.x2} ${options.y2} ${options.z2}`
    );
  }

  async createWorkOrder(options: { job: string; amount: number; material?: string }): Promise<unknown> {
    return await this.runCommand(`orders queue ${options.job} ${options.amount}`);
  }

  async setLabor(options: { unitId: number; labor: string; enabled: boolean }): Promise<unknown> {
    return await this.runCommand(`lua
      local unit = df.unit.find(${options.unitId})
      if unit then
        unit.status.labors.${options.labor} = ${options.enabled}
        print("Labor ${options.labor} set to ${options.enabled} for unit ${options.unitId}")
      else
        print("Unit not found")
      end
    `);
  }

  async setPaused(paused: boolean): Promise<void> {
    if (paused) {
      await this.runCommand("fpause");
    } else {
      await this.runCommand("lua df.global.pause_state = false");
    }
  }

  async saveGame(): Promise<void> {
    await this.runCommand("quicksave");
  }

  async getTherapistGrid(): Promise<unknown> {
    const result = await this.runCommand(`lua
      local json = require('json')
      local grid = { dwarves = {} }
      for _, unit in ipairs(df.global.world.units.active) do
        if dfhack.units.isCitizen(unit) then
          local d = {
            id = unit.id,
            name = dfhack.TranslateName(unit.name) or "Unknown",
            profession = dfhack.units.getProfessionName(unit) or "Unknown",
          }
          table.insert(grid.dwarves, d)
        end
      end
      print(json.encode(grid))
    `);
    try {
      return JSON.parse(result.output);
    } catch {
      return { raw: result.output };
    }
  }

  async runLaborOptimizer(mode: string): Promise<unknown> {
    return await this.runCommand(mode === "autolabor" ? "autolabor" : "labormanager");
  }
}

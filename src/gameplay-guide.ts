/**
 * Dwarf Fortress Gameplay Guide
 * Hard-won knowledge from actual gameplay sessions
 */

export const GAMEPLAY_GUIDE = {
  // CRITICAL ISSUES - Check these first when things don't work
  critical: {
    no_mining_jobs: {
      symptoms: ["Designations visible but 0 jobs", "Miners idle with designations"],
      causes: [
        "No pickaxes (picks are WEAPONS not tools, check item_weaponst)",
        "Tiles are HIDDEN - can't dig unexplored areas",
        "Mining labor not enabled on pick-holders",
        "Tiles are StonePebbles/Floor - need WALL tiles to mine",
      ],
      solutions: [
        "Check picks: lua for _,i in ipairs(df.global.world.items.all) do if df.item_weaponst:is_instance(i) then local s=i:getSubtype(); if s>=0 then local d=df.global.world.raws.itemdefs.weapons[s]; if d and d.id:find('PICK') then print(d.id..' at '..i.pos.x..','..i.pos.y..','..i.pos.z) end end end end",
        "Check hidden: block.designation[tx][ty].hidden (must be false)",
        "Check tile shape: df.tiletype.attrs[tile].shape == df.tiletype_shape.WALL",
        "Reveal area first by channeling from visible surface",
      ],
    },
    water_flooding: {
      symptoms: ["Water spreading through base", "Dwarves drowning", "≈ symbols everywhere"],
      causes: [
        "MurkyPool - natural water source that generates water infinitely",
        "River/brook flowing through embark",
        "Aquifer layer leaking",
        "Channeled into underground water",
      ],
      solutions: [
        "Find source: lua for x,y,z search for flow_size>=7 tiles",
        "MurkyPool: Wall it off or build fortress away from it",
        "Aquifer: Smooth walls or build constructed walls (stops water production)",
        "Drainage: Channel water to large area - 1/7 depth evaporates",
        "Run 'prospect all' before digging to see water z-levels",
      ],
    },
  },

  // COORDINATE SYSTEMS - Source of much confusion
  coordinates: {
    internal_vs_display: "Window shows relative z (144=surface), df.global uses absolute (41=surface)",
    prospect_coords: "'prospect all' uses world coordinates matching df.global",
    map_size: "Check with df.global.world.map.x_count/y_count/z_count",
    find_surface: "Scan for first FLOOR tile from z=max downward",
    center_view: "df.global.window_x/y/z = target - offset (40,20,0)",
  },

  // TILE TYPES - What can be done to each
  tiles: {
    WALL: "Can mine (dig), carve stairs, channel. Material: SOIL or STONE",
    FLOOR: "Can channel (removes floor, exposes below). Cannot mine.",
    RAMP: "Created by channeling. Allows z-level movement.",
    STAIR: "Created by carving. Up/Down/UpDown variants.",
    hidden: "Cannot interact until revealed. Channel from surface to reveal.",
  },

  // EMBARK TIPS - For next time
  embark: {
    site_selection: [
      "Use embark-assistant DFHack command for site analysis",
      "Avoid HEAVY aquifers (light OK - just smooth walls)",
      "Look for: flux stone, trees, shallow metals, NO aquifer ideal",
      "River access good for water/fishing but flooding risk",
    ],
    starting_items: [
      "MUST have 2 pickaxes (check embark loadout)",
      "Battle axes for woodcutting",
      "Seeds for farming",
      "Anvil if you want metalworking",
    ],
  },

  // WORKSHOP BUILDING - Common issues
  workshops: {
    how_to_build: [
      "Press 'b' for build menu (or D_BUILDING interface key)",
      "Navigate to Workshops submenu",
      "Select workshop type",
      "Position with cursor, Enter to place",
    ],
    requirements: [
      "3x3 open floor space",
      "No trees/boulders blocking",
      "Accessible by dwarves",
      "Materials available (wood for carpenter, stone for mason)",
    ],
    essential_first: ["Carpenter (beds, barrels)", "Mason (doors, furniture)", "Still (alcohol!)", "Kitchen (meals)"],
  },

  // DFHACK COMMANDS - Most useful
  dfhack_commands: {
    essential: [
      "prospect all - Show all resources and WATER/MAGMA locations",
      "autolabor - Auto-assign labors (enable autolabor)",
      "quicksave - Save without pausing",
      "reveal - Show all hidden tiles (cheaty but useful for debugging)",
    ],
    debugging: [
      "lua print(df.global.window_z) - Get actual z-level",
      "lua print(#df.global.world.jobs.list) - Count jobs (use loop, not #)",
      "lua for _,j in ipairs(df.global.world.jobs.list) do print(j.job_type) end",
    ],
  },

  // MCP TOOL TIPS - What actually works
  mcp_tools: {
    observe: "Always call first. Returns screen ASCII + game state.",
    execute: "Lua code, but print() often NOT captured. Use dfhack tool instead.",
    dfhack: "MORE RELIABLE for output. Use 'lua print(...)' through this.",
    act: "Use interface keys (D_DESIGNATE), NOT char keys ('d') - chars unreliable!",
    wait_for: "Token-efficient polling. Verify preconditions first or wastes timeout.",
  },
};

// Helper to get guide section as string
export function getGuideSection(section: keyof typeof GAMEPLAY_GUIDE): string {
  return JSON.stringify(GAMEPLAY_GUIDE[section], null, 2);
}

// Get all critical issues as quick reference
export function getCriticalIssues(): string {
  return Object.entries(GAMEPLAY_GUIDE.critical)
    .map(([name, data]) => `## ${name}\nSymptoms: ${data.symptoms.join(", ")}\nCauses: ${data.causes.join("; ")}\nFix: ${data.solutions[0]}`)
    .join("\n\n");
}

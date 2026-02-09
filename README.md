# ClaudeDF

MCP server that enables Claude to play Dwarf Fortress. Part of an eval to test LLM capabilities in complex resource management and governance.

## Prerequisites

1. **Dwarf Fortress** (Steam version recommended)
2. **DFHack** - Must be installed and configured with remote enabled
3. **Bun** - JavaScript runtime

### Enabling DFHack Remote

Add to your `dfhack-config/default.lua`:

```lua
-- Enable remote API
dfhack.enable('remote-server')
```

Or run manually in DFHack console:
```
enable remote-server
```

The remote server listens on port 5000 by default.

## Installation

```bash
bun install
```

## Usage

### As MCP Server (for Claude Code)

Add to your Claude Code MCP configuration (`~/.claude/mcp.json`):

```json
{
  "mcpServers": {
    "dwarf-fortress": {
      "command": "bun",
      "args": ["run", "/path/to/claudedf/index.ts"]
    }
  }
}
```

### Testing Standalone

```bash
bun run start
```

## Available Tools

### Connection
- `connect` - Connect to running DFHack instance
- `disconnect` - Disconnect from DFHack

### Screen & Input
- `get_screen` - Get current game screen as ASCII
- `send_keys` - Send keyboard input (supports special keys)
- `send_command` - Send menu commands (designate, build, etc.)

### Game State Queries
- `get_units` - Get dwarves, animals, invaders
- `get_items` - Get item inventories
- `get_buildings` - Get workshops, stockpiles, constructions
- `get_jobs` - Get job queue and work orders
- `get_fortress_status` - Overall fort status (pop, wealth, supplies)
- `get_world_info` - Date, season, fortress name
- `get_announcements` - Recent game announcements

### Actions
- `dfhack` - Run arbitrary DFHack command
- `designate` - Mark areas for mining/chopping/etc
- `create_work_order` - Create manager orders
- `set_labor` - Enable/disable dwarf labors

### Game Control
- `pause` - Pause/unpause game
- `save_game` - Quick save

### Dwarf Therapist Integration
- `therapist_get_grid` - Get labor assignment grid
- `therapist_optimize` - Run auto-labor optimization

## Example Conversation

```
Claude: Let me connect to your Dwarf Fortress game.
[uses connect tool]

Claude: I can see your fortress. You have 47 dwarves. Let me check the status.
[uses get_fortress_status tool]

Claude: Food stocks are getting low (312 units). I'll create work orders for brewing and cooking.
[uses create_work_order tool with job="BrewDrink", amount=50]
[uses create_work_order tool with job="PrepareLavishMeal", amount=30]

Claude: I notice you have idle miners. Let me designate a new mining area for gems on z-level -42.
[uses designate tool with type="dig", coordinates...]
```

## Architecture

```
┌─────────────────┐     stdio      ┌──────────────┐
│  Claude Code    │◄──────────────►│  MCP Server  │
└─────────────────┘                └──────┬───────┘
                                          │
                                          │ TCP:5000
                                          ▼
                                   ┌──────────────┐
                                   │   DFHack     │
                                   │   Remote     │
                                   └──────┬───────┘
                                          │
                                          ▼
                                   ┌──────────────┐
                                   │ Dwarf        │
                                   │ Fortress     │
                                   └──────────────┘
```

## Development

```bash
# Watch mode
bun run dev

# Run tests
bun test
```

## Eval Criteria

This project tests whether LLMs can:
1. **Resource Management** - Balance food, drink, materials, population
2. **Planning** - Excavate efficiently, build defensible structures
3. **Crisis Response** - Handle invasions, tantrums, disasters
4. **Long-term Strategy** - Develop economy, military, trade
5. **Multi-objective Optimization** - Happy dwarves vs productivity vs defense

## Known Limitations

- DFHack remote protocol is partially implemented
- Some queries return raw text instead of structured JSON
- Screen capture accuracy depends on DFHack version
- Steam version may require additional configuration

## Credits

- Inspired by [Cloudflare Code Mode](https://blog.cloudflare.com/code-mode/)
- Built on ideas from [claude-code-plays-text-games](https://github.com/brendanlong/claude-code-plays-text-games)
- Uses [DFHack](https://dfhack.org/) for game introspection

## License

MIT

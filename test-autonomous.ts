/**
 * Test autonomous control - screen capture and input
 */

import { DFHackClient } from "./src/dfhack-client";

async function test() {
  console.log("Testing autonomous DF control...\n");

  const client = new DFHackClient();

  try {
    await client.connect();
    console.log("Connected!\n");

    // Get initial screen
    console.log("=== Current Screen ===");
    let screen = await client.getScreenText();
    console.log(screen);
    console.log("\n");

    // Navigate down twice
    console.log("Pressing Down twice...");
    await client.sendKeys("{Down}{Down}");

    // Get screen again
    console.log("\n=== Screen after navigation ===");
    screen = await client.getScreenText();
    console.log(screen);
    console.log("\n");

    // Press Enter to select
    console.log("Pressing Enter...");
    await client.sendKeys("{Enter}");

    // Get screen again
    console.log("\n=== Screen after Enter ===");
    screen = await client.getScreenText();
    console.log(screen);
    console.log("\n");

    // Go back
    console.log("Pressing Escape to go back...");
    await client.sendKeys("{Escape}");

    // Final screen
    console.log("\n=== Final Screen ===");
    screen = await client.getScreenText();
    console.log(screen);

    await client.disconnect();
    console.log("\n\nTest complete!");
  } catch (e) {
    console.error("Error:", e);
  }
}

test();

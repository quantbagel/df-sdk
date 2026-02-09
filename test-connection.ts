/**
 * Quick test script to verify DFHack connection works
 */

import { DFHackClient } from "./src/dfhack-client";

async function test() {
  console.log("Testing DFHack connection via dfhack-run...\n");

  const client = new DFHackClient();

  try {
    await client.connect();
    console.log("Connected!\n");

    // Try a simple command
    console.log("Running 'help' command...");
    const help = await client.runCommand("help");
    console.log("Help output (first 500 chars):");
    console.log(help.output.slice(0, 500) + "...\n");

    // Get fortress status
    console.log("Getting fortress status...");
    const status = await client.getFortressStatus();
    console.log("Status:", JSON.stringify(status, null, 2), "\n");

    // Get world info
    console.log("Getting world info...");
    const world = await client.getWorldInfo();
    console.log("World:", JSON.stringify(world, null, 2), "\n");

    // Get units
    console.log("Getting citizen units...");
    const units = await client.getUnits({
      filter: "citizens",
      includeJobs: true,
      includeSkills: false,
      includeNeeds: false,
    });
    console.log("Citizens:", JSON.stringify(units, null, 2), "\n");

    await client.disconnect();
    console.log("Test complete!");
  } catch (e) {
    console.error("Error:", e);
  }
}

test();

/**
 * Screen Capture utility for Dwarf Fortress
 *
 * Provides alternative screen capture methods when DFHack remote isn't available:
 * 1. Screenshots of the game window (requires external tool)
 * 2. PTY/tmux session reading
 */

export class ScreenCapture {
  private tmuxSession: string | null = null;

  constructor() {}

  /**
   * Start a tmux session for DF
   */
  async startTmuxSession(command: string): Promise<string> {
    const sessionName = `df-${Date.now()}`;
    const proc = Bun.spawn(["tmux", "new-session", "-d", "-s", sessionName, command], {
      stdout: "pipe",
      stderr: "pipe",
    });
    await proc.exited;
    this.tmuxSession = sessionName;
    return sessionName;
  }

  /**
   * Capture current tmux pane content
   */
  async captureTmux(): Promise<string> {
    if (!this.tmuxSession) {
      throw new Error("No tmux session");
    }

    const proc = Bun.spawn(["tmux", "capture-pane", "-t", this.tmuxSession, "-p"], {
      stdout: "pipe",
    });

    const output = await new Response(proc.stdout).text();
    await proc.exited;
    return output;
  }

  /**
   * Send keys to tmux session
   */
  async sendKeysToTmux(keys: string): Promise<void> {
    if (!this.tmuxSession) {
      throw new Error("No tmux session");
    }

    const proc = Bun.spawn(["tmux", "send-keys", "-t", this.tmuxSession, keys], {
      stdout: "pipe",
    });
    await proc.exited;
  }

  /**
   * Kill tmux session
   */
  async killTmuxSession(): Promise<void> {
    if (!this.tmuxSession) return;

    const proc = Bun.spawn(["tmux", "kill-session", "-t", this.tmuxSession], {
      stdout: "pipe",
    });
    await proc.exited;
    this.tmuxSession = null;
  }

  /**
   * Take a screenshot of the DF window (macOS)
   */
  async screenshotWindow(windowName: string = "Dwarf Fortress"): Promise<Buffer> {
    // Use screencapture on macOS
    const tmpFile = `/tmp/df-screenshot-${Date.now()}.png`;

    // Find window ID and capture
    const findWindow = Bun.spawn(
      ["osascript", "-e", `tell application "System Events" to get id of window 1 of process "${windowName}"`],
      { stdout: "pipe" }
    );
    const windowId = (await new Response(findWindow.stdout).text()).trim();
    await findWindow.exited;

    const capture = Bun.spawn(["screencapture", "-l", windowId, "-x", tmpFile], {
      stdout: "pipe",
    });
    await capture.exited;

    const imageData = await Bun.file(tmpFile).arrayBuffer();
    await Bun.write(tmpFile, ""); // Clean up
    return Buffer.from(imageData);
  }
}

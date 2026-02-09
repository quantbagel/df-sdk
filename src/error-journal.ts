/**
 * Error Journal - Track errors and avoid repeating mistakes
 *
 * Maintains an in-memory log of errors encountered during gameplay,
 * allowing Claude to check if an error has been seen before and
 * how it was resolved.
 */

export type ErrorEntry = {
  timestamp: number;
  operation: string;      // "designate", "send_key", "execute", "act"
  context: string;        // focus string, coordinates, game state
  error: string;          // what went wrong
  resolution?: string;    // how it was fixed (if known)
};

class ErrorJournal {
  private entries: ErrorEntry[] = [];
  private maxEntries = 100;

  log(entry: Omit<ErrorEntry, "timestamp">): ErrorEntry {
    const fullEntry: ErrorEntry = {
      ...entry,
      timestamp: Date.now(),
    };

    this.entries.push(fullEntry);

    // Keep journal size bounded
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }

    return fullEntry;
  }

  /**
   * Check if we've seen a similar error before
   * Matches on operation type and error substring
   */
  checkSimilar(context: string, operation?: string): ErrorEntry[] {
    const matches: ErrorEntry[] = [];

    for (const entry of this.entries) {
      // Match by operation if specified
      if (operation && entry.operation !== operation) continue;

      // Check for context similarity (same focus string or coordinates)
      const contextMatch = this.contextsMatch(context, entry.context);

      if (contextMatch) {
        matches.push(entry);
      }
    }

    return matches;
  }

  /**
   * Find errors by pattern in error message
   */
  findByError(errorPattern: string): ErrorEntry[] {
    const pattern = errorPattern.toLowerCase();
    return this.entries.filter(e =>
      e.error.toLowerCase().includes(pattern)
    );
  }

  /**
   * Record a resolution for an error
   */
  resolve(timestamp: number, resolution: string): boolean {
    const entry = this.entries.find(e => e.timestamp === timestamp);
    if (entry) {
      entry.resolution = resolution;
      return true;
    }
    return false;
  }

  /**
   * Get all known resolutions for similar errors
   */
  getResolutions(operation: string): { error: string; resolution: string }[] {
    return this.entries
      .filter(e => e.operation === operation && e.resolution)
      .map(e => ({ error: e.error, resolution: e.resolution! }));
  }

  /**
   * Get recent errors
   */
  getRecent(count: number = 10): ErrorEntry[] {
    return this.entries.slice(-count);
  }

  /**
   * Get error statistics
   */
  getStats(): { total: number; byOperation: Record<string, number>; resolved: number } {
    const byOperation: Record<string, number> = {};
    let resolved = 0;

    for (const entry of this.entries) {
      byOperation[entry.operation] = (byOperation[entry.operation] || 0) + 1;
      if (entry.resolution) resolved++;
    }

    return {
      total: this.entries.length,
      byOperation,
      resolved,
    };
  }

  /**
   * Clear the journal
   */
  clear(): void {
    this.entries = [];
  }

  private contextsMatch(ctx1: string, ctx2: string): boolean {
    // Extract focus string if present
    const focus1 = this.extractFocus(ctx1);
    const focus2 = this.extractFocus(ctx2);

    if (focus1 && focus2 && focus1 === focus2) return true;

    // Check for coordinate overlap
    const coords1 = this.extractCoords(ctx1);
    const coords2 = this.extractCoords(ctx2);

    if (coords1 && coords2) {
      // Same z-level is often relevant
      if (coords1.z === coords2.z) return true;
    }

    return false;
  }

  private extractFocus(context: string): string | null {
    const match = context.match(/focus[:\s]*["']?([^"'\s,}]+)/i);
    return match ? match[1] : null;
  }

  private extractCoords(context: string): { x: number; y: number; z: number } | null {
    const match = context.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (match) {
      return { x: parseInt(match[1]), y: parseInt(match[2]), z: parseInt(match[3]) };
    }
    return null;
  }
}

// Singleton instance
export const errorJournal = new ErrorJournal();

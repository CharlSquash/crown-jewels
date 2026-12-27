/**
 * Core game engine for Crown Jewels.
 * Supports 4 modes:
 *   - classic : Match-3 swap, golden level bar, escalating multipliers, ends when no moves remain
 *   - blitz   : 2-minute high-score rush with +5s Time Gems & Last-Chance power-up finale
 *   - chain   : 8-directional Chain-Connect (drag or click-to-link), forge power-ups with long chains
 *   - zen     : Endless relaxing swap play with auto-shuffle & high-score tracking
 */

export const GRID_SIZE = 8;
export const GEM_COLORS = 6; // Default 6 vibrant colors for huge cascades (7th unlocks at Classic Lv 4+)

let nextGemId = 1;

export function createGem(color, special = null, timeBonus = 0) {
  return {
    id: nextGemId++,
    color,
    special, // null | 'flame' | 'star' | 'hypercube'
    timeBonus, // 0 or seconds (Blitz mode)
    // Visual animation state (in grid units)
    visRow: 0,
    visCol: 0,
    scale: 1,
    alpha: 1,
    vy: 0,
    rotation: 0,
    pulsePhase: Math.random() * Math.PI * 2,
    flash: 0,
  };
}

export class GameEngine {
  constructor() {
    this.mode = 'classic';
    this.grid = [];
    this.score = 0;
    this.level = 1;
    this.levelProgress = 0;
    this.levelTarget = 1200;
    this.combo = 0;
    this.bestCombo = 1;
    this.bestChain = 0;
    this.movesMade = 0;
    this.gemsMatched = 0;
    this.timeLeft = 120;
    this.blitzActive = false;
    this.lastChanceDone = false;
    this.state = 'idle'; // idle | animating | gameover
    this.selected = null; // { r, c }
    this.chain = []; // array of { r, c } for chain mode
    this.hint = null; // array of { r, c }
    this.idleTimer = 0;
    this.numColors = GEM_COLORS;
    this.timeGemCooldown = 14;
  }

  newGame(mode = 'classic') {
    this.mode = mode;
    this.score = 0;
    this.level = 1;
    this.levelProgress = 0;
    this.levelTarget = mode === 'chain' ? 1600 : 1200;
    this.combo = 0;
    this.bestCombo = 1;
    this.bestChain = 0;
    this.movesMade = 0;
    this.gemsMatched = 0;
    this.timeLeft = 120;
    this.blitzActive = mode === 'blitz';
    this.lastChanceDone = false;
    this.state = 'idle';
    this.selected = null;
    this.chain = [];
    this.hint = null;
    this.idleTimer = 0;
    this.numColors = GEM_COLORS;
    this.timeGemCooldown = 10;

    this._generatePlayableBoard();
  }

  _randomColor() {
    return Math.floor(Math.random() * this.numColors);
  }

  _generatePlayableBoard() {
    let attempts = 0;
    do {
      attempts++;
      this.grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          let color;
          let guard = 0;
          do {
            color = this._randomColor();
            guard++;
          } while (
            guard < 20 &&
            this.mode !== 'chain' &&
            ((c >= 2 &&
              this.grid[r][c - 1].color === color &&
              this.grid[r][c - 2].color === color) ||
              (r >= 2 &&
                this.grid[r - 1][c].color === color &&
                this.grid[r - 2][c].color === color))
          );
          const gem = createGem(color);
          gem.visRow = r - GRID_SIZE * 0.45 - Math.random() * 1.4;
          gem.visCol = c;
          this.grid[r][c] = gem;
        }
      }
    } while (!this.findBestHint() && attempts < 25);
  }

  getSnapshot() {
    return {
      mode: this.mode,
      score: this.score,
      level: this.level,
      levelProgress: this.levelProgress,
      levelTarget: this.levelTarget,
      bestCombo: this.bestCombo,
      bestChain: this.bestChain,
      movesMade: this.movesMade,
      gemsMatched: this.gemsMatched,
      numColors: this.numColors,
      grid: this.grid.map((row) =>
        row.map((g) =>
          g ? { c: g.color, s: g.special, t: g.timeBonus } : null
        )
      ),
    };
  }

  loadSnapshot(snap) {
    if (!snap || !Array.isArray(snap.grid) || snap.grid.length !== GRID_SIZE) {
      return false;
    }
    this.mode = snap.mode;
    this.score = snap.score || 0;
    this.level = snap.level || 1;
    this.levelProgress = snap.levelProgress || 0;
    this.levelTarget = snap.levelTarget || 1200;
    this.bestCombo = snap.bestCombo || 1;
    this.bestChain = snap.bestChain || 0;
    this.movesMade = snap.movesMade || 0;
    this.gemsMatched = snap.gemsMatched || 0;
    this.numColors = snap.numColors || GEM_COLORS;
    this.state = 'idle';
    this.selected = null;
    this.chain = [];
    this.hint = null;
    this.idleTimer = 0;
    this.combo = 0;

    this.grid = snap.grid.map((row, r) =>
      row.map((cell, c) => {
        if (!cell) return createGem(this._randomColor());
        const g = createGem(cell.c, cell.s || null, cell.t || 0);
        g.visRow = r;
        g.visCol = c;
        return g;
      })
    );
    return true;
  }

  inBounds(r, c) {
    return r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE;
  }

  areAdjacent(a, b) {
    if (!a || !b) return false;
    const dr = Math.abs(a.r - b.r);
    const dc = Math.abs(a.c - b.c);
    return dr + dc === 1;
  }

  areChainAdjacent(a, b) {
    if (!a || !b) return false;
    const dr = Math.abs(a.r - b.r);
    const dc = Math.abs(a.c - b.c);
    return dr <= 1 && dc <= 1 && !(dr === 0 && dc === 0);
  }

  swapCells(a, b) {
    const tmp = this.grid[a.r][a.c];
    this.grid[a.r][a.c] = this.grid[b.r][b.c];
    this.grid[b.r][b.c] = tmp;
  }

  /**
   * Finds all horizontal & vertical match runs >= 3, merges overlapping same-color runs
   * into clusters, and determines which special gem (if any) each cluster should create.
   */
  findMatchClusters(preferredPositions = []) {
    const runs = [];

    // Horizontal runs
    for (let r = 0; r < GRID_SIZE; r++) {
      let c = 0;
      while (c < GRID_SIZE) {
        const g = this.grid[r][c];
        if (!g || g.special === 'hypercube') {
          c++;
          continue;
        }
        let end = c + 1;
        while (
          end < GRID_SIZE &&
          this.grid[r][end] &&
          this.grid[r][end].special !== 'hypercube' &&
          this.grid[r][end].color === g.color
        ) {
          end++;
        }
        const len = end - c;
        if (len >= 3) {
          const cells = [];
          for (let k = c; k < end; k++) cells.push({ r, c: k });
          runs.push({ dir: 'h', color: g.color, len, cells });
        }
        c = end;
      }
    }

    // Vertical runs
    for (let c = 0; c < GRID_SIZE; c++) {
      let r = 0;
      while (r < GRID_SIZE) {
        const g = this.grid[r][c];
        if (!g || g.special === 'hypercube') {
          r++;
          continue;
        }
        let end = r + 1;
        while (
          end < GRID_SIZE &&
          this.grid[end][c] &&
          this.grid[end][c].special !== 'hypercube' &&
          this.grid[end][c].color === g.color
        ) {
          end++;
        }
        const len = end - r;
        if (len >= 3) {
          const cells = [];
          for (let k = r; k < end; k++) cells.push({ r: k, c });
          runs.push({ dir: 'v', color: g.color, len, cells });
        }
        r = end;
      }
    }

    if (runs.length === 0) return [];

    // Merge intersecting runs of the same color into clusters
    const visited = Array(runs.length).fill(false);
    const clusters = [];

    const runsOverlap = (r1, r2) => {
      if (r1.color !== r2.color) return false;
      return r1.cells.some((a) => r2.cells.some((b) => a.r === b.r && a.c === b.c));
    };

    for (let i = 0; i < runs.length; i++) {
      if (visited[i]) continue;
      visited[i] = true;
      const queue = [runs[i]];
      const group = [runs[i]];

      while (queue.length > 0) {
        const cur = queue.shift();
        for (let j = 0; j < runs.length; j++) {
          if (!visited[j] && runsOverlap(cur, runs[j])) {
            visited[j] = true;
            queue.push(runs[j]);
            group.push(runs[j]);
          }
        }
      }

      const cellMap = new Map();
      let maxRun = 0;
      let hasH = false;
      let hasV = false;
      group.forEach((run) => {
        if (run.len > maxRun) maxRun = run.len;
        if (run.dir === 'h') hasH = true;
        if (run.dir === 'v') hasV = true;
        run.cells.forEach((cell) => cellMap.set(`${cell.r},${cell.c}`, cell));
      });
      const cells = Array.from(cellMap.values());

      let spawnSpecial = null;
      if (maxRun >= 5) {
        spawnSpecial = 'hypercube';
      } else if (hasH && hasV && cells.length >= 5) {
        spawnSpecial = 'star';
      } else if (maxRun === 4) {
        spawnSpecial = 'flame';
      }

      // Choose spawn position: prefer the player's swapped cell if inside this cluster
      let spawnPos = cells[Math.floor(cells.length / 2)];
      for (const pref of preferredPositions) {
        if (pref && cells.some((x) => x.r === pref.r && x.c === pref.c)) {
          spawnPos = { r: pref.r, c: pref.c };
          break;
        }
      }

      clusters.push({
        color: group[0].color,
        cells,
        spawnSpecial,
        spawnPos,
      });
    }

    return clusters;
  }

  /**
   * Finds the most common color on the board (excluding hypercubes).
   */
  getMostCommonColor() {
    const counts = Array(this.numColors).fill(0);
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const g = this.grid[r][c];
        if (g && g.special !== 'hypercube' && g.color >= 0 && g.color < this.numColors) {
          counts[g.color]++;
        }
      }
    }
    let best = 0;
    for (let i = 1; i < counts.length; i++) {
      if (counts[i] > counts[best]) best = i;
    }
    return best;
  }

  /**
   * Expands a set of cells to clear by chaining any Flame/Star/Hypercube gems inside them.
   * Returns { cellsToClear: Set<"r,c">, effects: Array }
   */
  expandSpecialClears(initialCoords) {
    const toClear = new Set();
    const triggered = new Set();
    const queue = [];
    const effects = [];

    const addCell = (r, c) => {
      if (!this.inBounds(r, c)) return;
      const key = `${r},${c}`;
      if (!toClear.has(key)) {
        toClear.add(key);
        queue.push({ r, c });
      }
    };

    initialCoords.forEach((p) => addCell(p.r, p.c));

    while (queue.length > 0) {
      const { r, c } = queue.shift();
      const key = `${r},${c}`;
      if (triggered.has(key)) continue;
      const gem = this.grid[r][c];
      if (!gem || !gem.special) continue;
      triggered.add(key);

      if (gem.special === 'flame') {
        effects.push({ type: 'flame', r, c, radius: 1 });
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            addCell(r + dr, c + dc);
          }
        }
      } else if (gem.special === 'star') {
        effects.push({ type: 'star', r, c, spread: 0 });
        for (let k = 0; k < GRID_SIZE; k++) {
          addCell(r, k);
          addCell(k, c);
        }
      } else if (gem.special === 'hypercube') {
        const targetColor = this.getMostCommonColor();
        effects.push({ type: 'hypercube', r, c, targetColor });
        for (let rr = 0; rr < GRID_SIZE; rr++) {
          for (let cc = 0; cc < GRID_SIZE; cc++) {
            const g2 = this.grid[rr][cc];
            if (g2 && g2.color === targetColor) {
              addCell(rr, cc);
            }
          }
        }
      }
    }

    return { toClear, effects };
  }

  /**
   * Apply gravity and spawn fresh gems above the board.
   * Returns how many new gems were spawned.
   */
  applyGravityAndRefill() {
    let spawned = 0;
    for (let c = 0; c < GRID_SIZE; c++) {
      let writeRow = GRID_SIZE - 1;
      for (let r = GRID_SIZE - 1; r >= 0; r--) {
        if (this.grid[r][c]) {
          if (writeRow !== r) {
            this.grid[writeRow][c] = this.grid[r][c];
            this.grid[r][c] = null;
          }
          writeRow--;
        }
      }

      let spawnOffset = 1;
      for (let r = writeRow; r >= 0; r--) {
        const gem = createGem(this._randomColor());
        gem.visRow = -spawnOffset - 0.35;
        gem.visCol = c;
        gem.vy = 0;
        this.grid[r][c] = gem;
        spawnOffset++;
        spawned++;
      }
    }
    return spawned;
  }

  /**
   * Occasionally imbues a normal gem with +5s Time Bonus in Blitz mode.
   */
  maybeSpawnTimeGem() {
    if (this.mode !== 'blitz') return null;
    const candidates = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const g = this.grid[r][c];
        if (g && !g.special && !g.timeBonus) {
          candidates.push({ r, c, g });
        }
      }
    }
    if (candidates.length === 0) return null;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    pick.g.timeBonus = 5;
    pick.g.flash = 1;
    return { r: pick.r, c: pick.c };
  }

  /**
   * Checks if there are any power-up gems left on the board (used for Blitz Last-Chance finale).
   */
  findSpecialGems() {
    const list = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (this.grid[r][c] && this.grid[r][c].special) {
          list.push({ r, c });
        }
      }
    }
    return list;
  }

  /**
   * Returns a hint array of cell coordinates:
   * - In swap modes: 2 adjacent cells forming a valid move (prioritizing power-up combos!)
   * - In chain mode: 3+ connected matching cells
   */
  findBestHint() {
    if (this.mode === 'chain') {
      return this._findChainHint();
    }
    return this._findSwapHint();
  }

  _findSwapHint() {
    const dirs = [
      [0, 1],
      [1, 0],
    ];
    let bestHint = null;
    let bestScore = -1;

    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const g1 = this.grid[r][c];
        if (!g1) continue;
        for (const [dr, dc] of dirs) {
          const r2 = r + dr;
          const c2 = c + dc;
          if (!this.inBounds(r2, c2)) continue;
          const g2 = this.grid[r2][c2];
          if (!g2) continue;

          // Hypercube can swap with anything!
          if (g1.special === 'hypercube' || g2.special === 'hypercube') {
            const s = g1.special && g2.special ? 100 : 60;
            if (s > bestScore) {
              bestScore = s;
              bestHint = [
                { r, c },
                { r: r2, c: c2 },
              ];
            }
            continue;
          }

          // Two power-ups adjacent is always a valid mega-combo!
          if (g1.special && g2.special) {
            if (90 > bestScore) {
              bestScore = 90;
              bestHint = [
                { r, c },
                { r: r2, c: c2 },
              ];
            }
            continue;
          }

          this.swapCells({ r, c }, { r: r2, c: c2 });
          const clusters = this.findMatchClusters();
          this.swapCells({ r, c }, { r: r2, c: c2 });

          if (clusters.length > 0) {
            let s = clusters.reduce((sum, cl) => sum + cl.cells.length, 0);
            if (clusters.some((cl) => cl.spawnSpecial)) s += 12;
            if (g1.timeBonus || g2.timeBonus) s += 10;
            if (s > bestScore) {
              bestScore = s;
              bestHint = [
                { r, c },
                { r: r2, c: c2 },
              ];
            }
          }
        }
      }
    }
    return bestHint;
  }

  _findChainHint() {
    let best = null;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const start = this.grid[r][c];
        if (!start) continue;
        const targetColor = start.special === 'hypercube' ? -1 : start.color;
        const path = [{ r, c }];
        const visited = new Set([`${r},${c}`]);

        const dfs = (cr, cc, color) => {
          if (path.length >= 4) return;
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const nr = cr + dr;
              const nc = cc + dc;
              if (!this.inBounds(nr, nc)) continue;
              const key = `${nr},${nc}`;
              if (visited.has(key)) continue;
              const g = this.grid[nr][nc];
              if (!g) continue;
              const nextColor = color === -1 ? g.color : color;
              if (g.color === nextColor || g.special === 'hypercube') {
                visited.add(key);
                path.push({ r: nr, c: nc });
                dfs(nr, nc, nextColor);
                if (path.length >= 4) return;
                path.pop();
                visited.delete(key);
              }
            }
          }
        };

        dfs(r, c, targetColor);
        if (path.length >= 3) {
          if (!best || path.length > best.length) {
            best = path.slice();
            if (best.length >= 4) return best;
          }
        }
      }
    }
    return best;
  }

  shuffleBoard() {
    const items = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (this.grid[r][c]) items.push(this.grid[r][c]);
      }
    }

    let attempts = 0;
    do {
      attempts++;
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      let idx = 0;
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const g = items[idx++];
          g.scale = 0.25;
          g.flash = 0.6;
          this.grid[r][c] = g;
        }
      }
    } while (
      attempts < 20 &&
      (this.findMatchClusters().length > 0 && this.mode !== 'chain' || !this.findBestHint())
    );

    // Final guarantee: if somehow still no valid move, force a 3-color cluster
    if (!this.findBestHint()) {
      const c = this._randomColor();
      this.grid[3][2].color = c;
      this.grid[3][3].color = c;
      this.grid[4][4].color = c;
    }
  }

  advanceLevelCheck() {
    if (this.levelProgress >= this.levelTarget) {
      this.levelProgress -= this.levelTarget;
      this.level++;
      // Escalate smoothly without making it punishing
      this.levelTarget = Math.round(this.levelTarget * 1.24 + 250);
      // Unlock 7th gem color at Level 4 in Classic for fresh visual sparkle
      if (this.mode === 'classic' && this.level >= 4) {
        this.numColors = 7;
      }
      const bonus = this.level * 250;
      this.score += bonus;
      return { leveledUp: true, bonus, level: this.level };
    }
    return { leveledUp: false };
  }
}

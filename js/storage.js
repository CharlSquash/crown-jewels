/**
 * LocalStorage persistence for Crown Jewels:
 * - Player profiles (pre-seeded with Mom & Dad so they can compete right away!)
 * - Per-mode Leaderboards (Top 8 scores)
 * - Auto-saved in-progress boards (Classic & Zen)
 * - User preferences (theme, audio, voice, hint speed)
 */

const STORAGE_KEY = 'crown_jewels_v1';

const DEFAULT_DATA = {
  activePlayerId: 'mom',
  players: [
    { id: 'mom', name: 'Mom', color: '#f28bb2', icon: '👑' },
    { id: 'dad', name: 'Dad', color: '#6fc3ff', icon: '💎' },
  ],
  leaderboards: {
    classic: [],
    blitz: [],
    chain: [],
    zen: [],
  },
  saves: {
    classic: null,
    zen: null,
    chain: null,
  },
  settings: {
    themeId: 'royal-velvet',
    sfxEnabled: true,
    musicEnabled: true,
    voiceEnabled: true,
    hintDelaySec: 4.5,
  },
};

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export class StorageManager {
  constructor() {
    this.data = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_DATA);
      const parsed = JSON.parse(raw);
      return {
        ...clone(DEFAULT_DATA),
        ...parsed,
        leaderboards: {
          ...DEFAULT_DATA.leaderboards,
          ...(parsed.leaderboards || {}),
        },
        saves: {
          ...DEFAULT_DATA.saves,
          ...(parsed.saves || {}),
        },
        settings: {
          ...DEFAULT_DATA.settings,
          ...(parsed.settings || {}),
        },
        players:
          Array.isArray(parsed.players) && parsed.players.length > 0
            ? parsed.players
            : clone(DEFAULT_DATA.players),
      };
    } catch {
      return clone(DEFAULT_DATA);
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or unavailable
    }
  }

  getSettings() {
    return this.data.settings;
  }

  updateSettings(patch) {
    this.data.settings = { ...this.data.settings, ...patch };
    this._save();
    return this.data.settings;
  }

  getPlayers() {
    return this.data.players;
  }

  getActivePlayer() {
    return (
      this.data.players.find((p) => p.id === this.data.activePlayerId) ||
      this.data.players[0]
    );
  }

  setActivePlayer(playerId) {
    if (this.data.players.some((p) => p.id === playerId)) {
      this.data.activePlayerId = playerId;
      this._save();
    }
  }

  renamePlayer(playerId, newName) {
    const trimmed = (newName || '').trim().slice(0, 14);
    if (!trimmed) return;
    const p = this.data.players.find((item) => item.id === playerId);
    if (p) {
      p.name = trimmed;
      this._save();
    }
  }

  addPlayer(name) {
    const trimmed = (name || '').trim().slice(0, 14);
    if (!trimmed) return null;
    const palette = ['#ffd166', '#7ce7a7', '#c59bff', '#ff9b70', '#7fd8ff', '#ff85b3'];
    const icons = ['⭐', '🌟', '🏆', '✨', '🍀', '🔥'];
    const idx = this.data.players.length % palette.length;
    const id = 'p_' + Date.now().toString(36);
    const player = { id, name: trimmed, color: palette[idx], icon: icons[idx] };
    this.data.players.push(player);
    this.data.activePlayerId = id;
    this._save();
    return player;
  }

  getLeaderboard(mode) {
    return (this.data.leaderboards[mode] || []).slice(0, 8);
  }

  getTopScore(mode) {
    const list = this.data.leaderboards[mode] || [];
    return list.length > 0 ? list[0].score : 0;
  }

  recordScore(mode, score, meta = {}) {
    if (!score || score <= 0) return { isNewRecord: false, rank: -1 };
    const player = this.getActivePlayer();
    const list = this.data.leaderboards[mode] || [];
    const prevTop = list.length > 0 ? list[0].score : 0;

    const entry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      playerId: player.id,
      playerName: player.name,
      playerColor: player.color,
      playerIcon: player.icon,
      score: Math.round(score),
      level: meta.level || 1,
      bestCombo: meta.bestCombo || 1,
      bestChain: meta.bestChain || 0,
      date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    };

    list.push(entry);
    list.sort((a, b) => b.score - a.score);
    const rank = list.findIndex((item) => item.id === entry.id);
    this.data.leaderboards[mode] = list.slice(0, 8);
    this._save();

    return {
      isNewRecord: score > prevTop,
      isTopEight: rank >= 0 && rank < 8,
      rank: rank + 1,
    };
  }

  saveGame(mode, snapshot) {
    if (mode === 'blitz') return; // Timed mode isn't resumed mid-countdown
    this.data.saves[mode] = snapshot;
    this._save();
  }

  loadGame(mode) {
    return this.data.saves[mode] || null;
  }

  clearSave(mode) {
    this.data.saves[mode] = null;
    this._save();
  }
}

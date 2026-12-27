/**
 * Main application controller for Crown Jewels.
 * Handles game loop, input (click-swap, drag-swap, drag-chain, click-chain),
 * animations, power-up combo detonations, Blitz timer & Last-Chance finale,
 * leaderboards, player profiles, themes, and TV ergonomics.
 */

import { THEMES, getThemeById, applyThemeToDOM } from './themes.js?v=2';
import { SoundEngine } from './audio.js?v=2';
import { StorageManager } from './storage.js?v=2';
import { GameEngine, GRID_SIZE, createGem } from './engine.js?v=2';
import { GameRenderer, GEM_STYLES } from './renderer.js?v=2';

const MODE_LABELS = {
  classic: 'Classic',
  blitz: 'Blitz 2m',
  chain: 'Chain',
  zen: 'Zen',
};

const MODE_DESCRIPTIONS = {
  classic: 'Level up, trigger power-up combos, and claim the top score.',
  blitz: 'Two-minute rush with +5s bonus gems and an explosive finale.',
  chain: 'Link three or more matching gems in any direction to forge power-ups.',
  zen: 'Relaxing endless play with automatic shuffles and zero timer.',
};

const CALLOUTS = [
  null,
  null,
  'GOOD!',
  'GREAT!',
  'EXCELLENT!',
  'AMAZING!',
  'SPECTACULAR!',
  'UNBELIEVABLE!',
  'LEGENDARY!',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class CrownJewelsApp {
  constructor() {
    this.storage = new StorageManager();
    this.sound = new SoundEngine();
    this.engine = new GameEngine();

    const settings = this.storage.getSettings();
    this.theme = getThemeById(settings.themeId);
    applyThemeToDOM(this.theme);
    this.sound.configure(settings);

    this.bgCanvas = document.getElementById('bgCanvas');
    this.bgImage = document.getElementById('bgImage');
    if (this.bgImage && this.theme.image) this.bgImage.src = this.theme.image;
    this.gameCanvas = document.getElementById('gameCanvas');
    this.boardWrap = document.getElementById('boardWrap');
    this.renderer = new GameRenderer(this.gameCanvas, this.theme);

    this.selectedMenuMode = 'classic';

    // Input state
    this.hoverCell = null;
    this.pointerPos = null;
    this.isDragging = false;
    this.dragStartCell = null;
    this.dragChainMode = false;
    this.lastFrameTime = performance.now();
    this.lastSecondTick = 120;
    this.inGame = false;
    this.busy = false;
    this.editingPlayerId = null;

    this._cacheDom();
    this._bindEvents();
    this._renderThemeSwatches();
    this._refreshMenu();
    this._updateAudioButtons();
    this._handleResize();

    requestAnimationFrame((t) => this._loop(t));
  }

  _cacheDom() {
    this.elGameScreen = document.getElementById('gameScreen');
    this.elMenuOverlay = document.getElementById('menuOverlay');
    this.elGameOverOverlay = document.getElementById('gameOverOverlay');
    this.elPlayerModal = document.getElementById('playerModal');

    this.elHudPlayerInitial = document.getElementById('hudPlayerInitial');
    this.elHudPlayerName = document.getElementById('hudPlayerName');
    this.elHudModeBadge = document.getElementById('hudModeBadge');
    this.elHudScore = document.getElementById('hudScore');
    this.elHudBest = document.getElementById('hudBest');
    this.elHudProgressLabel = document.getElementById('hudProgressLabel');
    this.elHudProgressSub = document.getElementById('hudProgressSub');
    this.elHudProgressBar = document.getElementById('hudProgressBar');
    this.elComboCard = document.getElementById('comboCard');
    this.elHudCombo = document.getElementById('hudCombo');
    this.elHudComboSub = document.getElementById('hudComboSub');
    this.elHudLeaderboard = document.getElementById('hudLeaderboard');
    this.elLbModeLabel = document.getElementById('lbModeLabel');

    this.elCallout = document.getElementById('calloutBanner');
    this.elToast = document.getElementById('toastBanner');
    this.elChainBar = document.getElementById('chainBar');
    this.elChainPreviewText = document.getElementById('chainPreviewText');
    this.elBtnPopChain = document.getElementById('btnPopChain');
    this.elBtnClearChain = document.getElementById('btnClearChain');

    this.elBtnContinue = document.getElementById('btnContinue');
    this.elBtnPlayMode = document.getElementById('btnPlayMode');
    this.elMenuModeSummary = document.getElementById('menuModeSummary');
    this.elMenuPlayerRow = document.getElementById('menuPlayerRow');
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._handleResize());

    // Unlock Web Audio on first user gesture
    const unlockOnce = () => {
      this.sound.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);

    // Connected segmented mode picker on home screen
    document.querySelectorAll('input[name="gameMode"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        this.sound.unlock();
        this.sound.playSelect();
        this.selectedMenuMode = radio.value;
        this._syncModeSummary();
      });
    });

    this.elBtnPlayMode.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playSelect();
      this.startNewGame(this.selectedMenuMode);
    });

    this.elBtnContinue.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playSelect();
      this.continueLastSavedGame();
    });

    document.getElementById('btnFullscreen').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    // HUD buttons
    document.getElementById('btnHome').addEventListener('click', () => this.showMenu());
    document.getElementById('btnMenu').addEventListener('click', () => this.showMenu());
    document.getElementById('btnSwitchPlayer').addEventListener('click', () => this.cycleActivePlayer());

    document.getElementById('btnHint').addEventListener('click', () => {
      this.sound.unlock();
      if (this.busy || this.engine.state === 'gameover') return;
      const hint = this.engine.findBestHint();
      if (hint) {
        this.engine.hint = hint;
        this.sound.playSelect();
      } else {
        this._showToast('No moves left!');
      }
    });

    document.getElementById('btnShuffle').addEventListener('click', () => {
      this.sound.unlock();
      if (this.busy || this.engine.state === 'gameover') return;
      if (this.engine.mode === 'classic') {
        this._showToast('Shuffle is free in Zen & Chain!');
        return;
      }
      this.engine.shuffleBoard();
      this.engine.hint = null;
      this.engine.chain = [];
      this.engine.idleTimer = 0;
      this.sound.playSwap();
      this._showToast('Board Shuffled!');
      this._updateChainBar();
    });

    document.getElementById('btnToggleSfx').addEventListener('click', () => this._toggleSetting('sfxEnabled'));
    document.getElementById('btnToggleMusic').addEventListener('click', () => this._toggleSetting('musicEnabled'));
    document.getElementById('btnToggleVoice').addEventListener('click', () => this._toggleSetting('voiceEnabled'));

    // Chain bar buttons
    this.elBtnPopChain.addEventListener('click', () => {
      if (this.engine.mode === 'chain' && this.engine.chain.length >= 3 && !this.busy) {
        this._executeChain();
      }
    });
    this.elBtnClearChain.addEventListener('click', () => {
      this.engine.chain = [];
      this._updateChainBar();
    });

    // Game Over modal
    document.getElementById('btnPlayAgain').addEventListener('click', () => {
      this.sound.unlock();
      this.elGameOverOverlay.classList.add('hidden');
      this.startNewGame(this.engine.mode);
    });
    document.getElementById('btnGoMenu').addEventListener('click', () => {
      this.elGameOverOverlay.classList.add('hidden');
      this.showMenu();
    });

    // Player Modal
    document.getElementById('btnSavePlayerName').addEventListener('click', () => this._savePlayerModal());
    document.getElementById('btnCancelPlayerModal').addEventListener('click', () => {
      this.elPlayerModal.classList.add('hidden');
    });
    document.getElementById('playerNameInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._savePlayerModal();
      if (e.key === 'Escape') this.elPlayerModal.classList.add('hidden');
    });

    // Canvas pointer controls (works great with Bluetooth mouse, USB mouse, & touch!)
    this.gameCanvas.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    this.gameCanvas.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', (e) => this._onPointerUp(e));
    this.gameCanvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.engine.mode === 'chain' && this.engine.chain.length >= 3 && !this.busy) {
        this._executeChain();
      } else {
        this.engine.selected = null;
        this.engine.chain = [];
        this._updateChainBar();
      }
    });

    // Keyboard shortcuts (nice bonus if they ever press Enter/Space/Esc)
    window.addEventListener('keydown', (e) => {
      if (!this.inGame) return;
      if (e.key === 'Escape') {
        this.engine.selected = null;
        this.engine.chain = [];
        this._updateChainBar();
      } else if (e.key === 'Enter' && this.engine.mode === 'chain' && this.engine.chain.length >= 3 && !this.busy) {
        this._executeChain();
      }
    });
  }

  _handleResize() {
    const rect = this.boardWrap.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.renderer.resize(rect.width, rect.height);
    }
  }

  _renderThemeSwatches() {
    const containers = [
      document.getElementById('menuThemeSwatches'),
      document.getElementById('hudThemeSwatches'),
    ];
    containers.forEach((container) => {
      if (!container) return;
      container.innerHTML = '';
      THEMES.forEach((t) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'theme-pill' + (t.id === this.theme.id ? ' active' : '');
        btn.title = t.subtitle || t.name;
        btn.innerHTML = `<span class="swatch-dot" style="background: linear-gradient(135deg, ${t.swatch[0]} 0%, ${t.swatch[1]} 55%, ${t.swatch[2]} 100%)"></span><span class="pill-name">${this._escape(t.name)}</span>`;
        btn.addEventListener('click', () => {
          this.sound.unlock();
          this.sound.playSelect();
          this.theme = t;
          applyThemeToDOM(t);
          this.renderer.setTheme(t);
          if (this.bgImage && t.image) this.bgImage.src = t.image;
          this.storage.updateSettings({ themeId: t.id });
          this._renderThemeSwatches();
        });
        container.appendChild(btn);
      });
    });
  }

  _syncModeSummary() {
    const mode = this.selectedMenuMode || 'classic';
    const top = this.storage.getTopScore(mode);
    const bestText = top > 0 ? ` Top score: ${top.toLocaleString()}.` : '';
    this.elMenuModeSummary.textContent = MODE_DESCRIPTIONS[mode] + bestText;
    this.elBtnPlayMode.textContent = `Play ${MODE_LABELS[mode]}`;
  }

  _toggleSetting(key) {
    this.sound.unlock();
    const cur = this.storage.getSettings();
    const next = this.storage.updateSettings({ [key]: !cur[key] });
    this.sound.configure(next);
    this._updateAudioButtons();
    if (next[key]) this.sound.playSelect();
  }

  _updateAudioButtons() {
    const s = this.storage.getSettings();
    document.getElementById('btnToggleSfx').classList.toggle('active', s.sfxEnabled);
    document.getElementById('btnToggleMusic').classList.toggle('active', s.musicEnabled);
    document.getElementById('btnToggleVoice').classList.toggle('active', s.voiceEnabled);
  }

  _refreshMenu() {
    const players = this.storage.getPlayers();
    const active = this.storage.getActivePlayer();
    this.elMenuPlayerRow.innerHTML = '';

    players.forEach((p) => {
      const initial = p.initial || (p.name ? p.name[0].toUpperCase() : '?');
      const chip = document.createElement('div');
      chip.className = 'player-chip' + (p.id === active.id ? ' active' : '');
      chip.innerHTML = `<span class="chip-monogram" style="background:${p.color || '#f0b95b'}">${this._escape(initial)}</span><span>${this._escape(p.name)}</span><span class="chip-edit" title="Rename player"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></span>`;
      chip.addEventListener('click', (e) => {
        if (e.target.closest('.chip-edit')) {
          this._openPlayerModal(p.id, p.name);
        } else {
          this.sound.unlock();
          this.sound.playSelect();
          this.storage.setActivePlayer(p.id);
          this._refreshMenu();
        }
      });
      this.elMenuPlayerRow.appendChild(chip);
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'player-chip add-only';
    addBtn.textContent = '+ Add player';
    addBtn.addEventListener('click', () => this._openPlayerModal(null, ''));
    this.elMenuPlayerRow.appendChild(addBtn);

    this._syncModeSummary();

    const hasSave =
      this.storage.loadGame('classic') ||
      this.storage.loadGame('zen') ||
      this.storage.loadGame('chain');
    this.elBtnContinue.classList.toggle('hidden', !hasSave);
  }

  _openPlayerModal(playerId, currentName) {
    this.editingPlayerId = playerId;
    document.getElementById('playerModalTitle').textContent = playerId
      ? 'Rename Player'
      : 'Add New Player';
    const input = document.getElementById('playerNameInput');
    input.value = currentName || '';
    this.elPlayerModal.classList.remove('hidden');
    setTimeout(() => input.focus(), 40);
  }

  _savePlayerModal() {
    const val = document.getElementById('playerNameInput').value.trim();
    if (!val) return;
    if (this.editingPlayerId) {
      this.storage.renamePlayer(this.editingPlayerId, val);
    } else {
      this.storage.addPlayer(val);
    }
    this.elPlayerModal.classList.add('hidden');
    this._refreshMenu();
    this._updateHUD();
  }

  cycleActivePlayer() {
    const players = this.storage.getPlayers();
    if (players.length < 2) return;
    const cur = this.storage.getActivePlayer();
    const idx = players.findIndex((p) => p.id === cur.id);
    const next = players[(idx + 1) % players.length];
    this.storage.setActivePlayer(next.id);
    this.sound.playSelect();
    this._updateHUD();
    this._showToast(`Playing as ${next.name}!`);
  }

  showMenu() {
    if (this.inGame && this.engine.mode !== 'blitz' && this.engine.state !== 'gameover') {
      this.storage.saveGame(this.engine.mode, this.engine.getSnapshot());
    }
    this.inGame = false;
    this.elGameScreen.classList.add('hidden');
    this.elGameOverOverlay.classList.add('hidden');
    this.elMenuOverlay.classList.remove('hidden');
    this._refreshMenu();
  }

  continueLastSavedGame() {
    const save =
      this.storage.loadGame('classic') ||
      this.storage.loadGame('chain') ||
      this.storage.loadGame('zen');
    if (!save) return;
    this.engine.loadSnapshot(save);
    this._enterGameScreen();
    this._showToast(`Welcome back! ${MODE_LABELS[this.engine.mode]}`);
  }

  startNewGame(mode) {
    this.engine.newGame(mode);
    this.lastSecondTick = 120;
    this.busy = false;
    this._enterGameScreen();
    if (mode === 'blitz') {
      this._showCallout('GO!');
      this.sound.speak('Go!');
    } else if (mode === 'chain') {
      this._showToast('Drag or click 3+ matching gems!');
    }
  }

  _enterGameScreen() {
    this.inGame = true;
    this.elMenuOverlay.classList.add('hidden');
    this.elGameOverOverlay.classList.add('hidden');
    this.elGameScreen.classList.remove('hidden');
    this.elChainBar.classList.toggle('hidden', this.engine.mode !== 'chain');
    this._handleResize();
    this._updateHUD();
    this._updateChainBar();
  }

  _updateHUD() {
    const player = this.storage.getActivePlayer();
    const initial = player.initial || (player.name ? player.name[0].toUpperCase() : '?');
    this.elHudPlayerInitial.textContent = initial;
    this.elHudPlayerInitial.style.background = player.color || 'var(--accent)';
    this.elHudPlayerName.textContent = player.name;
    this.elHudModeBadge.textContent = MODE_LABELS[this.engine.mode] || this.engine.mode;
    this.elHudScore.textContent = Math.round(this.engine.score).toLocaleString();

    const top = Math.max(this.storage.getTopScore(this.engine.mode), this.engine.score);
    this.elHudBest.textContent = Math.round(top).toLocaleString();

    if (this.engine.mode === 'blitz') {
      const secs = Math.max(0, Math.ceil(this.engine.timeLeft));
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      this.elHudProgressLabel.textContent = 'Time left';
      this.elHudProgressSub.textContent = `${m}:${s.toString().padStart(2, '0')}`;
      const pct = Math.min(100, (this.engine.timeLeft / 120) * 100);
      this.elHudProgressBar.style.width = `${pct}%`;
      this.elHudProgressBar.classList.toggle('danger', secs <= 15);
    } else {
      this.elHudProgressLabel.textContent = `Level ${this.engine.level}`;
      this.elHudProgressSub.textContent = `${Math.round(this.engine.levelProgress).toLocaleString()} / ${this.engine.levelTarget.toLocaleString()}`;
      const pct = Math.min(100, (this.engine.levelProgress / this.engine.levelTarget) * 100);
      this.elHudProgressBar.style.width = `${pct}%`;
      this.elHudProgressBar.classList.remove('danger');
    }

    const displayCombo = Math.max(1, this.engine.combo);
    this.elHudCombo.textContent = `x${displayCombo}`;
    this.elComboCard.classList.toggle('hot', displayCombo >= 3);
    this.elHudComboSub.textContent =
      this.engine.mode === 'chain'
        ? `Best chain: ${this.engine.bestChain || 0}`
        : `Best combo: x${this.engine.bestCombo}`;

    this.elLbModeLabel.textContent = MODE_LABELS[this.engine.mode];
    const list = this.storage.getLeaderboard(this.engine.mode);
    if (list.length === 0) {
      this.elHudLeaderboard.innerHTML = `<li class="lb-empty">No scores yet. Play a round to claim the top spot.</li>`;
    } else {
      this.elHudLeaderboard.innerHTML = list
        .slice(0, 6)
        .map(
          (item, i) => `
          <li class="lb-item ${i === 0 ? 'top-one' : ''}">
            <span class="lb-rank">${i + 1}</span>
            <span class="lb-name">${this._escape(item.playerName)}</span>
            <span class="lb-score">${Number(item.score).toLocaleString()}</span>
          </li>`
        )
        .join('');
    }
  }

  _updateChainBar() {
    if (this.engine.mode !== 'chain') return;
    const len = this.engine.chain.length;
    if (len === 0) {
      this.elChainPreviewText.textContent = 'Drag or click 3+ matching gems (diagonals count!)';
      this.elBtnPopChain.classList.add('hidden');
      this.elBtnClearChain.classList.add('hidden');
    } else if (len < 3) {
      this.elChainPreviewText.textContent = `${len} linked — need ${3 - len} more`;
      this.elBtnPopChain.classList.add('hidden');
      this.elBtnClearChain.classList.remove('hidden');
    } else {
      let bonus = '';
      if (len >= 9) bonus = ' • PRISM!';
      else if (len >= 7) bonus = ' • STAR!';
      else if (len >= 5) bonus = ' • FLAME!';
      this.elChainPreviewText.textContent = `Chain ${len}${bonus}`;
      this.elBtnPopChain.classList.remove('hidden');
      this.elBtnClearChain.classList.remove('hidden');
    }
  }

  _showCallout(text) {
    this.elCallout.textContent = text;
    this.elCallout.classList.remove('show');
    void this.elCallout.offsetWidth;
    this.elCallout.classList.add('show');
  }

  _toastTimer = null;
  _showToast(text, duration = 2000) {
    this.elToast.textContent = text;
    this.elToast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.elToast.classList.remove('show');
    }, duration);
  }

  _escape(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  // =====================================
  // Pointer Input (Swap & Chain modes)
  // =====================================
  _onPointerDown(e) {
    if (!this.inGame || this.busy || this.engine.state === 'gameover') return;
    if (e.button === 2) return; // handled by contextmenu
    this.sound.unlock();

    const cell = this.renderer.screenToCell(e.clientX, e.clientY);
    if (!cell) return;

    this.engine.idleTimer = 0;
    this.engine.hint = null;

    if (this.engine.mode === 'chain') {
      this._handleChainPointerDown(cell, e);
    } else {
      this._handleSwapPointerDown(cell);
    }
  }

  _handleSwapPointerDown(cell) {
    const sel = this.engine.selected;
    if (sel && this.engine.areAdjacent(sel, cell)) {
      this.engine.selected = null;
      this._attemptSwap(sel, cell);
      return;
    }

    if (sel && sel.r === cell.r && sel.c === cell.c) {
      this.engine.selected = null;
      return;
    }

    this.engine.selected = cell;
    this.isDragging = true;
    this.dragStartCell = cell;
    this.sound.playSelect();
  }

  _handleChainPointerDown(cell, e) {
    const chain = this.engine.chain;
    const rect = this.gameCanvas.getBoundingClientRect();
    this.pointerPos = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    if (chain.length > 0) {
      const last = chain[chain.length - 1];
      // Clicking the last gem in a valid chain pops it!
      if (last.r === cell.r && last.c === cell.c && chain.length >= 3) {
        this._executeChain();
        return;
      }
      // Clicking the previous gem backtracks
      if (chain.length >= 2) {
        const prev = chain[chain.length - 2];
        if (prev.r === cell.r && prev.c === cell.c) {
          chain.pop();
          this.sound.playChainTick(Math.max(1, chain.length));
          this._updateChainBar();
          this.isDragging = true;
          this.dragChainMode = true;
          return;
        }
      }
      // Try extending the existing click-chain
      if (this._tryExtendChain(cell)) {
        this.isDragging = true;
        this.dragChainMode = true;
        return;
      }
    }

    // Start a fresh chain
    this.engine.chain = [cell];
    this.isDragging = true;
    this.dragChainMode = true;
    this.sound.playChainTick(1);
    this._updateChainBar();
  }

  _tryExtendChain(cell) {
    const chain = this.engine.chain;
    if (chain.length === 0) {
      chain.push(cell);
      this.sound.playChainTick(1);
      return true;
    }

    const last = chain[chain.length - 1];
    if (last.r === cell.r && last.c === cell.c) return false;

    // Backtrack if moving onto second-to-last gem
    if (chain.length >= 2) {
      const prev = chain[chain.length - 2];
      if (prev.r === cell.r && prev.c === cell.c) {
        chain.pop();
        this.sound.playChainTick(Math.max(1, chain.length));
        return true;
      }
    }

    if (!this.engine.areChainAdjacent(last, cell)) return false;
    if (chain.some((p) => p.r === cell.r && p.c === cell.c)) return false;

    const g = this.engine.grid[cell.r][cell.c];
    if (!g) return false;

    // Determine chain color (ignoring leading hypercubes)
    let chainColor = null;
    for (const p of chain) {
      const cg = this.engine.grid[p.r][p.c];
      if (cg && cg.special !== 'hypercube') {
        chainColor = cg.color;
        break;
      }
    }

    if (chainColor === null || g.special === 'hypercube' || g.color === chainColor) {
      chain.push(cell);
      this.sound.playChainTick(chain.length);
      return true;
    }
    return false;
  }

  _onPointerMove(e) {
    const rect = this.gameCanvas.getBoundingClientRect();
    this.pointerPos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    this.hoverCell = this.renderer.screenToCell(e.clientX, e.clientY);

    if (!this.inGame || this.busy || !this.isDragging) return;

    if (this.engine.mode === 'chain' && this.dragChainMode && this.hoverCell) {
      if (this._tryExtendChain(this.hoverCell)) {
        this._updateChainBar();
      }
    } else if (this.engine.mode !== 'chain' && this.dragStartCell && this.hoverCell) {
      if (this.engine.areAdjacent(this.dragStartCell, this.hoverCell)) {
        const start = this.dragStartCell;
        const target = this.hoverCell;
        this.isDragging = false;
        this.dragStartCell = null;
        this.engine.selected = null;
        this._attemptSwap(start, target);
      }
    }
  }

  _onPointerUp() {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.dragStartCell = null;

    if (this.engine.mode === 'chain' && this.dragChainMode) {
      this.dragChainMode = false;
      this.pointerPos = null;
      // Release-to-pop feels awesome when dragging 3+ gems!
      if (this.engine.chain.length >= 3 && !this.busy) {
        this._executeChain();
      }
    }
  }

  // =====================================
  // Swap & Power-Up Combo Execution
  // =====================================
  async _attemptSwap(a, b) {
    this.busy = true;
    this.engine.state = 'animating';
    this.engine.idleTimer = 0;
    this.engine.hint = null;
    this.sound.playSwap();

    const gA = this.engine.grid[a.r][a.c];
    const gB = this.engine.grid[b.r][b.c];
    if (!gA || !gB) {
      this.busy = false;
      this.engine.state = 'idle';
      return;
    }

    // Perform swap in grid and animate visually
    this.engine.swapCells(a, b);
    await sleep(165);

    // Check special-to-special / hypercube combos first!
    if (gA.special === 'hypercube' || gB.special === 'hypercube' || (gA.special && gB.special)) {
      this.engine.movesMade++;
      this.engine.combo = 1;
      await this._executeSpecialCombo(a, b, this.engine.grid[a.r][a.c], this.engine.grid[b.r][b.c]);
      await this._resolveCascades([]);
      this._afterMoveComplete();
      return;
    }

    // Standard match check
    const clusters = this.engine.findMatchClusters([a, b]);
    if (clusters.length === 0) {
      // Invalid swap -> bounce back
      this.sound.playInvalid();
      this.engine.swapCells(a, b);
      await sleep(170);
      this.busy = false;
      this.engine.state = 'idle';
      return;
    }

    this.engine.movesMade++;
    this.engine.combo = 0;
    await this._resolveCascades([a, b]);
    this._afterMoveComplete();
  }

  async _executeSpecialCombo(posA, posB, gA, gB) {
    const sA = gA.special;
    const sB = gB.special;
    const toClear = new Set([`${posA.r},${posA.c}`, `${posB.r},${posB.c}`]);

    // Hypercube + Hypercube => GRAND CATACLYSM (clears entire board!)
    if (sA === 'hypercube' && sB === 'hypercube') {
      this.sound.playHypercube();
      this.sound.playFlame();
      this.renderer.shake(14, 0.5);
      this.renderer.spawnShockwave(posA.r, posA.c, '#ffffff', 7.5);
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) toClear.add(`${r},${c}`);
      }
      this._showCallout('CATACLYSM!');
      this.sound.speak('Cataclysm!');
    }
    // Hypercube + Flame / Star => upgrades all gems of the partner's color and detonates!
    else if (
      (sA === 'hypercube' && (sB === 'flame' || sB === 'star')) ||
      (sB === 'hypercube' && (sA === 'flame' || sA === 'star'))
    ) {
      const hyperPos = sA === 'hypercube' ? posA : posB;
      const otherGem = sA === 'hypercube' ? gB : gA;
      const targetColor = otherGem.color;
      const upgradeType = otherGem.special;
      this.sound.playHypercube();
      this._showCallout(upgradeType === 'star' ? 'STARSTORM!' : 'INFERNO!');
      this.sound.speak(upgradeType === 'star' ? 'Starstorm!' : 'Inferno!');

      const converted = [];
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const g = this.engine.grid[r][c];
          if (g && g.color === targetColor && g.special !== 'hypercube') {
            g.special = upgradeType;
            g.flash = 1;
            this.renderer.spawnLightning(hyperPos.r, hyperPos.c, r, c, '#fff09c');
            converted.push({ r, c });
          }
        }
      }
      await sleep(220);
      const expanded = this.engine.expandSpecialClears(converted);
      expanded.toClear.forEach((k) => toClear.add(k));
      this._triggerEffects(expanded.effects);
    }
    // Hypercube + Normal => clears all gems of that color!
    else if (sA === 'hypercube' || sB === 'hypercube') {
      const hyperPos = sA === 'hypercube' ? posA : posB;
      const targetColor = sA === 'hypercube' ? gB.color : gA.color;
      this.sound.playHypercube();
      this.renderer.shake(9, 0.34);
      const colorStyle = GEM_STYLES[targetColor] || GEM_STYLES[0];
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const g = this.engine.grid[r][c];
          if (g && g.color === targetColor) {
            toClear.add(`${r},${c}`);
            this.renderer.spawnLightning(hyperPos.r, hyperPos.c, r, c, colorStyle.light);
          }
        }
      }
      this._showCallout('PRISM BLAST!');
      await sleep(160);
    }
    // Flame + Flame => 5x5 Mega Nova!
    else if (sA === 'flame' && sB === 'flame') {
      this.sound.playFlame();
      this.renderer.shake(12, 0.36);
      this.renderer.spawnShockwave(posB.r, posB.c, '#ff9a3c', 4.0);
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (this.engine.inBounds(posB.r + dr, posB.c + dc)) {
            toClear.add(`${posB.r + dr},${posB.c + dc}`);
          }
        }
      }
      this._showCallout('MEGA NOVA!');
    }
    // Flame + Star => Triple Cross (3 rows + 3 cols)!
    else if (
      (sA === 'flame' && sB === 'star') ||
      (sA === 'star' && sB === 'flame')
    ) {
      this.sound.playStar();
      this.sound.playFlame();
      this.renderer.shake(12, 0.38);
      for (let d = -1; d <= 1; d++) {
        const rr = posB.r + d;
        const cc = posB.c + d;
        if (this.engine.inBounds(rr, cc)) {
          this.renderer.spawnStarBeams(rr, cc, 1.3);
        }
        for (let k = 0; k < GRID_SIZE; k++) {
          if (this.engine.inBounds(rr, k)) toClear.add(`${rr},${k}`);
          if (this.engine.inBounds(k, cc)) toClear.add(`${k},${cc}`);
        }
      }
      this._showCallout('SUPERNOVA!');
    }
    // Star + Star => Double Cross!
    else {
      this.sound.playStar();
      this.renderer.shake(10, 0.32);
      this.renderer.spawnStarBeams(posA.r, posA.c, 1.5);
      this.renderer.spawnStarBeams(posB.r, posB.c, 1.5);
      for (let k = 0; k < GRID_SIZE; k++) {
        toClear.add(`${posA.r},${k}`);
        toClear.add(`${k},${posA.c}`);
        toClear.add(`${posB.r},${k}`);
        toClear.add(`${k},${posB.c}`);
      }
      this._showCallout('CROSSWAVE!');
    }

    // Score & clear
    await this._clearCellSet(toClear, new Map(), posB, 1.6);
    this.engine.applyGravityAndRefill();
    await sleep(240);
  }

  // =====================================
  // Cascade Resolution Loop
  // =====================================
  async _resolveCascades(preferredPositions) {
    let first = true;
    while (true) {
      const clusters = this.engine.findMatchClusters(first ? preferredPositions : []);
      first = false;
      if (clusters.length === 0) break;

      this.engine.combo++;
      if (this.engine.combo > this.engine.bestCombo) {
        this.engine.bestCombo = this.engine.combo;
      }

      // Build initial cell list & special-to-spawn map
      const initialCoords = [];
      const spawnMap = new Map();
      let maxClusterLen = 0;

      clusters.forEach((cl) => {
        if (cl.cells.length > maxClusterLen) maxClusterLen = cl.cells.length;
        cl.cells.forEach((p) => initialCoords.push(p));
        if (cl.spawnSpecial) {
          spawnMap.set(`${cl.spawnPos.r},${cl.spawnPos.c}`, {
            color: cl.color,
            special: cl.spawnSpecial,
          });
        }
      });

      const { toClear, effects } = this.engine.expandSpecialClears(initialCoords);
      this._triggerEffects(effects);
      this.sound.playMatch(this.engine.combo, maxClusterLen);

      const centerPos = clusters[0].spawnPos;
      await this._clearCellSet(toClear, spawnMap, centerPos, 1);

      // Callout banner on juicy combos!
      if (this.engine.combo >= 2 && this.engine.combo < CALLOUTS.length) {
        const phrase = CALLOUTS[this.engine.combo];
        this._showCallout(phrase);
        if (this.engine.combo >= 4) this.sound.speak(phrase);
      } else if (this.engine.combo >= CALLOUTS.length) {
        this._showCallout('LEGENDARY!');
        this.sound.speak('Legendary!');
      }

      this.engine.applyGravityAndRefill();
      this._updateHUD();
      await sleep(265);
    }
  }

  // =====================================
  // Chain-Connect Execution
  // =====================================
  async _executeChain() {
    const chain = this.engine.chain.slice();
    if (chain.length < 3) return;
    this.engine.chain = [];
    this._updateChainBar();

    this.busy = true;
    this.engine.state = 'animating';
    this.engine.movesMade++;
    this.engine.combo = 1;
    if (chain.length > this.engine.bestChain) {
      this.engine.bestChain = chain.length;
    }

    // Check if hypercube included
    const hasHyper = chain.some((p) => this.engine.grid[p.r][p.c]?.special === 'hypercube');
    let chainColor = this.engine.getMostCommonColor();
    for (const p of chain) {
      const g = this.engine.grid[p.r][p.c];
      if (g && g.special !== 'hypercube') {
        chainColor = g.color;
        break;
      }
    }

    const seed = chain.slice();
    if (hasHyper) {
      this.sound.playHypercube();
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const g = this.engine.grid[r][c];
          if (g && g.color === chainColor) seed.push({ r, c });
        }
      }
    }

    const { toClear, effects } = this.engine.expandSpecialClears(seed);
    this._triggerEffects(effects);

    // Forge power-up at the last gem for long chains!
    const last = chain[chain.length - 1];
    const spawnMap = new Map();
    if (chain.length >= 9) {
      spawnMap.set(`${last.r},${last.c}`, { color: chainColor, special: 'hypercube' });
      this._showCallout('PRISM FORGED!');
    } else if (chain.length >= 7) {
      spawnMap.set(`${last.r},${last.c}`, { color: chainColor, special: 'star' });
      this._showCallout('SPECTACULAR!');
      this.sound.speak('Spectacular!');
    } else if (chain.length >= 5) {
      spawnMap.set(`${last.r},${last.c}`, { color: chainColor, special: 'flame' });
      this._showCallout('EXCELLENT!');
    } else if (chain.length >= 4) {
      this._showCallout('GREAT!');
    }

    this.sound.playMatch(Math.min(10, chain.length - 1), chain.length);

    const chainMult = 1 + (chain.length - 3) * 0.32;
    await this._clearCellSet(toClear, spawnMap, last, chainMult);

    this.engine.applyGravityAndRefill();
    await sleep(260);

    this._afterMoveComplete();
  }

  _triggerEffects(effects) {
    let shook = false;
    effects.forEach((ef) => {
      if (ef.type === 'flame') {
        this.sound.playFlame();
        this.renderer.spawnShockwave(ef.r, ef.c, '#ff9c38', 2.4);
        if (!shook) {
          this.renderer.shake(8, 0.25);
          shook = true;
        }
      } else if (ef.type === 'star') {
        this.sound.playStar();
        this.renderer.spawnStarBeams(ef.r, ef.c, 1);
        if (!shook) {
          this.renderer.shake(9, 0.28);
          shook = true;
        }
      } else if (ef.type === 'hypercube') {
        this.sound.playHypercube();
        this.renderer.spawnShockwave(ef.r, ef.c, '#ffffff', 3.5);
      }
    });
  }

  async _clearCellSet(toClear, spawnMap, popupPos, extraMult = 1) {
    let count = 0;
    let timeAdded = 0;

    toClear.forEach((key) => {
      const [r, c] = key.split(',').map(Number);
      const gem = this.engine.grid[r][c];
      if (!gem) return;
      count++;
      this.renderer.spawnGemBurst(r, c, gem.color, gem.special ? 18 : 11);
      if (gem.timeBonus > 0) {
        timeAdded += gem.timeBonus;
        this.engine.timeLeft = Math.min(120, this.engine.timeLeft + gem.timeBonus);
        this.sound.playTimeBonus();
        this.renderer.spawnPopup(r, c, `+${gem.timeBonus}s`, '#7dffb2', 1.25);
      }

      if (spawnMap.has(key)) {
        const sp = spawnMap.get(key);
        const newGem = createGem(sp.color, sp.special);
        newGem.visRow = r;
        newGem.visCol = c;
        newGem.scale = 0.25;
        newGem.flash = 1;
        this.engine.grid[r][c] = newGem;
        this.sound.playPowerCreate();
      } else {
        this.engine.grid[r][c] = null;
      }
    });

    if (count > 0) {
      this.engine.gemsMatched += count;
      const basePts = count * 50 + Math.max(0, count - 3) * 35;
      const comboMult = 1 + Math.max(0, this.engine.combo - 1) * 0.5;
      const levelMult = 1 + (this.engine.level - 1) * 0.15;
      const gained = Math.round(basePts * comboMult * levelMult * extraMult);
      this.engine.score += gained;
      this.engine.levelProgress += gained;

      const label =
        this.engine.combo >= 2
          ? `+${gained.toLocaleString()} x${this.engine.combo}`
          : `+${gained.toLocaleString()}`;
      this.renderer.spawnPopup(
        popupPos.r,
        popupPos.c,
        label,
        this.engine.combo >= 3 ? '#ffe066' : '#ffffff',
        Math.min(1.5, 0.96 + this.engine.combo * 0.1)
      );

      // Level-up check for non-Blitz modes
      if (this.engine.mode !== 'blitz') {
        const lv = this.engine.advanceLevelCheck();
        if (lv.leveledUp) {
          this.sound.playLevelUp();
          this._showCallout(`LEVEL ${lv.level}!`);
          this._showToast(`+${lv.bonus.toLocaleString()} Level Bonus!`, 2600);
          this.sound.speak(`Level ${lv.level}!`);
        }
      }
    }

    this._updateHUD();
    await sleep(95);
  }

  async _afterMoveComplete() {
    // Save progress for resumable modes
    if (this.engine.mode !== 'blitz') {
      this.storage.saveGame(this.engine.mode, this.engine.getSnapshot());
    }

    // Check Blitz time-out finale
    if (this.engine.mode === 'blitz' && this.engine.timeLeft <= 0 && !this.engine.lastChanceDone) {
      await this._runBlitzFinale();
      return;
    }

    // Check available moves
    const hint = this.engine.findBestHint();
    if (!hint) {
      if (this.engine.mode === 'classic') {
        this._triggerGameOver('No more moves left!');
        return;
      } else {
        this._showToast('No moves, shuffling board');
        await sleep(320);
        this.engine.shuffleBoard();
        this.sound.playSwap();
      }
    }

    this.engine.combo = 0;
    this.engine.idleTimer = 0;
    this.engine.state = 'idle';
    this.busy = false;
    this._updateHUD();
  }

  async _runBlitzFinale() {
    this.engine.lastChanceDone = true;
    this.engine.blitzActive = false;
    const specials = this.engine.findSpecialGems();
    if (specials.length > 0) {
      this._showCallout('LAST CHANCE!');
      this.sound.speak('Last chance!');
      await sleep(550);
      const { toClear, effects } = this.engine.expandSpecialClears(specials);
      this._triggerEffects(effects);
      await this._clearCellSet(toClear, new Map(), specials[0], 1.5);
      this.engine.applyGravityAndRefill();
      await sleep(280);
      await this._resolveCascades([]);
    }
    this._triggerGameOver("Time's Up!");
  }

  _triggerGameOver(subtitle) {
    this.engine.state = 'gameover';
    this.busy = false;
    this.storage.clearSave(this.engine.mode);
    this.sound.playGameOver();

    const result = this.storage.recordScore(this.engine.mode, this.engine.score, {
      level: this.engine.level,
      bestCombo: this.engine.bestCombo,
      bestChain: this.engine.bestChain,
    });

    if (result.isNewRecord) {
      this.sound.playLevelUp();
      this.sound.speak('New high score!');
    }

    document.getElementById('goRecordBadge').classList.toggle('hidden', !result.isNewRecord);
    document.getElementById('goTitle').textContent = result.isNewRecord ? 'New top score' : 'Game over';
    document.getElementById('goSubtitle').textContent = subtitle;
    document.getElementById('goScore').textContent = Math.round(this.engine.score).toLocaleString();
    document.getElementById('goLevel').textContent =
      this.engine.mode === 'chain' ? this.engine.bestChain : this.engine.level;
    document.getElementById('goLevelLabel').textContent =
      this.engine.mode === 'chain' ? 'Best chain' : 'Level';
    document.getElementById('goBestCombo').textContent = `x${this.engine.bestCombo}`;
    document.getElementById('goGems').textContent = this.engine.gemsMatched.toLocaleString();

    this._updateHUD();
    this.elGameOverOverlay.classList.remove('hidden');
  }

  // =====================================
  // Main 60fps Animation Loop
  // =====================================
  _loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    // Living background runs on menu AND in-game
    this.renderer.renderBackground(this.bgCanvas, dt);

    if (this.inGame) {
      // Blitz countdown & periodic +5s Time Gem spawn
      if (this.engine.mode === 'blitz' && this.engine.blitzActive && this.engine.state !== 'gameover') {
        this.engine.timeLeft = Math.max(0, this.engine.timeLeft - dt);
        const ceilSec = Math.ceil(this.engine.timeLeft);
        if (ceilSec !== this.lastSecondTick) {
          this.lastSecondTick = ceilSec;
          this._updateHUD();
          if (ceilSec <= 5 && ceilSec > 0) this.sound.playClickTick();
        }
        this.engine.timeGemCooldown -= dt;
        if (this.engine.timeGemCooldown <= 0) {
          this.engine.timeGemCooldown = 16 + Math.random() * 8;
          this.engine.maybeSpawnTimeGem();
        }
        if (this.engine.timeLeft <= 0 && !this.busy && !this.engine.lastChanceDone) {
          this.busy = true;
          this._runBlitzFinale();
        }
      }

      // Smart Auto-Hint after inactivity
      if (this.engine.state === 'idle' && !this.busy && !this.engine.hint) {
        this.engine.idleTimer += dt;
        const delay = this.storage.getSettings().hintDelaySec || 4.5;
        if (this.engine.idleTimer >= delay) {
          this.engine.hint = this.engine.findBestHint();
        }
      }

      // Smooth spring animation of every gem towards its grid slot
      const lerpSpeed = 14.5;
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const g = this.engine.grid[r][c];
          if (!g) continue;
          g.visRow += (r - g.visRow) * Math.min(1, dt * lerpSpeed);
          g.visCol += (c - g.visCol) * Math.min(1, dt * lerpSpeed);
          if (Math.abs(g.visRow - r) < 0.005) g.visRow = r;
          if (Math.abs(g.visCol - c) < 0.005) g.visCol = c;
          g.scale += (1 - g.scale) * Math.min(1, dt * 11);
          g.flash = Math.max(0, g.flash - dt * 3.2);
        }
      }

      this.renderer.updateEffects(dt);
      this.renderer.render(
        this.engine,
        this.hoverCell,
        this.isDragging && this.dragChainMode ? this.pointerPos : null
      );
    }

    requestAnimationFrame((t) => this._loop(t));
  }
}

// Boot the game
window.addEventListener('DOMContentLoaded', () => {
  new CrownJewelsApp();
});

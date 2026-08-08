(function() {
  'use strict';

  // ==================== CONFIG ====================
  var CONFIG = {
    appName: '反射神経テスター',
    storageKey: 'mdg_reflex_tap_best_ms',
  };

  var ROUND_TOTAL = 5;
  var MIN_WAIT_MS = 1200;
  var MAX_WAIT_MS = 3600;
  var EARLY_FLASH_MS = 900;
  var CAUGHT_FLASH_MS = 750;

  // ==================== STATE ====================
  var state = {
    currentScreen: null,
    bestMs: null, // all-time best (localStorage), null if never set
  };

  // Runtime state for the round currently in progress.
  var game = {
    phase: 'idle', // 'idle' | 'waiting' | 'go' | 'early' | 'caught'
    round: 1,
    times: [],
    goStartTs: 0,
    timeoutId: null,
  };

  // ==================== DOM REFS ====================
  var screens = {};
  var els = {};

  function collectScreens() {
    document.querySelectorAll('.screen').forEach(function(s) {
      if (s.id) screens[s.id] = s;
    });
  }

  function cacheEls() {
    els.bestBadge = document.getElementById('best-badge');

    els.roundIndex = document.getElementById('round-index');
    els.roundTotal = document.getElementById('round-total');
    els.bestMini = document.getElementById('best-mini');
    els.tapZone = document.getElementById('tap-zone');
    els.tapZoneText = document.getElementById('tap-zone-text');

    els.resultAvg = document.getElementById('result-avg');
    els.resultBest = document.getElementById('result-best');
    els.resultList = document.getElementById('result-list');
    els.newBestBadge = document.getElementById('new-best-badge');
  }

  // ==================== NAVIGATION ====================
  function navigateTo(screenId) {
    Object.keys(screens).forEach(function(id) {
      screens[id].classList.toggle('hidden', id !== screenId);
    });
    state.currentScreen = screenId;
    onScreenEnter(screenId);
    focusFirst(screens[screenId]);
  }

  function onScreenEnter(screenId) {
    if (screenId === 'title') {
      stopRound();
      renderBestBadge();
    }
  }

  // ==================== FOCUS MANAGEMENT ====================
  function focusFirst(container) {
    if (!container) return;
    var el = container.querySelector('.focusable:not([disabled]):not(.hidden)');
    if (el) el.focus();
  }

  function moveFocus(direction) {
    var container = screens[state.currentScreen];
    if (!container) return;

    var focusables = Array.prototype.slice.call(
      container.querySelectorAll('.focusable:not([disabled]):not(.hidden)')
    );
    if (focusables.length === 0) return;

    var current = document.activeElement;
    var idx = focusables.indexOf(current);

    if (idx === -1) {
      focusFirst(container);
      return;
    }

    var nextIdx;
    if (direction === 'up' || direction === 'left') {
      nextIdx = idx > 0 ? idx - 1 : focusables.length - 1;
    } else {
      nextIdx = idx < focusables.length - 1 ? idx + 1 : 0;
    }
    focusables[nextIdx].focus();
  }

  // ==================== FORMATTING ====================
  function formatMs(ms) {
    return Math.round(ms) + 'ms';
  }

  // ==================== BEST SCORE (localStorage) ====================
  function loadBest() {
    try {
      var saved = localStorage.getItem(CONFIG.storageKey);
      var n = saved != null ? Number(saved) : NaN;
      return isFinite(n) && n > 0 ? n : null;
    } catch (e) {
      console.error('[Storage] load error', e);
      return null;
    }
  }

  function saveBestIfBetter(ms) {
    if (state.bestMs === null || ms < state.bestMs) {
      state.bestMs = ms;
      try {
        localStorage.setItem(CONFIG.storageKey, String(ms));
      } catch (e) {
        console.error('[Storage] save error', e);
      }
      return true;
    }
    return false;
  }

  function renderBestBadge() {
    els.bestBadge.textContent = '自己ベスト: ' + (state.bestMs !== null ? formatMs(state.bestMs) : '--');
  }

  function renderBestMini() {
    els.bestMini.textContent = state.bestMs !== null ? '自己ベスト ' + formatMs(state.bestMs) : '';
  }

  // ==================== GAME ENGINE ====================
  // Countdown-free by design: each round schedules a single random-delay
  // setTimeout for the "go" flash, and every timeout is cleared whenever the
  // round is interrupted (quit / navigate away), so nothing fires on a
  // screen the player has already left.

  function stopRound() {
    if (game.timeoutId) {
      clearTimeout(game.timeoutId);
      game.timeoutId = null;
    }
    game.phase = 'idle';
  }

  function startGame() {
    game.round = 1;
    game.times = [];
    navigateTo('round');
    startRound();
  }

  function startRound() {
    renderRoundMeta();
    setZonePhase('wait', 'まて&#8230;');
    game.phase = 'waiting';
    var wait = MIN_WAIT_MS + Math.random() * (MAX_WAIT_MS - MIN_WAIT_MS);
    game.timeoutId = setTimeout(goPhase, wait);
  }

  function goPhase() {
    if (game.phase !== 'waiting') return; // stale timer safety
    game.timeoutId = null;
    game.phase = 'go';
    game.goStartTs = performance.now();
    setZonePhase('go', 'いま&#65281;');
  }

  function handleTap() {
    if (game.phase === 'waiting') {
      registerEarly();
    } else if (game.phase === 'go') {
      registerCatch();
    }
    // 'early' / 'caught' / 'idle': ignore taps until the auto-advance fires
  }

  function registerEarly() {
    clearTimeout(game.timeoutId);
    game.timeoutId = null;
    game.phase = 'early';
    setZonePhase('early', 'はやい&#65281;<br>やりなおし');
    game.timeoutId = setTimeout(function() {
      game.timeoutId = null;
      startRound(); // retry the same round, no time recorded
    }, EARLY_FLASH_MS);
  }

  function registerCatch() {
    var reaction = performance.now() - game.goStartTs;
    game.times.push(reaction);
    game.phase = 'caught';
    setZonePhase('caught', formatMs(reaction));
    game.timeoutId = setTimeout(function() {
      game.timeoutId = null;
      if (game.round >= ROUND_TOTAL) {
        finishGame();
      } else {
        game.round += 1;
        startRound();
      }
    }, CAUGHT_FLASH_MS);
  }

  function quitGame() {
    stopRound();
    navigateTo('title');
  }

  function finishGame() {
    stopRound();
    renderResult();
    navigateTo('result');
  }

  // ==================== ROUND SCREEN RENDERING ====================
  function renderRoundMeta() {
    els.roundIndex.textContent = String(game.round);
    els.roundTotal.textContent = String(ROUND_TOTAL);
    renderBestMini();
  }

  function setZonePhase(phase, html) {
    els.tapZone.classList.remove('phase-wait', 'phase-go', 'phase-early', 'phase-caught');
    els.tapZone.classList.add('phase-' + phase);
    els.tapZoneText.innerHTML = html;
  }

  // ==================== RESULT SCREEN RENDERING ====================
  function renderResult() {
    var times = game.times;
    var sum = times.reduce(function(a, b) { return a + b; }, 0);
    var avg = times.length ? sum / times.length : 0;
    var best = times.length ? Math.min.apply(Math, times) : 0;

    els.resultAvg.textContent = formatMs(avg);
    els.resultBest.textContent = formatMs(best);

    els.resultList.innerHTML = '';
    times.forEach(function(t, i) {
      var row = document.createElement('div');
      row.className = 'result-list-row';
      row.innerHTML = '<span>' + (i + 1) + '回目</span><span class="val">' + formatMs(t) + '</span>';
      els.resultList.appendChild(row);
    });

    var improved = saveBestIfBetter(best);
    els.newBestBadge.classList.toggle('hidden', !improved);
  }

  // ==================== ACTION HANDLING ====================
  function handleAction(action) {
    switch (action) {
      case 'start-game': startGame(); break;
      case 'tap': handleTap(); break;
      case 'quit-game': quitGame(); break;
      case 'restart-game': startGame(); break;
      case 'back-to-title': navigateTo('title'); break;
      default:
        console.log('[Action] unhandled:', action);
    }
  }

  // PC-testing convenience only — the glasses have no back gesture, so every
  // screen also exposes an in-UI focusable "もどる/やめる" option.
  function handleEscape() {
    if (state.currentScreen === 'round') {
      quitGame();
    } else if (state.currentScreen === 'result') {
      navigateTo('title');
    }
  }

  // ==================== EVENT LISTENERS ====================
  function setupEvents() {
    document.addEventListener('click', function(e) {
      var el = e.target.closest('[data-action]');
      if (el) handleAction(el.dataset.action);
    });

    document.addEventListener('keydown', function(e) {
      switch (e.key) {
        case 'ArrowUp':
          moveFocus('up');
          e.preventDefault();
          break;
        case 'ArrowDown':
          moveFocus('down');
          e.preventDefault();
          break;
        case 'ArrowLeft':
          moveFocus('left');
          e.preventDefault();
          break;
        case 'ArrowRight':
          moveFocus('right');
          e.preventDefault();
          break;
        case 'Enter':
          if (document.activeElement && document.activeElement.classList.contains('focusable')) {
            document.activeElement.click();
          }
          e.preventDefault();
          break;
        case 'Escape':
          handleEscape();
          e.preventDefault();
          break;
      }
    });
  }

  // ==================== INITIALIZATION ====================
  function init() {
    collectScreens();
    cacheEls();
    setupEvents();

    state.bestMs = loadBest();
    renderBestBadge();
    navigateTo('title');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

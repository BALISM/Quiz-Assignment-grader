/* ==========================================================================
   Quiz Grader — Theme Switcher
   ========================================================================== */

(function () {
  const STORAGE_KEY = 'quiz-grader-theme';
  const DEFAULT_THEME = 'dark';

  const themes = [
    {
      id: 'dark',
      name: 'Aurora Dark',
      emoji: '🌑',
      swatches: ['#060509', '#ff4e7e', '#00f0ff', '#ffb03a'],
    },
    {
      id: 'light',
      name: 'Soft Light',
      emoji: '☀️',
      swatches: ['#f0eef8', '#e63976', '#0090b0', '#d48a00'],
    },
    {
      id: 'ocean',
      name: 'Ocean Breeze',
      emoji: '🌊',
      swatches: ['#0a192f', '#f97583', '#64ffda', '#ffcb6b'],
    },
  ];

  // ── Apply theme ──────────────────────────────────────────────────────────
  function applyTheme(id) {
    document.documentElement.setAttribute('data-theme', id);
    localStorage.setItem(STORAGE_KEY, id);
    // Update active state on all cards
    document.querySelectorAll('.theme-card').forEach((card) => {
      card.classList.toggle('theme-card--active', card.dataset.themeId === id);
    });
  }

  // ── Build the floating UI ────────────────────────────────────────────────
  function buildUI() {
    const wrapper = document.createElement('div');
    wrapper.className = 'theme-switcher';
    wrapper.id = 'themeSwitcher';
    wrapper.innerHTML = `
      <button class="theme-trigger" id="themeTrigger" aria-label="Switch theme" title="Switch theme">
        <span class="theme-trigger__icon">🎨</span>
      </button>
      <div class="theme-popup" id="themePopup" aria-hidden="true">
        <div class="theme-popup__header">
          <span class="theme-popup__title">Choose Theme</span>
          <button class="theme-popup__close" id="themePopupClose" aria-label="Close">✕</button>
        </div>
        <div class="theme-cards" id="themeCards"></div>
      </div>
    `;
    document.body.appendChild(wrapper);

    // Populate theme cards
    const container = wrapper.querySelector('#themeCards');
    themes.forEach((t) => {
      const card = document.createElement('button');
      card.className = 'theme-card';
      card.dataset.themeId = t.id;
      card.innerHTML = `
        <div class="theme-card__swatches">
          ${t.swatches.map((c) => `<span style="background:${c}"></span>`).join('')}
        </div>
        <div class="theme-card__info">
          <span class="theme-card__emoji">${t.emoji}</span>
          <span class="theme-card__name">${t.name}</span>
        </div>
        <span class="theme-card__check">✓</span>
      `;
      card.addEventListener('click', () => {
        applyTheme(t.id);
      });
      container.appendChild(card);
    });

    // Trigger open/close
    const trigger = wrapper.querySelector('#themeTrigger');
    const popup = wrapper.querySelector('#themePopup');
    const closeBtn = wrapper.querySelector('#themePopupClose');

    function openPopup() {
      popup.classList.add('theme-popup--open');
      popup.setAttribute('aria-hidden', 'false');
      trigger.classList.add('theme-trigger--active');
    }
    function closePopup() {
      popup.classList.remove('theme-popup--open');
      popup.setAttribute('aria-hidden', 'true');
      trigger.classList.remove('theme-trigger--active');
    }

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      popup.classList.contains('theme-popup--open') ? closePopup() : openPopup();
    });
    closeBtn.addEventListener('click', closePopup);

    document.addEventListener('click', (e) => {
      if (!wrapper.contains(e.target)) closePopup();
    });
  }

  // ── Init ─────────────────────────────────────────────────────────────────
  function init() {
    const saved = localStorage.getItem(STORAGE_KEY) || DEFAULT_THEME;
    buildUI();
    applyTheme(saved);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

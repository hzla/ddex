/* Interface helpers:
   - Settings (the gear in the sidebar's title bar): Gen 5 or Classic interface, saved in
     localStorage "gen5ui". Both looks share the row and entry layout (rows.css, entry.css);
     only the skin (gen5.css, scoped under html.gen5ui) changes.
   - single-pane mode under 720px: the list keeps its scroll position while an entry
     is open, entries open at the top, and the entry's back button names the list. */
;(function () {
  "use strict";

  var SINGLE_PANE_QUERY = "(max-width: 719.98px)";

  function isSinglePane() {
    if (document.documentElement.classList.contains("ddex-calc-modal")) return false;
    return !!(window.matchMedia && window.matchMedia(SINGLE_PANE_QUERY).matches);
  }

  /* ---------- Interface: Gen 5 or Classic ---------- */
  function isGen5On() {
    return document.documentElement.classList.contains("gen5ui");
  }

  function setGen5(on) {
    document.documentElement.classList.toggle("gen5ui", !!on);
    try {
      localStorage.setItem("gen5ui", on ? "1" : "0");
    } catch (error) {}
    syncSettings();
    followButton();
  }

  /* ---------- Settings panel ---------- */
  var SETTINGS_ID = "ddex-settings";
  var settingsButton = null;

  function settingsPanel() {
    return document.getElementById(SETTINGS_ID);
  }

  function renderSettingsPanel() {
    var panel = document.createElement("div");
    panel.id = SETTINGS_ID;
    panel.className = "ddex-settings";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Settings");
    panel.hidden = true;
    panel.innerHTML =
      '<h2 class="ddex-settings-title">Settings</h2>' +
      '<fieldset class="ddex-settings-field">' +
      "<legend>Interface</legend>" +
      '<div class="ddex-settings-choice">' +
      '<label><input type="radio" name="ddex-interface" value="gen5" /><span>Gen 5</span></label>' +
      '<label><input type="radio" name="ddex-interface" value="classic" /><span>Classic</span></label>' +
      "</div>" +
      "</fieldset>" +
      '<p class="ddex-settings-note">Gen 5 matches the calc’s Unova look. Your choice is saved in this browser.</p>';
    panel.addEventListener("change", function (event) {
      var input = event.target;
      if (input && input.name === "ddex-interface") setGen5(input.value === "gen5");
    });
    document.body.appendChild(panel);
    return panel;
  }

  function syncSettings() {
    var panel = settingsPanel();
    if (!panel) return;
    var value = isGen5On() ? "gen5" : "classic";
    var inputs = panel.querySelectorAll('input[name="ddex-interface"]');
    for (var i = 0; i < inputs.length; i++) inputs[i].checked = inputs[i].value === value;
  }

  function placeSettings(panel, button) {
    var box = button.getBoundingClientRect();
    var width = panel.offsetWidth;
    var left = Math.min(box.right - width, window.innerWidth - width - 8);
    panel.style.left = Math.max(8, left) + "px";
    panel.style.top = box.bottom + 6 + "px";
  }

  function openSettings(button) {
    var panel = settingsPanel() || renderSettingsPanel();
    settingsButton = button;
    syncSettings();
    panel.hidden = false;
    placeSettings(panel, button);
    button.setAttribute("aria-expanded", "true");
    var checked = panel.querySelector("input:checked");
    if (checked) checked.focus({ preventScroll: true });
  }

  function closeSettings(returnFocus) {
    var panel = settingsPanel();
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    if (settingsButton) {
      settingsButton.setAttribute("aria-expanded", "false");
      if (returnFocus && document.body.contains(settingsButton)) settingsButton.focus({ preventScroll: true });
    }
    settingsButton = null;
  }

  // Capture phase: the panels' link handlers stop propagation, and a click on a link should
  // still close the settings.
  document.addEventListener(
    "click",
    function (event) {
      var target = event.target && event.target.closest ? event.target : null;
      if (!target) return;
      var button = target.closest(".ddex-settings-button");
      if (button) {
        event.preventDefault();
        var panel = settingsPanel();
        if (panel && !panel.hidden && settingsButton === button) closeSettings(false);
        else openSettings(button);
        return;
      }
      if (!target.closest("#" + SETTINGS_ID)) closeSettings(false);
    },
    true,
  );
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeSettings(true);
  });
  /* The panel is fixed under the gear: it follows the gear when the page scrolls or resizes
     (switching looks can move it), and closes if the sidebar re-renders without it. */
  function followButton() {
    var panel = settingsPanel();
    if (!panel || panel.hidden || !settingsButton) return;
    if (!document.body.contains(settingsButton)) {
      closeSettings(false);
      return;
    }
    placeSettings(panel, settingsButton);
  }
  window.addEventListener("resize", followButton);
  document.addEventListener("scroll", followButton, true);

  window.DDEX_UI = {
    isGen5On: isGen5On,
    setGen5: setGen5,
    isSinglePane: isSinglePane,
  };

  /* ---------- Single-pane list / entry views ---------- */
  var SECTION_LABELS = {
    "": "Search",
    "pokemon/": "Mons",
    "moves/": "Moves",
    "encounters/": "Areas",
    "more/": "More",
  };

  function sectionLabel(fragment) {
    fragment = String(fragment || "");
    var questionIndex = fragment.indexOf("?");
    if (questionIndex >= 0) fragment = fragment.slice(0, questionIndex);
    if (fragment && fragment.charAt(fragment.length - 1) !== "/") fragment += "/";
    return SECTION_LABELS[fragment] || "Search";
  }

  var layout = window.DDEX_FIXED_LAYOUT;
  var App = layout && layout.PokedexFixedLayoutApp;
  if (App && App.prototype && typeof App.prototype.syncDetailState === "function") {
    var originalSync = App.prototype.syncDetailState;
    var listScroll = 0;
    var lastEntry = "";

    App.prototype.syncDetailState = function () {
      var shell = this.shell;
      var hadDetail = !!(shell && shell.classList.contains("ddex-has-detail"));
      var hasDetail = !!this.currentContentFragment;
      var single = isSinglePane();
      if (single && !hadDetail && hasDetail) {
        listScroll = window.scrollY || window.pageYOffset || 0;
      }
      var result = originalSync.apply(this, arguments);
      if (single) {
        if (hasDetail && (!hadDetail || this.currentContentFragment !== lastEntry)) {
          window.scrollTo(0, 0);
        } else if (hadDetail && !hasDetail) {
          window.scrollTo(0, listScroll);
        }
      }
      lastEntry = this.currentContentFragment || "";
      return result;
    };
  }

  /* Search results render in batches as their panel scrolls. With one pane the page scrolls
     instead, so measure against the window and listen to its scroll. */
  var SearchClass = window.BattleSearch;
  if (SearchClass && SearchClass.prototype && typeof SearchClass.prototype.updateScroll === "function") {
    var originalUpdateScroll = SearchClass.prototype.updateScroll;
    SearchClass.prototype.updateScroll = function () {
      var viewport = this.$viewport;
      if (isSinglePane() && viewport && viewport[0] !== window && window.jQuery) {
        this.$viewport = window.jQuery(window);
        try {
          return originalUpdateScroll.apply(this, arguments);
        } finally {
          this.$viewport = viewport;
        }
      }
      return originalUpdateScroll.apply(this, arguments);
    };

    var scrollQueued = false;
    window.addEventListener("scroll", function () {
      if (scrollQueued || !isSinglePane()) return;
      scrollQueued = true;
      window.requestAnimationFrame(function () {
        scrollQueued = false;
        var app = window.pokedex;
        if (!app) return;
        if (app.shell && app.shell.classList.contains("ddex-has-detail")) {
          // Long entry lists (who learns a move, encounter tables) render rows near their
          // panel's scroll position; the panel is as tall as its content here, so one
          // update renders the rest.
          var panel = app.contentPanel;
          if (panel && typeof panel.renderUpdateDistribution === "function" && panel.$chart) {
            panel.renderUpdateDistribution();
          }
          return;
        }
        var search = app.sidebarPanel && app.sidebarPanel.search;
        if (search && typeof search.updateScroll === "function") {
          search.updateScroll();
        }
      });
    }, { passive: true });
  }

  /* Pokémon page: Info / Moves tabs, shown by entry.css when the entry pane is under 900px. */
  var detailLayout = window.DDEX_DETAIL_LAYOUT;
  if (detailLayout && typeof detailLayout.applyPokemonLayout === "function") {
    var originalPokemonLayout = detailLayout.applyPokemonLayout;
    detailLayout.applyPokemonLayout = function (panel) {
      var result = originalPokemonLayout.apply(this, arguments);
      var body = panel && panel.$ && panel.$(".pfx-body")[0];
      var shell = body && body.querySelector(".ddex-detail-shell");
      if (!shell || shell.previousElementSibling && shell.previousElementSibling.classList.contains("ddex-pk-tabs")) {
        return result;
      }
      // Title (and the single-pane back button) go above the tabs so they stay visible on
      // both tabs, and the title spans both columns on wide screens.
      var primary = shell.querySelector(".ddex-detail-primary");
      var title = primary && primary.querySelector(":scope > h1");
      var back = primary && primary.querySelector(":scope > .pfx-backbutton");
      if (back) shell.parentNode.insertBefore(back, shell);
      if (title) shell.parentNode.insertBefore(title, shell);
      var tab = (panel && panel.ddexPkTab) || "info";
      shell.setAttribute("data-pk-tab", tab);
      var tabs = document.createElement("ul");
      tabs.className = "ddex-pk-tabs";
      tabs.setAttribute("aria-label", "Sections");
      tabs.innerHTML =
        '<li><button type="button" class="button nav-first" value="info">Info</button></li>' +
        '<li><button type="button" class="button nav-last" value="moves">Moves</button></li>';
      var sync = function () {
        var current = shell.getAttribute("data-pk-tab");
        var buttons = tabs.querySelectorAll("button");
        for (var i = 0; i < buttons.length; i++) {
          var on = buttons[i].value === current;
          buttons[i].classList.toggle("cur", on);
          buttons[i].setAttribute("aria-pressed", on ? "true" : "false");
        }
      };
      tabs.addEventListener("click", function (event) {
        var button = event.target && event.target.closest ? event.target.closest("button") : null;
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        shell.setAttribute("data-pk-tab", button.value);
        if (panel) panel.ddexPkTab = button.value;
        sync();
        if (isSinglePane()) window.scrollTo(0, 0);
      });
      sync();
      shell.parentNode.insertBefore(tabs, shell);
      return result;
    };
  }

  var ResultPanel = window.PokedexResultPanel;
  if (ResultPanel && ResultPanel.prototype && typeof ResultPanel.prototype.updateBackButton === "function") {
    var originalUpdateBack = ResultPanel.prototype.updateBackButton;
    ResultPanel.prototype.updateBackButton = function () {
      var result = originalUpdateBack.apply(this, arguments);
      var backButton = this.$ && this.$(".pfx-backbutton").first();
      if (backButton && backButton.length) {
        var label = sectionLabel(this.app && this.app.currentSidebarFragment);
        backButton.html('<i class="fa fa-chevron-left" aria-hidden="true"></i> ' + label);
      }
      return result;
    };
  }
})();

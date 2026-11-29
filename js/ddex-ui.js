/* Interface helpers shared by both looks:
   - the Gen 5 interface switch (More panel), saved in localStorage "gen5ui";
   - single-pane mode under 720px: the list keeps its scroll position while an entry
     is open, entries open at the top, and the entry's back button names the list. */
;(function () {
  "use strict";

  var SINGLE_PANE_QUERY = "(max-width: 719.98px)";

  function isSinglePane() {
    if (document.documentElement.classList.contains("ddex-calc-modal")) return false;
    return !!(window.matchMedia && window.matchMedia(SINGLE_PANE_QUERY).matches);
  }

  /* ---------- Gen 5 interface switch ---------- */
  function isGen5On() {
    return document.documentElement.classList.contains("gen5ui");
  }

  function setGen5(on) {
    document.documentElement.classList.toggle("gen5ui", !!on);
    try {
      localStorage.setItem("gen5ui", on ? "1" : "0");
    } catch (error) {}
    syncGen5Toggles();
  }

  function syncGen5Toggles() {
    var on = isGen5On();
    var buttons = document.querySelectorAll(".ddex-gen5-toggle");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-pressed", on ? "true" : "false");
      buttons[i].textContent = on ? "Gen 5 interface: on" : "Gen 5 interface: off";
    }
  }

  document.addEventListener("click", function (event) {
    var target = event.target && event.target.closest ? event.target.closest(".ddex-gen5-toggle") : null;
    if (!target) return;
    event.preventDefault();
    setGen5(!isGen5On());
  });

  window.DDEX_UI = {
    isGen5On: isGen5On,
    setGen5: setGen5,
    syncGen5Toggles: syncGen5Toggles,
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

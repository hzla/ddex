/**
 * Search
 *
 * Basically just an improved version of utilichart
 *
 * Dependencies: jQuery, battledata, search-index
 * Optional dependencies: pokedex, moves, items, abilities
 *
 * @author Guangcong Luo <guangcongluo@gmail.com>
 */

(function (exports, $) {
  "use strict";

  function Search(elem, viewport) {
    this.$el = $(elem);
    this.el = this.$el[0];
    this.$viewport = viewport ? $(viewport) : $(window);

    this.urlRoot = "";
    this.q = undefined; // uninitialized
    this.exactMatch = false;

    this.resultSet = null;
    this.filters = null;
    this.sortCol = null;
    this.renderedIndex = 0;
    this.renderingDone = true;
    this.externalFilter = false;
    this.cur = {};
    this.$inputEl = null;
    this.gen = 9;
    this.mod = null;

    this.engine = new DexSearch();
    window.search = this;

    var self = this;
    this.$el.on("click", ".more button", function (e) {
      e.preventDefault();
      self.updateScroll(true);
    });
    this.$el.on("click", ".filter", function (e) {
      e.preventDefault();
      self.removeFilter(e);
      if (self.$inputEl && self.$inputEl[0]) {
        try {
          self.$inputEl[0].focus({ preventScroll: true });
        } catch (error) {
          self.$inputEl.focus();
        }
      }
    });
    this.$el.on("click", ".sortcol", function (e) {
      e.preventDefault();
      e.stopPropagation();
      var sortCol = e.currentTarget.dataset.sort;
      self.engine.toggleSort(sortCol);
      self.sortCol = self.engine.sortCol;
      self.find("");
    });
  }

  Search.prototype.$ = function (query) {
    return this.$el.find(query);
  };

  function withDexBase(path) {
    if (window.DDEXPaths && typeof window.DDEXPaths.withBase === "function") {
      return window.DDEXPaths.withBase(path);
    }
    return path;
  }

  function getRowTypeIcon(type) {
    var typeName =
      window.Dex && Dex.types && typeof Dex.types.get === "function"
        ? Dex.types.get(type).name
        : String(type || "");
    if (!typeName || typeName.toUpperCase() === "UNDEFINED") typeName = "???";
    if (typeName === "???") {
      return (
        "<span class=\"ddex-row-type-icon ddex-row-type-icon-missing\" aria-hidden=\"true\">?</span>"
      );
    }
    return (
      '<img class="ddex-row-type-icon" src="' +
      Dex.escapeHTML(withDexBase("/img/typeicons/" + typeName + ".png")) +
      '" alt="' +
      Dex.escapeHTML(typeName) +
      '" data-type="' +
      Dex.escapeHTML(toID(typeName)) +
      '" />'
    );
  }

  function collectUniqueAbilityEntries(abilities, options) {
    var entries = [];
    var seen = Object.create(null);
    var warningAbilities = options && options.warningAbilities;
    var unreleasedHidden = options && options.unreleasedHidden;
    var orderedKeys = ["0", "1", "H", "S"];

    for (var keyIndex = 0; keyIndex < orderedKeys.length; keyIndex++) {
      var key = orderedKeys[keyIndex];
      var rawAbility = abilities && abilities[key];
      var abilityName = String(rawAbility || "").trim();
      if (!abilityName || abilityName === "-") continue;

      var abilityId = toID(abilityName);
      if (!abilityId || seen[abilityId]) continue;
      seen[abilityId] = true;

      var formattedAbility = Dex.escapeHTML(abilityName);
      if (key === "H") {
        formattedAbility =
          '<em' + (unreleasedHidden ? ' class="unreleasedhacol"' : "") + ">" +
          formattedAbility +
          "</em>";
      } else if (key === "S") {
        formattedAbility = "(" + formattedAbility + ")";
      }

      if (warningAbilities && warningAbilities[abilityId]) {
        formattedAbility =
          '<span class="encounter-warning-text">' + formattedAbility + "</span>";
      }
      entries.push(formattedAbility);
    }

    return entries;
  }

  // One span per ability, so rows can lay them out on one line with separators.
  function joinAbilityEntries(entries) {
    var buf = "";
    for (var i = 0; i < entries.length; i++) {
      buf += '<span class="ddex-ab">' + entries[i] + "</span>";
    }
    return buf;
  }

  // Adds row classes to an attribute string that may already carry class="cur".
  function withRowClass(attrs, className) {
    attrs = attrs || "";
    if (/\sclass="/.test(attrs)) {
      return attrs.replace(/\sclass="/, ' class="' + className + " ");
    }
    return attrs + ' class="' + className + '"';
  }

  function rowTypeId(type) {
    return toID(type || "") || "unknown";
  }

  // Type, category, power, accuracy and PP cells shared by every move row.
  // Accuracy 101 (and true) means the move can't miss, shown as a dash.
  function renderMoveStatCells(move, pp) {
    var accuracy = move.accuracy;
    var accuracyText =
      accuracy && accuracy !== true && Number(accuracy) <= 100 ? accuracy : "&mdash;";
    var power =
      move.category !== "Status" && move.basePower ? move.basePower : "&mdash;";
    return (
      '<span class="col typecol ddex-move-typecol">' +
      getRowTypeIcon(move.type) +
      "</span> " +
      '<span class="col categorycol ddex-move-categorycol">' +
      Dex.getCategoryIcon(move.category) +
      "</span> " +
      '<span class="col labelcol ddex-powercol"><em>Power</em> <span class="ddex-power-value">' +
      power +
      "</span></span> " +
      '<span class="col labelcol ddex-acccol"><em>Acc</em> ' +
      accuracyText +
      "</span> " +
      '<span class="col pplabelcol"><em>PP</em> ' +
      pp +
      "</span> "
    );
  }

  //
  // Search functions
  //

  Search.prototype.find = function (query, firstElem) {
    if (!this.engine.find(query)) return; // nothing changed

    this.exactMatch = this.engine.exactMatch;
    this.q = this.engine.query;
    this.resultSet = this.engine.results;
    if (
      !query &&
      this.engine.typedSearch &&
      this.engine.typedSearch.searchType === "location" &&
      this.resultSet &&
      this.resultSet.length > 1 &&
      typeof getCurrentLocationOrderSpec === "function" &&
      typeof getLocationOrderRank === "function"
    ) {
      var locationOrder = getCurrentLocationOrderSpec();
      if (locationOrder) {
        var headerRows = [];
        var locationRows = [];
        var otherRows = [];
        for (var j = 0; j < this.resultSet.length; j++) {
          var row = this.resultSet[j];
          if (!row) continue;
          if (row[0] === "header") {
            headerRows.push(row);
          } else if (row[0] === "location") {
            locationRows.push(row);
          } else {
            otherRows.push(row);
          }
        }
        locationRows.sort(function (row1, row2) {
          var id1 = row1[1];
          var id2 = row2[1];
          var rank1 = getLocationOrderRank(locationOrder, id1);
          var rank2 = getLocationOrderRank(locationOrder, id2);
          if (rank1 !== null && rank2 !== null && rank1 !== rank2) return rank1 - rank2;
          if (rank1 !== null) return -1;
          if (rank2 !== null) return 1;
          var name1 = BattleLocationdex[id1] && BattleLocationdex[id1].name ? BattleLocationdex[id1].name : id1;
          var name2 = BattleLocationdex[id2] && BattleLocationdex[id2].name ? BattleLocationdex[id2].name : id2;
          return name1.localeCompare(name2);
        });
        this.resultSet = headerRows.concat(locationRows, otherRows);
      }
    }

    if (firstElem) {
      this.resultSet = [[this.engine.typedSearch.searchType, firstElem]].concat(
        this.resultSet,
      );
      if (
        this.resultSet.length > 1 &&
        ["sortpokemon", "sortmove"].includes(this.resultSet[1][0])
      ) {
        var sortRow = this.resultSet[1];
        this.resultSet[1] = this.resultSet[0];
        this.resultSet[0] = sortRow;
      }
    }
    if (this.filters) {
      this.resultSet = [["html", this.getFilterText()]].concat(this.resultSet);
    }

    this.renderedIndex = 0;
    this.renderingDone = false;
    this.updateScroll();
    return true;
  };
  Search.prototype.addFilter = function (node) {
    if (!node.dataset.entry) return false;
    var entry = node.dataset.entry.split("|");
    var result = this.engine.addFilter(entry);
    this.filters = this.engine.filters;
    return result;
  };
  Search.prototype.removeFilter = function (e) {
    var result;
    if (e) {
      result = this.engine.removeFilter(e.currentTarget.value.split(":"));
    } else {
      result = this.engine.removeFilter();
    }
    this.filters = this.engine.filters;
    this.find("");
    return result;
  };
  Search.prototype.getFilterText = function (q) {
    var buf = "<p>Filters: ";
    for (var i = 0; i < this.filters.length; i++) {
      var text = this.filters[i][1];
      if (this.filters[i][0] === "move") text = Dex.moves.get(text).name;
      if (this.filters[i][0] === "pokemon") text = Dex.species.get(text).name;
      buf +=
        '<button class="filter" value="' +
        BattleLog.escapeHTML(this.filters[i].join(":")) +
        '">' +
        text +
        ' <i class="fa fa-times-circle"></i></button> ';
    }
    if (!q)
      buf += '<small style="color: #888">(backspace = delete filter)</small>';
    return buf + "</p>";
  };
  Search.prototype.updateScroll = function (forceAdd) {
    if (this.renderingDone) return;
    var top = this.$viewport.scrollTop();
    var bottom = top + this.$viewport.height();
    var windowHeight = $(window).height();
    var i = this.renderedIndex;
    var finalIndex = Math.floor(bottom / 33) + 1;
    if (!forceAdd && finalIndex <= i) return;
    if (finalIndex < i + 20) finalIndex = i + 20;
    if (bottom - top > windowHeight && !i) finalIndex = 20;
    if (forceAdd && finalIndex > i + 40) finalIndex = i + 40;

    var resultSet = this.resultSet;


    var buf = "";
    while (i < finalIndex) {
      if (!resultSet[i]) {
        this.renderingDone = true;
        break;
      }
      var row = resultSet[i];

      var errorMessage = "";
      var label;
      if ((label = this.engine.filterLabel(row[0]))) {
        errorMessage =
          '<span class="col filtercol"><em>' + label + "</em></span>";
      } else if ((label = this.engine.illegalLabel(row[1]))) {
        errorMessage =
          '<span class="col illegalcol"><em>' + label + "</em></span>";
      }

      var mStart = 0;
      var mEnd = 0;
      if (row.length > 3) {
        mStart = row[2];
        mEnd = row[3];
      }
      buf += this.renderRow(
        row[1],
        row[0],
        mStart,
        mEnd,
        errorMessage,
        row[1] in this.cur ? ' class="cur"' : "",
      );

      i++;
    }
    if (!this.renderedIndex) {
      this.el.innerHTML =
        '<ul class="utilichart" style="height:' +
        resultSet.length * 33 +
        'px">' +
        buf +
        (!this.renderingDone
          ? '<li class="result more"><p><button class="button big">More</button></p></li>'
          : "") +
        "</ul>";
      this.moreVisible = true;
    } else {
      if (this.moreVisible) {
        this.$el.find(".more").remove();
        if (!forceAdd) this.moreVisible = false;
      }
      $(this.el.firstChild).append(
        buf +
          (forceAdd && !this.renderingDone
            ? '<li class="result more"><p><button class="button big">More</button></p></li>'
            : ""),
      );
    }
    if (window.DDEXPaths && typeof window.DDEXPaths.rewriteSubtree === "function") {
      window.DDEXPaths.rewriteSubtree(this.el);
    }
    this.renderedIndex = i;
  };
  Search.prototype.setType = function (qType, format, set, cur) {
    this.engine.setType(qType, format, set);
    this.filters = this.engine.filters;
    this.sortCol = this.engine.sortCol;
    this.cur = cur || {};
    var firstElem;
    for (var id in cur) {
      firstElem = id;
      break;
    }
    this.find("", firstElem);
  };

  /*********************************************************
   * Rendering functions
   *********************************************************/

  // These all have static versions

  Search.prototype.renderRow = function (
    id,
    type,
    matchStart,
    matchLength,
    errorMessage,
    attrs,
  ) {
    // errorMessage = '<span class="col illegalcol"><em>' + errorMessage + '</em></span>';
    switch (type) {
      case "html":
        return '<li class="result">' + id + "</li>";
      case "header":
        return '<li class="result"><h3>' + id + "</h3></li>";
      case "sortpokemon":
        return this.renderPokemonSortRow();
      case "sortmove":
        return this.renderMoveSortRow();
      case "pokemon":
        var pokemon = this.engine.dex.species.get(id);
        return this.renderPokemonRow(
          pokemon,
          matchStart,
          matchLength,
          errorMessage,
          attrs,
        );
      case "location":
        var location = BattleLocationdex[id];

        return this.renderLocationRow(
          location,
          matchStart,
          matchLength,
          errorMessage,
          attrs,
          id,
        );
      case "move":
        var move = this.engine.dex.moves.get(id);
        return this.renderMoveRow(
          move,
          matchStart,
          matchLength,
          errorMessage,
          attrs,
        );
      case "item":
        var item = this.engine.dex.items.get(id);
        return this.renderItemRow(
          item,
          matchStart,
          matchLength,
          errorMessage,
          attrs,
        );
      case "ability":
        var ability = this.engine.dex.abilities.get(id);
        return this.renderAbilityRow(
          ability,
          matchStart,
          matchLength,
          errorMessage,
          attrs,
        );
      case "type":
        var type = { name: id[0].toUpperCase() + id.substr(1) };
        return this.renderTypeRow(type, matchStart, matchLength, errorMessage);
      case "egggroup":
        // very hardcode
        var egName;
        if (id === "humanlike") egName = "Human-Like";
        else if (id === "water1") egName = "Water 1";
        else if (id === "water2") egName = "Water 2";
        else if (id === "water3") egName = "Water 3";
        if (egName) {
          if (matchLength > 5) matchLength++;
        } else {
          egName = id[0].toUpperCase() + id.substr(1);
        }
        var egggroup = { name: egName };
        return this.renderEggGroupRow(
          egggroup,
          matchStart,
          matchLength,
          errorMessage,
        );
      case "tier":
        // very hardcode
        var tierTable = {
          uber: "Uber",
          ou: "OU",
          uu: "UU",
          ru: "RU",
          nu: "NU",
          pu: "PU",
          zu: "ZU",
          nfe: "NFE",
          lc: "LC",
          cap: "CAP",
          caplc: "CAP LC",
          capnfe: "CAP NFE",
          uubl: "UUBL",
          rubl: "RUBL",
          nubl: "NUBL",
          publ: "PUBL",
          zubl: "ZUBL",
        };
        var tier = { name: tierTable[id] };
        return this.renderTierRow(tier, matchStart, matchLength, errorMessage);
      case "category":
        var category = { name: id[0].toUpperCase() + id.substr(1), id: id };
        return this.renderCategoryRow(
          category,
          matchStart,
          matchLength,
          errorMessage,
        );
      case "article":
        var articleTitle =
          (window.BattleArticleTitles && BattleArticleTitles[id]) ||
          id[0].toUpperCase() + id.substr(1);
        var article = { name: articleTitle, id: id };
        return this.renderArticleRow(
          article,
          matchStart,
          matchLength,
          errorMessage,
        );
    }
    return "Error: not found";
  };
  Search.prototype.renderPokemonSortRow = function () {
    var buf = '<li class="result ddex-sort-row"><div class="sortrow ddex-sortrow ddex-sortrow-mon">';
    buf +=
      '<button class="sortcol numsortcol' +
      (!this.sortCol ? " cur" : "") +
      '">' +
      (!this.sortCol ? "Sort: " : this.engine.firstPokemonColumn) +
      "</button>";
    buf +=
      '<button class="sortcol pnamesortcol' +
      (this.sortCol === "name" ? " cur" : "") +
      '" data-sort="name">Name</button>';
    buf +=
      '<button class="sortcol typesortcol' +
      (this.sortCol === "type" ? " cur" : "") +
      '" data-sort="type">Types</button>';
    buf +=
      '<button class="sortcol abilitysortcol' +
      (this.sortCol === "ability" ? " cur" : "") +
      '" data-sort="ability">Abilities</button>';
    buf += '<span class="ddex-stats">';
    buf +=
      '<button class="sortcol statsortcol' +
      (this.sortCol === "hp" ? " cur" : "") +
      '" data-sort="hp">HP</button>';
    buf +=
      '<button class="sortcol statsortcol' +
      (this.sortCol === "atk" ? " cur" : "") +
      '" data-sort="atk">Atk</button>';
    buf +=
      '<button class="sortcol statsortcol' +
      (this.sortCol === "def" ? " cur" : "") +
      '" data-sort="def">Def</button>';
    if (this.engine.dex.gen >= 2) {
      buf +=
        '<button class="sortcol statsortcol' +
        (this.sortCol === "spa" ? " cur" : "") +
        '" data-sort="spa">SpA</button>';
      buf +=
        '<button class="sortcol statsortcol' +
        (this.sortCol === "spd" ? " cur" : "") +
        '" data-sort="spd">SpD</button>';
    } else {
      buf +=
        '<button class="sortcol statsortcol' +
        (this.sortCol === "spa" ? " cur" : "") +
        '" data-sort="spa">Spc</button>';
    }
    buf +=
      '<button class="sortcol statsortcol' +
      (this.sortCol === "spe" ? " cur" : "") +
      '" data-sort="spe">Spe</button>';
    buf += "</span>";
    buf +=
      '<button class="sortcol statsortcol bstsortcol' +
      (this.sortCol === "bst" ? " cur" : "") +
      '" data-sort="bst">BST</button>';
    buf += "</div></li>";
    return buf;
  };
  Search.prototype.renderMoveSortRow = function () {
    var buf = '<li class="result ddex-sort-row"><div class="sortrow ddex-sortrow ddex-sortrow-move">';
    buf +=
      '<button class="sortcol movenamesortcol' +
      (this.sortCol === "name" ? " cur" : "") +
      '" data-sort="name">Name</button>';
    buf +=
      '<button class="sortcol movetypesortcol' +
      (this.sortCol === "type" ? " cur" : "") +
      '" data-sort="type">Type</button>';
    buf +=
      '<button class="sortcol movetypesortcol categorysortcol' +
      (this.sortCol === "category" ? " cur" : "") +
      '" data-sort="category">Cat</button>';
    buf +=
      '<button class="sortcol powersortcol' +
      (this.sortCol === "power" ? " cur" : "") +
      '" data-sort="power">Pow</button>';
    buf +=
      '<button class="sortcol accuracysortcol' +
      (this.sortCol === "accuracy" ? " cur" : "") +
      '" data-sort="accuracy">Acc</button>';
    buf +=
      '<button class="sortcol ppsortcol' +
      (this.sortCol === "pp" ? " cur" : "") +
      '" data-sort="pp">PP</button>';
    buf += "</div></li>";
    return buf;
  };
  Search.prototype.renderPokemonRow = function (
    pokemon,
    matchStart,
    matchLength,
    errorMessage,
    attrs,
  ) {
    if (!attrs) attrs = "";
    if (!pokemon) return '<li class="result">Unrecognized pokemon</li>';
    var id = toID(pokemon.name);
    if (Search.urlRoot)
      attrs +=
        ' href="' + Search.urlRoot + "pokemon/" + id + '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      withRowClass(attrs, "ddex-row ddex-row-mon") +
      ' data-entry="pokemon|' +
      BattleLog.escapeHTML(pokemon.name) +
      '">';

    var tier = pokemon.tier;
    if (tier === "obtainable") {
      // buf += '<span class="col numcol">' + "✅" + "</span> ";
    } else {
      return "";
    }

    // icon
    buf += '<span class="col iconcol">';
    buf += '<span style="' + Dex.getPokemonIcon(pokemon.name) + '"></span>';
    buf += "</span> ";

    // name
    var name = pokemon.name;
    var tagStart = pokemon.forme ? name.length - pokemon.forme.length - 1 : 0;
    if (tagStart) name = name.substr(0, tagStart);
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    if (tagStart) {
      if (matchLength && matchStart + matchLength > tagStart) {
        if (matchStart < tagStart) {
          matchLength -= tagStart - matchStart;
          matchStart = tagStart;
        }
        name +=
          "<small>" +
          pokemon.name.substr(tagStart, matchStart - tagStart) +
          "<b>" +
          pokemon.name.substr(matchStart, matchLength) +
          "</b>" +
          pokemon.name.substr(matchStart + matchLength) +
          "</small>";
      } else {
        name += "<small>" + pokemon.name.substr(tagStart) + "</small>";
      }
    }
    buf += '<span class="col pokemonnamecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    var gen = this.engine ? this.engine.dex.gen : 9;

    // type
    buf += '<span class="col typecol">';
    var types = pokemon.types;
    for (var i = 0; i < types.length; i++) {
      buf += getRowTypeIcon(types[i]);
    }
    buf += "</span> ";

    function renderStackedAbilityColumn(abilities, pokemonData, gen, search) {
      var unreleasedHidden = pokemonData.unreleasedHidden;
      if (unreleasedHidden === "Past" && (search.mod === "natdex" || gen < 8)) {
        unreleasedHidden = false;
      }
      var abilityEntries = collectUniqueAbilityEntries(abilities, {
        unreleasedHidden: unreleasedHidden,
      });

      return (
        '<span class="col abilitycol ddex-stacked-abilitycol">' +
        joinAbilityEntries(abilityEntries) +
        "</span>"
      );
    }

    // abilities
    if (gen >= 3) {
      var abilities = Dex.forGen(gen).species.get(id).abilities;
      buf += renderStackedAbilityColumn(abilities, pokemon, gen, this);
    } else {
      buf += '<span class="col abilitycol ddex-stacked-abilitycol"></span>';
    }

    // base stats
    var stats = pokemon.baseStats;
    buf += '<span class="ddex-stats">';
    buf += '<span class="col statcol"><em>HP</em> ' + stats.hp + "</span>";
    buf += '<span class="col statcol"><em>Atk</em> ' + stats.atk + "</span>";
    buf += '<span class="col statcol"><em>Def</em> ' + stats.def + "</span>";
    if (gen >= 2) {
      buf += '<span class="col statcol"><em>SpA</em> ' + stats.spa + "</span>";
      buf += '<span class="col statcol"><em>SpD</em> ' + stats.spd + "</span>";
    } else {
      buf += '<span class="col statcol"><em>Spc</em> ' + stats.spa + "</span>";
    }
    buf += '<span class="col statcol"><em>Spe</em> ' + stats.spe + "</span>";
    buf += "</span> ";
    var bst = 0;
    for (i in stats) {
      if (i === "spd" && gen === 1) continue;
      bst += stats[i];
    }
    buf += '<span class="col bstcol"><em>BST</em> ' + bst + "</span> ";

    buf += "</a></li>";

    return buf;
  };
  Search.prototype.renderTaggedPokemonRowInner = function (
    pokemon,
    tag,
    errorMessage,
    options,
  ) {
    var attrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "pokemon/" +
        toID(pokemon.name) +
        '" data-target="push"';
    var buf =
      "<a" +
      withRowClass(attrs, "ddex-row ddex-row-mon ddex-row-tag" + (options && options.compact ? " ddex-row-compact" : "")) +
      ' data-entry="pokemon|' +
      BattleLog.escapeHTML(pokemon.name) +
      '">';

    // tag
    buf += '<span class="col tagcol shorttagcol">' + tag + "</span> ";

    // icon
    buf += '<span class="col iconcol">';
    buf += '<span style="' + Dex.getPokemonIcon(pokemon.name) + '"></span>';
    buf += "</span> ";

    // name
    var name = pokemon.name;
    var tagStart = pokemon.forme ? name.length - pokemon.forme.length - 1 : 0;
    if (tagStart)
      name =
        name.substr(0, tagStart) +
        "<small>" +
        pokemon.name.substr(tagStart) +
        "</small>";
    buf += '<span class="col shortpokemonnamecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    // type
    buf += '<span class="col typecol">';
    for (var i = 0; i < pokemon.types.length; i++) {
      buf += getRowTypeIcon(pokemon.types[i]);
    }
    buf += "</span> ";

    if (options && options.compact) {
      buf += "</a>";
      return buf;
    }

    // abilities
    var abilityEntries = collectUniqueAbilityEntries(pokemon.abilities);
    buf += '<span class="ddex-search-detailgroup">';
    buf += '<span class="col abilitycol ddex-stacked-abilitycol">';
    buf += joinAbilityEntries(abilityEntries);
    buf += "</span>";
    buf += "</span>";

    // base stats
    var tagStats = pokemon.baseStats;
    buf += '<span class="ddex-stats">';
    buf += '<span class="col statcol"><em>HP</em> ' + tagStats.hp + "</span>";
    buf += '<span class="col statcol"><em>Atk</em> ' + tagStats.atk + "</span>";
    buf += '<span class="col statcol"><em>Def</em> ' + tagStats.def + "</span>";
    buf += '<span class="col statcol"><em>SpA</em> ' + tagStats.spa + "</span>";
    buf += '<span class="col statcol"><em>SpD</em> ' + tagStats.spd + "</span>";
    buf += '<span class="col statcol"><em>Spe</em> ' + tagStats.spe + "</span>";
    buf += "</span> ";
    var bst = 0;
    for (i in tagStats) bst += tagStats[i];
    buf += '<span class="col bstcol"><em>BST</em> ' + bst + "</span> ";

    buf += "</a>";

    return buf;
  };

  Search.prototype.renderTaggedEncounterRow = function (zone, tag, zoneId) {
    var attrs = "";
    var id = zoneId || toID(zone.name);
    var rowClass = "result";
    var spriteStrip = "";
    var missedToggle = "";
    var hitIndicator = "";
    var nuzlockeService = window.DDEX_NUZLOCKE_BOX;
    if (
      nuzlockeService &&
      typeof nuzlockeService.getLocationSummary === "function"
    ) {
      var locationSummary = nuzlockeService.getLocationSummary(id);
      if (
        locationSummary &&
        locationSummary.speciesEntries &&
        locationSummary.speciesEntries.length
      ) {
        rowClass += " nuzlocke-location-hit";
        spriteStrip =
          '<span class="col typecol nuzlocke-sprite-strip" aria-hidden="true">';
        for (var i = 0; i < locationSummary.speciesEntries.length; i++) {
          var speciesEntry = locationSummary.speciesEntries[i] || {};
          var speciesTemplate = Dex.species.get(speciesEntry.speciesId);
          if (!speciesTemplate || !speciesTemplate.exists) continue;
          spriteStrip +=
            '<span class="picon nuzlocke-picon' +
            (speciesEntry.dead ? " nuzlocke-picon-dead" : "") +
            '" style="' +
            Dex.getPokemonIcon(speciesTemplate.name) +
            '"></span>';
        }
        spriteStrip += "</span> ";
        hitIndicator = this.renderLocationHitIndicator(locationSummary);
      } else if (locationSummary && locationSummary.isMissed) {
        rowClass += " nuzlocke-location-missed";
      }
      if (locationSummary && (locationSummary.canMarkMissed || locationSummary.isMissed)) {
        rowClass += " ddex-location-result-with-toggle";
        missedToggle = this.renderLocationMissedToggle(id, locationSummary);
      }
    }
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "encounters/" +
        id +
        '" data-target="push"';
    var buf =
      '<li class="' + rowClass + '"><a' +
      withRowClass(" " + attrs, "ddex-row ddex-row-loc ddex-row-tag") +
      ' data-entry="encounters|' +
      BattleLog.escapeHTML(zone.name) +
      '">';

    // tag
    buf += '<span class="col tagcol">' + tag + "</span> ";

    // name
    buf +=
      '<span class="col shortmovenamecol ddex-location-search-name">' +
      zone.name +
      hitIndicator +
      "</span> ";

    if (spriteStrip) {
      buf += spriteStrip;
    }

    buf += "</a>";
    if (missedToggle) {
      buf += missedToggle;
    }
    buf += "</li>";

    return buf;
  };

  Search.prototype.renderLocationMissedToggle = function (locationId, locationSummary) {
    if (!locationSummary || (!locationSummary.canMarkMissed && !locationSummary.isMissed)) {
      return "";
    }

    return (
      '<button type="button" class="button ddex-location-missed-toggle' +
      (locationSummary.isMissed ? " active" : "") +
      '" data-location-id="' +
      BattleLog.escapeHTML(locationId) +
      '" aria-pressed="' +
      (locationSummary.isMissed ? "true" : "false") +
      '">' +
      (locationSummary.isMissed ? "Undo" : "Missed") +
      "</button>"
    );
  };

  Search.prototype.renderLocationHitIndicator = function (locationSummary) {
    if (
      !locationSummary ||
      !locationSummary.speciesEntries ||
      !locationSummary.speciesEntries.length
    ) {
      return "";
    }

    return (
      '<span class="ddex-location-hit-check" aria-label="Pokemon caught here" title="Pokemon caught here">' +
      "&#10003;" +
      "</span>"
    );
  };

  Search.prototype.renderTaggedLocationRowInner = function (
    pokemon,
    tag,
    errorMessage,
    options,
  ) {
    options = options || {};
    var attrs = "";
    var extraAttrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "pokemon/" +
        toID(pokemon.name) +
        '" data-target="push"';
    if (Number.isFinite(options.level) && options.level > 0) {
      extraAttrs += ' data-initial-level="' + options.level + '"';
    }
    var buf =
      "<a" +
      withRowClass(attrs, "ddex-row ddex-row-enc") +
      extraAttrs +
      ' data-entry="pokemon|' +
      BattleLog.escapeHTML(pokemon.name) +
      '">';

    // tag
    buf += '<span class="col tagcol shorttagcol">' + tag + "</span> ";

    // icon
    buf += '<span class="col iconcol">';
    buf += '<span style="' + Dex.getPokemonIcon(pokemon.name) + '"></span>';
    buf += "</span> ";

    // name
    var name = pokemon.name;
    var tagStart = pokemon.forme ? name.length - pokemon.forme.length - 1 : 0;
    if (tagStart)
      name =
        name.substr(0, tagStart) +
        "<small>" +
        pokemon.name.substr(tagStart) +
        "</small>";
    buf += '<span class="col shortpokemonnamecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    // type
    buf += '<span class="col typecol">';
    for (var i = 0; i < pokemon.types.length; i++) {
      buf += getRowTypeIcon(pokemon.types[i]);
    }
    buf += "</span> ";

    // abilities
    var warningAbilities = options.warningAbilities || {};
    var abilityEntries = collectUniqueAbilityEntries(pokemon.abilities, {
      warningAbilities: warningAbilities,
    });
    buf += '<span class="ddex-encounter-detailgroup ddex-encounter-abilities-group">';
    buf += '<span class="col abilitycol encounterabilitycol">';
    buf += abilityEntries.length ? joinAbilityEntries(abilityEntries) : "-";
    buf += "</span>";
    buf += "</span>";

    // encounter move snapshot
    var moves = Array.isArray(options.moves) ? options.moves.slice(0, 4) : [];
    var warningMoves = options.warningMoves || {};
    var moveEntries = [];
    for (var moveIndex = 0; moveIndex < moves.length; moveIndex++) {
      var moveEntry = moves[moveIndex];
      var moveName = Dex.escapeHTML(moveEntry.name || "");
      if (warningMoves[moveEntry.id]) {
        moveName = '<span class="encounter-warning-text">' + moveName + "</span>";
      }
      var moveData = Dex.moves.get(moveEntry.id || moveEntry.name || "");
      var moveType = moveEntry.type || (moveData && moveData.exists ? moveData.type : "");
      moveEntries.push(
        '<span class="ddex-enc-move">' +
          (moveType ? getRowTypeIcon(moveType) : "") +
          '<span class="ddex-enc-move-name">' + moveName + "</span>" +
        "</span>",
      );
    }
    buf += '<span class="ddex-encounter-detailgroup ddex-encounter-moves-group">';
    buf += '<span class="col abilitycol encountermovecol">';
    buf += moveEntries.length ? moveEntries.join("") : "-";
    buf += "</span>";
    buf += "</span>";

    buf += "</a>";

    return buf;
  };

  Search.prototype.renderItemRow = function (
    item,
    matchStart,
    matchLength,
    errorMessage,
    attrs,
  ) {
    if (!attrs) attrs = "";
    if (!item) return '<li class="result">Unrecognized item</li>';
    var id = toID(item.name);
    if (Search.urlRoot)
      attrs +=
        ' href="' + Search.urlRoot + "items/" + id + '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      withRowClass(attrs, "ddex-row ddex-row-item") +
      ' data-entry="item|' +
      BattleLog.escapeHTML(item.name) +
      '">';

    // icon
    buf += '<span class="col itemiconcol">';
    buf += '<span style="' + Dex.getItemIcon(item) + '"></span>';
    buf += "</span> ";

    // name
    var name = item.name;
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    buf += '<span class="col namecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    // desc
    buf +=
      '<span class="col itemdesccol">' +
      BattleLog.escapeHTML(item.shortDesc) +
      "</span> ";

    buf += "</a></li>";

    return buf;
  };
  Search.prototype.renderAbilityRow = function (
    ability,
    matchStart,
    matchLength,
    errorMessage,
    attrs,
  ) {
    if (!attrs) attrs = "";
    if (!ability) return '<li class="result">Unrecognized ability</li>';
    var id = toID(ability.name);
    if (Search.urlRoot)
      attrs +=
        ' href="' + Search.urlRoot + "abilities/" + id + '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      withRowClass(attrs, "ddex-row ddex-row-ability") +
      ' data-entry="ability|' +
      BattleLog.escapeHTML(ability.name) +
      '">';

    // name
    var name = ability.name;
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    buf += '<span class="col namecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    buf +=
      '<span class="col abilitydesccol">' +
      BattleLog.escapeHTML(ability.shortDesc) +
      "</span> ";

    buf += "</a></li>";

    return buf;
  };

  Search.prototype.renderLocationRow = function (
    location,
    matchStart,
    matchLength,
    errorMessage,
    attrs,
    locationId,
  ) {
    if (!attrs) attrs = "";
    if (!location) return '<li class="result">Unrecognized location</li>';
    var id = locationId || toID(location.name);
    var rowClass = "result";
    var spriteStrip = "";
    var missedToggle = "";
    var hitIndicator = "";
    var nuzlockeService = window.DDEX_NUZLOCKE_BOX;
    if (
      nuzlockeService &&
      typeof nuzlockeService.getLocationSummary === "function"
    ) {
      var locationSummary = nuzlockeService.getLocationSummary(id);
      if (
        locationSummary &&
        locationSummary.speciesEntries &&
        locationSummary.speciesEntries.length
      ) {
        rowClass += " nuzlocke-location-hit";
        spriteStrip =
          '<span class="col typecol nuzlocke-sprite-strip" aria-hidden="true">';
        for (var i = 0; i < locationSummary.speciesEntries.length; i++) {
          var speciesEntry = locationSummary.speciesEntries[i] || {};
          var speciesTemplate = Dex.species.get(speciesEntry.speciesId);
          if (!speciesTemplate || !speciesTemplate.exists) continue;
          spriteStrip +=
            '<span class="picon nuzlocke-picon' +
            (speciesEntry.dead ? " nuzlocke-picon-dead" : "") +
            '" style="' +
            Dex.getPokemonIcon(speciesTemplate.name) +
            '"></span>';
        }
        spriteStrip += "</span> ";
        hitIndicator = this.renderLocationHitIndicator(locationSummary);
      } else if (locationSummary && locationSummary.isMissed) {
        rowClass += " nuzlocke-location-missed";
      }
      if (locationSummary && (locationSummary.canMarkMissed || locationSummary.isMissed)) {
        rowClass += " ddex-location-result-with-toggle";
        missedToggle = this.renderLocationMissedToggle(id, locationSummary);
      }
    }
    if (Search.urlRoot)
      attrs +=
        ' href="' +
        Search.urlRoot +
        "encounters/" +
        id +
        '" data-target="push"';
    // piggyback off moves
    var buf =
      '<li class="' + rowClass + '"><a' +
      withRowClass(attrs, "ddex-row ddex-row-loc") +
      ' data-entry="move|' +
      BattleLog.escapeHTML(location.name) +
      '">';
    // name
    var name = location.name;
    var tagStart = 0;
    if (tagStart) name = name.substr(0, tagStart);
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    if (tagStart) {
      if (matchLength && matchStart + matchLength > tagStart) {
        if (matchStart < tagStart) {
          matchLength -= tagStart - matchStart;
          matchStart = tagStart;
        }
        name +=
          "<small>" +
          location.name.substr(tagStart, matchStart - tagStart) +
          "<b>" +
          location.name.substr(matchStart, matchLength) +
          "</b>" +
          location.name.substr(matchStart + matchLength) +
          "</small>";
      } else {
        name += "<small>" + location.name.substr(tagStart) + "</small>";
      }
    }
    buf +=
      '<span class="col movenamecol ddex-location-search-name">' +
      name +
      hitIndicator +
      "</span> ";

    // type
    if (spriteStrip) {
      buf += spriteStrip;
    } else {
      buf += '<span class="col typecol">';
      buf += "</span> ";
    }
    buf += "</a>";
    if (missedToggle) {
      buf += missedToggle;
    }
    buf += "</li>";

    return buf;
  };

  Search.prototype.renderMoveRow = function (
    move,
    matchStart,
    matchLength,
    errorMessage,
    attrs,
  ) {
    if (!attrs) attrs = "";
    if (!move) return '<li class="result">Unrecognized move</li>';
    var id = toID(move.name);
    if (Search.urlRoot)
      attrs +=
        ' href="' + Search.urlRoot + "moves/" + id + '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      withRowClass(attrs, "ddex-row ddex-row-move") +
      ' data-type="' + rowTypeId(move.type) + '"' +
      ' data-entry="move|' +
      BattleLog.escapeHTML(move.name) +
      '">';

    // name
    var name = move.name;
    var tagStart = name.substr(0, 12) === "Hidden Power" ? 12 : 0;
    if (tagStart) name = name.substr(0, tagStart);
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    if (tagStart) {
      if (matchLength && matchStart + matchLength > tagStart) {
        if (matchStart < tagStart) {
          matchLength -= tagStart - matchStart;
          matchStart = tagStart;
        }
        name +=
          "<small>" +
          move.name.substr(tagStart, matchStart - tagStart) +
          "<b>" +
          move.name.substr(matchStart, matchLength) +
          "</b>" +
          move.name.substr(matchStart + matchLength) +
          "</small>";
      } else {
        name += "<small>" + move.name.substr(tagStart) + "</small>";
      }
    }
    buf += '<span class="col movenamecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    // type, category, power, accuracy, pp
    var pp = move.pp === 1 || move.noPPBoosts ? move.pp : (move.pp * 8) / 5;
    if (this.engine && this.engine.dex.gen < 3) pp = Math.min(61, pp);
    buf += renderMoveStatCells(move, pp);

    // desc
    buf +=
      '<span class="col movedesccol">' +
      BattleLog.escapeHTML(move.shortDesc) +
      "</span> ";

    buf += "</a></li>";

    return buf;
  };
  Search.prototype.renderMoveRowInner = function (move, errorMessage) {
    var attrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "moves/" +
        toID(move.name) +
        '" data-target="push"';
    var buf =
      "<a" +
      withRowClass(attrs, "ddex-row ddex-row-move") +
      ' data-type="' + rowTypeId(move.type) + '"' +
      ' data-entry="move|' +
      BattleLog.escapeHTML(move.name) +
      '">';

    // name
    var name = move.name;
    var tagStart = name.substr(0, 12) === "Hidden Power" ? 12 : 0;
    if (tagStart)
      name =
        name.substr(0, tagStart) +
        "<small>" +
        move.name.substr(tagStart) +
        "</small>";
    buf += '<span class="col movenamecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    // type, category, power, accuracy, pp
    var pp = move.pp === 1 || move.noPPBoosts ? move.pp : (move.pp * 8) / 5;
    if (this.engine && this.engine.dex.gen < 3) pp = Math.min(61, pp);
    buf += renderMoveStatCells(move, pp);

    // desc
    buf +=
      '<span class="col movedesccol">' +
      BattleLog.escapeHTML(move.shortDesc || move.desc) +
      "</span> ";

    buf += "</a>";

    return buf;
  };

  Search.prototype.renderTaggedMoveRow = function (move, tag, errorMessage, options) {
    if (errorMessage && typeof errorMessage === "object") {
      options = errorMessage;
      errorMessage = null;
    }

    var attrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "moves/" +
        toID(move.name) +
        '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      withRowClass(attrs, "ddex-row ddex-row-move ddex-row-tag") +
      ' data-type="' + rowTypeId(move.type) + '"' +
      ' data-entry="move|' +
      BattleLog.escapeHTML(move.name) +
      '">';

    // tag
    buf += '<span class="col tagcol">' + tag + "</span> ";

    // name
    var name = move.name;
    if (name.substr(0, 12) === "Hidden Power") name = "Hidden Power";
    if (options && options.boldName) name = "<strong>" + name + "</strong>";
    if (options && options.badge) {
      buf +=
        '<span class="col shortmovenamecol ddex-has-move-badge">' +
        name +
        '<span class="ddex-move-badge" title="' +
        BattleLog.escapeHTML(options.badgeTitle || "") +
        '">' +
        BattleLog.escapeHTML(options.badge) +
        "</span></span> ";
    } else {
      buf += '<span class="col shortmovenamecol">' + name + "</span> ";
    }

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    // type, category, power, accuracy, pp
    buf += renderMoveStatCells(move, move.pp !== 1 ? parseInt((move.pp * 8) / 5) : move.pp);

    // desc
    var moveDesc = options && options.hideDescription ? "" : BattleLog.escapeHTML(move.shortDesc || move.desc);
    if (options && options.descPrefix) {
      moveDesc =
        '<span style="color:#B38CFF">' +
        BattleLog.escapeHTML(options.descPrefix) +
        "</span>" +
        (moveDesc ? " " + moveDesc : "");
    }
    buf +=
      '<span class="col movedesccol">' +
      moveDesc +
      "</span> ";

    buf += "</a></li>";

    return buf;
  };

  Search.prototype.renderTypeRow = function (
    type,
    matchStart,
    matchLength,
    errorMessage,
  ) {
    var attrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "types/" +
        toID(type.name) +
        '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      attrs +
      ' data-entry="type|' +
      BattleLog.escapeHTML(type.name) +
      '">';

    // name
    var name = type.name;
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    buf += '<span class="col namecol">' + name + "</span> ";

    // type
    buf += '<span class="col typecol">';
    buf += getRowTypeIcon(type.name);
    buf += "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    buf += "</a></li>";

    return buf;
  };
  Search.prototype.renderCategoryRow = function (
    category,
    matchStart,
    matchLength,
    errorMessage,
  ) {
    var attrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "categories/" +
        category.id +
        '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      attrs +
      ' data-entry="category|' +
      BattleLog.escapeHTML(category.name) +
      '">';

    // name
    var name = category.name;
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    buf += '<span class="col namecol">' + name + "</span> ";

    // category
    buf +=
      '<span class="col typecol">' +
      Dex.getCategoryIcon(category.name) +
      "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    buf += "</a></li>";

    return buf;
  };
  Search.prototype.renderArticleRow = function (
    article,
    matchStart,
    matchLength,
    errorMessage,
  ) {
    var attrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "articles/" +
        article.id +
        '" data-target="push"';
    var isSearchType = article.id === "pokemon" || article.id === "moves";
    if (isSearchType)
      attrs = ' href="' + article.id + '/" data-target="replace"';
    var buf =
      '<li class="result"><a' +
      attrs +
      ' data-entry="article|' +
      BattleLog.escapeHTML(article.name) +
      '">';

    // name
    var name = article.name;
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    buf += '<span class="col namecol">' + name + "</span> ";

    // article
    if (isSearchType) {
      buf += '<span class="col movedesccol">(search type)</span> ';
    } else {
      buf += '<span class="col movedesccol">(article)</span> ';
    }

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    buf += "</a></li>";

    return buf;
  };
  Search.prototype.renderEggGroupRow = function (
    egggroup,
    matchStart,
    matchLength,
    errorMessage,
  ) {
    var attrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "egggroups/" +
        toID(egggroup.name) +
        '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      attrs +
      ' data-entry="egggroup|' +
      BattleLog.escapeHTML(egggroup.name) +
      '">';

    // name
    var name = egggroup.name;
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    buf += '<span class="col namecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    buf += "</a></li>";

    return buf;
  };
  Search.prototype.renderTierRow = function (
    tier,
    matchStart,
    matchLength,
    errorMessage,
  ) {
    var attrs = "";
    if (Search.urlRoot)
      attrs =
        ' href="' +
        Search.urlRoot +
        "tiers/" +
        toID(tier.name) +
        '" data-target="push"';
    var buf =
      '<li class="result"><a' +
      attrs +
      ' data-entry="tier|' +
      BattleLog.escapeHTML(tier.name) +
      '">';

    // name
    var name = tier.name;
    if (matchLength) {
      name =
        name.substr(0, matchStart) +
        "<b>" +
        name.substr(matchStart, matchLength) +
        "</b>" +
        name.substr(matchStart + matchLength);
    }
    buf += '<span class="col namecol">' + name + "</span> ";

    // error
    if (errorMessage) {
      buf += errorMessage + "</a></li>";
      return buf;
    }

    buf += "</a></li>";

    return buf;
  };

  Search.gen = 9;
  Search.renderRow = Search.prototype.renderRow;
  Search.renderPokemonRow = Search.prototype.renderPokemonRow;
  Search.renderTaggedPokemonRowInner =
    Search.prototype.renderTaggedPokemonRowInner;
  Search.renderTaggedLocationRowInner =
    Search.prototype.renderTaggedLocationRowInner;
  Search.renderTaggedEncounterRow = Search.prototype.renderTaggedEncounterRow;
  Search.renderItemRow = Search.prototype.renderItemRow;
  Search.renderAbilityRow = Search.prototype.renderAbilityRow;
  Search.renderMoveRow = Search.prototype.renderMoveRow;
  Search.renderMoveRowInner = Search.prototype.renderMoveRowInner;
  Search.renderTaggedMoveRow = Search.prototype.renderTaggedMoveRow;
  Search.renderTypeRow = Search.prototype.renderTypeRow;
  Search.renderCategoryRow = Search.prototype.renderCategoryRow;
  Search.renderEggGroupRow = Search.prototype.renderEggGroupRow;
  Search.renderTierRow = Search.prototype.renderTierRow;
  // Column labels for lists of moves that have no sort row (a Pokémon's learnset).
  Search.renderMoveListHeader = function (tagLabel) {
    return (
      '<li class="result ddex-sort-row ddex-list-head" aria-hidden="true">' +
      '<div class="sortrow ddex-sortrow ddex-sortrow-move ddex-sortrow-tag">' +
      '<span class="tagsortcol">' + (tagLabel || "Lv") + "</span>" +
      '<span class="movenamesortcol">Move</span>' +
      '<span class="movetypesortcol">Type</span>' +
      '<span class="categorysortcol">Cat</span>' +
      '<span class="powersortcol">Pow</span>' +
      '<span class="accuracysortcol">Acc</span>' +
      '<span class="ppsortcol">PP</span>' +
      '<span class="descsortcol">Description</span>' +
      "</div></li>"
    );
  };

  exports.BattleSearch = Search;
})(window, jQuery);

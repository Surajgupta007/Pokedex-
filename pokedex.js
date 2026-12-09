"use strict";

const API_URL = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 24;
const MAX_POKEMON = 1025;

const TYPE_COLORS = {
  normal: "#9099a1",
  fire: "#ff6b4a",
  water: "#4d90e8",
  electric: "#f6c445",
  grass: "#55b96d",
  ice: "#68c7c9",
  fighting: "#d34b55",
  poison: "#a868c7",
  ground: "#d3a85a",
  flying: "#8397d8",
  psychic: "#f1688d",
  bug: "#91b93e",
  rock: "#b4a064",
  ghost: "#666bb0",
  dragon: "#6d6ad8",
  dark: "#615766",
  steel: "#6594a1",
  fairy: "#e981b2"
};

const GENERATIONS = {
  1: [1, 151],
  2: [152, 251],
  3: [252, 386],
  4: [387, 493],
  5: [494, 649],
  6: [650, 721],
  7: [722, 809],
  8: [810, 905],
  9: [906, 1025]
};

const state = {
  pokemon: [],
  pokemonNames: [],
  displayed: PAGE_SIZE,
  search: "",
  matchedSearchName: "",
  type: "all",
  generation: "all",
  sort: "id-asc",
  view: "all",
  favourites: new Set(readStorage("pokefinder-favourites", [])),
  compare: [],
  loading: false
};

const cache = new Map();

const elements = {
  grid: document.querySelector("#pokemonGrid"),
  searchForm: document.querySelector("#searchForm"),
  searchInput: document.querySelector("#searchInput"),
  searchButton: null,
  typeFilter: document.querySelector("#typeFilter"),
  generationFilter: document.querySelector("#generationFilter"),
  sortFilter: document.querySelector("#sortFilter"),
  resultSummary: document.querySelector("#resultSummary"),
  activeFilter: document.querySelector("#activeFilter"),
  loadMore: document.querySelector("#loadMoreButton"),
  clearFilters: document.querySelector("#clearFiltersButton"),
  emptyState: document.querySelector("#emptyState"),
  emptyReset: document.querySelector("#emptyResetButton"),
  randomButton: document.querySelector("#randomButton"),
  favoriteCount: document.querySelector("#favoriteCount"),
  compareCount: document.querySelector("#compareCount"),
  compareTray: document.querySelector("#compareTray"),
  compareTrayText: document.querySelector("#compareTrayText"),
  compareTrayItems: document.querySelector("#compareTrayItems"),
  compareNow: document.querySelector("#compareNowButton"),
  openCompare: document.querySelector("#openCompareButton"),
  pokemonDialog: document.querySelector("#pokemonDialog"),
  dialogContent: document.querySelector("#dialogContent"),
  compareDialog: document.querySelector("#compareDialog"),
  compareContent: document.querySelector("#compareContent"),
  toastRegion: document.querySelector("#toastRegion"),
  themeButton: document.querySelector("#themeButton"),
  mobileMenuButton: document.querySelector("#mobileMenuButton"),
  navActions: document.querySelector("#navActions")
};

elements.searchButton = elements.searchForm.querySelector("button");

document.addEventListener("DOMContentLoaded", initialise);

async function initialise() {
  applySavedTheme();
  createTypeOptions();
  updateComparisonLabels();
  bindEvents();
  updateCounters();
  showSkeletons();

  try {
    await Promise.all([
      loadPokemonBatch(1, 151),
      loadPokemonNameIndex()
    ]);

    render();
  } catch (error) {
    console.error(error);
    showLoadError(error);
  }
}

function updateComparisonLabels() {
  if (elements.openCompare) {
    const count = elements.openCompare.querySelector(".nav-count");

    elements.openCompare.childNodes.forEach(node => {
      if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
        node.textContent = "1 Vs 1 ";
      }
    });

    if (count) {
      count.textContent = state.compare.length;
    }
  }

  if (elements.compareNow) {
    elements.compareNow.textContent = "Start 1 Vs 1";
  }

  const trayTitle = elements.compareTray?.querySelector("strong");

  if (trayTitle) {
    trayTitle.textContent = "1 Vs 1";
  }
}

function bindEvents() {
  elements.searchForm.addEventListener("submit", handleSearch);
  elements.searchInput.addEventListener("search", handleSearch);
  elements.typeFilter.addEventListener("change", updateFilters);
  elements.generationFilter.addEventListener(
    "change",
    handleGenerationChange
  );
  elements.sortFilter.addEventListener("change", updateFilters);
  elements.loadMore.addEventListener("click", loadMore);
  elements.clearFilters.addEventListener("click", resetFilters);
  elements.emptyReset.addEventListener("click", resetFilters);
  elements.randomButton.addEventListener("click", showRandomPokemon);
  elements.themeButton.addEventListener("click", toggleTheme);
  elements.compareNow.addEventListener("click", handleOpenOneVsOne);
  elements.openCompare.addEventListener("click", handleOpenOneVsOne);

  elements.mobileMenuButton.addEventListener("click", () => {
    const open = elements.navActions.classList.toggle("open");
    elements.mobileMenuButton.setAttribute(
      "aria-expanded",
      String(open)
    );
  });

  document.querySelectorAll("[data-view]").forEach(button => {
    button.addEventListener("click", () => {
      state.view = button.dataset.view;
      state.displayed = PAGE_SIZE;

      document.querySelectorAll("[data-view]").forEach(item => {
        item.classList.toggle("active", item === button);
      });

      closeMobileNavigation();
      render();
    });
  });

  document
    .querySelector("[data-close-dialog]")
    .addEventListener("click", () => {
      elements.pokemonDialog.close();
    });

  document
    .querySelector("[data-close-compare]")
    .addEventListener("click", () => {
      elements.compareDialog.close();
    });

  [elements.pokemonDialog, elements.compareDialog].forEach(dialog => {
    dialog.addEventListener("click", event => {
      if (event.target === dialog) {
        dialog.close();
      }
    });

    dialog.addEventListener("close", () => {
      document.body.classList.remove("dialog-open");
    });
  });
}

async function fetchJSON(url) {
  if (cache.has(url)) {
    return cache.get(url);
  }

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}.`);
  }

  const data = await response.json();
  cache.set(url, data);

  return data;
}

async function loadPokemonNameIndex() {
  if (state.pokemonNames.length) {
    return state.pokemonNames;
  }

  const data = await fetchJSON(
    `${API_URL}/pokemon?limit=${MAX_POKEMON}&offset=0`
  );

  state.pokemonNames = data.results.map((item, index) => ({
    id: index + 1,
    name: item.name,
    normalisedName: normaliseSearchTerm(item.name)
  }));

  return state.pokemonNames;
}

async function getPokemon(identifier) {
  const key = String(identifier).toLowerCase().trim();

  const existing = state.pokemon.find(
    pokemon =>
      pokemon.id === Number(key) ||
      pokemon.name === key
  );

  if (existing) {
    return existing;
  }

  const pokemon = await fetchJSON(
    `${API_URL}/pokemon/${encodeURIComponent(key)}`
  );

  if (!state.pokemon.some(item => item.id === pokemon.id)) {
    state.pokemon.push(pokemon);
    state.pokemon.sort((a, b) => a.id - b.id);
  }

  return pokemon;
}

async function loadPokemonBatch(start, end) {
  if (state.loading) {
    return;
  }

  state.loading = true;
  elements.loadMore.disabled = true;

  try {
    const identifiers = [];

    for (let id = start; id <= Math.min(end, MAX_POKEMON); id += 1) {
      if (!state.pokemon.some(pokemon => pokemon.id === id)) {
        identifiers.push(id);
      }
    }

    const pokemon = await Promise.all(
      identifiers.map(id => fetchJSON(`${API_URL}/pokemon/${id}`))
    );

    state.pokemon.push(...pokemon);
    state.pokemon.sort((a, b) => a.id - b.id);
  } finally {
    state.loading = false;
    elements.loadMore.disabled = false;
  }
}

function createTypeOptions() {
  Object.keys(TYPE_COLORS).forEach(type => {
    const option = document.createElement("option");
    option.value = type;
    option.textContent = capitalise(type);
    elements.typeFilter.append(option);
  });
}

async function handleSearch(event) {
  if (event && typeof event.preventDefault === "function") {
    event.preventDefault();
  }

  const originalQuery = elements.searchInput.value.trim();

  if (!originalQuery) {
    state.search = "";
    state.matchedSearchName = "";
    state.displayed = PAGE_SIZE;
    render();
    return;
  }

  const numericQuery = originalQuery.replace("#", "").trim();

  if (/^\d+$/.test(numericQuery)) {
    const id = Number(numericQuery);

    if (id < 1 || id > MAX_POKEMON) {
      showToast(
        `Enter a Pokédex number from 1 to ${MAX_POKEMON}.`
      );
      return;
    }

    await runResolvedSearch(id, originalQuery);
    return;
  }

  setSearchLoading(true);

  try {
    await loadPokemonNameIndex();

    const matches = await findClosestPokemonNames(originalQuery, 5);

    if (!matches.length) {
      showToast("No similar Pokémon name was found.");
      return;
    }

    const bestMatch = matches[0];

    await runResolvedSearch(bestMatch.id, originalQuery);

    const normalisedOriginal = normaliseSearchTerm(originalQuery);

    if (normalisedOriginal !== bestMatch.normalisedName) {
      showToast(
        `Showing ${formatName(bestMatch.name)} for “${originalQuery}”.`
      );
    }
  } catch (error) {
    console.error(error);
    showToast("The Pokémon search could not be completed.");
  } finally {
    setSearchLoading(false);
  }
}

function setSearchLoading(isLoading) {
  if (!elements.searchButton) {
    return;
  }

  elements.searchButton.disabled = isLoading;
  elements.searchButton.textContent = isLoading
    ? "Searching..."
    : "Search";

  elements.searchInput.disabled = isLoading;
}

async function runResolvedSearch(identifier, originalQuery) {
  try {
    const pokemon = await getPokemon(identifier);

    state.search = pokemon.name;
    state.matchedSearchName = originalQuery;
    state.displayed = PAGE_SIZE;
    state.view = "all";

    setActiveView("all");
    render();

    document.querySelector("#catalogueTitle").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  } catch (error) {
    console.error(error);
    showToast("That Pokémon could not be loaded.");
  }
}

async function findClosestPokemonNames(query, limit = 5, excludedIds = []) {
  await loadPokemonNameIndex();

  const normalisedQuery = normaliseSearchTerm(query);

  if (!normalisedQuery) {
    return [];
  }

  const excluded = new Set(excludedIds.map(Number));

  return state.pokemonNames
    .filter(item => !excluded.has(item.id))
    .map(item => ({
      ...item,
      score: calculateNameMatchScore(
        normalisedQuery,
        item.normalisedName
      )
    }))
    .sort((a, b) => {
      if (a.score !== b.score) {
        return a.score - b.score;
      }

      if (a.name.length !== b.name.length) {
        return a.name.length - b.name.length;
      }

      return a.id - b.id;
    })
    .slice(0, limit);
}

function calculateNameMatchScore(query, name) {
  if (query === name) {
    return -100;
  }

  const distance = levenshteinDistance(query, name);
  const longestLength = Math.max(query.length, name.length);
  const distanceRatio = distance / longestLength;

  let score = distanceRatio * 100;

  if (name.startsWith(query)) {
    score -= 45;
  }

  if (query.startsWith(name)) {
    score -= 30;
  }

  if (name.includes(query)) {
    score -= 35;
  }

  if (query.includes(name)) {
    score -= 20;
  }

  if (query[0] === name[0]) {
    score -= 6;
  }

  return score;
}

function levenshteinDistance(firstValue, secondValue) {
  const first = normaliseSearchTerm(firstValue);
  const second = normaliseSearchTerm(secondValue);

  const previousRow = Array.from(
    { length: second.length + 1 },
    (_, index) => index
  );

  for (let firstIndex = 1; firstIndex <= first.length; firstIndex += 1) {
    const currentRow = [firstIndex];

    for (
      let secondIndex = 1;
      secondIndex <= second.length;
      secondIndex += 1
    ) {
      const insertion = currentRow[secondIndex - 1] + 1;
      const deletion = previousRow[secondIndex] + 1;
      const substitution =
        previousRow[secondIndex - 1] +
        (first[firstIndex - 1] === second[secondIndex - 1] ? 0 : 1);

      currentRow[secondIndex] = Math.min(
        insertion,
        deletion,
        substitution
      );
    }

    for (let index = 0; index < currentRow.length; index += 1) {
      previousRow[index] = currentRow[index];
    }
  }

  return previousRow[second.length];
}

function normaliseSearchTerm(value) {
  return String(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/♀/g, "-f")
    .replace(/♂/g, "-m")
    .replace(/[^a-z0-9]/g, "");
}

async function handleGenerationChange() {
  const generation = elements.generationFilter.value;

  if (generation !== "all") {
    const [start, end] = GENERATIONS[generation];

    const generationLoaded = state.pokemon.some(
      pokemon => pokemon.id >= start && pokemon.id <= end
    );

    if (!generationLoaded) {
      showSkeletons();

      try {
        await loadPokemonBatch(start, end);
      } catch (error) {
        console.error(error);
        showToast("That generation could not be loaded.");
      }
    }
  }

  updateFilters();
}

function updateFilters() {
  state.type = elements.typeFilter.value;
  state.generation = elements.generationFilter.value;
  state.sort = elements.sortFilter.value;
  state.displayed = PAGE_SIZE;

  render();
}

function resetFilters() {
  state.search = "";
  state.matchedSearchName = "";
  state.type = "all";
  state.generation = "all";
  state.sort = "id-asc";
  state.view = "all";
  state.displayed = PAGE_SIZE;

  elements.searchInput.value = "";
  elements.typeFilter.value = "all";
  elements.generationFilter.value = "all";
  elements.sortFilter.value = "id-asc";

  setActiveView("all");
  render();
}

function getFilteredPokemon() {
  let results = [...state.pokemon];

  if (state.search) {
    results = results.filter(
      pokemon =>
        pokemon.name === state.search ||
        String(pokemon.id) === state.search.replace("#", "")
    );
  }

  if (state.type !== "all") {
    results = results.filter(pokemon =>
      pokemon.types.some(entry => entry.type.name === state.type)
    );
  }

  if (state.generation !== "all") {
    const [start, end] = GENERATIONS[state.generation];

    results = results.filter(
      pokemon => pokemon.id >= start && pokemon.id <= end
    );
  }

  if (state.view === "favorites") {
    results = results.filter(pokemon =>
      state.favourites.has(pokemon.id)
    );
  }

  return sortPokemon(results);
}

function sortPokemon(pokemon) {
  const sorted = [...pokemon];

  const sorters = {
    "id-asc": (a, b) => a.id - b.id,
    "id-desc": (a, b) => b.id - a.id,
    "name-asc": (a, b) => a.name.localeCompare(b.name),
    "name-desc": (a, b) => b.name.localeCompare(a.name),
    "stat-desc": (a, b) => getStatTotal(b) - getStatTotal(a)
  };

  return sorted.sort(sorters[state.sort]);
}

function render() {
  const filtered = getFilteredPokemon();
  const visible = filtered.slice(0, state.displayed);

  elements.grid.innerHTML = "";
  elements.emptyState.hidden = visible.length > 0;
  elements.grid.hidden = visible.length === 0;
  elements.loadMore.parentElement.hidden =
    filtered.length <= visible.length;

  visible.forEach(pokemon => {
    elements.grid.append(createPokemonCard(pokemon));
  });

  const viewLabel =
    state.view === "favorites" ? "favourite " : "";

  elements.resultSummary.textContent =
    `${filtered.length} ${viewLabel}Pokémon found`;

  renderActiveFilter();
  updateCounters();
  updateCompareTray();
}

function createPokemonCard(pokemon) {
  const card = document.createElement("article");
  const primaryType = pokemon.types[0].type.name;
  const colour = TYPE_COLORS[primaryType];
  const favourite = state.favourites.has(pokemon.id);
  const selected = state.compare.includes(pokemon.id);

  card.className = "pokemon-card";
  card.style.setProperty("--type-color", colour);

  card.innerHTML = `
    <div class="card-main">
      <div class="card-top">
        <span class="card-number">#${padId(pokemon.id)}</span>

        <button
          class="favorite-button ${favourite ? "active" : ""}"
          type="button"
          aria-label="${
            favourite ? "Remove from" : "Add to"
          } favourites"
          aria-pressed="${favourite}"
        >
          ${favourite ? "♥" : "♡"}
        </button>
      </div>

      <button
        class="pokemon-open-button"
        type="button"
        aria-label="View ${escapeHTML(
          formatName(pokemon.name)
        )} details"
        style="
          width:100%;
          padding:0;
          border:0;
          background:transparent;
          color:inherit;
          text-align:left;
        "
      >
        <img
          class="card-image"
          src="${getArtwork(pokemon)}"
          alt="${escapeHTML(formatName(pokemon.name))}"
          loading="lazy"
          width="180"
          height="180"
        >

        <h3>${escapeHTML(formatName(pokemon.name))}</h3>

        <div class="type-list">
          ${renderTypeBadges(pokemon.types)}
        </div>
      </button>
    </div>

    <div class="card-footer">
      <span>BST ${getStatTotal(pokemon)}</span>

      <button
        class="compare-toggle ${selected ? "active" : ""}"
        type="button"
        aria-pressed="${selected}"
      >
        ${selected ? "Selected" : "1 Vs 1"}
      </button>
    </div>
  `;

  card
    .querySelector(".pokemon-open-button")
    .addEventListener("click", () => {
      showPokemonDetails(pokemon.id);
    });

  card
    .querySelector(".favorite-button")
    .addEventListener("click", event => {
      event.stopPropagation();
      toggleFavourite(pokemon.id);
    });

  card
    .querySelector(".compare-toggle")
    .addEventListener("click", () => {
      toggleCompare(pokemon.id);
    });

  return card;
}

function renderActiveFilter() {
  const filters = [];

  if (state.search) {
    if (
      state.matchedSearchName &&
      normaliseSearchTerm(state.matchedSearchName) !==
        normaliseSearchTerm(state.search)
    ) {
      filters.push(
        `“${state.matchedSearchName}” matched with ` +
          `${formatName(state.search)}`
      );
    } else {
      filters.push(`Search: “${formatName(state.search)}”`);
    }
  }

  if (state.type !== "all") {
    filters.push(`Type: ${capitalise(state.type)}`);
  }

  if (state.generation !== "all") {
    filters.push(`Generation ${state.generation}`);
  }

  if (state.view === "favorites") {
    filters.push("Favourites only");
  }

  elements.activeFilter.hidden = filters.length === 0;
  elements.activeFilter.textContent = filters.join(" · ");
}

async function loadMore() {
  const filtered = getFilteredPokemon();

  if (
    state.generation === "all" &&
    !state.search &&
    state.displayed >= filtered.length &&
    state.pokemon.length < MAX_POKEMON
  ) {
    const loadedIds = state.pokemon.map(pokemon => pokemon.id);
    const highestLoadedId = loadedIds.length
      ? Math.max(...loadedIds)
      : 0;

    const start = highestLoadedId + 1;

    showToast("Loading more Pokémon...");

    try {
      await loadPokemonBatch(start, start + PAGE_SIZE - 1);
    } catch (error) {
      console.error(error);
      showToast("More Pokémon could not be loaded.");
      return;
    }
  }

  state.displayed += PAGE_SIZE;
  render();
}

async function showRandomPokemon() {
  elements.randomButton.disabled = true;
  elements.randomButton.textContent = "Finding one...";

  try {
    const id = Math.floor(Math.random() * MAX_POKEMON) + 1;
    await showPokemonDetails(id);
  } catch (error) {
    console.error(error);
    showToast("The random Pokémon could not be loaded.");
  } finally {
    elements.randomButton.disabled = false;
    elements.randomButton.textContent = "Surprise me";
  }
}

function toggleFavourite(id) {
  if (state.favourites.has(id)) {
    state.favourites.delete(id);
    showToast("Removed from favourites.");
  } else {
    state.favourites.add(id);
    showToast("Added to favourites.");
  }

  writeStorage(
    "pokefinder-favourites",
    [...state.favourites]
  );

  render();
}

function toggleCompare(id) {
  if (state.compare.includes(id)) {
    state.compare = state.compare.filter(item => item !== id);
  } else if (state.compare.length < 2) {
    state.compare.push(id);
  } else {
    state.compare = [state.compare[1], id];
    showToast("The oldest 1 Vs 1 selection was replaced.");
  }

  render();

  if (state.compare.length === 2) {
    showToast("Both fighters are ready. Select Start 1 Vs 1.");
  }
}

function updateCompareTray() {
  elements.compareTray.hidden = state.compare.length === 0;
  elements.compareNow.disabled = state.compare.length !== 2;

  elements.compareTrayText.textContent =
    state.compare.length === 2
      ? "Both fighters are ready"
      : "Choose an opponent";

  elements.compareTrayItems.innerHTML = "";

  state.compare.forEach(id => {
    const pokemon = state.pokemon.find(item => item.id === id);

    if (!pokemon) {
      return;
    }

    const item = document.createElement("div");
    item.className = "compare-avatar";

    item.innerHTML = `
      <img
        src="${getArtwork(pokemon)}"
        alt="${escapeHTML(formatName(pokemon.name))}"
      >

      <button
        type="button"
        aria-label="Remove ${escapeHTML(
          formatName(pokemon.name)
        )}"
      >
        ×
      </button>
    `;

    item.querySelector("button").addEventListener("click", () => {
      toggleCompare(id);
    });

    elements.compareTrayItems.append(item);
  });
}

function handleOpenOneVsOne() {
  closeMobileNavigation();

  if (state.compare.length === 2) {
    showComparison();
    return;
  }

  showOneVsOneSelector();
}

async function showPokemonDetails(identifier) {
  openDialog(elements.pokemonDialog);

  elements.dialogContent.innerHTML = `
    <div class="skeleton" style="min-height:600px"></div>
  `;

  try {
    const pokemon = await getPokemon(identifier);
    const species = await fetchJSON(pokemon.species.url);

    let evolution = [];

    if (species.evolution_chain?.url) {
      const evolutionData = await fetchJSON(
        species.evolution_chain.url
      );

      evolution = flattenEvolutionChain(evolutionData.chain);
    }

    const primaryType = pokemon.types[0].type.name;
    const flavour = getEnglishFlavourText(species);

    const generation =
      species.generation?.name
        ?.replace("generation-", "")
        .toUpperCase() || "Unknown";

    elements.dialogContent.innerHTML = `
      <div
        class="detail-layout"
        style="--type-color:${TYPE_COLORS[primaryType]}"
      >
        <section class="detail-visual">
          <span class="detail-number">
            #${padId(pokemon.id)}
          </span>

          <h2>${escapeHTML(formatName(pokemon.name))}</h2>

          <div class="type-list">
            ${renderTypeBadges(pokemon.types, true)}
          </div>

          <img
            src="${getArtwork(pokemon)}"
            alt="${escapeHTML(formatName(pokemon.name))}"
          >
        </section>

        <section class="detail-content">
          <span class="eyebrow">Pokédex entry</span>

          <h3>
            About ${escapeHTML(formatName(pokemon.name))}
          </h3>

          <p class="flavour-text">
            ${escapeHTML(flavour)}
          </p>

          <div
            style="
              display:flex;
              flex-wrap:wrap;
              gap:10px;
              margin:20px 0;
            "
          >
            <button
              class="primary-button"
              id="detailOneVsOneButton"
              type="button"
            >
              Start 1 Vs 1
            </button>

            <button
              class="secondary-button"
              id="detailFavouriteButton"
              type="button"
            >
              ${
                state.favourites.has(pokemon.id)
                  ? "Remove favourite"
                  : "Add to favourites"
              }
            </button>
          </div>

          <div class="metrics">
            <div class="metric">
              <span>Height</span>
              <strong>${pokemon.height / 10} m</strong>
            </div>

            <div class="metric">
              <span>Weight</span>
              <strong>${pokemon.weight / 10} kg</strong>
            </div>

            <div class="metric">
              <span>Generation</span>
              <strong>${generation}</strong>
            </div>

            <div class="metric">
              <span>Habitat</span>
              <strong>
                ${escapeHTML(species.habitat?.name || "Unknown")}
              </strong>
            </div>

            <div class="metric">
              <span>Base experience</span>
              <strong>
                ${pokemon.base_experience ?? "Unknown"}
              </strong>
            </div>

            <div class="metric">
              <span>Abilities</span>
              <strong>
                ${pokemon.abilities
                  .map(item => formatName(item.ability.name))
                  .join(", ")}
              </strong>
            </div>
          </div>

          <h3>
            Base stats · ${getStatTotal(pokemon)} total
          </h3>

          <div class="stat-list">
            ${pokemon.stats.map(renderStat).join("")}
          </div>

          ${
            evolution.length
              ? `
                <h3>Evolution chain</h3>

                <div class="evolution-list">
                  ${evolution
                    .map(
                      (item, index) => `
                        ${
                          index
                            ? `<span class="evolution-arrow">→</span>`
                            : ""
                        }

                        <button
                          class="evolution-item"
                          data-evolution="${item.id}"
                          type="button"
                        >
                          <img
                            src="${getSpriteById(item.id)}"
                            alt=""
                          >

                          <span>
                            ${escapeHTML(formatName(item.name))}
                          </span>
                        </button>
                      `
                    )
                    .join("")}
                </div>
              `
              : ""
          }
        </section>
      </div>
    `;

    elements.dialogContent
      .querySelector("#detailOneVsOneButton")
      .addEventListener("click", () => {
        startOneVsOneFromPokemon(pokemon);
      });

    elements.dialogContent
      .querySelector("#detailFavouriteButton")
      .addEventListener("click", event => {
        toggleFavourite(pokemon.id);

        event.currentTarget.textContent =
          state.favourites.has(pokemon.id)
            ? "Remove favourite"
            : "Add to favourites";
      });

    elements.dialogContent
      .querySelectorAll("[data-evolution]")
      .forEach(button => {
        button.addEventListener("click", () => {
          showPokemonDetails(button.dataset.evolution);
        });
      });
  } catch (error) {
    console.error(error);

    elements.dialogContent.innerHTML = `
      <div class="empty-state">
        <h3>Pokémon unavailable</h3>
        <p>
          The details could not be retrieved. Check your connection
          and try again.
        </p>
      </div>
    `;
  }
}

function startOneVsOneFromPokemon(pokemon) {
  state.compare = [pokemon.id];

  if (elements.pokemonDialog.open) {
    elements.pokemonDialog.close();
  }

  updateCounters();
  updateCompareTray();
  showOneVsOneSelector(pokemon);
}

function showOneVsOneSelector(selectedPokemon = null) {
  const selected =
    selectedPokemon ||
    state.compare
      .map(id => state.pokemon.find(item => item.id === id))
      .filter(Boolean)[0] ||
    null;

  elements.compareContent.innerHTML = `
    <div class="comparison">
      <span class="eyebrow">Stat-based battle</span>
      <h2>1 Vs 1</h2>

      ${
        selected
          ? `
            <div
              style="
                display:flex;
                align-items:center;
                gap:16px;
                margin:20px 0 28px;
                padding:16px;
                border:1px solid var(--border);
                border-radius:18px;
                background:var(--surface-muted);
              "
            >
              <img
                src="${getArtwork(selected)}"
                alt="${escapeHTML(formatName(selected.name))}"
                style="
                  width:90px;
                  height:90px;
                  object-fit:contain;
                "
              >

              <div>
                <span
                  style="
                    color:var(--muted);
                    font-size:0.8rem;
                    font-weight:700;
                  "
                >
                  FIRST FIGHTER
                </span>

                <h3
                  style="
                    margin:5px 0;
                    text-transform:capitalize;
                  "
                >
                  ${escapeHTML(formatName(selected.name))}
                </h3>

                <strong>
                  Base-stat total: ${getStatTotal(selected)}
                </strong>
              </div>
            </div>
          `
          : `
            <p class="flavour-text">
              Search for the first Pokémon. Exact spelling is not required.
            </p>
          `
      }

      <form
        id="opponentSearchForm"
        class="hero-search"
        style="
          max-width:none;
          margin:20px 0 14px;
        "
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7"></circle>
          <path d="m20 20-4-4"></path>
        </svg>

        <label class="sr-only" for="opponentSearchInput">
          ${
            selected
              ? "Search for an opponent"
              : "Search for a Pokémon"
          }
        </label>

        <input
          id="opponentSearchInput"
          type="search"
          placeholder="${
            selected
              ? `Who should battle ${formatName(selected.name)}?`
              : "Search Pokémon by approximate name..."
          }"
          autocomplete="off"
          spellcheck="false"
          required
        >

        <button type="submit">
          ${selected ? "Find opponent" : "Choose fighter"}
        </button>
      </form>

      <p
        style="
          margin:0;
          color:var(--muted);
          font-size:0.86rem;
        "
      >
        Enter an approximate spelling such as “charzard” or “pikchu”.
      </p>

      <div
        id="opponentSuggestions"
        style="
          display:grid;
          grid-template-columns:repeat(auto-fit,minmax(145px,1fr));
          gap:10px;
          margin-top:20px;
        "
      ></div>
    </div>
  `;

  openDialog(elements.compareDialog);

  const form = elements.compareContent.querySelector(
    "#opponentSearchForm"
  );

  const input = elements.compareContent.querySelector(
    "#opponentSearchInput"
  );

  form.addEventListener("submit", async event => {
    event.preventDefault();

    await searchOneVsOnePokemon(
      input.value,
      selected
    );
  });

  input.focus();
}

async function searchOneVsOnePokemon(query, selectedPokemon) {
  const input = elements.compareContent.querySelector(
    "#opponentSearchInput"
  );

  const submitButton = elements.compareContent.querySelector(
    "#opponentSearchForm button"
  );

  const suggestions = elements.compareContent.querySelector(
    "#opponentSuggestions"
  );

  if (!query.trim()) {
    showToast("Enter a Pokémon name.");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Searching...";

  suggestions.innerHTML = `
    <div
      class="skeleton"
      style="
        min-height:130px;
        grid-column:1/-1;
      "
    ></div>
  `;

  try {
    const excludedIds = selectedPokemon
      ? [selectedPokemon.id]
      : [];

    const matches = await findClosestPokemonNames(
      query,
      5,
      excludedIds
    );

    const pokemonMatches = await Promise.all(
      matches.map(match => getPokemon(match.id))
    );

    suggestions.innerHTML = "";

    pokemonMatches.forEach((pokemon, index) => {
      const match = matches[index];
      const button = document.createElement("button");

      button.type = "button";

      button.style.cssText = `
        padding:12px;
        border:1px solid var(--border);
        border-radius:16px;
        background:var(--surface-solid);
        color:var(--text);
        text-align:center;
      `;

      button.innerHTML = `
        <img
          src="${getArtwork(pokemon)}"
          alt="${escapeHTML(formatName(pokemon.name))}"
          style="
            width:90px;
            height:90px;
            margin:auto;
            object-fit:contain;
          "
        >

        <strong
          style="
            display:block;
            margin-top:5px;
            text-transform:capitalize;
          "
        >
          ${escapeHTML(formatName(pokemon.name))}
        </strong>

        <span
          style="
            color:var(--muted);
            font-size:0.75rem;
          "
        >
          #${padId(pokemon.id)} · BST ${getStatTotal(pokemon)}
        </span>
      `;

      button.addEventListener("click", () => {
        selectOneVsOnePokemon(
          pokemon,
          selectedPokemon,
          query,
          match
        );
      });

      suggestions.append(button);
    });

    if (
      matches[0] &&
      normaliseSearchTerm(query) !== matches[0].normalisedName
    ) {
      showToast(
        `Closest match: ${formatName(matches[0].name)}.`
      );
    }
  } catch (error) {
    console.error(error);

    suggestions.innerHTML = `
      <p style="grid-column:1/-1;color:var(--muted)">
        The suggestions could not be loaded. Try again.
      </p>
    `;
  } finally {
    submitButton.disabled = false;

    submitButton.textContent = selectedPokemon
      ? "Find opponent"
      : "Choose fighter";

    input.focus();
  }
}

function selectOneVsOnePokemon(
  pokemon,
  selectedPokemon,
  originalQuery,
  match
) {
  if (!selectedPokemon) {
    state.compare = [pokemon.id];
    updateCounters();
    updateCompareTray();
    showOneVsOneSelector(pokemon);
  } else {
    state.compare = [selectedPokemon.id, pokemon.id];
    updateCounters();
    updateCompareTray();
    showComparison();
  }

  if (
    normaliseSearchTerm(originalQuery) !==
    match.normalisedName
  ) {
    showToast(
      `Selected ${formatName(pokemon.name)} for “${originalQuery}”.`
    );
  }
}

function showComparison() {
  if (state.compare.length !== 2) {
    showOneVsOneSelector();
    return;
  }

  const fighters = state.compare.map(id =>
    state.pokemon.find(pokemon => pokemon.id === id)
  );

  if (fighters.some(pokemon => !pokemon)) {
    showToast("One of the selected Pokémon is unavailable.");
    return;
  }

  const [first, second] = fighters;
  const result = calculateOneVsOneResult(first, second);

  const firstTotal = getStatTotal(first);
  const secondTotal = getStatTotal(second);
  const winner = result.winner;
  const isTie = !winner;

  const firstWins = winner?.id === first.id;
  const secondWins = winner?.id === second.id;

  const loser = winner
    ? winner.id === first.id
      ? second
      : first
    : null;

  const firstColour = getPrimaryTypeColour(first);
  const secondColour = getPrimaryTypeColour(second);

  const statNames = [
    "HP",
    "Attack",
    "Defence",
    "Sp. Atk",
    "Sp. Def",
    "Speed"
  ];

  const firstStats = first.stats.map(stat => stat.base_stat);
  const secondStats = second.stats.map(stat => stat.base_stat);

  const statMaximum = Math.max(
    180,
    ...firstStats,
    ...secondStats
  );

  const radarSize = 420;
  const radarCentre = radarSize / 2;
  const radarRadius = 150;
  const radarLevels = 5;
  const radarPoints = statNames.length;

  function polarPoint(index, radius) {
    const angle =
      -Math.PI / 2 +
      (Math.PI * 2 * index) / radarPoints;

    return {
      x: radarCentre + Math.cos(angle) * radius,
      y: radarCentre + Math.sin(angle) * radius
    };
  }

  function createPolygonPoints(radius) {
    return Array.from(
      { length: radarPoints },
      (_, index) => {
        const point = polarPoint(index, radius);
        return `${point.x},${point.y}`;
      }
    ).join(" ");
  }

  function createStatPolygon(stats) {
    return stats
      .map((value, index) => {
        const radius =
          Math.max(12, (value / statMaximum) * radarRadius);

        const point = polarPoint(index, radius);
        return `${point.x},${point.y}`;
      })
      .join(" ");
  }

  function createRadarLabels() {
    return statNames
      .map((name, index) => {
        const point = polarPoint(index, radarRadius + 37);

        let anchor = "middle";

        if (point.x < radarCentre - 25) {
          anchor = "end";
        } else if (point.x > radarCentre + 25) {
          anchor = "start";
        }

        return `
          <text
            x="${point.x}"
            y="${point.y}"
            text-anchor="${anchor}"
            dominant-baseline="middle"
            class="esports-radar-label"
          >
            ${escapeHTML(name)}
          </text>
        `;
      })
      .join("");
  }

  function createRadarGrid() {
    const polygons = Array.from(
      { length: radarLevels },
      (_, index) => {
        const radius =
          radarRadius * ((index + 1) / radarLevels);

        return `
          <polygon
            points="${createPolygonPoints(radius)}"
            class="esports-radar-grid"
          ></polygon>
        `;
      }
    ).join("");

    const axes = Array.from(
      { length: radarPoints },
      (_, index) => {
        const point = polarPoint(index, radarRadius);

        return `
          <line
            x1="${radarCentre}"
            y1="${radarCentre}"
            x2="${point.x}"
            y2="${point.y}"
            class="esports-radar-axis"
          ></line>
        `;
      }
    ).join("");

    return polygons + axes;
  }

  function getStatWinner(firstValue, secondValue, side) {
    if (firstValue === secondValue) {
      return "esports-stat-value--tie";
    }

    if (side === "first" && firstValue > secondValue) {
      return "esports-stat-value--winner";
    }

    if (side === "second" && secondValue > firstValue) {
      return "esports-stat-value--winner";
    }

    return "";
  }

  const winnerReasons = winner
    ? getWinnerReasons(winner, loser)
    : [];

  const comebackPlan = loser
    ? getUnderdogWinPlan(loser, winner)
    : [];

  elements.compareContent.innerHTML = `
    <div
      class="esports-result"
      id="esportsBattleResult"
      style="
        --fighter-one:${firstColour};
        --fighter-two:${secondColour};
      "
    >
      <div class="esports-result__ambient" aria-hidden="true">
        <span class="esports-glow esports-glow--left"></span>
        <span class="esports-glow esports-glow--right"></span>
        <span class="esports-grid-background"></span>
      </div>

      <header class="esports-header">
        <div>
          <span class="esports-kicker">PokéFinder Battle Lab</span>
          <h2>1 Vs 1 Analysis</h2>
        </div>

        <div class="esports-header__meta">
          <span>Base-stat model</span>
          <strong>6 categories analysed</strong>
        </div>
      </header>

      <section
        class="esports-stage"
        aria-label="${escapeHTML(result.headline)}"
      >
        <article
          class="esports-fighter esports-fighter--left ${
            firstWins
              ? "esports-fighter--winner"
              : isTie
                ? "esports-fighter--tie"
                : "esports-fighter--loser"
          }"
        >
          <div class="esports-fighter__topline">
            <span class="esports-fighter__number">
              #${padId(first.id)}
            </span>

            <span class="esports-result-badge">
              ${
                firstWins
                  ? "Winner"
                  : isTie
                    ? "Draw"
                    : "Contender"
              }
            </span>
          </div>

          <div class="esports-fighter__visual">
            <span class="esports-fighter__ring"></span>
            <span class="esports-fighter__scan"></span>

            <img
              src="${getArtwork(first)}"
              alt="${escapeHTML(formatName(first.name))}"
            >

            ${
              firstWins
                ? `
                  <span class="esports-winner-mark" aria-hidden="true">
                    <svg viewBox="0 0 48 48">
                      <path
                        d="M8 15l10 8 6-14 6 14 10-8-4 22H12L8 15Z"
                        fill="currentColor"
                      ></path>
                    </svg>
                  </span>
                `
                : ""
            }
          </div>

          <div class="esports-fighter__identity">
            <span>Fighter one</span>
            <h3>${escapeHTML(formatName(first.name))}</h3>

            <div class="esports-type-list">
              ${renderTypeBadges(first.types)}
            </div>
          </div>

          <div class="esports-power">
            <div class="esports-power__label">
              <span>Power rating</span>
              <strong>${firstTotal}</strong>
            </div>

            <div class="esports-power__track">
              <i
                style="
                  --power-width:${Math.min(
                    100,
                    (firstTotal / 720) * 100
                  )}%;
                "
              ></i>
            </div>
          </div>
        </article>

        <div class="esports-versus" aria-hidden="true">
          <span></span>
          <strong>VS</strong>
          <span></span>
        </div>

        <article
          class="esports-fighter esports-fighter--right ${
            secondWins
              ? "esports-fighter--winner"
              : isTie
                ? "esports-fighter--tie"
                : "esports-fighter--loser"
          }"
        >
          <div class="esports-fighter__topline">
            <span class="esports-fighter__number">
              #${padId(second.id)}
            </span>

            <span class="esports-result-badge">
              ${
                secondWins
                  ? "Winner"
                  : isTie
                    ? "Draw"
                    : "Contender"
              }
            </span>
          </div>

          <div class="esports-fighter__visual">
            <span class="esports-fighter__ring"></span>
            <span class="esports-fighter__scan"></span>

            <img
              src="${getArtwork(second)}"
              alt="${escapeHTML(formatName(second.name))}"
            >

            ${
              secondWins
                ? `
                  <span class="esports-winner-mark" aria-hidden="true">
                    <svg viewBox="0 0 48 48">
                      <path
                        d="M8 15l10 8 6-14 6 14 10-8-4 22H12L8 15Z"
                        fill="currentColor"
                      ></path>
                    </svg>
                  </span>
                `
                : ""
            }
          </div>

          <div class="esports-fighter__identity">
            <span>Fighter two</span>
            <h3>${escapeHTML(formatName(second.name))}</h3>

            <div class="esports-type-list">
              ${renderTypeBadges(second.types)}
            </div>
          </div>

          <div class="esports-power">
            <div class="esports-power__label">
              <span>Power rating</span>
              <strong>${secondTotal}</strong>
            </div>

            <div class="esports-power__track">
              <i
                style="
                  --power-width:${Math.min(
                    100,
                    (secondTotal / 720) * 100
                  )}%;
                "
              ></i>
            </div>
          </div>
        </article>
      </section>

      <section class="esports-verdict">
        <div class="esports-verdict__symbol">
          ${
            isTie
              ? `
                <svg viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    d="M12 18h24M12 30h24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="5"
                    stroke-linecap="round"
                  ></path>
                </svg>
              `
              : `
                <svg viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    d="M24 4l5.2 12.4L43 17.7 32.5 27l3.2 13.5L24 33.4l-11.7 7.1L15.5 27 5 17.7l13.8-1.3L24 4Z"
                    fill="currentColor"
                  ></path>
                </svg>
              `
          }
        </div>

        <div class="esports-verdict__copy">
          <span>
            ${isTie ? "Match result" : "Statistical winner"}
          </span>

          <h3>${escapeHTML(result.headline)}</h3>
          <p>${escapeHTML(result.explanation)}</p>
        </div>

        <div class="esports-verdict__score">
          <span>BST score</span>
          <strong>${firstTotal}</strong>
          <i>:</i>
          <strong>${secondTotal}</strong>
        </div>
      </section>

      <section class="esports-dashboard">
        <article class="esports-panel esports-panel--radar">
          <div class="esports-panel__heading">
            <div>
              <span>Performance map</span>
              <h3>Stat radar</h3>
            </div>

            <div class="esports-radar-legend">
              <span>
                <i style="background:${firstColour}"></i>
                ${escapeHTML(formatName(first.name))}
              </span>

              <span>
                <i style="background:${secondColour}"></i>
                ${escapeHTML(formatName(second.name))}
              </span>
            </div>
          </div>

          <div class="esports-radar-container">
            <svg
              class="esports-radar"
              viewBox="0 0 ${radarSize} ${radarSize}"
              role="img"
              aria-label="Radar chart comparing the six base stats"
            >
              <defs>
                <filter
                  id="radarGlowOne"
                  x="-30%"
                  y="-30%"
                  width="160%"
                  height="160%"
                >
                  <feGaussianBlur
                    stdDeviation="5"
                    result="blur"
                  ></feGaussianBlur>

                  <feMerge>
                    <feMergeNode in="blur"></feMergeNode>
                    <feMergeNode in="SourceGraphic"></feMergeNode>
                  </feMerge>
                </filter>

                <filter
                  id="radarGlowTwo"
                  x="-30%"
                  y="-30%"
                  width="160%"
                  height="160%"
                >
                  <feGaussianBlur
                    stdDeviation="5"
                    result="blur"
                  ></feGaussianBlur>

                  <feMerge>
                    <feMergeNode in="blur"></feMergeNode>
                    <feMergeNode in="SourceGraphic"></feMergeNode>
                  </feMerge>
                </filter>
              </defs>

              ${createRadarGrid()}
              ${createRadarLabels()}

              <polygon
                points="${createStatPolygon(firstStats)}"
                class="esports-radar-shape esports-radar-shape--one"
                style="
                  --radar-colour:${firstColour};
                  filter:url(#radarGlowOne);
                "
              ></polygon>

              <polygon
                points="${createStatPolygon(secondStats)}"
                class="esports-radar-shape esports-radar-shape--two"
                style="
                  --radar-colour:${secondColour};
                  filter:url(#radarGlowTwo);
                "
              ></polygon>

              ${firstStats
                .map((value, index) => {
                  const radius =
                    Math.max(
                      12,
                      (value / statMaximum) * radarRadius
                    );

                  const point = polarPoint(index, radius);

                  return `
                    <circle
                      cx="${point.x}"
                      cy="${point.y}"
                      r="4"
                      class="esports-radar-point"
                      style="
                        --radar-colour:${firstColour};
                        animation-delay:${0.65 + index * 0.06}s;
                      "
                    ></circle>
                  `;
                })
                .join("")}

              ${secondStats
                .map((value, index) => {
                  const radius =
                    Math.max(
                      12,
                      (value / statMaximum) * radarRadius
                    );

                  const point = polarPoint(index, radius);

                  return `
                    <circle
                      cx="${point.x}"
                      cy="${point.y}"
                      r="4"
                      class="esports-radar-point"
                      style="
                        --radar-colour:${secondColour};
                        animation-delay:${0.72 + index * 0.06}s;
                      "
                    ></circle>
                  `;
                })
                .join("")}
            </svg>
          </div>
        </article>

        <article class="esports-panel esports-panel--stats">
          <div class="esports-panel__heading">
            <div>
              <span>Head-to-head</span>
              <h3>Stat breakdown</h3>
            </div>
          </div>

          <div class="esports-stat-list">
            ${first.stats
              .map((stat, index) => {
                const firstValue = stat.base_stat;
                const secondValue =
                  second.stats[index]?.base_stat ?? 0;

                const maximum = Math.max(
                  firstValue,
                  secondValue,
                  180
                );

                const firstPercentage =
                  (firstValue / maximum) * 100;

                const secondPercentage =
                  (secondValue / maximum) * 100;

                return `
                  <div
                    class="esports-stat-row"
                    style="--row-delay:${index * 70}ms"
                  >
                    <div
                      class="esports-stat-value esports-stat-value--left ${getStatWinner(
                        firstValue,
                        secondValue,
                        "first"
                      )}"
                    >
                      <strong>${firstValue}</strong>

                      <span>
                        <i
                          style="
                            --stat-width:${firstPercentage}%;
                            --stat-colour:${firstColour};
                          "
                        ></i>
                      </span>
                    </div>

                    <div class="esports-stat-name">
                      ${escapeHTML(statNames[index])}
                    </div>

                    <div
                      class="esports-stat-value esports-stat-value--right ${getStatWinner(
                        firstValue,
                        secondValue,
                        "second"
                      )}"
                    >
                      <span>
                        <i
                          style="
                            --stat-width:${secondPercentage}%;
                            --stat-colour:${secondColour};
                          "
                        ></i>
                      </span>

                      <strong>${secondValue}</strong>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </article>
      </section>

      ${
        winner
          ? `
            <section class="esports-insights">
              <article class="esports-insight-card">
                <div class="esports-insight-card__heading">
                  <span class="esports-insight-icon esports-insight-icon--winner">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="m12 3 2.6 5.6 6.1.8-4.5 4.3 1.1 6.1-5.3-3-5.3 3 1.1-6.1-4.5-4.3 6.1-.8L12 3Z"
                        fill="currentColor"
                      ></path>
                    </svg>
                  </span>

                  <div>
                    <span>Winner analysis</span>
                    <h3>
                      Why ${escapeHTML(formatName(winner.name))} leads
                    </h3>
                  </div>
                </div>

                <div class="esports-reason-list">
                  ${winnerReasons
                    .map(
                      (reason, index) => `
                        <div class="esports-reason">
                          <span>${String(index + 1).padStart(2, "0")}</span>

                          <div>
                            <strong>${escapeHTML(reason.title)}</strong>
                            <p>${escapeHTML(reason.description)}</p>
                          </div>
                        </div>
                      `
                    )
                    .join("")}
                </div>
              </article>

              <article class="esports-insight-card">
                <div class="esports-insight-card__heading">
                  <span class="esports-insight-icon esports-insight-icon--strategy">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="M5 17 16 6M10 6h6v6"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      ></path>
                    </svg>
                  </span>

                  <div>
                    <span>Counter strategy</span>
                    <h3>
                      How ${escapeHTML(formatName(loser.name))} can win
                    </h3>
                  </div>
                </div>

                <div class="esports-reason-list">
                  ${comebackPlan
                    .map(
                      (tip, index) => `
                        <div class="esports-reason">
                          <span>${String(index + 1).padStart(2, "0")}</span>

                          <div>
                            <strong>${escapeHTML(tip.title)}</strong>
                            <p>${escapeHTML(tip.description)}</p>
                          </div>
                        </div>
                      `
                    )
                    .join("")}
                </div>
              </article>
            </section>
          `
          : ""
      }

      <footer class="esports-footer">
        <p>
          This comparison uses base stats only. Types, levels, moves,
          abilities, held items and battle format can change the outcome.
        </p>

        <div class="esports-actions">
          <button
            class="secondary-button"
            id="replayBattleButton"
            type="button"
          >
            Replay reveal
          </button>

          <button
            class="secondary-button"
            id="swapOpponentButton"
            type="button"
          >
            Change opponent
          </button>

          <button
            class="primary-button"
            id="newOneVsOneButton"
            type="button"
          >
            New 1 Vs 1
          </button>
        </div>
      </footer>
    </div>
  `;

  openDialog(elements.compareDialog);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      elements.compareContent
        .querySelector("#esportsBattleResult")
        ?.classList.add("esports-result--ready");
    });
  });

  elements.compareContent
    .querySelector("#newOneVsOneButton")
    .addEventListener("click", () => {
      state.compare = [];
      updateCounters();
      updateCompareTray();
      showOneVsOneSelector();
    });

  elements.compareContent
    .querySelector("#swapOpponentButton")
    .addEventListener("click", () => {
      state.compare = [first.id];
      updateCounters();
      updateCompareTray();
      showOneVsOneSelector(first);
    });

  elements.compareContent
    .querySelector("#replayBattleButton")
    .addEventListener("click", () => {
      const resultElement =
        elements.compareContent.querySelector(
          "#esportsBattleResult"
        );

      if (!resultElement) {
        return;
      }

      resultElement.classList.remove("esports-result--ready");
      void resultElement.offsetWidth;

      requestAnimationFrame(() => {
        resultElement.classList.add("esports-result--ready");
      });
    });
}
function calculateOneVsOneResult(first, second) {
  const firstTotal = getStatTotal(first);
  const secondTotal = getStatTotal(second);

  let firstStatWins = 0;
  let secondStatWins = 0;
  let tiedStats = 0;

  first.stats.forEach((stat, index) => {
    const firstValue = stat.base_stat;
    const secondValue = second.stats[index].base_stat;

    if (firstValue > secondValue) {
      firstStatWins += 1;
    } else if (secondValue > firstValue) {
      secondStatWins += 1;
    } else {
      tiedStats += 1;
    }
  });

  if (firstTotal === secondTotal) {
    if (firstStatWins === secondStatWins) {
      return {
        winner: null,
        headline: "This 1 Vs 1 is a tie",
        explanation:
          `${formatName(first.name)} and ${formatName(second.name)} ` +
          `both have a base-stat total of ${firstTotal}. ` +
          `They each win ${firstStatWins} individual stat categories.`
      };
    }

    const categoryWinner =
      firstStatWins > secondStatWins ? first : second;

    return {
      winner: categoryWinner,
      headline: `${formatName(categoryWinner.name)} wins by stat categories`,
      explanation:
        `Both Pokémon have a base-stat total of ${firstTotal}, but ` +
        `${formatName(categoryWinner.name)} wins more individual ` +
        `stat categories: ${Math.max(firstStatWins, secondStatWins)} ` +
        `against ${Math.min(firstStatWins, secondStatWins)}.`
    };
  }

  const winner = firstTotal > secondTotal ? first : second;
  const loser = winner.id === first.id ? second : first;
  const winnerTotal = getStatTotal(winner);
  const loserTotal = getStatTotal(loser);
  const difference = winnerTotal - loserTotal;

  const winnerCategoryCount =
    winner.id === first.id ? firstStatWins : secondStatWins;

  const loserCategoryCount =
    winner.id === first.id ? secondStatWins : firstStatWins;

  return {
    winner,
    headline: `${formatName(winner.name)} is more powerful`,
    explanation:
      `${formatName(winner.name)} has a base-stat total of ` +
      `${winnerTotal}, which is ${difference} points higher than ` +
      `${formatName(loser.name)} at ${loserTotal}. ` +
      `Stat-category wins: ${winnerCategoryCount} to ` +
      `${loserCategoryCount}` +
      `${tiedStats ? `, with ${tiedStats} tied.` : "."}`
  };
}

function getPrimaryTypeColour(pokemon) {
  const primaryType = pokemon.types[0]?.type?.name;
  return TYPE_COLORS[primaryType] || "#64748b";
}

function createBattleStatRows(first, second) {
  return first.stats.map((stat, index) => {
    const firstValue = stat.base_stat;
    const secondValue = second.stats[index]?.base_stat ?? 0;

    return {
      label: formatBattleStatName(stat.stat.name),
      firstValue,
      secondValue,
      maximum: Math.max(firstValue, secondValue, 180)
    };
  });
}

function formatBattleStatName(statName) {
  const names = {
    hp: "HP",
    attack: "Attack",
    defense: "Defence",
    "special-attack": "Sp. Attack",
    "special-defense": "Sp. Defence",
    speed: "Speed"
  };

  return names[statName] || formatName(statName);
}

function getPokemonStat(pokemon, statName) {
  return (
    pokemon.stats.find(stat => stat.stat.name === statName)?.base_stat ||
    0
  );
}

function getWinnerReasons(winner, underdog) {
  const winnerTotal = getStatTotal(winner);
  const underdogTotal = getStatTotal(underdog);
  const difference = winnerTotal - underdogTotal;

  const statAdvantages = winner.stats
    .map((stat, index) => {
      const opponentStat =
        underdog.stats[index]?.base_stat || 0;

      return {
        name: formatBattleStatName(stat.stat.name),
        winnerValue: stat.base_stat,
        opponentValue: opponentStat,
        difference: stat.base_stat - opponentStat
      };
    })
    .filter(stat => stat.difference > 0)
    .sort((a, b) => b.difference - a.difference);

  const reasons = [
    {
      title: `${difference}-point base-stat advantage`,
      description:
        `${formatName(winner.name)} has ${winnerTotal} total base-stat ` +
        `points compared with ${formatName(underdog.name)} at ` +
        `${underdogTotal}. This gives it more raw power across the battle.`
    }
  ];

  statAdvantages.slice(0, 2).forEach(stat => {
    reasons.push({
      title: `Stronger ${stat.name}`,
      description:
        `${formatName(winner.name)} leads ${stat.winnerValue} to ` +
        `${stat.opponentValue}, a ${stat.difference}-point advantage ` +
        `in ${stat.name.toLowerCase()}.`
    });
  });

  if (reasons.length < 3) {
    reasons.push({
      title: "More consistent stat profile",
      description:
        `${formatName(winner.name)} has fewer obvious statistical ` +
        `weak points, making it more reliable in a direct comparison.`
    });
  }

  return reasons.slice(0, 3);
}

function getUnderdogWinPlan(underdog, winner) {
  const specialPlans = getSpecialPokemonStrategy(underdog, winner);

  if (specialPlans.length) {
    return specialPlans;
  }

  const underdogSpeed = getPokemonStat(underdog, "speed");
  const winnerSpeed = getPokemonStat(winner, "speed");

  const underdogAttack = getPokemonStat(underdog, "attack");
  const underdogSpecialAttack =
    getPokemonStat(underdog, "special-attack");

  const winnerDefense = getPokemonStat(winner, "defense");
  const winnerSpecialDefense =
    getPokemonStat(winner, "special-defense");

  const plan = [];

  if (underdogSpeed > winnerSpeed) {
    plan.push({
      title: "Use the first-turn advantage",
      description:
        `${formatName(underdog.name)} is faster on base stats, so it ` +
        `should apply damage, status or setup before ` +
        `${formatName(winner.name)} can respond.`
    });
  } else {
    plan.push({
      title: "Control the opponent's speed",
      description:
        `Because ${formatName(winner.name)} is at least as fast, use ` +
        `paralysis, priority moves, speed boosts or a Choice Scarf to ` +
        `change the turn order.`
    });
  }

  if (
    underdogSpecialAttack > underdogAttack &&
    winnerSpecialDefense < winnerDefense
  ) {
    plan.push({
      title: "Attack the weaker special side",
      description:
        `${formatName(underdog.name)} is better suited to special ` +
        `attacks, while ${formatName(winner.name)} has lower special ` +
        `defence than physical defence. Focus damage there.`
    });
  } else if (
    underdogAttack >= underdogSpecialAttack &&
    winnerDefense <= winnerSpecialDefense
  ) {
    plan.push({
      title: "Pressure the physical defence",
      description:
        `${formatName(underdog.name)} should favour strong physical ` +
        `moves because ${formatName(winner.name)} is more vulnerable ` +
        `on that defensive side.`
    });
  } else {
    plan.push({
      title: "Target the weaker defensive stat",
      description:
        `Choose physical or special attacks according to ` +
        `${formatName(winner.name)}'s weaker defence instead of simply ` +
        `using the move with the highest displayed power.`
    });
  }

  plan.push({
    title: "Win through preparation, not raw stats",
    description:
      `Use type-effective moves, a suitable held item, status effects ` +
      `or setup moves. These factors are not included in the base-stat ` +
      `score and can overcome a statistical disadvantage.`
  });

  return plan;
}

function getSpecialPokemonStrategy(underdog, winner) {
  const name = underdog.name;

  if (name === "pikachu") {
    return [
      {
        title: "Use Light Ball to remove the power gap",
        description:
          `Light Ball doubles Pikachu's Attack and Special Attack in ` +
          `supported games. That boost is not included in its base-stat ` +
          `total and can make Pikachu hit much harder than 320 BST suggests.`
      },
      {
        title: "Control the fight with paralysis",
        description:
          `Nuzzle or Thunder Wave can reduce ${formatName(winner.name)}'s ` +
          `effective speed and create missed turns. Pikachu should avoid ` +
          `taking a clean hit whenever possible.`
      },
      {
        title: "Finish with the correct damage option",
        description:
          `Use a strong STAB move such as Volt Tackle or Thunderbolt when ` +
          `Electric damage is effective. Coverage moves, Encore or a ` +
          `Focus Sash can help Pikachu survive or disrupt a predictable turn.`
      }
    ];
  }

  if (name === "ditto") {
    return [
      {
        title: "Transform into the stronger opponent",
        description:
          `Ditto can copy ${formatName(winner.name)}'s form, moves and ` +
          `most battle stats, making its low displayed base-stat total ` +
          `misleading in a real battle.`
      },
      {
        title: "Use Imposter for immediate pressure",
        description:
          `If the battle format allows the Imposter ability, Ditto can ` +
          `transform as it enters instead of spending a turn on Transform.`
      },
      {
        title: "Carry a Choice Scarf",
        description:
          `A Choice Scarf can help transformed Ditto move first and use ` +
          `${formatName(winner.name)}'s own offensive power against it.`
      }
    ];
  }

  if (name === "shedinja") {
    return [
      {
        title: "Exploit Wonder Guard",
        description:
          `Shedinja can ignore attacks that are not super effective when ` +
          `Wonder Guard is active, so its extremely low HP does not tell ` +
          `the whole story.`
      },
      {
        title: "Remove passive damage risks",
        description:
          `Entry hazards, weather, status and certain abilities can defeat ` +
          `Shedinja immediately. Team support must remove those threats.`
      },
      {
        title: "Choose the matchup carefully",
        description:
          `Shedinja can win if ${formatName(winner.name)} lacks a move ` +
          `capable of bypassing Wonder Guard, but it should not remain in ` +
          `against a known super-effective attack.`
      }
    ];
  }

  return [];
}

function createConfettiHTML(colour) {
  const colours = [
    colour,
    "#facc15",
    "#ffffff",
    "#22c55e",
    "#60a5fa",
    "#f472b6"
  ];

  return `
    <div class="battle-confetti" aria-hidden="true">
      ${Array.from({ length: 22 }, (_, index) => {
        const left = 4 + ((index * 17) % 92);
        const delay = (index % 8) * 0.12;
        const duration = 2.2 + (index % 5) * 0.28;
        const confettiColour = colours[index % colours.length];

        return `
          <i
            style="
              --confetti-left:${left}%;
              --confetti-delay:${delay}s;
              --confetti-duration:${duration}s;
              --confetti-colour:${confettiColour};
              --confetti-rotation:${45 + index * 31}deg;
            "
          ></i>
        `;
      }).join("")}
    </div>
  `;
}

function replayBattleAnimation() {
  const battleResult =
    elements.compareContent.querySelector("#battleResult");

  if (!battleResult) {
    return;
  }

  battleResult.classList.remove("battle-result--visible");

  void battleResult.offsetWidth;

  requestAnimationFrame(() => {
    battleResult.classList.add("battle-result--visible");
  });
}

function flattenEvolutionChain(chain) {
  const results = [];
  let current = chain;

  while (current) {
    const id = Number(
      current.species.url
        .split("/")
        .filter(Boolean)
        .pop()
    );

    results.push({
      id,
      name: current.species.name
    });

    current = current.evolves_to?.[0];
  }

  return results;
}

function renderStat(stat) {
  const value = stat.base_stat;
  const width = Math.min((value / 180) * 100, 100);

  return `
    <div class="stat-row">
      <span>${escapeHTML(formatName(stat.stat.name))}</span>
      <strong>${value}</strong>

      <div class="stat-bar">
        <i style="--stat-width:${width}%"></i>
      </div>
    </div>
  `;
}

function renderTypeBadges(types, light = false) {
  return types
    .map(entry => {
      const type = entry.type.name;
      const colour = TYPE_COLORS[type];

      return `
        <span
          class="type-badge"
          style="
            --badge-color:${light ? "#ffffff" : colour};
            ${light ? "color:#fff;" : ""}
          "
        >
          ${escapeHTML(type)}
        </span>
      `;
    })
    .join("");
}

function updateCounters() {
  elements.favoriteCount.textContent = state.favourites.size;
  elements.compareCount.textContent = state.compare.length;
}

function setActiveView(view) {
  document.querySelectorAll("[data-view]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.view === view
    );
  });
}

function closeMobileNavigation() {
  elements.navActions.classList.remove("open");
  elements.mobileMenuButton.setAttribute(
    "aria-expanded",
    "false"
  );
}

function openDialog(dialog) {
  [elements.pokemonDialog, elements.compareDialog].forEach(
    otherDialog => {
      if (otherDialog !== dialog && otherDialog.open) {
        otherDialog.close();
      }
    }
  );

  if (!dialog.open) {
    dialog.showModal();
  }

  document.body.classList.add("dialog-open");
}

function showSkeletons() {
  elements.grid.hidden = false;
  elements.emptyState.hidden = true;

  elements.grid.innerHTML = Array.from(
    { length: 8 },
    () => `<div class="skeleton" aria-hidden="true"></div>`
  ).join("");
}

function showLoadError(error) {
  console.error(error);

  elements.grid.innerHTML = `
    <div
      class="empty-state"
      style="grid-column:1/-1"
    >
      <h3>Pokédex could not be loaded</h3>

      <p>
        Check your internet connection, then refresh this page.
      </p>

      <button
        class="primary-button"
        id="reloadApplicationButton"
        type="button"
      >
        Try again
      </button>
    </div>
  `;

  elements.grid
    .querySelector("#reloadApplicationButton")
    .addEventListener("click", () => {
      window.location.reload();
    });

  elements.resultSummary.textContent =
    "Unable to retrieve Pokémon";
}

function showToast(message) {
  const toast = document.createElement("div");

  toast.className = "toast";
  toast.textContent = message;

  elements.toastRegion.append(toast);

  window.setTimeout(() => {
    toast.remove();
  }, 3200);
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme;
  const next = current === "dark" ? "light" : "dark";

  document.documentElement.dataset.theme = next;
  localStorage.setItem("pokefinder-theme", next);
}

function applySavedTheme() {
  const saved = localStorage.getItem("pokefinder-theme");

  const preferredDark = window.matchMedia(
    "(prefers-color-scheme: dark)"
  ).matches;

  document.documentElement.dataset.theme =
    saved || (preferredDark ? "dark" : "light");
}

function getArtwork(pokemon) {
  return (
    pokemon.sprites.other["official-artwork"].front_default ||
    pokemon.sprites.other.home.front_default ||
    pokemon.sprites.front_default ||
    getSpriteById(pokemon.id)
  );
}

function getSpriteById(id) {
  return (
    "https://raw.githubusercontent.com/PokeAPI/sprites/master/" +
    `sprites/pokemon/other/official-artwork/${id}.png`
  );
}

function getEnglishFlavourText(species) {
  const entry = species.flavor_text_entries.find(
    item => item.language.name === "en"
  );

  return (
    entry?.flavor_text.replace(/[\n\f]/g, " ") ||
    "No Pokédex description is currently available."
  );
}

function getStatTotal(pokemon) {
  return pokemon.stats.reduce(
    (total, stat) => total + stat.base_stat,
    0
  );
}

function formatName(value) {
  return String(value)
    .split("-")
    .map(capitalise)
    .join(" ");
}

function capitalise(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function padId(id) {
  return String(id).padStart(4, "0");
}

function escapeHTML(value) {
  const element = document.createElement("div");
  element.textContent = String(value);
  return element.innerHTML;
}

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    showToast("Your browser could not save this preference.");
  }
}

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
  displayed: PAGE_SIZE,
  search: "",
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

document.addEventListener("DOMContentLoaded", initialise);

async function initialise() {
  applySavedTheme();
  createTypeOptions();
  bindEvents();
  updateCounters();
  showSkeletons();

  try {
    await loadPokemonBatch(1, 151);
    render();
  } catch (error) {
    showLoadError(error);
  }
}

function bindEvents() {
  elements.searchForm.addEventListener("submit", handleSearch);
  elements.typeFilter.addEventListener("change", updateFilters);
  elements.generationFilter.addEventListener("change", handleGenerationChange);
  elements.sortFilter.addEventListener("change", updateFilters);
  elements.loadMore.addEventListener("click", loadMore);
  elements.clearFilters.addEventListener("click", resetFilters);
  elements.emptyReset.addEventListener("click", resetFilters);
  elements.randomButton.addEventListener("click", showRandomPokemon);
  elements.themeButton.addEventListener("click", toggleTheme);
  elements.compareNow.addEventListener("click", showComparison);
  elements.openCompare.addEventListener("click", showComparison);

  elements.mobileMenuButton.addEventListener("click", () => {
    const open = elements.navActions.classList.toggle("open");
    elements.mobileMenuButton.setAttribute("aria-expanded", String(open));
  });

  document.querySelectorAll("[data-view]").forEach(button => {
    button.addEventListener("click", () => {
      state.view = button.dataset.view;
      state.displayed = PAGE_SIZE;

      document.querySelectorAll("[data-view]").forEach(item => {
        item.classList.toggle("active", item === button);
      });

      render();
    });
  });

  document.querySelector("[data-close-dialog]").addEventListener("click", () => {
    elements.pokemonDialog.close();
  });

  document.querySelector("[data-close-compare]").addEventListener("click", () => {
    elements.compareDialog.close();
  });

  [elements.pokemonDialog, elements.compareDialog].forEach(dialog => {
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });

    dialog.addEventListener("close", () => {
      document.body.classList.remove("dialog-open");
    });
  });
}

async function fetchJSON(url) {
  if (cache.has(url)) return cache.get(url);

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}.`);
  }

  const data = await response.json();
  cache.set(url, data);
  return data;
}

async function getPokemon(identifier) {
  const key = String(identifier).toLowerCase().trim();
  const existing = state.pokemon.find(
    pokemon => pokemon.id === Number(key) || pokemon.name === key
  );

  if (existing) return existing;

  const pokemon = await fetchJSON(`${API_URL}/pokemon/${encodeURIComponent(key)}`);

  if (!state.pokemon.some(item => item.id === pokemon.id)) {
    state.pokemon.push(pokemon);
  }

  return pokemon;
}

async function loadPokemonBatch(start, end) {
  if (state.loading) return;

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

function handleSearch(event) {
  event.preventDefault();
  state.search = elements.searchInput.value.trim().toLowerCase();
  state.displayed = PAGE_SIZE;
  state.view = "all";
  setActiveView("all");
  render();

  document.querySelector("#catalogueTitle").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

async function handleGenerationChange() {
  const generation = elements.generationFilter.value;

  if (generation !== "all") {
    const [start, end] = GENERATIONS[generation];

    if (!state.pokemon.some(pokemon => pokemon.id >= start && pokemon.id <= end)) {
      showSkeletons();

      try {
        await loadPokemonBatch(start, end);
      } catch (error) {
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
    results = results.filter(pokemon =>
      pokemon.name.includes(state.search) ||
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
    results = results.filter(pokemon => pokemon.id >= start && pokemon.id <= end);
  }

  if (state.view === "favorites") {
    results = results.filter(pokemon => state.favourites.has(pokemon.id));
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
  elements.loadMore.parentElement.hidden = filtered.length <= visible.length;

  visible.forEach(pokemon => {
    elements.grid.append(createPokemonCard(pokemon));
  });

  const viewLabel = state.view === "favorites" ? "favourite " : "";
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
    <button class="card-main" type="button" aria-label="View ${formatName(pokemon.name)} details">
      <div class="card-top">
        <span class="card-number">#${padId(pokemon.id)}</span>
        <button
          class="favorite-button ${favourite ? "active" : ""}"
          type="button"
          aria-label="${favourite ? "Remove from" : "Add to"} favourites"
          aria-pressed="${favourite}"
        >${favourite ? "♥" : "♡"}</button>
      </div>

      <img
        class="card-image"
        src="${getArtwork(pokemon)}"
        alt="${formatName(pokemon.name)}"
        loading="lazy"
        width="180"
        height="180"
      >

      <h3>${formatName(pokemon.name)}</h3>
      <div class="type-list">${renderTypeBadges(pokemon.types)}</div>
    </button>

    <div class="card-footer">
      <span>BST ${getStatTotal(pokemon)}</span>
      <button
        class="compare-toggle ${selected ? "active" : ""}"
        type="button"
        aria-pressed="${selected}"
      >${selected ? "Selected" : "Compare"}</button>
    </div>
  `;

  card.querySelector(".card-main").addEventListener("click", event => {
    if (!event.target.closest(".favorite-button")) {
      showPokemonDetails(pokemon.id);
    }
  });

  card.querySelector(".favorite-button").addEventListener("click", event => {
    event.stopPropagation();
    toggleFavourite(pokemon.id);
  });

  card.querySelector(".compare-toggle").addEventListener("click", () => {
    toggleCompare(pokemon.id);
  });

  return card;
}

function renderActiveFilter() {
  const filters = [];

  if (state.search) filters.push(`Search: “${state.search}”`);
  if (state.type !== "all") filters.push(`Type: ${capitalise(state.type)}`);
  if (state.generation !== "all") filters.push(`Generation ${state.generation}`);
  if (state.view === "favorites") filters.push("Favourites only");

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
    const start = state.pokemon.length + 1;
    showToast("Loading more Pokémon...");

    try {
      await loadPokemonBatch(start, start + PAGE_SIZE - 1);
    } catch (error) {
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

  writeStorage("pokefinder-favourites", [...state.favourites]);
  render();
}

function toggleCompare(id) {
  if (state.compare.includes(id)) {
    state.compare = state.compare.filter(item => item !== id);
  } else if (state.compare.length < 2) {
    state.compare.push(id);
  } else {
    showToast("You can compare two Pokémon at a time.");
    return;
  }

  render();
}

function updateCompareTray() {
  elements.compareTray.hidden = state.compare.length === 0;
  elements.compareNow.disabled = state.compare.length !== 2;
  elements.compareTrayText.textContent =
    state.compare.length === 2 ? "Ready to compare" : "Choose one more Pokémon";

  elements.compareTrayItems.innerHTML = "";

  state.compare.forEach(id => {
    const pokemon = state.pokemon.find(item => item.id === id);
    if (!pokemon) return;

    const item = document.createElement("div");
    item.className = "compare-avatar";
    item.innerHTML = `
      <img src="${getArtwork(pokemon)}" alt="${formatName(pokemon.name)}">
      <button type="button" aria-label="Remove ${formatName(pokemon.name)}">×</button>
    `;

    item.querySelector("button").addEventListener("click", () => toggleCompare(id));
    elements.compareTrayItems.append(item);
  });
}

async function showPokemonDetails(identifier) {
  openDialog(elements.pokemonDialog);
  elements.dialogContent.innerHTML = `<div class="skeleton" style="min-height:600px"></div>`;

  try {
    const pokemon = await getPokemon(identifier);
    const species = await fetchJSON(pokemon.species.url);

    let evolution = [];

    if (species.evolution_chain?.url) {
      const evolutionData = await fetchJSON(species.evolution_chain.url);
      evolution = flattenEvolutionChain(evolutionData.chain);
    }

    const primaryType = pokemon.types[0].type.name;
    const flavour = getEnglishFlavourText(species);
    const generation = species.generation?.name
      ?.replace("generation-", "")
      .toUpperCase() || "Unknown";

    elements.dialogContent.innerHTML = `
      <div class="detail-layout" style="--type-color:${TYPE_COLORS[primaryType]}">
        <section class="detail-visual">
          <span class="detail-number">#${padId(pokemon.id)}</span>
          <h2>${formatName(pokemon.name)}</h2>
          <div class="type-list">${renderTypeBadges(pokemon.types, true)}</div>
          <img src="${getArtwork(pokemon)}" alt="${formatName(pokemon.name)}">
        </section>

        <section class="detail-content">
          <span class="eyebrow">Pokédex entry</span>
          <h3>About ${formatName(pokemon.name)}</h3>
          <p class="flavour-text">${escapeHTML(flavour)}</p>

          <div class="metrics">
            <div class="metric"><span>Height</span><strong>${pokemon.height / 10} m</strong></div>
            <div class="metric"><span>Weight</span><strong>${pokemon.weight / 10} kg</strong></div>
            <div class="metric"><span>Generation</span><strong>${generation}</strong></div>
            <div class="metric"><span>Habitat</span><strong>${species.habitat?.name || "Unknown"}</strong></div>
            <div class="metric"><span>Base experience</span><strong>${pokemon.base_experience ?? "Unknown"}</strong></div>
            <div class="metric"><span>Abilities</span><strong>${pokemon.abilities.map(item => formatName(item.ability.name)).join(", ")}</strong></div>
          </div>

          <h3>Base stats · ${getStatTotal(pokemon)} total</h3>
          <div class="stat-list">
            ${pokemon.stats.map(renderStat).join("")}
          </div>

          ${evolution.length ? `
            <h3>Evolution chain</h3>
            <div class="evolution-list">
              ${evolution.map((item, index) => `
                ${index ? `<span class="evolution-arrow">→</span>` : ""}
                <button class="evolution-item" data-evolution="${item.id}" type="button">
                  <img src="${getSpriteById(item.id)}" alt="">
                  <span>${formatName(item.name)}</span>
                </button>
              `).join("")}
            </div>
          ` : ""}
        </section>
      </div>
    `;

    elements.dialogContent.querySelectorAll("[data-evolution]").forEach(button => {
      button.addEventListener("click", () => {
        showPokemonDetails(button.dataset.evolution);
      });
    });
  } catch (error) {
    elements.dialogContent.innerHTML = `
      <div class="empty-state">
        <h3>Pokémon unavailable</h3>
        <p>The details could not be retrieved. Please check your connection and try again.</p>
      </div>
    `;
  }
}

function showComparison() {
  if (state.compare.length !== 2) {
    showToast("Select two Pokémon before comparing.");
    return;
  }

  const pokemon = state.compare.map(id =>
    state.pokemon.find(item => item.id === id)
  );

  if (pokemon.some(item => !item)) return;

  const [first, second] = pokemon;
  const comparisonRows = [
    ["Height", `${first.height / 10} m`, `${second.height / 10} m`, first.height, second.height],
    ["Weight", `${first.weight / 10} kg`, `${second.weight / 10} kg`, first.weight, second.weight],
    ["Base experience", first.base_experience ?? 0, second.base_experience ?? 0, first.base_experience ?? 0, second.base_experience ?? 0],
    ["Stat total", getStatTotal(first), getStatTotal(second), getStatTotal(first), getStatTotal(second)],
    ...first.stats.map((stat, index) => [
      formatName(stat.stat.name),
      stat.base_stat,
      second.stats[index].base_stat,
      stat.base_stat,
      second.stats[index].base_stat
    ])
  ];

  elements.compareContent.innerHTML = `
    <div class="comparison">
      <span class="eyebrow">Head-to-head analysis</span>
      <h2>Pokémon comparison</h2>

      <div class="comparison-grid">
        <div class="comparison-cell label">Pokémon</div>
        ${pokemon.map(item => `
          <div class="comparison-cell comparison-head">
            <img src="${getArtwork(item)}" alt="${formatName(item.name)}">
            <strong>${formatName(item.name)}</strong>
            <span>#${padId(item.id)}</span>
          </div>
        `).join("")}

        ${comparisonRows.map(row => {
          const [, firstDisplay, secondDisplay, firstValue, secondValue] = row;
          return `
            <div class="comparison-cell label">${row[0]}</div>
            <div class="comparison-cell ${firstValue > secondValue ? "winner" : ""}">${firstDisplay}</div>
            <div class="comparison-cell ${secondValue > firstValue ? "winner" : ""}">${secondDisplay}</div>
          `;
        }).join("")}
      </div>
    </div>
  `;

  openDialog(elements.compareDialog);
}

function flattenEvolutionChain(chain) {
  const results = [];
  let current = chain;

  while (current) {
    const id = Number(current.species.url.split("/").filter(Boolean).pop());
    results.push({ id, name: current.species.name });
    current = current.evolves_to?.[0];
  }

  return results;
}

function renderStat(stat) {
  const value = stat.base_stat;
  const width = Math.min((value / 180) * 100, 100);

  return `
    <div class="stat-row">
      <span>${formatName(stat.stat.name)}</span>
      <strong>${value}</strong>
      <div class="stat-bar">
        <i style="--stat-width:${width}%"></i>
      </div>
    </div>
  `;
}

function renderTypeBadges(types, light = false) {
  return types.map(entry => {
    const type = entry.type.name;
    const colour = TYPE_COLORS[type];

    return `
      <span
        class="type-badge"
        style="--badge-color:${light ? "#ffffff" : colour};${light ? "color:#fff" : ""}"
      >${type}</span>
    `;
  }).join("");
}

function updateCounters() {
  elements.favoriteCount.textContent = state.favourites.size;
  elements.compareCount.textContent = state.compare.length;
}

function setActiveView(view) {
  document.querySelectorAll("[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === view);
  });
}

function openDialog(dialog) {
  if (dialog.open) dialog.close();
  dialog.showModal();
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
    <div class="empty-state" style="grid-column:1/-1">
      <h3>Pokédex could not be loaded</h3>
      <p>Check your internet connection, then refresh this page.</p>
      <button class="primary-button" type="button" onclick="location.reload()">Try again</button>
    </div>
  `;
  elements.resultSummary.textContent = "Unable to retrieve Pokémon";
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  elements.toastRegion.append(toast);

  window.setTimeout(() => toast.remove(), 2800);
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme;
  const next = current === "dark" ? "light" : "dark";

  document.documentElement.dataset.theme = next;
  localStorage.setItem("pokefinder-theme", next);
}

function applySavedTheme() {
  const saved = localStorage.getItem("pokefinder-theme");
  const preferredDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = saved || (preferredDark ? "dark" : "light");
}

function getArtwork(pokemon) {
  return pokemon.sprites.other["official-artwork"].front_default ||
    pokemon.sprites.other.home.front_default ||
    pokemon.sprites.front_default ||
    getSpriteById(pokemon.id);
}

function getSpriteById(id) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

function getEnglishFlavourText(species) {
  const entry = species.flavor_text_entries.find(
    item => item.language.name === "en"
  );

  return entry?.flavor_text.replace(/[\n\f]/g, " ") ||
    "No Pokédex description is currently available.";
}

function getStatTotal(pokemon) {
  return pokemon.stats.reduce((total, stat) => total + stat.base_stat, 0);
}

function formatName(value) {
  return value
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
  element.textContent = value;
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

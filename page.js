"use strict";

const byId = (id) => document.getElementById(id);
const root = document.documentElement;
const httpProtocols = ["https:", "http:"];

function parseUrl(value, protocols, base) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, base);
    return protocols.includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

function imageUrl(value) {
  if (typeof value === "string" && /^data:image\/[a-z\d.+-]+[;,]/i.test(value)) return value;
  return parseUrl(value, [...httpProtocols, "chrome-extension:"], location.href)?.href;
}

function applyVariables(element, values, prefix = "") {
  for (const [name, value] of Object.entries(values ?? {})) {
    if (/^[a-z][a-z\d-]*$/.test(name) && typeof value === "string" && value.trim()) {
      element.style.setProperty(`--${prefix}${name}`, value);
    }
  }
}

function showImage(image, url, fallback, alternate) {
  image.addEventListener("error", () => {
    if (alternate) {
      showImage(image, alternate, fallback);
      return;
    }
    image.hidden = true;
    if (fallback) fallback.hidden = false;
  }, { once: true });
  image.src = url;
  image.hidden = false;
  if (fallback) fallback.hidden = true;
}

function renderBrand(logo = {}) {
  if (logo.enabled === false) return;
  const brand = byId("brand");
  const name = byId("brand-name");
  const mark = byId("brand-mark");
  const image = byId("brand-image");
  const source = imageUrl(logo.image);

  name.textContent = logo.text ?? "Старт";
  name.hidden = logo.showText === false || !name.textContent;
  mark.hidden = logo.showMark === false;
  if (source) {
    image.alt = name.hidden ? name.textContent || "Логотип" : "";
    showImage(image, source, logo.showMark === false ? null : mark);
    image.addEventListener("error", () => {
      if (mark.hidden && name.textContent) name.hidden = false;
      brand.hidden = mark.hidden && name.hidden;
    });
  }
  applyVariables(brand, logo.appearance, "brand-");
  brand.hidden = name.hidden && mark.hidden && image.hidden;
}

function getEngines(entries = []) {
  const engines = new Map();
  if (!Array.isArray(entries)) return engines;
  for (const item of entries) {
    if (typeof item?.id !== "string" || !item.id.trim() || typeof item.label !== "string"
        || !item.label.trim() || engines.has(item.id)) continue;
    const isBrowser = item.type === "browser";
    const supported = isBrowser ? typeof globalThis.chrome?.search?.query === "function"
      : typeof item.url === "string" && item.url.includes("{query}")
        && parseUrl(item.url.replaceAll("{query}", "test"), httpProtocols);
    if (supported) engines.set(item.id, item);
  }
  return engines;
}

function renderProviderPicker(select, style, engines, label, activeId, selectEngine) {
  if (style === "hidden") return;
  select.setAttribute("aria-label", label);
  for (const engine of engines.values()) {
    select.add(new Option(engine.label, engine.id));
  }
  select.value = activeId;
  select.addEventListener("change", () => selectEngine(select.value));
  select.hidden = false;
}

function makeSearchUrl(template, query) {
  // Encode the whole query so its characters cannot change the URL structure.
  const encoded = encodeURIComponent(query.toWellFormed());
  return parseUrl(template.replaceAll("{query}", encoded), httpProtocols);
}

async function submitSearch(engine, query, newTab) {
  if (engine.type === "browser") {
    await chrome.search.query({ text: query, disposition: newTab ? "NEW_TAB" : "CURRENT_TAB" });
    return;
  }

  const address = makeSearchUrl(engine.url, query);
  if (!address) throw new Error("Invalid search address");
  if (newTab) {
    await chrome.tabs.create({ url: address.href });
  } else {
    location.assign(address.href);
  }
}

function renderSearch(settings = {}) {
  if (settings.enabled === false) return;
  const engines = getEngines(settings.engines);
  const section = byId("search");
  const status = byId("search-status");
  if (!engines.size) return;
  const defaultId = engines.has(settings.defaultEngine) ? settings.defaultEngine : engines.keys().next().value;
  const memoryKey = `start-search-provider:${defaultId}`;
  const remember = settings.rememberSelection !== false && settings.quickSwitch !== "hidden";
  let activeId = defaultId;

  if (remember) {
    try {
      const saved = localStorage.getItem(memoryKey);
      if (engines.has(saved)) activeId = saved;
    } catch {
      // The switch still works for the open page.
    }
  }

  renderProviderPicker(byId("search-providers"), settings.quickSwitch, engines,
    settings.switchLabel ?? "Поисковик", activeId, (id) => {
      activeId = id;
      if (remember) {
        try {
          localStorage.setItem(memoryKey, id);
        } catch {
          // The switch still works for the open page.
        }
      }
    });

  const input = byId("query");
  const button = byId("search-submit");
  input.placeholder = settings.placeholder ?? "Что хотите найти?";
  button.textContent = settings.buttonLabel || "Найти";
  applyVariables(section, settings.appearance, "search-");
  byId("search-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) {
      input.focus();
      return;
    }

    status.hidden = true;
    try {
      await submitSearch(engines.get(activeId), query, settings.openInNewTab === true);
    } catch {
      status.textContent = "Не удалось открыть результаты. Проверьте адрес поисковика в config.js.";
      status.hidden = false;
    }
  });

  if (settings.focusKey) {
    document.addEventListener("keydown", (event) => {
      if (byId("settings-panel").open || event.key !== settings.focusKey || event.defaultPrevented || event.isComposing
          || event.ctrlKey || event.metaKey || event.altKey
          || event.target.isContentEditable || event.target.closest?.("input, textarea, select")) return;
      event.preventDefault();
      input.focus();
    });
  }
  section.hidden = false;
}

function makeShortcut(item, address, defaults) {
  const link = document.createElement("a");
  link.className = "shortcut";
  link.dataset.id = item.id ?? "";
  link.href = address.href;
  if (item.openInNewTab ?? defaults.openInNewTab) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }

  const appearance = { ...defaults.appearance, ...item.appearance };
  applyVariables(link, appearance, "shortcut-");
  if (appearance.width) link.dataset.fixedWidth = "";

  const icon = document.createElement("span");
  const letter = document.createElement("span");
  icon.className = "shortcut-icon";
  icon.setAttribute("aria-hidden", "true");
  letter.textContent = item.icon || Array.from(item.label.trim())[0].toLocaleUpperCase();
  icon.append(letter);
  const source = imageUrl(item.image);
  const automatic = (item.autoIcon ?? defaults.autoIcons ?? true) && httpProtocols.includes(address.protocol);
  const siteIcon = automatic ? new URL("/favicon.ico", address).href : "";
  const browserIcon = automatic && globalThis.chrome?.runtime?.getURL
    ? new URL(chrome.runtime.getURL("_favicon/")) : null;
  if (browserIcon) {
    browserIcon.searchParams.set("pageUrl", address.origin + address.pathname);
    browserIcon.searchParams.set("size", "32");
  }
  if (source || siteIcon) {
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    if (!source) image.className = "site-icon";
    icon.append(image);
    showImage(image, source || siteIcon, letter, source ? "" : browserIcon?.href);
  }

  const label = document.createElement("span");
  label.className = "shortcut-label";
  label.textContent = item.label;
  if (item.showLabel === false) {
    label.classList.add("sr-only");
    link.classList.add("shortcut-icon-only");
    link.title = item.label;
  }
  link.append(icon, label);
  return link;
}

function shortcutPageNumber(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 && number <= 999 ? number : 0;
}

function arrangeShortcutPages(items, groups, limit) {
  const placed = new Map();
  const counts = new Map();
  const add = (entry, page) => {
    placed.set(entry, page);
    counts.set(page, (counts.get(page) ?? 0) + 1);
  };
  for (const entry of items) {
    const page = shortcutPageNumber(entry.item.page) || shortcutPageNumber(groups.get(entry.item.group)?.page);
    if (page) add(entry, page);
  }
  let page = 1;
  for (const entry of items) {
    if (placed.has(entry)) continue;
    while (limit && (counts.get(page) ?? 0) >= limit) page += 1;
    add(entry, page);
  }
  const pages = new Map();
  for (const entry of items) {
    const number = placed.get(entry);
    if (!pages.has(number)) pages.set(number, []);
    pages.get(number).push(entry);
  }
  return new Map([...pages].sort(([first], [second]) => first - second));
}

function parseShortcutRowPattern(value) {
  const text = String(value ?? "").trim();
  if (!text) return [];
  const counts = text.split(",").map((part) => /^\d+$/.test(part.trim()) ? shortcutPageNumber(part) : 0);
  return counts.every(Boolean) ? counts : null;
}

function arrangeShortcutRows(items, settings) {
  const pattern = parseShortcutRowPattern(settings.rowPattern) ?? [];
  const limit = shortcutPageNumber(settings.perRow);
  const rows = [];
  for (let offset = 0; offset < items.length;) {
    const count = pattern[rows.length] || limit || items.length - offset;
    rows.push(items.slice(offset, offset + count));
    offset += count;
  }
  return rows;
}

function renderShortcuts(settings = {}) {
  if (settings.enabled === false) return;
  const list = byId("shortcut-list");
  const items = Array.isArray(settings.items) ? settings.items : [];
  const entries = [];
  for (const item of items) {
    const address = parseUrl(item?.url, [...httpProtocols, "mailto:"]);
    if (address && typeof item.label === "string" && item.label.trim()) {
      entries.push({ item, address });
    }
  }
  const groups = new Map((settings.groups ?? []).map((group) => [group.id, group]));
  const limit = Number(settings.perPage ?? 12);
  const pages = settings.paginate === true
    ? arrangeShortcutPages(entries, groups, Number.isInteger(limit) && limit > 0 ? limit : 0)
    : new Map(entries.length ? [[1, entries]] : []);
  const pageNumbers = [...pages.keys()];
  const previous = byId("shortcut-previous");
  const next = byId("shortcut-next");
  let current = 0;
  function drawPage() {
    const number = pageNumbers[current];
    const members = new Map();
    for (const { item, address } of pages.get(number) ?? []) {
      const group = groups.has(item.group) ? item.group : "";
      if (!members.has(group)) members.set(group, []);
      members.get(group).push(makeShortcut(item, address, settings));
    }
    list.replaceChildren();
    for (const id of ["", ...groups.keys()]) {
      if (!members.has(id)) continue;
      const group = groups.get(id);
      const container = document.createElement(group ? "section" : "div");
      if (group) {
        container.dataset.group = id;
        if (group.title) {
          const heading = document.createElement("h3");
          heading.className = "shortcut-group-title";
          heading.textContent = group.title;
          container.append(heading);
        }
        container.dataset.align = group.align || "stretch";
      }
      for (const shortcuts of arrangeShortcutRows(members.get(id), settings)) {
        const row = document.createElement("div");
        row.className = "shortcut-row";
        row.append(...shortcuts);
        container.append(row);
      }
      list.append(container);
    }
    byId("shortcut-page-status").textContent = `Страница ${number}`;
    previous.disabled = current === 0;
    next.disabled = current === pageNumbers.length - 1;
  }
  if (pages.size) drawPage();
  byId("shortcut-pagination").hidden = pages.size < 2;
  previous.addEventListener("click", () => { if (current > 0) { current -= 1; drawPage(); if (previous.disabled) next.focus(); } });
  next.addEventListener("click", () => { if (current < pageNumbers.length - 1) { current += 1; drawPage(); if (next.disabled) previous.focus(); } });
  const title = byId("shortcuts-title");
  title.textContent = settings.title ?? "Ярлыки";
  title.classList.toggle("sr-only", !title.textContent);
  if (!title.textContent) title.textContent = "Ярлыки";
  const section = byId("shortcuts");
  section.hidden = !pages.size;
  section.toggleAttribute("data-divider", settings.showDivider === true);
  const gap = Number(settings.searchGap ?? 12);
  section.style.setProperty("--search-shortcuts-gap", `${Number.isFinite(gap) ? Math.min(160, Math.max(0, gap)) : 12}px`);
}

function widgetDocument(html, css) {
  const content = new DOMParser().parseFromString(html, "text/html");
  const base = document.createElement("base");
  base.target = "_blank";
  const defaultStyle = document.createElement("style");
  defaultStyle.textContent = `
    :root { color-scheme: light dark; }
    body { margin: 0; padding: 1rem; color: CanvasText; font: .9rem/1.5 system-ui, sans-serif; }
    img { max-width: 100%; height: auto; }
  `;
  const widgetStyle = document.createElement("style");
  widgetStyle.textContent = css.replace(/<\/style/gi, "<\\/style");
  content.head.prepend(base, defaultStyle);
  content.head.append(widgetStyle);
  return `<!doctype html>${content.documentElement.outerHTML}`;
}

function makeWidget(item, columns) {
  const address = parseUrl(item.url, httpProtocols);
  const isHtml = item.type === "html" || (item.type !== "url" && typeof item.html === "string");
  if (!isHtml && !address) return null;
  const card = document.createElement("article");
  const title = document.createElement("h2");
  const frame = document.createElement("iframe");
  card.className = "widget";
  card.dataset.id = item.id ?? "";
  card.style.setProperty("--widget-span", Math.max(1, Math.min(columns, Math.trunc(item.span) || 1)));
  if (item.height) card.style.setProperty("--widget-height", item.height);

  title.textContent = item.title ?? (isHtml ? "HTML-блок" : address.hostname);
  title.hidden = !title.textContent;
  frame.title = title.textContent || (isHtml ? "HTML-блок" : address.hostname);
  frame.loading = "lazy";
  frame.referrerPolicy = "no-referrer";
  const sandbox = ["allow-forms", "allow-popups", "allow-popups-to-escape-sandbox"];
  if (!isHtml) {
    sandbox.push("allow-scripts");
    if (item.allowSameOrigin === true) sandbox.push("allow-same-origin");
  }
  frame.setAttribute("sandbox", sandbox.join(" "));

  card.append(title);
  if (isHtml) {
    frame.srcdoc = widgetDocument(item.html ?? "", typeof item.css === "string" ? item.css : "");
  } else {
    frame.src = address.href;
    const externalLink = document.createElement("a");
    externalLink.className = "widget-link";
    externalLink.href = address.href;
    externalLink.target = "_blank";
    externalLink.rel = "noopener noreferrer";
    externalLink.textContent = "Открыть сайт ↗";
    card.append(externalLink);
  }
  card.append(frame);
  return card;
}

function renderWidgets(settings = {}) {
  if (settings.enabled === false) return;
  const section = byId("widgets");
  const columns = Math.max(1, Math.min(6, Math.trunc(settings.columns) || 2));
  section.style.setProperty("--widget-columns", columns);
  const items = Array.isArray(settings.items) ? settings.items : [];
  for (const item of items) {
    if (!item || item.enabled === false) continue;
    const widget = makeWidget(item, columns);
    if (widget) section.append(widget);
  }
  section.hidden = !section.childElementCount;
}

let paintedColors = [];

function paintAppearance(config) {
  const theme = themeFor(config.theme ?? {});
  root.dataset.theme = theme.mode;
  root.dataset.preset = theme.id;
  for (const name of paintedColors) root.style.removeProperty(name);
  applyVariables(root, theme.light, "light-");
  applyVariables(root, theme.dark, "dark-");
  paintedColors = [
    ...Object.keys(theme.light).map((name) => `--light-${name}`),
    ...Object.keys(theme.dark).map((name) => `--dark-${name}`),
  ];

  const wallpaper = wallpaperFor(config.wallpaper ?? {});
  const source = imageUrl(wallpaper.image);
  root.toggleAttribute("data-wallpaper", Boolean(source));
  root.style.setProperty("--wallpaper-image", source ? `url(${JSON.stringify(source)})` : "none");
  root.style.setProperty("--wallpaper-shade", `${wallpaper.shade}%`);
}

function initialize(config) {
  if (!config || typeof config !== "object") throw new Error("Missing config");
  document.title = config.pageTitle || "Новая вкладка";
  paintAppearance(config);
  const layout = config.layout ?? {};
  applyVariables(root, {
    "max-width": layout.maxWidth,
    "top-space": layout.topSpace,
    gap: layout.gap,
    background: layout.background,
    font: layout.font,
  }, "layout-");

  if (typeof config.customCSS === "string" && config.customCSS.trim()) {
    const style = document.createElement("style");
    style.textContent = config.customCSS;
    document.head.append(style);
  }

  renderBrand(config.logo ?? undefined);
  renderSearch(config.search ?? undefined);
  renderShortcuts(config.shortcuts ?? undefined);
  renderWidgets(config.widgets ?? undefined);

  const sections = ["brand", "search", "shortcuts", "widgets"];
  const customOrder = Array.isArray(layout.order) ? layout.order : [];
  const ordered = [...new Set([...customOrder, ...sections])].filter((id) => sections.includes(id));
  byId("dashboard").prepend(...ordered.map(byId));
  const visible = ordered.filter((id) => !byId(id).hidden);
  const position = visible.indexOf("shortcuts");
  byId("shortcuts").toggleAttribute("data-after-search", position > 0 && visible[position - 1] === "search");
}

const pageDefaults = window.START_PAGE_CONFIG;
const pageSettings = loadPageSettings(pageDefaults);

try {
  initialize(pageSettings);
} catch (error) {
  console.error(error);
  const status = byId("config-status");
  status.textContent = "Не удалось загрузить настройки. Проверьте синтаксис и значения в config.js.";
  status.hidden = false;
}

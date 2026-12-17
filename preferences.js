"use strict";

const SETTINGS_KEY = "start-page-settings:v2";

const PAGE_THEMES = {
  neon: {
    name: "Лаймовый неон", mode: "dark", swatch: ["#070809", "#caff56", "#1a2314"],
    dark: {
      background: "#070809", text: "#f0f3ec", muted: "#a5ada0", surface: "#101310",
      border: "#343d30", hover: "#191f15", accent: "#caff56", "on-accent": "#151d07",
      "accent-soft": "#202c14", "accent-ink": "#dcffa8", shadow: "#a7fb3f45",
      "brand-mark": "#caff56", "brand-ink": "#151d07",
    },
  },
  violet: {
    name: "Ультрафиолет", mode: "dark", swatch: ["#0b0712", "#dbb3ff", "#231631"],
    dark: {
      background: "#0b0712", text: "#faf1ff", muted: "#c0adce", surface: "#181021",
      border: "#493858", hover: "#241833", accent: "#dbb3ff", "on-accent": "#271337",
      "accent-soft": "#30213e", "accent-ink": "#f0d7ff", shadow: "#cc72ff4a",
      "brand-mark": "#dbb3ff", "brand-ink": "#271337",
    },
  },
  arctic: {
    name: "Арктика", mode: "dark", swatch: ["#06121a", "#75e9ef", "#0f2834"],
    dark: {
      background: "#06121a", text: "#eafaff", muted: "#a2bdc7", surface: "#0d202b",
      border: "#2b4754", hover: "#142d3a", accent: "#75e9ef", "on-accent": "#06222b",
      "accent-soft": "#143440", "accent-ink": "#a7faff", shadow: "#6de9ff44",
      "brand-mark": "#75e9ef", "brand-ink": "#06222b",
    },
  },
  paper: {
    name: "Тёплый свет", mode: "light", swatch: ["#f7f1e7", "#984422", "#f0d9c8"],
    light: {
      background: "#f7f1e7", text: "#2c231e", muted: "#695b51", surface: "#fffbf5",
      border: "#decec0", hover: "#f0e2d5", accent: "#984422", "on-accent": "#fff9ef",
      "accent-soft": "#f1d8c6", "accent-ink": "#763614", shadow: "#7a442533",
      "brand-mark": "#984422", "brand-ink": "#fff9ef",
    },
  },
  chrome: { name: "Как в Chrome", mode: "auto", swatch: ["#e9edf6", "#185abc", "#bfd3f6"] },
};

const PAGE_WALLPAPERS = {
  none: { name: "Без обоев" },
  aurora: { name: "Северное сияние", image: "wallpapers/aurora.jpg", thumb: "wallpapers/aurora-small.jpg" },
  city: { name: "Ночной город", image: "wallpapers/city.jpg", thumb: "wallpapers/city-small.jpg" },
  dunes: { name: "Лунные дюны", image: "wallpapers/dunes.jpg", thumb: "wallpapers/dunes-small.jpg" },
  custom: { name: "Своя картинка" },
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function combineSettings(base, overrides) {
  if (!isRecord(overrides)) return structuredClone(base);
  const result = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    result[key] = isRecord(value) ? combineSettings(isRecord(base[key]) ? base[key] : {}, value) : value;
  }
  return result;
}

function loadPageSettings(defaults) {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (isRecord(saved)) {
      const settings = combineSettings(defaults, saved);
      for (const mode of ["light", "dark"]) {
        if (isRecord(saved.theme?.[mode])) settings.theme[mode] = saved.theme[mode];
      }
      return settings;
    }
  } catch {
    // The local config is usable when browser storage is unavailable or invalid.
  }
  return structuredClone(defaults);
}

function savePageSettings(config) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(config));
}

function themeFor(theme = {}) {
  const id = Object.hasOwn(PAGE_THEMES, theme.preset) ? theme.preset : "chrome";
  const preset = PAGE_THEMES[id];
  const mode = ["auto", "dark", "light"].includes(theme.mode) ? theme.mode : preset.mode;
  const overrides = (mode) => Object.fromEntries(Object.entries(theme[mode] ?? {})
    .filter(([, value]) => typeof value === "string" && value.trim()));
  return {
    id, mode,
    light: { ...preset.light, ...overrides("light") },
    dark: { ...preset.dark, ...overrides("dark") },
  };
}

function personalThemeSnapshot(theme) {
  return structuredClone({
    preset: theme.preset,
    mode: theme.mode,
    light: theme.light ?? {},
    dark: theme.dark ?? {},
  });
}

function wallpaperFor(wallpaper = {}) {
  const id = Object.hasOwn(PAGE_WALLPAPERS, wallpaper.id) ? wallpaper.id : "none";
  const shade = Number(wallpaper.shade);
  return {
    image: id === "custom" ? wallpaper.image : PAGE_WALLPAPERS[id].image,
    shade: Number.isFinite(shade) ? Math.min(90, Math.max(0, shade)) : 48,
  };
}

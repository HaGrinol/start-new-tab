"use strict";

function readChromeThemePalette() {
  const sample = document.createElement("span");
  sample.hidden = true;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { colorSpace: "srgb", willReadFrequently: true });
  if (!context) throw new Error("Cannot resolve theme colors");
  document.body.append(sample);

  function read(variable, backdrop = "Canvas") {
    context.clearRect(0, 0, 1, 1);
    sample.style.setProperty("color", backdrop, "important");
    context.fillStyle = getComputedStyle(sample).color;
    context.fillRect(0, 0, 1, 1);
    sample.style.setProperty("color", variable, "important");
    context.fillStyle = getComputedStyle(sample).color;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
  }

  try {
    return {
      background: read("var(--background)"),
      surface: read("var(--surface)", "var(--background)"),
      text: read("var(--text)", "var(--background)"),
      muted: read("var(--muted)", "var(--background)"),
      accent: read("var(--accent)", "var(--surface)"),
    };
  } finally {
    sample.remove();
  }
}

function themeLuminance(color) {
  const weights = [0.2126, 0.7152, 0.0722];
  return color.reduce((sum, component, index) => {
    const channel = component / 255;
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + weights[index] * linear;
  }, 0);
}

function themeContrast(first, second) {
  const light = themeLuminance(first) + 0.05;
  const dark = themeLuminance(second) + 0.05;
  return Math.max(light, dark) / Math.min(light, dark);
}

function readableThemeColor(background, ...preferred) {
  const white = [255, 255, 255];
  const black = [0, 0, 0];
  return preferred.find((color) => themeContrast(background, color) >= 4.5)
    ?? (themeContrast(background, white) > themeContrast(background, black) ? white : black);
}

function separatedThemeColor(base, adjacent, preferred, ratio) {
  if (themeContrast(base, adjacent) >= ratio) return base;
  const target = themeContrast(preferred, adjacent) >= ratio
    ? preferred : readableThemeColor(adjacent);
  for (let step = 1; step <= 20; step += 1) {
    const candidate = base.map((value, index) => Math.round(value + (target[index] - value) * step / 20));
    if (themeContrast(candidate, adjacent) >= ratio) return candidate;
  }
  return target;
}

const CHROME_THEME_NAME = "Старт — тема Chrome";

function chromeThemeManifest({ background, surface, text, muted, accent }) {
  const inactiveTab = separatedThemeColor(background, background, muted, 1.3);
  const toolbar = separatedThemeColor(surface, inactiveTab, accent, 2.65);
  const toolbarText = readableThemeColor(toolbar, text);
  return {
    manifest_version: 3,
    name: CHROME_THEME_NAME,
    version: "1.0.0",
    description: "Палитра новой вкладки «Старт».",
    theme: {
      colors: {
        frame: background,
        frame_inactive: background,
        background_tab: inactiveTab,
        background_tab_inactive: inactiveTab,
        tab_text: readableThemeColor(toolbar, accent, text),
        tab_background_text: readableThemeColor(inactiveTab, muted, text),
        tab_background_text_inactive: readableThemeColor(inactiveTab, muted, text),
        toolbar,
        toolbar_text: toolbarText,
        toolbar_button_icon: readableThemeColor(toolbar, accent, text),
        bookmark_text: toolbarText,
        omnibox_background: background,
        omnibox_text: text,
        ntp_background: background,
        ntp_text: text,
        ntp_link: accent,
      },
    },
  };
}

function zipCrc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    }
  }
  return (value ^ 0xffffffff) >>> 0;
}

// These tiny, generated text files use ZIP's STORE method (no compression).
function zipThemeFiles(files) {
  const encoder = new TextEncoder();
  const entries = Object.entries(files).map(([name, text]) => ({
    name: encoder.encode(name),
    bytes: encoder.encode(text),
  }));
  const localSize = entries.reduce((sum, entry) => sum + 30 + entry.name.length + entry.bytes.length, 0);
  const directorySize = entries.reduce((sum, entry) => sum + 46 + entry.name.length, 0);
  const archive = new Uint8Array(localSize + directorySize + 22);
  const view = new DataView(archive.buffer);
  const word = (offset, value) => view.setUint16(offset, value, true);
  const dword = (offset, value) => view.setUint32(offset, value, true);
  let local = 0;
  let directory = localSize;
  for (const { name, bytes } of entries) {
    const crc = zipCrc32(bytes);
    dword(local, 0x04034b50);
    word(local + 4, 20);
    word(local + 6, 0x0800); // UTF-8 names
    word(local + 12, 0x21); // 1980-01-01 in DOS date format
    dword(local + 14, crc);
    dword(local + 18, bytes.length);
    dword(local + 22, bytes.length);
    word(local + 26, name.length);
    archive.set(name, local + 30);
    archive.set(bytes, local + 30 + name.length);

    dword(directory, 0x02014b50);
    word(directory + 4, 20);
    word(directory + 6, 20);
    word(directory + 8, 0x0800);
    word(directory + 14, 0x21);
    dword(directory + 16, crc);
    dword(directory + 20, bytes.length);
    dword(directory + 24, bytes.length);
    word(directory + 28, name.length);
    dword(directory + 42, local);
    archive.set(name, directory + 46);
    local += 30 + name.length + bytes.length;
    directory += 46 + name.length;
  }
  dword(directory, 0x06054b50);
  word(directory + 8, entries.length);
  word(directory + 10, entries.length);
  dword(directory + 12, directorySize);
  dword(directory + 16, localSize);
  return archive;
}

function chromeThemeArchive(palette) {
  return zipThemeFiles({
    "start-chrome-theme/manifest.json": JSON.stringify(chromeThemeManifest(palette), null, 2) + "\n",
    "start-chrome-theme/README.txt": [
      "Тема Chrome из расширения «Старт».",
      "Откройте chrome://extensions и включите режим разработчика.",
      "Нажмите «Загрузить распакованное расширение» и выберите папку start-chrome-theme.",
      "Чтобы вернуться к прежнему оформлению, откройте «Настройки → Внешний вид».",
      "",
    ].join("\r\n"),
  });
}

function downloadChromeTheme() {
  const archive = chromeThemeArchive(readChromeThemePalette());
  const address = URL.createObjectURL(new Blob([archive], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = address;
  link.download = "start-chrome-theme.zip";
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(address), 30_000);
  }
}

function themeFolderStorage(mode, handle) {
  return new Promise((resolve, reject) => {
    const connection = indexedDB.open("start-chrome-theme", 1);
    connection.onupgradeneeded = () => connection.result.createObjectStore("folders");
    connection.onerror = () => reject(connection.error);
    connection.onsuccess = () => {
      const database = connection.result;
      const transaction = database.transaction("folders", mode);
      const folders = transaction.objectStore("folders");
      let request;
      if (mode === "readonly") request = folders.get("chrome-theme");
      else if (handle) request = folders.put(handle, "chrome-theme");
      else request = folders.delete("chrome-theme");
      transaction.oncomplete = () => {
        database.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });
}

async function updateThemeFolder(folder, palette) {
  const handle = await folder.getFileHandle("manifest.json");
  const file = await handle.getFile();
  const contents = JSON.parse(await file.text());
  if (contents?.name !== CHROME_THEME_NAME || contents.manifest_version !== 3 || !contents.theme?.colors
      || contents.chrome_url_overrides || contents.permissions || contents.background) {
    throw new Error("This folder does not contain a Start browser theme");
  }
  const colors = { ...contents.theme.colors, ...chromeThemeManifest(palette).theme.colors };
  if (JSON.stringify(colors) === JSON.stringify(contents.theme.colors)) return false;
  contents.theme.colors = colors;
  const stream = await handle.createWritable();
  try {
    await stream.write(JSON.stringify(contents, null, 2) + "\n");
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
  return true;
}

async function syncLinkedThemeFolder(readPalette) {
  const folder = await themeFolderStorage("readonly");
  if (!folder) return false;
  if (await folder.queryPermission({ mode: "readwrite" }) !== "granted") {
    throw new Error("Theme folder access has expired");
  }
  return updateThemeFolder(folder, readPalette());
}

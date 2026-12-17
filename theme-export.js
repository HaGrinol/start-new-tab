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

function chromeThemeManifest({ background, surface, text, muted, accent }) {
  return {
    manifest_version: 3,
    name: "Старт — тема Chrome",
    version: "1.0.0",
    description: "Палитра новой вкладки «Старт».",
    theme: {
      colors: {
        frame: background,
        frame_inactive: background,
        background_tab: background,
        background_tab_inactive: background,
        tab_text: accent,
        tab_background_text: muted,
        tab_background_text_inactive: muted,
        toolbar: surface,
        toolbar_text: text,
        toolbar_button_icon: accent,
        bookmark_text: text,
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

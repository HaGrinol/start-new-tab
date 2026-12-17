"use strict";

const settingsPanel = byId("settings-panel");
const settingsContent = byId("settings-content");
const settingsNotice = byId("settings-notice");
const settingsNav = byId("settings-nav");
const fileTasks = new Set();
const expandedItems = new WeakMap();
const layoutSections = { brand: "Логотип", search: "Поиск", shortcuts: "Ярлыки", widgets: "Блоки" };
let draftSettings;
let currentSection = "appearance";

function settingNode(tag, text = "", className = "") {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function settingsButton(text, action, className = "settings-button") {
  const button = settingNode("button", text, className);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function notifySettings(message = "") {
  settingsNotice.textContent = message;
  settingsNotice.hidden = !message;
}

function settingsGroup(title, parent = settingsContent) {
  const group = settingNode("section", "", "settings-group");
  group.append(settingNode("h3", title));
  parent.append(group);
  return group;
}

function addField(parent, labelText, record, key, options = {}) {
  const label = settingNode("label", "", "setting-field");
  const caption = settingNode("span", labelText);
  const input = settingNode(options.choices ? "select" : options.type === "textarea" ? "textarea" : "input");
  const value = record[key] ?? options.fallback ?? "";

  if (options.choices) {
    for (const [option, text] of options.choices) input.add(new Option(text, option));
  } else if (options.type !== "textarea") {
    input.type = options.type ?? "text";
  }
  if (options.placeholder) input.placeholder = options.placeholder;
  if (options.min !== undefined) input.min = options.min;
  if (options.max !== undefined) input.max = options.max;
  if (options.type === "textarea") {
    input.rows = options.rows ?? 4;
    input.spellcheck = false;
  }
  if (options.type === "checkbox") {
    input.checked = Boolean(value);
    label.classList.add("setting-toggle");
  } else {
    input.value = value;
  }
  if (options.type === "range") {
    const output = settingNode("output", `${input.value}%`);
    caption.append(output);
    input.addEventListener("input", () => { output.value = `${input.value}%`; });
  }
  input.addEventListener("input", () => {
    let updated = input.value;
    if (options.type === "checkbox") updated = input.checked;
    if (["number", "range"].includes(options.type)) updated = input.value === "" ? "" : input.valueAsNumber;
    record[key] = updated;
    options.change?.(updated);
  });
  label.append(caption, input);
  parent.append(label);
  return input;
}

function settingsDetails(parent, title) {
  const details = settingNode("details", "", "settings-details");
  const content = settingNode("div", "", "settings-detail-content");
  details.append(settingNode("summary", title), content);
  parent.append(details);
  return { details, content };
}

function styleFields(parent, models, names, title = "Размеры и цвета") {
  const { content } = settingsDetails(parent, title);
  const grid = settingNode("div", "", "settings-grid");
  content.append(grid);
  for (const [key, label] of names) {
    const input = addField(grid, label, models, key, { placeholder: "Из темы" });
    if (/(?:color|background|accent|ink|border|shadow)$/.test(key)) {
      makeColorPicker(input, () => models[key]);
    }
  }
}

function makeColorPicker(input, readValue) {
  const field = input.parentElement;
  const picker = settingNode("input", "", "setting-color");
  picker.type = "color";
  picker.setAttribute("aria-label", `Палитра: ${field.firstElementChild.textContent}`);
  const sync = () => {
    const color = readValue();
    picker.value = /^#[\da-f]{6}$/i.test(color ?? "") ? color : "#000000";
  };
  sync();
  picker.addEventListener("input", () => {
    input.value = picker.value;
    input.dispatchEvent(new Event("input"));
  });
  input.addEventListener("input", sync);
  const inputs = settingNode("div", "", "setting-color-inputs");
  field.before(inputs);
  inputs.append(field, picker);
  return inputs;
}

async function optimizeImage(file, maxSide) {
  if (file.size > 25 * 1024 * 1024) throw new Error("Image file exceeds 25 MB");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.8);
  } finally {
    bitmap.close();
  }
}

function imageField(parent, label, target, key, maxSide, change) {
  const fieldValue = target[key];
  if (typeof fieldValue === "string" && fieldValue.startsWith("data:image/")) {
    const uploaded = settingNode("div", "", "settings-inline");
    uploaded.append(settingNode("span", "Картинка из файла"), settingsButton("Убрать", () => {
      target[key] = "";
      change?.();
      renderSettings();
    }));
    parent.append(uploaded);
  } else {
    addField(parent, label, target, key, { placeholder: "https://…", change });
  }
  const upload = settingNode("label", "", "setting-upload");
  upload.append(settingNode("span", "Выбрать файл"));
  const input = settingNode("input");
  input.type = "file";
  input.accept = "image/png,image/jpeg,image/webp,image/avif,image/gif";
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    const session = draftSettings;
    const task = Symbol();
    fileTasks.add(task);
    input.disabled = true;
    try {
      const image = await optimizeImage(file, maxSide);
      if (draftSettings !== session) return;
      target[key] = image;
      change?.();
      if (input.isConnected) renderSettings();
    } catch {
      if (draftSettings === session) notifySettings("Не удалось загрузить изображение. Выберите поддерживаемый файл до 25 МБ.");
    } finally {
      input.disabled = false;
      input.value = "";
      fileTasks.delete(task);
    }
  });
  upload.append(input);
  parent.append(upload);
}

function choiceCard(parent, label, selected, action, visual, id) {
  const card = settingsButton("", action, "settings-choice");
  card.setAttribute("aria-pressed", String(selected));
  card.dataset.choice = id;
  card.append(visual, settingNode("span", label));
  parent.append(card);
}

const UI_PALETTE = [
  ["background", "Фон"], ["text", "Основной текст"], ["muted", "Вторичный текст"],
  ["surface", "Карточки"], ["border", "Границы"], ["hover", "Карточки при наведении"],
  ["accent", "Акцент"], ["on-accent", "Текст на акценте"], ["accent-soft", "Мягкий акцент"],
  ["accent-ink", "Текст на мягком акценте"], ["shadow", "Свечение"],
  ["brand-mark", "Фон значка"], ["brand-ink", "Цвет значка"],
];

function renderAppearance() {
  const theme = draftSettings.theme;
  const wallpaper = draftSettings.wallpaper;
  const themes = settingsGroup("Готовые темы");
  const choices = settingNode("div", "", "settings-choices theme-choices");
  themes.append(choices);
  for (const [id, preset] of Object.entries(PAGE_THEMES)) {
    const visual = settingNode("span", "", "theme-sample");
    preset.swatch.forEach((value, index) => visual.style.setProperty(`--swatch-${index}`, value));
    choiceCard(choices, preset.name, theme.preset === id, () => {
      theme.preset = id;
      theme.mode = "preset";
      paintAppearance(draftSettings);
      renderSettings();
      choicesFocus("theme-choices", id);
    }, visual, id);
  }
  addField(themes, "Цветовой режим", theme, "mode", {
    choices: [["preset", "Как в выбранной теме"], ["auto", "Автоматически"], ["dark", "Тёмный"], ["light", "Светлый"]],
    change: () => paintAppearance(draftSettings),
  });
  renderPersonalThemes(theme);
  const paletteGroup = settingsGroup("Свои цвета");
  const resetPalette = (modes) => {
    for (const mode of modes) theme[mode] = {};
    paintAppearance(draftSettings);
    renderSettings();
    notifySettings("Цвета выбранной темы восстановлены в предпросмотре. Нажми «Сохранить», чтобы применить сброс.");
  };
  paletteGroup.append(settingsButton("Сбросить все свои цвета", () => resetPalette(["dark", "light"])));
  const palettes = paletteGroup;
  for (const [mode, title] of [["dark", "Тёмная палитра"], ["light", "Светлая палитра"]]) {
    const { content } = settingsDetails(palettes, title);
    const grid = settingNode("div", "", "settings-grid");
    content.append(grid);
    const model = theme[mode] ??= {};
    for (const [key, label] of UI_PALETTE) {
      const defaultColor = PAGE_THEMES[theme.preset]?.[mode]?.[key];
      const input = addField(grid, label, model, key, {
        placeholder: defaultColor || "Из темы",
        change: () => paintAppearance(draftSettings),
      });
      const controls = makeColorPicker(input, () => model[key] || defaultColor);
      const reset = settingsButton("↺", () => {
        input.value = "";
        input.dispatchEvent(new Event("input"));
      }, "settings-button setting-color-reset");
      reset.title = `Сбросить цвет «${label}»`;
      reset.setAttribute("aria-label", reset.title);
      controls.append(reset);
    }
    content.append(settingsButton("Сбросить цвета этой палитры", () => resetPalette([mode])));
  }

  const browserTheme = settingsGroup("Тема браузера");
  browserTheme.append(settingNode("p",
    "Экспорт использует цвета из текущего предпросмотра, включая несохранённые изменения.", "settings-help"));
  const exportActions = settingNode("div", "", "settings-inline");
  exportActions.append(
    settingsButton("Экспортировать тему Chrome", () => {
      try {
        downloadChromeTheme();
        notifySettings("Тема подготовлена. Распакуй ZIP и загрузи папку start-chrome-theme в Chrome.");
      } catch {
        notifySettings("Не удалось подготовить ZIP с темой.");
      }
    }),
    settingsButton("Открыть страницу расширений", async () => {
      try {
        await chrome.tabs.create({ url: "chrome://extensions/" });
      } catch {
        notifySettings("Открой chrome://extensions вручную через адресную строку.");
      }
    }),
  );
  browserTheme.append(exportActions);
  if (typeof window.showDirectoryPicker === "function") addThemeFolderControls(browserTheme);

  const wallpapers = settingsGroup("Обои");
  const photos = settingNode("div", "", "settings-choices wallpaper-choices");
  wallpapers.append(photos);
  for (const [id, item] of Object.entries(PAGE_WALLPAPERS)) {
    if (id === "custom") continue;
    const visual = settingNode("span", "", "wallpaper-sample");
    if (item.thumb) {
      const image = settingNode("img");
      image.alt = "";
      image.loading = "lazy";
      image.src = item.thumb;
      visual.append(image);
    }
    choiceCard(photos, item.name, wallpaper.id === id, () => {
      wallpaper.id = id;
      paintAppearance(draftSettings);
      renderSettings();
      choicesFocus("wallpaper-choices", id);
    }, visual, id);
  }
  const { details, content } = settingsDetails(wallpapers, "Свои обои");
  details.open = wallpaper.id === "custom";
  addField(content, "Использовать свою картинку", wallpaper, "id", {
    choices: [[wallpaper.id === "custom" ? "none" : wallpaper.id, "Использовать выбранные обои"], ["custom", "Своя картинка"]],
    change: () => { paintAppearance(draftSettings); renderSettings(); },
  });
  imageField(content, "Адрес картинки", wallpaper, "image", 1920, () => {
    wallpaper.id = wallpaper.image ? "custom" : "none";
    paintAppearance(draftSettings);
  });
  addField(wallpapers, "Тонирование обоев", wallpaper, "shade", {
    type: "range", min: 0, max: 90, change: () => paintAppearance(draftSettings),
  });
}

function addThemeFolderControls(section) {
  const status = settingNode("p", "Выбери папку с распакованной темой «Старт», чтобы записывать туда цвета при сохранении.", "settings-help");
  status.setAttribute("role", "status");
  const actions = settingNode("div", "", "settings-inline");
  const choose = settingsButton("Привязать папку темы", async () => {
    try {
      const folder = await window.showDirectoryPicker({ id: "start-chrome-theme", mode: "readwrite" });
      await updateThemeFolder(folder, readChromeThemePalette());
      await themeFolderStorage("readwrite", folder);
      showLinkedFolder(folder);
    } catch (error) {
      if (error.name !== "AbortError") {
        status.textContent = "Не удалось привязать папку. Выбери папку start-chrome-theme из распакованного архива и разреши запись.";
      }
    }
  });
  const unlink = settingsButton("Отвязать папку", async () => {
    try {
      await themeFolderStorage("readwrite", null);
      showLinkedFolder(null);
    } catch {
      status.textContent = "Не удалось отвязать папку.";
    }
  });
  unlink.hidden = true;
  actions.append(choose, unlink);
  section.append(status, actions);

  function showLinkedFolder(folder) {
    unlink.hidden = !folder;
    status.textContent = folder
      ? `Папка «${folder.name}» привязана. При сохранении цвета запишутся в неё. Чтобы применить их, перезагрузи тему в Chrome или выбери эту же папку через «Загрузить распакованное расширение».`
      : "Выбери папку с распакованной темой «Старт», чтобы записывать туда цвета при сохранении.";
  }
  themeFolderStorage("readonly").then(showLinkedFolder).catch(() => {
    status.textContent = "Chrome не дал доступ к списку связанных папок. ZIP по-прежнему можно скачать.";
  });
}

function renderPersonalThemes(theme) {
  const section = settingsGroup("Мои темы");
  const library = draftSettings.personalThemes ??= [];
  const selection = { index: "" };
  const pick = addField(section, "Сохранённая тема", selection, "index", {
    choices: [["", "Выбрать тему"], ...library.map((item, index) => [String(index), item.name])],
    change: (index) => {
      apply.disabled = remove.disabled = index === "";
      name.value = index === "" ? "" : library[Number(index)].name;
    },
  });
  const actions = settingNode("div", "", "settings-inline");
  const apply = settingsButton("Применить тему", () => {
    Object.assign(theme, personalThemeSnapshot(library[Number(selection.index)].theme));
    paintAppearance(draftSettings);
    renderSettings();
  });
  const remove = settingsButton("Удалить тему", () => {
    library.splice(Number(selection.index), 1);
    renderSettings();
  });
  apply.disabled = remove.disabled = true;
  actions.append(apply, remove);
  section.append(actions);
  const name = addField(section, "Название собственной темы", {}, "name");
  name.maxLength = 60;
  section.append(settingsButton("Запомнить текущую тему", () => {
    const title = name.value.trim();
    if (!title) {
      notifySettings("Укажи название темы.");
      name.focus();
      return;
    }
    const index = library.findIndex((item) => item.name === title);
    const entry = { name: title, theme: personalThemeSnapshot(theme) };
    if (index < 0) library.push(entry);
    else library[index] = entry;
    renderSettings();
    notifySettings("Тема добавлена в список. Нажми «Сохранить», чтобы записать изменения.");
  }));
  pick.disabled = !library.length;
}

function choicesFocus(group, id) {
  settingsContent.querySelector(`.${group} [data-choice="${id}"]`)?.focus({ preventScroll: true });
}

function itemList(parent, items, options) {
  const list = settingNode("div", "", "settings-items");
  if (!expandedItems.has(items)) expandedItems.set(items, new Set());
  const expanded = expandedItems.get(items);
  parent.append(list);

  function draw(focusIndex) {
    list.replaceChildren();
    items.forEach((item, index) => {
      const { details, content } = settingsDetails(list, options.name(item, index));
      details.open = expanded.has(item);
      details.addEventListener("toggle", () => {
        if (details.open) expanded.add(item);
        else expanded.delete(item);
      });
      options.fields(content, item, (name) => {
        details.firstElementChild.textContent = name || options.name(item, index);
      });
      const actions = settingNode("div", "", "settings-inline item-actions");
      const move = (offset) => {
        const destination = index + offset;
        if (destination < 0 || destination >= items.length) return;
        [items[index], items[destination]] = [items[destination], items[index]];
        draw(destination);
        options.change?.();
      };
      const up = settingsButton("↑ Вверх", () => move(-1));
      const down = settingsButton("↓ Вниз", () => move(1));
      up.disabled = index === 0;
      down.disabled = index === items.length - 1;
      actions.append(up, down, settingsButton("Удалить", () => {
        items.splice(index, 1);
        expanded.delete(item);
        draw(Math.min(index, items.length - 1));
        if (!items.length) add.focus();
        options.change?.();
      }, "settings-button settings-danger"));
      content.append(actions);
    });
    if (focusIndex >= 0) list.children[focusIndex]?.firstElementChild.focus();
  }

  const add = settingsButton(options.addLabel, () => {
    const item = options.create();
    items.push(item);
    expanded.add(item);
    draw(items.length - 1);
    options.change?.();
  });
  parent.append(add);
  draw();
}

function renderSearchSettings() {
  const search = draftSettings.search;
  const general = settingsGroup("Строка поиска");
  addField(general, "Показывать поиск", search, "enabled", { type: "checkbox", fallback: true });
  addField(general, "Подсказка в строке", search, "placeholder");
  addField(general, "Надпись на кнопке", search, "buttonLabel");
  addField(general, "Название выпадающего списка для диктора", search, "switchLabel");
  addField(general, "Клавиша для фокуса", search, "focusKey", { placeholder: "Пусто — выключено" });
  addField(general, "Показывать выпадающий список", search, "quickSwitch", {
    choices: [["select", "Да"], ["hidden", "Нет"]],
  });
  addField(general, "Запоминать выбранный поисковик", search, "rememberSelection", { type: "checkbox", fallback: true });
  addField(general, "Открывать результаты в новой вкладке", search, "openInNewTab", { type: "checkbox" });
  styleFields(general, search.appearance ??= {}, [
    ["radius", "Скругление строки"], ["background", "Фон строки"], ["color", "Текст запроса"],
    ["border", "Граница строки"], ["placeholder", "Цвет подсказки"], ["button-radius", "Скругление кнопки"],
    ["button-background", "Фон кнопки"], ["button-color", "Текст кнопки"],
  ]);
  const engines = settingsGroup("Поисковики");
  const defaultField = addField(engines, "По умолчанию", search, "defaultEngine", { choices: [] });
  function updateDefaults() {
    defaultField.replaceChildren();
    for (const item of search.engines) {
      if (item.id) defaultField.add(new Option(item.label || item.id, item.id));
    }
    const ids = search.engines.map((item) => item.id);
    if (!ids.includes(search.defaultEngine)) search.defaultEngine = ids.find(Boolean) ?? "";
    defaultField.value = search.defaultEngine;
    defaultField.disabled = !defaultField.options.length;
  }

  itemList(engines, search.engines, {
    addLabel: "Добавить поисковик",
    name: (item) => item.label || "Новый поисковик",
    create: () => ({ id: newItemId("search", search.engines), label: "", url: "" }),
    change: updateDefaults,
    fields(parent, item, rename) {
      const fields = settingNode("div", "", "settings-item-fields");
      parent.append(fields);
      const address = addField(fields, "Адрес поиска с {query}", item, "url", {
        placeholder: "https://example.com/search?q={query}",
      });
      address.parentElement.hidden = item.type === "browser";
      addField(fields, "Провайдер", item, "type", {
        choices: [["url", "По URL"], ["browser", "Поисковик Chromium"]], fallback: "url",
        change: (type) => { address.parentElement.hidden = type === "browser"; },
      });
      addField(fields, "Название", item, "label", {
        change: (label) => { rename(label); updateDefaults(); },
      });
      addField(fields, "Идентификатор", item, "id", { change: updateDefaults });
    },
  });
  updateDefaults();
}

const SHORTCUT_STYLES = [
  ["width", "Ширина"], ["height", "Минимальная высота"], ["radius", "Скругление"],
  ["padding", "Внутренний отступ"], ["background", "Фон"], ["color", "Текст"],
  ["border", "Граница"], ["hover-background", "Фон при наведении"],
  ["font-size", "Размер подписи"], ["icon-size", "Размер значка"],
  ["icon-radius", "Скругление значка"], ["icon-fit", "Масштаб картинки"],
  ["icon-background", "Фон значка"], ["icon-color", "Цвет значка"],
  ["icon-font-size", "Размер букв значка"],
];

function renderShortcutSettings() {
  const shortcuts = draftSettings.shortcuts;
  const section = settingsGroup("Все ярлыки");
  addField(section, "Показывать ярлыки", shortcuts, "enabled", { type: "checkbox", fallback: true });
  addField(section, "Заголовок блока", shortcuts, "title");
  addField(section, "Разделитель над ярлыками", shortcuts, "showDivider", { type: "checkbox" });
  addField(section, "Отступ под поиском, в пикселях", shortcuts, "searchGap", {
    type: "number", min: 0, max: 160, fallback: 12,
    change: (value) => { if (value === "") shortcuts.searchGap = 12; },
  });
  addField(section, "Автоматические иконки сайтов", shortcuts, "autoIcons", { type: "checkbox", fallback: true });
  addField(section, "Ярлыков в строке (0 — по ширине окна)", shortcuts, "perRow", {
    type: "number", min: 0, max: 999, fallback: 0,
  });
  addField(section, "Количество в отдельных строках", shortcuts, "rowPattern", {
    placeholder: "Например, 2, 3",
  });
  section.append(settingNode("p", "2, 3 — два ярлыка в первой строке и три во второй. Для остальных строк действует общий лимит. Правило применяется отдельно внутри каждой группы.", "settings-help"));
  const pageSettingsFields = settingNode("div", "", "settings-item-fields");
  pageSettingsFields.hidden = shortcuts.paginate !== true;
  addField(section, "Разбивать ярлыки на страницы", shortcuts, "paginate", {
    type: "checkbox",
    change: (enabled) => { pageSettingsFields.hidden = !enabled; },
  });
  addField(pageSettingsFields, "Ярлыков на странице", shortcuts, "perPage", {
    type: "number", min: 0, max: 999, fallback: 12,
  });
  pageSettingsFields.append(settingNode("p", "0 — перенос только вручную. Ярлыки с заданной страницей остаются на ней, даже если лимит превышен.", "settings-help"));
  section.append(pageSettingsFields);
  addField(section, "Открывать в новой вкладке", shortcuts, "openInNewTab", { type: "checkbox" });
  styleFields(section, shortcuts.appearance ??= {}, SHORTCUT_STYLES);
  const groups = shortcuts.groups ??= [];
  const grouped = settingsGroup("Группы ярлыков");
  itemList(grouped, groups, {
    addLabel: "Добавить группу",
    name: (group) => group.title || "Новая группа",
    create: () => ({ id: newItemId("group", groups), title: "Новая группа", page: 0, align: "stretch" }),
    change: () => renderSettings(),
    fields(parent, group, rename) {
      addField(parent, "Название группы", group, "title", {
        change: (title) => {
          rename(title);
          for (const select of settingsContent.querySelectorAll("select[data-shortcut-group]")) {
            for (const option of select.options) {
              if (option.value === group.id) option.textContent = title || group.id;
            }
          }
        },
      });
      addField(parent, "Страница группы при включённом делении (0 — автоматически)", group, "page", { type: "number", min: 0, max: 999, fallback: 0 });
      addField(parent, "Положение на странице", group, "align", {
        choices: [["stretch", "На всю ширину"], ["start", "Слева"], ["center", "По центру"], ["end", "Справа"]],
        fallback: "stretch",
      });
    },
  });
  const list = settingsGroup("Мои ярлыки");
  itemList(list, shortcuts.items, {
    addLabel: "Добавить ярлык",
    name: (item) => item.label || "Новый ярлык",
    create: () => ({ id: newItemId("link", shortcuts.items), label: "", url: "" }),
    fields(parent, item, rename) {
      addField(parent, "Название", item, "label", { change: rename });
      addField(parent, "Адрес", item, "url", { placeholder: "https://…" });
      addField(parent, "Идентификатор для CSS", item, "id");
      const membership = { group: groups.some((group) => group.id === item.group) ? item.group : "" };
      const groupPicker = addField(parent, "Группа", membership, "group", {
        choices: [["", "Без группы"], ...groups.map((group) => [group.id, group.title || group.id])],
        change: (value) => { item.group = value; },
      });
      groupPicker.dataset.shortcutGroup = "";
      addField(parent, "Страница ярлыка при включённом делении (0 — автоматически или из группы)", item, "page", {
        type: "number", min: 0, max: 999, fallback: 0,
      });
      addField(parent, "Буквы или эмодзи для значка", item, "icon");
      addField(parent, "Показывать подпись", item, "showLabel", { type: "checkbox", fallback: true });
      const link = { target: item.openInNewTab === undefined ? "inherit" : String(item.openInNewTab) };
      addField(parent, "Где открывать", link, "target", {
        choices: [["inherit", "Как для всех ярлыков"], ["false", "В этой вкладке"], ["true", "В новой вкладке"]],
        change: (value) => {
          if (value === "inherit") delete item.openInNewTab;
          else item.openInNewTab = value === "true";
        },
      });
      imageField(parent, "Картинка значка", item, "image", 256);
      const icon = { mode: item.autoIcon === undefined ? "inherit" : String(item.autoIcon) };
      addField(parent, "Иконка сайта", icon, "mode", {
        choices: [["inherit", "Как для всех ярлыков"], ["true", "Подгружать"], ["false", "Использовать буквы или эмодзи"]],
        change: (value) => {
          if (value === "inherit") delete item.autoIcon;
          else item.autoIcon = value === "true";
        },
      });
      styleFields(parent, item.appearance ??= {}, SHORTCUT_STYLES);
    },
  });
}

function renderWidgetSettings() {
  const widgets = draftSettings.widgets;
  const section = settingsGroup("HTML и сайты");
  addField(section, "Показывать блоки", widgets, "enabled", { type: "checkbox", fallback: true });
  addField(section, "Колонок на широком экране", widgets, "columns", { type: "number", min: 1, max: 6 });
  itemList(section, widgets.items, {
    addLabel: "Добавить блок",
    name: (item) => item.title || "Новый блок",
    create: () => ({ id: newItemId("widget", widgets.items), type: "html", title: "", html: "", span: 1 }),
    fields(parent, item, rename) {
      addField(parent, "Включить блок", item, "enabled", { type: "checkbox", fallback: true });
      addField(parent, "Заголовок", item, "title", { change: rename });
      addField(parent, "Идентификатор для CSS", item, "id");
      addField(parent, "Высота", item, "height", { placeholder: "16rem" });
      addField(parent, "Колонок занимает", item, "span", { type: "number", min: 1, max: 6 });
      const fallback = typeof item.html === "string" ? "html" : "url";
      const htmlFields = settingNode("div", "", "settings-item-fields");
      const siteFields = settingNode("div", "", "settings-item-fields");
      const setVisibility = (type) => {
        htmlFields.hidden = type !== "html";
        siteFields.hidden = type !== "url";
      };
      addField(parent, "Содержимое", item, "type", {
        choices: [["html", "Мой HTML"], ["url", "Сайт по адресу"]], fallback, change: setVisibility,
      });
      addField(htmlFields, "HTML", item, "html", { type: "textarea", rows: 5 });
      addField(htmlFields, "CSS блока", item, "css", { type: "textarea" });
      addField(siteFields, "Адрес сайта", item, "url", { placeholder: "https://…" });
      addField(siteFields, "Разрешить доверенному сайту доступ к своему хранилищу", item, "allowSameOrigin", { type: "checkbox" });
      parent.append(htmlFields, siteFields);
      setVisibility(item.type || fallback);
    },
  });
}

function renderPageSettings() {
  const layout = draftSettings.layout;
  const page = settingsGroup("Страница");
  addField(page, "Название вкладки", draftSettings, "pageTitle");
  addField(page, "Максимальная ширина", layout, "maxWidth");
  addField(page, "Отступ сверху", layout, "topSpace");
  addField(page, "Расстояние между блоками", layout, "gap");
  addField(page, "Шрифт", layout, "font");
  addField(page, "Фон в CSS", layout, "background", { placeholder: "Из темы" });
  const { content: orderFields } = settingsDetails(page, "Порядок блоков");
  const sectionIds = Object.keys(layoutSections);
  const order = [...new Set([...(layout.order ?? []), ...sectionIds])].filter((id) => sectionIds.includes(id));
  const orderInputs = order.map((name, index) => addField(orderFields, `Позиция ${index + 1}`, {}, "position", {
    choices: Object.entries(layoutSections), fallback: name,
    change: (value) => {
      const match = order.indexOf(value);
      [order[index], order[match]] = [order[match], order[index]];
      layout.order = [...order];
      orderInputs.forEach((input, position) => { input.value = order[position]; });
    },
  }));
  const logo = draftSettings.logo;
  const brand = settingsGroup("Логотип");
  addField(brand, "Показывать логотип", logo, "enabled", { type: "checkbox", fallback: true });
  addField(brand, "Текст", logo, "text");
  addField(brand, "Показывать текст", logo, "showText", { type: "checkbox", fallback: true });
  addField(brand, "Показывать встроенный знак", logo, "showMark", { type: "checkbox", fallback: true });
  imageField(brand, "Картинка логотипа", logo, "image", 800);
  styleFields(brand, logo.appearance ??= {}, [
    ["color", "Цвет текста"], ["font-size", "Размер текста"], ["image-width", "Ширина картинки"],
    ["image-height", "Высота картинки"], ["mark-size", "Размер знака"], ["mark-radius", "Скругление знака"],
  ]);
  addField(settingsGroup("Пользовательские стили"), "CSS всей вкладки", draftSettings, "customCSS", {
    type: "textarea", rows: 8,
  });
}

function newItemId(prefix, items) {
  const used = new Set(items.map((item) => item.id));
  let number = items.length + 1;
  while (used.has(`${prefix}-${number}`)) number += 1;
  return `${prefix}-${number}`;
}

const settingsSections = {
  appearance: ["Оформление", renderAppearance],
  search: ["Поиск", renderSearchSettings],
  shortcuts: ["Ярлыки", renderShortcutSettings],
  widgets: ["Блоки", renderWidgetSettings],
  page: ["Страница и CSS", renderPageSettings],
};

function renderSettings(resetScroll = false) {
  const previousScroll = settingsContent.scrollTop;
  settingsContent.replaceChildren();
  settingsSections[currentSection][1]();
  settingsContent.scrollTop = resetScroll ? 0 : previousScroll;
  for (const item of settingsNav.children) {
    if (item.dataset.section === currentSection) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
}

function validateSettings(settings) {
  if (!parseShortcutRowPattern(settings.shortcuts.rowPattern)) {
    return ["shortcuts", "Укажи целые числа от 1 до 999 через запятую, например 2, 3."];
  }
  if (settings.wallpaper.id === "custom" && !imageUrl(settings.wallpaper.image)) {
    return ["appearance", "Укажите адрес или выберите файл для своих обоев."];
  }
  if (settings.search.enabled !== false) {
    const engines = settings.search.engines;
    if (!engines.length || getEngines(engines).size !== engines.length) {
      return ["search", "Проверьте название, уникальный идентификатор и адрес с {query} у каждого поисковика."];
    }
  }
  if (settings.shortcuts.enabled !== false && settings.shortcuts.items.some((item) =>
    !item.label?.trim() || !parseUrl(item.url, [...httpProtocols, "mailto:"]))) {
    return ["shortcuts", "У каждого ярлыка должны быть название и корректный адрес."];
  }
  if (settings.widgets.enabled !== false && settings.widgets.items.some((item) =>
    item.enabled !== false && (item.type === "url" || (item.type !== "html" && typeof item.html !== "string"))
    && !parseUrl(item.url, httpProtocols))) {
    return ["widgets", "Проверьте адрес у каждого включённого блока с сайтом."];
  }
  return null;
}

for (const [section, [name]] of Object.entries(settingsSections)) {
  const button = settingsButton(name, () => {
    currentSection = section;
    notifySettings();
    renderSettings(true);
  }, "settings-nav-button");
  button.dataset.section = section;
  settingsNav.append(button);
}

byId("settings-launch").addEventListener("click", () => {
  draftSettings = structuredClone(pageSettings);
  currentSection = "appearance";
  notifySettings();
  renderSettings(true);
  settingsPanel.showModal();
});
byId("settings-close").addEventListener("click", () => {
  if (!byId("settings-form").inert) settingsPanel.close();
});
byId("settings-cancel").addEventListener("click", () => settingsPanel.close());
settingsPanel.addEventListener("cancel", (event) => {
  if (byId("settings-form").inert) event.preventDefault();
});
settingsPanel.addEventListener("close", () => {
  draftSettings = null;
  fileTasks.clear();
  paintAppearance(pageSettings);
});
byId("settings-reset").addEventListener("click", () => {
  const library = draftSettings.personalThemes;
  draftSettings = structuredClone(pageDefaults);
  if (library?.length) draftSettings.personalThemes = library;
  fileTasks.clear();
  paintAppearance(draftSettings);
  renderSettings(true);
  notifySettings("Исходные настройки восстановлены в предпросмотре. Нажмите «Сохранить», чтобы применить их.");
});
const settingsForm = byId("settings-form");
settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (settingsForm.inert) return;
  if (fileTasks.size) {
    notifySettings("Дождитесь окончания обработки картинки.");
    return;
  }
  const issue = validateSettings(draftSettings);
  if (issue) {
    currentSection = issue[0];
    renderSettings(true);
    notifySettings(issue[1]);
    return;
  }
  try {
    if (JSON.stringify(draftSettings) === JSON.stringify(pageDefaults)) {
      localStorage.removeItem(SETTINGS_KEY);
    } else {
      savePageSettings(draftSettings);
    }
    if (draftSettings.search.defaultEngine !== pageSettings.search.defaultEngine) {
      try {
        localStorage.removeItem(`start-search-provider:${draftSettings.search.defaultEngine}`);
      } catch {
        // The layout settings have already been saved.
      }
    }
    if (typeof window.showDirectoryPicker === "function") {
      settingsForm.inert = true;
      let note = "";
      try {
        if (await syncLinkedThemeFolder(readChromeThemePalette)) {
          note = "Цвета записаны в папку темы. Чтобы увидеть их в интерфейсе Chrome, перезагрузи тему.";
        }
      } catch {
        note = "Настройки вкладки сохранены. Чтобы обновить файлы темы Chrome, заново привяжи папку в разделе «Оформление».";
      } finally {
        settingsForm.inert = false;
      }
      if (note) {
        try {
          sessionStorage.setItem("start-theme-sync-notice", note);
        } catch {
          // Session storage is optional for the save notification.
        }
      }
    }
    location.reload();
  } catch {
    notifySettings("Не удалось сохранить настройки. Проверьте доступ к хранилищу или уменьшите размер картинок.");
  }
});

try {
  const note = sessionStorage.getItem("start-theme-sync-notice");
  if (note) {
    const status = byId("theme-sync-status");
    status.textContent = note;
    status.hidden = false;
    sessionStorage.removeItem("start-theme-sync-notice");
  }
} catch {
  // Session storage is optional for the save notification.
}

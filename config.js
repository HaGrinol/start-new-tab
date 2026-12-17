// Исходные настройки в UTF-8. Сохранённые в интерфейсе настройки имеют приоритет.
window.START_PAGE_CONFIG = {
  pageTitle: "Новая вкладка",
  personalThemes: [],

  theme: {
    preset: "neon", // neon, violet, arctic, paper или chrome
    mode: "preset", // preset, auto, light или dark
    // Пустые объекты используют встроенные цвета. Значения — обычный CSS.
    // Свойства: background, text, muted, surface, border, hover, accent,
    // on-accent, accent-soft, accent-ink, shadow, brand-mark, brand-ink.
    light: {
      // background: "#f4f7fc",
      // accent: "#3459ac",
    },
    dark: {
      // background: "#181b23",
      // accent: "#a9c5ff",
    },
  },
  wallpaper: {
    id: "none", // none, aurora, city, dunes или custom
    image: "", // Адрес либо загруженное в настройках изображение
    shade: 48, // Затемнение или осветление, от 0 до 90
  },

  layout: {
    order: ["brand", "search", "shortcuts", "widgets"],
    maxWidth: "100rem",
    topSpace: "clamp(3rem, 11vh, 7rem)",
    gap: "2.5rem",
    // background принимает цвет, градиент или url("./images/wallpaper.jpg").
    background: "",
    font: 'system-ui, "Segoe UI", sans-serif',
  },

  logo: {
    enabled: true,
    text: "Старт",
    image: "", // Например "./images/logo.png", https://… или data:image/…
    showText: true,
    showMark: true,
    appearance: {
      // color: "#3459ac", "font-size": "4rem", "image-width": "8rem",
      // "image-height": "4rem", "mark-size": "3.5rem", "mark-radius": "1rem",
    },
  },

  search: {
    enabled: true,
    placeholder: "Что хотите найти?",
    buttonLabel: "Найти",
    switchLabel: "Поисковик",
    defaultEngine: "browser",
    quickSwitch: "select", // select или hidden
    rememberSelection: true,
    openInNewTab: false,
    focusKey: "/",
    appearance: {
      // radius: "18px", background: "#fff", color: "#202124",
      // "button-background": "#3459ac", "button-color": "#fff",
    },
    engines: [
      { id: "browser", label: "По умолчанию", type: "browser" },
      { id: "google", label: "Google", url: "https://www.google.com/search?q={query}" },
      { id: "yandex", label: "Яндекс", url: "https://yandex.ru/search/?text={query}" },
      { id: "duckduckgo", label: "DuckDuckGo", url: "https://duckduckgo.com/?q={query}" },
      // { id: "brave", label: "Brave", url: "https://search.brave.com/search?q={query}" },
    ],
  },

  shortcuts: {
    enabled: true,
    title: "Ярлыки",
    showDivider: false,
    searchGap: 12, // Расстояние от поиска в пикселях
    autoIcons: true,
    paginate: false, // Без страниц ярлыки переносятся по ширине в следующие строки
    perRow: 0, // 0 — по ширине окна, 2 — не больше двух ярлыков в строке
    rowPattern: "", // Например "2, 3": количество в первой и второй строках
    perPage: 12, // 0 отключает автоматический перенос
    groups: [
      // { id: "work", title: "Работа", page: 1, align: "start" },
    ],
    openInNewTab: false,
    appearance: {
      // Эти параметры можно задать для всех ярлыков или в отдельном appearance.
      // width: "9rem", height: "7rem", radius: "1.25rem", padding: "1rem",
      // background: "#fff", color: "#202124", border: "#dadce0",
      // "hover-background": "#f0f4ff", "font-size": "0.9rem",
      // "icon-size": "2.5rem", "icon-radius": "12px", "icon-fit": "contain",
      // "icon-background": "#e8f0fe", "icon-color": "#1955a5",
    },
    items: [
      {
        id: "mail", label: "Почта", url: "https://mail.google.com/", icon: "M",
      },
      {
        id: "calendar", label: "Календарь", url: "https://calendar.google.com/", icon: "31",
      },
      {
        id: "youtube", label: "YouTube", url: "https://www.youtube.com/", icon: "▶",
      },
      {
        id: "github", label: "GitHub", url: "https://github.com/", icon: "GH",
      },
      {
        id: "wikipedia", label: "Википедия", url: "https://ru.wikipedia.org/", icon: "W",
      },
      // Для картинки добавьте image: "./images/icon.png".
      // showLabel: false оставляет только значок. openInNewTab работает для каждого ярлыка.
      // group: "work" помещает ярлык в группу. page: 2 задаёт страницу вручную.
    ],
  },

  widgets: {
    enabled: true,
    columns: 2,
    items: [
      // Чтобы включить пример, поменяйте enabled на true.
      {
        enabled: false,
        id: "notes",
        title: "Памятка",
        span: 1,
        height: "10rem",
        html: `
          <strong>Ссылки под рукой</strong>
          <ul>
            <li><a href="https://developer.mozilla.org/ru/">Документация MDN</a></li>
            <li><a href="https://www.wikipedia.org/">Википедия</a></li>
          </ul>
        `,
        css: `ul { padding-inline-start: 1.25rem; } li + li { margin-top: .35rem; }`,
      },
      {
        enabled: false,
        id: "website",
        title: "Встроенный сайт",
        url: "https://example.com/",
        span: 2,
        height: "22rem",
        // allowSameOrigin: true, // Если доверенный сайт требует cookies или хранилище
      },
    ],
  },

  // CSS всей новой вкладки. Стили HTML-блоков задаются в их собственном css.
  customCSS: `
    /* .shortcut[data-id="github"] { --shortcut-radius: 999px; } */
    /* .brand { justify-content: center; } */
  `,
};

/* 아이콘 모음. HTML에서는 <svg class="icon" aria-hidden="true"><use href="#icon-search"></use></svg>로 쓴다 */
"use strict";
(() => {
  const paths = {
    dash: "M4 4h7v7H4z M13 4h7v4h-7z M13 11h7v9h-7z M4 14h7v6H4z",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20a7.5 7.5 0 0 1 15 0",
    calendar: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M4 10h16 M8 3v4 M16 3v4",
    notice: "M4 10v4h4l6 4V6l-6 4z M17.5 9.5a4 4 0 0 1 0 5",
    settings: "M4 7h9 M19 7h1 M4 17h1 M11 17h9 M18.6 7a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0z M10.6 17a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0z",
    staff: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 19a6.5 6.5 0 0 1 13 0 M16 4.6a3.5 3.5 0 0 1 0 5.8 M18 13.6a6.5 6.5 0 0 1 3.5 5.4",
    history: "M12 7.5V12l3 2 M4 12a8 8 0 1 0 2.6-5.9 M4 4v4h4",
    center: "M5 3h14v18H5z M9.5 21v-4h5v4 M9 7h1.5 M13.5 7H15 M9 11h1.5 M13.5 11H15",
    key: "M12 15.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z M10.7 12.3L19 4 M15.5 7.5l3 3",
    document: "M6 3h9l3 3v15H6z M9 10h6 M9 14h6 M9 18h4",
    phone: "M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M11 18h2",
    inbox: "M4 13l2.5-8h11L20 13v6H4z M4 13h5l1.2 2.5h3.6L15 13h5",
    menu: "M4 7h16 M4 12h16 M4 17h16",
    search: "M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z M20 20l-3.7-3.7",
    plus: "M12 5v14 M5 12h14",
    refresh: "M20 11a8 8 0 1 0-2.3 6 M20 5v6h-6",
    right: "M10 6l6 6-6 6",
    back: "M14 6l-6 6 6 6",
    down: "M7 10l5 5 5-5",
    up: "M7 14l5-5 5 5",
    close: "M6 6l12 12 M18 6L6 18",
    more: "M5 11.2a.8.8 0 1 0 .01 0z M12 11.2a.8.8 0 1 0 .01 0z M19 11.2a.8.8 0 1 0 .01 0z",
    alert: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M12 8v5 M12 16h.01",
    offline: "M3 3l18 18 M6.3 8.6A5.5 5.5 0 0 0 7.5 19h10 M20.4 16.8A4.2 4.2 0 0 0 17 10h-.8A6 6 0 0 0 10 6"
  };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" hidden>' + Object.entries(paths).map(([k, d]) => `<symbol id="icon-${k}" viewBox="0 0 24 24"><path d="${d}"/></symbol>`).join("") + "</svg>";
  document.body.insertAdjacentHTML("afterbegin", svg);
})();

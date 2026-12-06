import "./style.css";

const route = new URLSearchParams(window.location.search);
const { mountApp } = await (route.has("update-prompt")
  ? import("./update-prompt.tsx")
  : route.has("instrument-rules") ? import("./instrument-rules-window.tsx") : import("./app.tsx"));

const dispose = mountApp(document.getElementById("app")!);
if (import.meta.hot) import.meta.hot.dispose(dispose);

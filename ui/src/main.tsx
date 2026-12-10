import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { SecondaryVideoWindow } from "./features/player/SecondaryVideoWindow";
import "./styles/tokens.css";
import "./styles/globals.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("PAU◉TA: no se encontró el contenedor #root");
}

const secondary =
  new URLSearchParams(window.location.search).get("secondary") === "1";

createRoot(container).render(
  <StrictMode>{secondary ? <SecondaryVideoWindow /> : <App />}</StrictMode>,
);

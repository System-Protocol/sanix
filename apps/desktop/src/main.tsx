/** Entry point: mounts the React application into the page. */
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AppProvider } from "./context";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  // StrictMode runs extra checks during development; it has no effect in production.
  <React.StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </React.StrictMode>,
);

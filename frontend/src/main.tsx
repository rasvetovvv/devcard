import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import "./styles.css";

// Mark JS as active so scroll-reveal hidden states only apply when an
// IntersectionObserver is guaranteed to run (no flash of invisible content).
document.documentElement.classList.add("has-js");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

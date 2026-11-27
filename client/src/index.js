import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";

// Order matters: tokens define the custom properties every later sheet reads,
// base resets the document, primitives provide the shared component classes.
// Component stylesheets are imported by the components themselves.
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/primitives.css";


// Render the app component in the root html element. Wrap the component in the router.
const container = document.getElementById("root");
const root = createRoot(container);

root.render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);


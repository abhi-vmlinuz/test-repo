import React from "react";
import ReactDOM from "react-dom/client";
import { M3eTheme } from "@m3e/react/theme";
import "@/index.css";
import App from "@/App";

/**
 * MSW mocking is available for local development only.
 * Run `npm run dev:mock` to enable it.
 * See docs/STANDALONE_DEVELOPMENT.md for details.
 */

ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
        {/* Euphoria event theme: Doomsday-inspired palette derived from one seed color. */}
        <M3eTheme color="#22C55E" scheme="dark" variant="fidelity" motion="expressive">
            <App />
        </M3eTheme>
    </React.StrictMode>
);

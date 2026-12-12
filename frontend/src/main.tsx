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
        {/* Euphoria event theme: white surfaces with the Doomsday green accent. */}
        <M3eTheme color="#22C55E" scheme="light" variant="fidelity" motion="expressive">
            <App />
        </M3eTheme>
    </React.StrictMode>
);

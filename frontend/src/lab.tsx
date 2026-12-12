import ReactDOM from "react-dom/client";
import { M3eTheme } from "@m3e/react/theme";

const SEED = "#22C55E";
const VARIANTS = ["expressive", "fidelity", "content", "vibrant", "tonal-spot"] as const;

function Lab() {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
        gap: 16,
        padding: 16,
        fontFamily: "Inter, sans-serif",
      }}
    >
      {VARIANTS.map((v) => (
        <M3eTheme
          key={v}
          id={`t-${v}`}
          data-variant={v}
          color={SEED}
          scheme="dark"
          variant={v}
          motion="expressive"
          style={{ padding: 16, borderRadius: 12, minHeight: 220 }}
        >
          <div style={{ fontSize: 18, fontWeight: 700 }}>{v}</div>
          <p style={{ fontSize: 13 }}>Doomsday seed {SEED}</p>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <div style={{ width: 40, height: 40, borderRadius: 8, background: "var(--md-sys-color-primary)" }} />
            <div style={{ width: 40, height: 40, borderRadius: 8, background: "var(--md-sys-color-primary-container)" }} />
            <div style={{ width: 40, height: 40, borderRadius: 8, background: "var(--md-sys-color-tertiary)" }} />
            <div style={{ width: 40, height: 40, borderRadius: 8, background: "var(--md-sys-color-surface-container)" }} />
          </div>
        </M3eTheme>
      ))}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<Lab />);

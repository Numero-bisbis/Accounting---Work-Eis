import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import "./puppertino.css";
import "./styles.css";

registerSW({ immediate: true });

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="screen pad">
        <h1>Something went wrong</h1>
        <p>Your information is safe. Please tap “Try again”. If it keeps happening, send a screenshot to your helper.</p>
        <p className="hint">{String(this.state.error.message)}</p>
        <button className="p-button p-button-touch p-button-touch-large p-button-primary wide" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

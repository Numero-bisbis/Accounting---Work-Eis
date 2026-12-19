import { useEffect, useState } from "react";
import { askPersistentStorage } from "./db";
import { useOpenStatement } from "./hooks";
import { HomeScreen } from "./screens/Home";
import { HoursScreen } from "./screens/Hours";
import { ReceiptsScreen } from "./screens/Receipts";
import { StatementsScreen } from "./screens/Statements";
import { TotalsScreen } from "./screens/Totals";
import { SettingsScreen } from "./screens/Settings";

export type Tab = "home" | "hours" | "receipts" | "statements" | "totals" | "settings";
export type Go = (tab: Tab, action?: string) => void;

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: "home", icon: "🏠", label: "Home" },
  { id: "hours", icon: "🕒", label: "Hours" },
  { id: "receipts", icon: "🧾", label: "Receipts" },
  { id: "statements", icon: "📄", label: "Statements" },
  { id: "totals", icon: "📊", label: "Totals" },
];

export default function App() {
  const statement = useOpenStatement();
  const [tab, setTab] = useState<Tab>("home");
  const [action, setAction] = useState<{ value?: string; n: number }>({ n: 0 });

  useEffect(() => {
    askPersistentStorage();
  }, []);

  const go: Go = (t, a) => {
    setTab(t);
    setAction((x) => ({ value: a, n: x.n + 1 }));
    window.scrollTo(0, 0);
  };

  if (!statement) return <div className="loading">Loading…</div>;
  const key = `${tab}-${action.n}`;

  return (
    <div className="app">
      <main>
        {tab === "home" && <HomeScreen statement={statement} go={go} />}
        {tab === "hours" && <HoursScreen key={key} statement={statement} action={action.value} />}
        {tab === "receipts" && <ReceiptsScreen key={key} statement={statement} action={action.value} />}
        {tab === "statements" && <StatementsScreen key={key} statement={statement} action={action.value} />}
        {tab === "totals" && <TotalsScreen />}
        {tab === "settings" && <SettingsScreen onBack={() => go("home")} />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? "tab-on" : ""}`} onClick={() => go(t.id)}>
            <span className="tab-icon">{t.icon}</span>
            <span className="tab-label">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

import { useEffect, useState } from "react";
import { ChartBar, Clock, FileText, House, Receipt } from "@phosphor-icons/react";
import { askPersistentStorage, db } from "./db";
import { useOpenStatement } from "./hooks";
import { HomeScreen } from "./screens/Home";
import { HoursScreen } from "./screens/Hours";
import { ReceiptsScreen } from "./screens/Receipts";
import { InvoicesScreen } from "./screens/Invoices";
import { TotalsScreen } from "./screens/Totals";
import { SettingsScreen } from "./screens/Settings";

export type Tab = "home" | "hours" | "receipts" | "invoices" | "totals" | "settings";
export type Go = (tab: Tab, action?: string, files?: File[]) => void;

const TABS: { id: Tab; Icon: typeof House; label: string }[] = [
  { id: "home", Icon: House, label: "Home" },
  { id: "hours", Icon: Clock, label: "Hours" },
  { id: "receipts", Icon: Receipt, label: "Receipts" },
  { id: "invoices", Icon: FileText, label: "Invoices" },
  { id: "totals", Icon: ChartBar, label: "Totals" },
];

export default function App() {
  const statement = useOpenStatement();
  const [tab, setTab] = useState<Tab>("home");
  const [action, setAction] = useState<{ value?: string; files?: File[]; n: number }>({ n: 0 });

  const [dbError, setDbError] = useState("");

  useEffect(() => {
    askPersistentStorage();
    db.open().catch((e: Error) => setDbError(`${e.name}: ${e.message}`));
  }, []);

  const go: Go = (t, a, files) => {
    setTab(t);
    setAction((x) => ({ value: a, files, n: x.n + 1 }));
    window.scrollTo(0, 0);
  };

  if (dbError) {
    return (
      <div className="screen pad">
        <h1>The app can't save on this phone</h1>
        <p>
          Safari is blocking the app's storage. If Safari is in <strong>Private</strong> mode, switch it off (tap the tabs
          button, then “Private”). Then open the app again.
        </p>
        <p className="hint">{dbError}</p>
        <button className="p-button p-button-touch p-button-touch-large p-button-primary wide" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  }
  if (!statement) return <div className="loading" />;
  const key = `${tab}-${action.n}`;

  return (
    <div className="app">
      <main>
        {tab === "home" && <HomeScreen statement={statement} go={go} />}
        {tab === "hours" && <HoursScreen key={key} statement={statement} action={action.value} files={action.files} />}
        {tab === "receipts" && <ReceiptsScreen key={key} statement={statement} action={action.value} files={action.files} />}
        {tab === "invoices" && <InvoicesScreen key={key} statement={statement} action={action.value} />}
        {tab === "totals" && <TotalsScreen />}
        {tab === "settings" && <SettingsScreen onBack={() => go("home")} />}
      </main>
      <nav className="p-tab-bar p-tab-bar-fixed tabbar" aria-label="Sections">
        {TABS.map(({ id, Icon, label }) => (
          <button
            key={id}
            className="p-tab-bar__tab"
            aria-current={tab === id || (tab === "settings" && id === "home") ? "page" : undefined}
            onClick={() => go(id)}
          >
            <Icon size={26} weight={tab === id ? "fill" : "regular"} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

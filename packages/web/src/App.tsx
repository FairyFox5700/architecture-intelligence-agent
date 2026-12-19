// Milestone-1 shell: repo URL form (FR-7 placeholder) + tabs over a static
// fixture (TASKS.md T8.2 step 1). T8.6 swaps the fixture for the live stream.
import { useState } from "react";
import sample from "./fixtures/sample-analysis.json";
import type { ArchitectureAnalysis } from "./api/types";
import { ArchitectureGraph } from "./components/ArchitectureGraph";
import { ComponentExplorer } from "./components/ComponentExplorer";
import { RiskDashboard } from "./components/RiskDashboard";
import { Chat } from "./components/Chat";

const analysis = sample as ArchitectureAnalysis;

type Tab = "graph" | "explorer" | "risks" | "chat";

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ padding: 12, border: "1px solid #e2e8f0", borderRadius: 8, textAlign: "center", minWidth: 100 }}>
      <div style={{ fontSize: 28, fontWeight: 700 }}>{value}</div>
      <div style={{ fontSize: 12, color: "#64748b" }}>{label}</div>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>("graph");
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [repoUrl, setRepoUrl] = useState("");

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <h1>Architecture Intelligence Agent</h1>
      <p style={{ color: "#64748b" }}>
        Illustrative output from a static fixture — not a live analysis (SPEC.md Milestone 1, TASKS.md Phase 8).
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          placeholder="https://github.com/org/repo"
          value={repoUrl}
          onChange={(e) => setRepoUrl(e.target.value)}
          style={{ flex: 1, padding: 8 }}
        />
        <button disabled title="Backend /analyze not implemented yet (TASKS.md Phase 5)">
          Analyze
        </button>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
        <StatCard label="Components" value={analysis.stats.componentCount} />
        <StatCard label="Dependencies" value={analysis.stats.dependencyCount} />
        <StatCard label="Potential risks" value={analysis.stats.riskCount} />
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {(["graph", "explorer", "risks", "chat"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{ fontWeight: tab === t ? 700 : 400 }}
          >
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === "graph" && (
        <ArchitectureGraph analysis={analysis} onSelectComponent={setSelectedId} />
      )}
      {tab === "explorer" && (
        <ComponentExplorer
          components={analysis.components}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      )}
      {tab === "risks" && <RiskDashboard analysis={analysis} />}
      {tab === "chat" && <Chat />}
    </div>
  );
}

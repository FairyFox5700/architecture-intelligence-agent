// Milestone-1 shell: repo URL form wired to the live backend (TASKS.md T8.6).
// Falls back to the static fixture until a repo has been analyzed.
import { useState } from "react";
import sample from "./fixtures/sample-analysis.json";
import type { ArchitectureAnalysis } from "./api/types";
import { analyzeRepo, ApiError } from "./api/client";
import { ArchitectureGraph } from "./components/ArchitectureGraph";
import { ComponentExplorer } from "./components/ComponentExplorer";
import { RiskDashboard } from "./components/RiskDashboard";
import { Chat } from "./components/Chat";

const fixtureAnalysis = sample as ArchitectureAnalysis;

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
  const [branch, setBranch] = useState("");
  const [analysis, setAnalysis] = useState<ArchitectureAnalysis>(fixtureAnalysis);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function handleAnalyze() {
    if (!repoUrl.trim()) return;
    setLoading(true);
    setError(undefined);
    try {
      const result = await analyzeRepo(repoUrl.trim(), branch.trim() || undefined);
      setAnalysis(result);
      setIsLive(true);
      setSelectedId(undefined);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reach the analysis backend.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <h1>Architecture Intelligence Agent</h1>
      <p style={{ color: "#64748b" }}>
        {isLive
          ? `Live analysis of ${analysis.repository.url} @ ${analysis.repository.branch}.`
          : "Showing a static fixture — submit a repo URL below for a live analysis."}
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <input
          placeholder="https://github.com/org/repo"
          value={repoUrl}
          onChange={(e) => setRepoUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAnalyze()}
          style={{ flex: 1, padding: 8 }}
        />
        <input
          placeholder="branch (optional)"
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAnalyze()}
          style={{ width: 160, padding: 8 }}
        />
        <button onClick={handleAnalyze} disabled={loading || !repoUrl.trim()}>
          {loading ? "Analyzing..." : "Analyze"}
        </button>
      </div>

      {error && <p style={{ color: "#dc2626", marginBottom: 16 }}>{error}</p>}
      {!error && <div style={{ marginBottom: 16 }} />}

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
      {tab === "chat" && <Chat analysis={analysis} />}
    </div>
  );
}

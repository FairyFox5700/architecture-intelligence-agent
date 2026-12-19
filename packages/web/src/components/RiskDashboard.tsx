// FR-7.3/7.4 Risk dashboard — grouped by severity, evidence links to GitHub blob.
import type { ArchitectureAnalysis, RiskFinding, RiskSeverity } from "../api/types";

const SEVERITY_ORDER: RiskSeverity[] = ["high", "medium", "low"];
const SEVERITY_COLOR: Record<RiskSeverity, string> = {
  high: "#dc2626",
  medium: "#d97706",
  low: "#65a30d",
};

function blobUrl(analysis: ArchitectureAnalysis, file: string, line?: number) {
  const { url, branch } = analysis.repository;
  const anchor = line ? `#L${line}` : "";
  return `${url}/blob/${branch}/${file}${anchor}`;
}

function RiskItem({ analysis, risk }: { analysis: ArchitectureAnalysis; risk: RiskFinding }) {
  return (
    <div style={{ padding: 10, borderBottom: "1px solid #e2e8f0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "white",
            background: SEVERITY_COLOR[risk.severity],
            padding: "2px 8px",
            borderRadius: 999,
          }}
        >
          {risk.severity.toUpperCase()}
        </span>
        <strong>{risk.title}</strong>
        <span style={{ fontSize: 11, color: "#64748b" }}>({risk.confidence})</span>
      </div>
      <div style={{ fontSize: 13, color: "#334155", margin: "4px 0" }}>{risk.description}</div>
      <div style={{ fontSize: 12 }}>
        Evidence:{" "}
        {risk.evidence.map((e, i) => (
          <a
            key={i}
            href={blobUrl(analysis, e.file, e.line)}
            target="_blank"
            rel="noreferrer"
            style={{ marginRight: 8 }}
          >
            {e.file}
            {e.line ? `:${e.line}` : ""}
          </a>
        ))}
      </div>
    </div>
  );
}

export function RiskDashboard({ analysis }: { analysis: ArchitectureAnalysis }) {
  return (
    <div>
      {SEVERITY_ORDER.map((sev) => {
        const items = analysis.risks.filter((r) => r.severity === sev);
        if (items.length === 0) return null;
        return (
          <div key={sev} style={{ marginBottom: 12 }}>
            <h4 style={{ margin: "8px 0 4px" }}>
              {sev.toUpperCase()} ({items.length})
            </h4>
            {items.map((r) => (
              <RiskItem key={r.id} analysis={analysis} risk={r} />
            ))}
          </div>
        );
      })}
      {analysis.risks.length === 0 && <p>No risks detected.</p>}
    </div>
  );
}

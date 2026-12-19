// FR-7.1 System architecture graph. NFR-3: visually distinguish verified vs
// inferred components (solid vs dashed border).
import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Node,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { ArchitectureAnalysis, Component } from "../api/types";

const TYPE_COLOR: Record<Component["type"], string> = {
  application: "#2563eb",
  service: "#16a34a",
  database: "#9333ea",
  cache: "#dc2626",
  queue: "#ea580c",
  worker: "#0891b2",
  "external-api": "#64748b",
  library: "#475569",
};

function toFlowNodes(components: Component[]): Node[] {
  return components.map((c, i) => ({
    id: c.id,
    position: { x: (i % 3) * 220, y: Math.floor(i / 3) * 140 },
    data: { label: `${c.name}\n(${c.type})` },
    style: {
      border: `2px ${c.confidence === "verified" ? "solid" : "dashed"} ${TYPE_COLOR[c.type]}`,
      borderRadius: 8,
      padding: 8,
      background: "white",
      whiteSpace: "pre-line",
      fontSize: 12,
    },
  }));
}

function toFlowEdges(analysis: ArchitectureAnalysis): Edge[] {
  const cyclePairs = new Set(
    analysis.risks
      .filter((r) => r.id.startsWith("risk-cycle"))
      .flatMap((r) => r.evidence.map((e) => e.file)),
  );
  return analysis.dependencies.map((d, i) => {
    const isCycleEdge = d.evidenceFiles.some((f) => cyclePairs.has(f));
    return {
      id: `e-${i}`,
      source: d.from,
      target: d.to,
      animated: isCycleEdge,
      style: isCycleEdge ? { stroke: "#dc2626" } : undefined,
    };
  });
}

export function ArchitectureGraph({
  analysis,
  onSelectComponent,
}: {
  analysis: ArchitectureAnalysis;
  onSelectComponent?: (id: string) => void;
}) {
  const nodes = useMemo(() => toFlowNodes(analysis.components), [analysis]);
  const edges = useMemo(() => toFlowEdges(analysis), [analysis]);

  return (
    <div style={{ height: 480, border: "1px solid #e2e8f0", borderRadius: 8 }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        onNodeClick={(_, node) => onSelectComponent?.(node.id)}
      >
        <Background />
        <MiniMap pannable zoomable />
        <Controls />
      </ReactFlow>
    </div>
  );
}

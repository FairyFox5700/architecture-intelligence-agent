// FR-7.2 Component explorer — searchable/filterable list mirroring the graph.
import { useMemo, useState } from "react";
import type { Component, ComponentType } from "../api/types";

export function ComponentExplorer({
  components,
  selectedId,
  onSelect,
}: {
  components: Component[];
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<ComponentType | "all">("all");

  const filtered = useMemo(() => {
    return components.filter((c) => {
      const matchesType = typeFilter === "all" || c.type === typeFilter;
      const q = query.toLowerCase();
      const matchesQuery =
        q === "" ||
        c.name.toLowerCase().includes(q) ||
        c.sourceFiles.some((f) => f.toLowerCase().includes(q));
      return matchesType && matchesQuery;
    });
  }, [components, query, typeFilter]);

  const types = useMemo(
    () => Array.from(new Set(components.map((c) => c.type))),
    [components],
  );

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <input
          placeholder="Search by name or file..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ flex: 1, padding: 6 }}
        />
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as ComponentType | "all")}>
          <option value="all">All types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <ul style={{ listStyle: "none", padding: 0, maxHeight: 420, overflowY: "auto" }}>
        {filtered.map((c) => (
          <li
            key={c.id}
            onClick={() => onSelect?.(c.id)}
            style={{
              padding: 8,
              marginBottom: 4,
              borderRadius: 6,
              cursor: "pointer",
              background: selectedId === c.id ? "#eff6ff" : "#f8fafc",
              border: selectedId === c.id ? "1px solid #2563eb" : "1px solid #e2e8f0",
            }}
          >
            <strong>{c.name}</strong>{" "}
            <span style={{ fontSize: 11, color: "#64748b" }}>
              {c.type} · {c.confidence}
            </span>
            <div style={{ fontSize: 12, color: "#475569" }}>{c.description}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// FR-8 Conversational exploration. Wired to /ask once TASKS.md Phase 7 lands;
// for now calls a stub that returns the FR-8.3 "cannot verify" fallback so the
// UI contract (citations rendered as links) is exercised end-to-end.
import { useState } from "react";
import type { ChatAnswer } from "../api/types";

async function askStub(question: string): Promise<ChatAnswer> {
  // TODO (TASKS.md T7.2): replace with a real call to POST /ask.
  await new Promise((r) => setTimeout(r, 300));
  return {
    answer: `Backend /ask endpoint not implemented yet (TASKS.md Phase 7). Question received: "${question}"`,
    citations: [],
  };
}

export function Chat() {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<{ question: string; answer: ChatAnswer }[]>([]);
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!question.trim()) return;
    setLoading(true);
    const answer = await askStub(question);
    setHistory((h) => [...h, { question, answer }]);
    setQuestion("");
    setLoading(false);
  }

  return (
    <div>
      <div style={{ maxHeight: 320, overflowY: "auto", marginBottom: 8 }}>
        {history.map((h, i) => (
          <div key={i} style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 600 }}>Q: {h.question}</div>
            <div>{h.answer.answer}</div>
            {h.answer.citations.length > 0 && (
              <div style={{ fontSize: 12, color: "#2563eb" }}>
                Sources: {h.answer.citations.map((c) => c.file).join(", ")}
              </div>
            )}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          style={{ flex: 1, padding: 6 }}
          placeholder="e.g. How does authentication work?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <button onClick={submit} disabled={loading}>
          {loading ? "Asking..." : "Ask"}
        </button>
      </div>
    </div>
  );
}

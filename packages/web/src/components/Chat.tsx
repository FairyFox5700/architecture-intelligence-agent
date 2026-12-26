// FR-8 Conversational exploration. Wired to the live /ask endpoint (TASKS.md
// T7.2/T8.6); falls back to a clear error message if the backend is unreachable.
import { useState } from "react";
import type { ArchitectureAnalysis, ChatAnswer } from "../api/types";
import { askQuestion, ApiError } from "../api/client";

export function Chat({ analysis }: { analysis: ArchitectureAnalysis }) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<{ question: string; answer: ChatAnswer }[]>([]);
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!question.trim()) return;
    setLoading(true);
    try {
      const answer = await askQuestion(question, analysis);
      setHistory((h) => [...h, { question, answer }]);
    } catch (err) {
      setHistory((h) => [
        ...h,
        {
          question,
          answer: {
            answer: err instanceof ApiError ? err.message : "Failed to reach the chat backend.",
            citations: [],
          },
        },
      ]);
    } finally {
      setQuestion("");
      setLoading(false);
    }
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

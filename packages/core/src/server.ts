// HTTP entrypoint exposing the analysis pipeline (TASKS.md T5.3).
// POST /analyze returns the full ArchitectureAnalysis JSON for a given repo.
// POST /ask answers a question against a previously computed analysis (Phase 7).
import http from "node:http";
import { buildAnalysisGraph, runAnalysis } from "./graph/pipeline.js";
import { answerQuestion } from "./chat/chatSubgraph.js";
import { createLlmAdapter } from "./llm/adapter.js";
import { ArchitectureAnalysis } from "./schemas/architecture.js";

const graph = buildAnalysisGraph();
const llm = createLlmAdapter();

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  // Dev-friendly CORS so the Vite frontend (:5173) can call this server (:3030).
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === "/health") {
    sendJson(res, 200, { status: "ok" });
    return;
  }

  if (req.url === "/analyze" && req.method === "POST") {
    try {
      const body = JSON.parse((await readBody(req)) || "{}") as { repoUrl?: string; branch?: string };
      if (!body.repoUrl) {
        sendJson(res, 400, { error: "repoUrl is required" });
        return;
      }
      const result = await runAnalysis(body.repoUrl, body.branch);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (req.url === "/ask" && req.method === "POST") {
    try {
      const body = JSON.parse((await readBody(req)) || "{}") as {
        question?: string;
        analysis?: unknown;
      };
      if (!body.question || !body.analysis) {
        sendJson(res, 400, { error: "question and analysis are required" });
        return;
      }
      const analysis = ArchitectureAnalysis.parse(body.analysis);
      const answer = await answerQuestion(body.question, analysis, llm);
      sendJson(res, 200, answer);
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  sendJson(res, 404, { error: "not found" });
});

const port = Number(process.env.PORT ?? 3030);
server.listen(port, () => {
  console.log(`[core] listening on http://localhost:${port} (graph nodes: ${graph ? "compiled" : "n/a"})`);
});


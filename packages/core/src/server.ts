// Minimal HTTP entrypoint exposing the analysis pipeline (TASKS.md T5.3).
// Intentionally bare-bones for Milestone-1 scaffolding — streaming /analyze
// and /ask endpoints get fleshed out alongside Phase 5/7.
import http from "node:http";
import { buildAnalysisGraph } from "./graph/pipeline.js";

const graph = buildAnalysisGraph();

const server = http.createServer(async (req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  res.writeHead(501, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      error: "Not implemented yet — see spec/TASKS.md Phase 5 (/analyze) and Phase 7 (/ask).",
    }),
  );
});

const port = Number(process.env.PORT ?? 3030);
server.listen(port, () => {
  console.log(`[core] listening on http://localhost:${port} (graph nodes: ${graph ? "compiled" : "n/a"})`);
});

// Implements SPEC.md FR-6 (Output Schema). This is the ONLY contract between
// backend and frontend — see PLAN.md §2. Do not add fields here without first
// updating SPEC.md.
import { z } from "zod";

export const ComponentConfidence = z.enum(["verified", "inferred"]);
export type ComponentConfidence = z.infer<typeof ComponentConfidence>;

export const ComponentType = z.enum([
  "application",
  "service",
  "database",
  "cache",
  "queue",
  "worker",
  "external-api",
  "library",
]);
export type ComponentType = z.infer<typeof ComponentType>;

export const Component = z.object({
  id: z.string(),
  name: z.string(),
  type: ComponentType,
  description: z.string(),
  sourceFiles: z.array(z.string()).min(1),
  confidence: ComponentConfidence,
});
export type Component = z.infer<typeof Component>;

export const DependencyEdge = z.object({
  from: z.string(), // component id
  to: z.string(), // component id
  evidenceFiles: z.array(z.string()).min(1),
});
export type DependencyEdge = z.infer<typeof DependencyEdge>;

export const RiskSeverity = z.enum(["high", "medium", "low"]);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const RiskEvidence = z.object({
  file: z.string(),
  line: z.number().int().positive().optional(),
});

export const RiskFinding = z.object({
  id: z.string(),
  severity: RiskSeverity,
  title: z.string(),
  description: z.string(),
  evidence: z.array(RiskEvidence).min(1),
  confidence: ComponentConfidence,
});
export type RiskFinding = z.infer<typeof RiskFinding>;

export const ArchitectureAnalysis = z.object({
  repository: z.object({
    url: z.string(),
    branch: z.string(),
    commitSha: z.string(),
  }),
  components: z.array(Component),
  dependencies: z.array(DependencyEdge),
  risks: z.array(RiskFinding),
  stats: z.object({
    componentCount: z.number().int().nonnegative(),
    dependencyCount: z.number().int().nonnegative(),
    riskCount: z.number().int().nonnegative(),
  }),
});
export type ArchitectureAnalysis = z.infer<typeof ArchitectureAnalysis>;

export const ChatAnswer = z.object({
  answer: z.string(),
  citations: z.array(z.object({ file: z.string() })),
});
export type ChatAnswer = z.infer<typeof ChatAnswer>;

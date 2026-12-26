// SPEC.md FR-2 Static Code Analysis. Deterministic only — this module must
// NEVER import from ../llm (enforced by TASKS.md Phase 2 lint rule). Real
// parsing via ts-morph (TASKS.md T2.1–T2.5).
import { Project, SyntaxKind, type SourceFile, type CallExpression } from "ts-morph";

export interface ImportEdge {
  from: string; // file path
  to: string; // resolved file path
}

export interface RouteInfo {
  file: string;
  method: string;
  path: string;
}

export interface IntegrationHit {
  file: string;
  package: string;
  kind: "database" | "cache" | "queue";
}

export interface ExportedSymbol {
  file: string;
  name: string;
  kind: "class" | "function" | "interface" | "type";
}

export interface CodeStructure {
  fileGraph: ImportEdge[];
  exports: ExportedSymbol[];
  routes: RouteInfo[];
  integrations: IntegrationHit[];
}

export interface SourceFileInput {
  path: string;
  content: string;
}

export interface CodeStructureAnalyzer {
  analyze(files: SourceFileInput[]): Promise<CodeStructure>;
}

// FR-2.4 — DB/cache/queue package allow-list.
const INTEGRATION_ALLOW_LIST: Record<string, IntegrationHit["kind"]> = {
  pg: "database",
  mysql2: "database",
  mongodb: "database",
  mongoose: "database",
  prisma: "database",
  "@prisma/client": "database",
  typeorm: "database",
  redis: "cache",
  ioredis: "cache",
  amqplib: "queue",
  kafkajs: "queue",
  bullmq: "queue",
};

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "all"];

/** Resolves a relative/package import specifier to a known project file path, if any. */
function resolveImport(fromFile: string, specifier: string, knownPaths: Set<string>): string | undefined {
  if (!specifier.startsWith(".")) return undefined; // package import — not part of the file graph

  const fromDir = fromFile.includes("/") ? fromFile.slice(0, fromFile.lastIndexOf("/")) : "";
  const segments = (fromDir ? `${fromDir}/${specifier}` : specifier).split("/");
  const resolvedSegments: string[] = [];
  for (const seg of segments) {
    if (seg === "." || seg === "") continue;
    if (seg === "..") resolvedSegments.pop();
    else resolvedSegments.push(seg);
  }
  const base = resolvedSegments.join("/");

  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
  ];
  return candidates.find((c) => knownPaths.has(c));
}

function extractRoutes(sourceFile: SourceFile, path: string): RouteInfo[] {
  const routes: RouteInfo[] = [];

  // Express/Fastify-style: app.get("/path", handler) / router.post(...)
  const calls = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);
  for (const call of calls) {
    const expr = call.getExpression();
    if (expr.getKind() !== SyntaxKind.PropertyAccessExpression) continue;
    const propAccess = expr.asKindOrThrow(SyntaxKind.PropertyAccessExpression);
    const method = propAccess.getName().toLowerCase();
    if (!HTTP_METHODS.includes(method)) continue;

    const args = call.getArguments();
    const first = args[0];
    if (first && first.getKind() === SyntaxKind.StringLiteral) {
      const routePath = first.asKindOrThrow(SyntaxKind.StringLiteral).getLiteralValue();
      routes.push({ file: path, method: method.toUpperCase(), path: routePath });
    }
  }

  // Nest.js: @Controller("prefix") class + @Get("/path") method.
  const classes = sourceFile.getClasses();
  for (const cls of classes) {
    const controllerDecorator = cls.getDecorator("Controller");
    const prefix = controllerDecorator
      ? decoratorStringArg(controllerDecorator.getCallExpressionOrThrow())
      : undefined;

    for (const method of cls.getMethods()) {
      for (const decoratorName of ["Get", "Post", "Put", "Patch", "Delete"]) {
        const dec = method.getDecorator(decoratorName);
        if (!dec) continue;
        const call = dec.getCallExpression();
        const subPath = call ? (decoratorStringArg(call) ?? "") : "";
        const full = `/${[prefix, subPath].filter(Boolean).join("/")}`.replace(/\/+/g, "/") || "/";
        routes.push({ file: path, method: decoratorName.toUpperCase(), path: full });
      }
    }
  }

  // Next.js: pages/api/** or app/**/route.ts exporting HTTP verb functions.
  if (/(^|\/)pages\/api\//.test(path) || /(^|\/)app\/.*\/route\.tsx?$/.test(path)) {
    for (const fn of sourceFile.getFunctions()) {
      const name = fn.getName()?.toUpperCase();
      if (name && HTTP_METHODS.map((m) => m.toUpperCase()).includes(name) && fn.isExported()) {
        routes.push({ file: path, method: name, path: nextRoutePath(path) });
      }
    }
  }

  return routes;
}

function decoratorStringArg(call: CallExpression): string | undefined {
  const arg = call.getArguments()[0];
  if (arg && arg.getKind() === SyntaxKind.StringLiteral) {
    return arg.asKindOrThrow(SyntaxKind.StringLiteral).getLiteralValue();
  }
  return undefined;
}

function nextRoutePath(filePath: string): string {
  return filePath
    .replace(/(^|\/)pages\/api/, "/api")
    .replace(/(^|\/)app\//, "/")
    .replace(/\/route\.tsx?$/, "")
    .replace(/\.tsx?$/, "") || "/";
}

function extractIntegrations(sourceFile: SourceFile, path: string): IntegrationHit[] {
  const hits: IntegrationHit[] = [];
  for (const decl of sourceFile.getImportDeclarations()) {
    const moduleSpecifier = decl.getModuleSpecifierValue();
    const kind = INTEGRATION_ALLOW_LIST[moduleSpecifier];
    if (kind) hits.push({ file: path, package: moduleSpecifier, kind });
  }
  // Also catch require("pg") style calls.
  for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    if (call.getExpression().getText() !== "require") continue;
    const arg = call.getArguments()[0];
    if (arg?.getKind() === SyntaxKind.StringLiteral) {
      const name = arg.asKindOrThrow(SyntaxKind.StringLiteral).getLiteralValue();
      const kind = INTEGRATION_ALLOW_LIST[name];
      if (kind) hits.push({ file: path, package: name, kind });
    }
  }
  return hits;
}

/** TASKS.md T2.1–T2.5 — ts-morph implementation over in-memory file contents. */
export class TsMorphCodeStructureAnalyzer implements CodeStructureAnalyzer {
  async analyze(files: SourceFileInput[]): Promise<CodeStructure> {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const knownPaths = new Set(files.map((f) => f.path));

    const sourceFiles = files
      .filter((f) => /\.(ts|tsx|js|jsx)$/.test(f.path))
      .map((f) => project.createSourceFile(f.path, f.content));

    const fileGraph: ImportEdge[] = [];
    const exportsOut: ExportedSymbol[] = [];
    const routes: RouteInfo[] = [];
    const integrations: IntegrationHit[] = [];

    for (const sourceFile of sourceFiles) {
      const path = sourceFile.getFilePath().replace(/^\//, "");

      for (const decl of sourceFile.getImportDeclarations()) {
        const resolved = resolveImport(path, decl.getModuleSpecifierValue(), knownPaths);
        if (resolved) fileGraph.push({ from: path, to: resolved });
      }

      for (const cls of sourceFile.getClasses()) {
        if (cls.isExported() && cls.getName()) {
          exportsOut.push({ file: path, name: cls.getName()!, kind: "class" });
        }
      }
      for (const fn of sourceFile.getFunctions()) {
        if (fn.isExported() && fn.getName()) {
          exportsOut.push({ file: path, name: fn.getName()!, kind: "function" });
        }
      }
      for (const i of sourceFile.getInterfaces()) {
        if (i.isExported()) exportsOut.push({ file: path, name: i.getName(), kind: "interface" });
      }
      for (const t of sourceFile.getTypeAliases()) {
        if (t.isExported()) exportsOut.push({ file: path, name: t.getName(), kind: "type" });
      }

      routes.push(...extractRoutes(sourceFile, path));
      integrations.push(...extractIntegrations(sourceFile, path));
    }

    return { fileGraph, exports: exportsOut, routes, integrations };
  }
}

/** Retained for callers before T2.1–T2.5 land. */
export class NotImplementedCodeStructureAnalyzer implements CodeStructureAnalyzer {
  async analyze(): Promise<CodeStructure> {
    throw new Error("CodeStructureAnalyzer not implemented yet (see TASKS.md Phase 2)");
  }
}

// TASKS.md T2.2–T2.5 acceptance tests.
import { describe, it, expect } from "vitest";
import { TsMorphCodeStructureAnalyzer } from "./codeStructureAnalyzer.js";

describe("TsMorphCodeStructureAnalyzer — imports (T2.2)", () => {
  it("resolves exactly the known import edges across 3 files", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const files = [
      { path: "src/a.ts", content: `import { b } from "./b"; import { c } from "./sub/c"; export const useB = b;` },
      { path: "src/b.ts", content: `export const b = 1;` },
      { path: "src/sub/c.ts", content: `export const c = 2;` },
    ];

    const result = await analyzer.analyze(files);

    expect(result.fileGraph).toEqual(
      expect.arrayContaining([
        { from: "src/a.ts", to: "src/b.ts" },
        { from: "src/a.ts", to: "src/sub/c.ts" },
      ]),
    );
    expect(result.fileGraph).toHaveLength(2);
  });

  it("does not add an edge for bare package imports", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const result = await analyzer.analyze([
      { path: "src/a.ts", content: `import express from "express";` },
    ]);
    expect(result.fileGraph).toHaveLength(0);
  });
});

describe("TsMorphCodeStructureAnalyzer — exports (T2.3)", () => {
  it("extracts exported classes, functions, interfaces, and types", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const result = await analyzer.analyze([
      {
        path: "src/x.ts",
        content: `
          export class Widget {}
          export function build() {}
          export interface Options {}
          export type Id = string;
          function privateHelper() {}
        `,
      },
    ]);

    expect(result.exports).toEqual(
      expect.arrayContaining([
        { file: "src/x.ts", name: "Widget", kind: "class" },
        { file: "src/x.ts", name: "build", kind: "function" },
        { file: "src/x.ts", name: "Options", kind: "interface" },
        { file: "src/x.ts", name: "Id", kind: "type" },
      ]),
    );
    expect(result.exports.find((e) => e.name === "privateHelper")).toBeUndefined();
  });
});

describe("TsMorphCodeStructureAnalyzer — route detection (T2.4)", () => {
  it("detects Express routes", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const result = await analyzer.analyze([
      {
        path: "src/express-app.ts",
        content: `
          import express from "express";
          const app = express();
          app.get("/users", (req, res) => res.send("ok"));
          app.post("/users", (req, res) => res.send("created"));
        `,
      },
    ]);
    expect(result.routes).toEqual(
      expect.arrayContaining([
        { file: "src/express-app.ts", method: "GET", path: "/users" },
        { file: "src/express-app.ts", method: "POST", path: "/users" },
      ]),
    );
  });

  it("detects Fastify routes", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const result = await analyzer.analyze([
      {
        path: "src/fastify-app.ts",
        content: `
          const fastify = require("fastify")();
          fastify.get("/health", async () => ({ ok: true }));
        `,
      },
    ]);
    expect(result.routes).toEqual(
      expect.arrayContaining([{ file: "src/fastify-app.ts", method: "GET", path: "/health" }]),
    );
  });

  it("detects Nest.js controller routes", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const result = await analyzer.analyze([
      {
        path: "src/users.controller.ts",
        content: `
          import { Controller, Get, Post } from "@nestjs/common";

          @Controller("users")
          export class UsersController {
            @Get(":id")
            findOne() {}

            @Post()
            create() {}
          }
        `,
      },
    ]);
    expect(result.routes).toEqual(
      expect.arrayContaining([
        { file: "src/users.controller.ts", method: "GET", path: "/users/:id" },
        { file: "src/users.controller.ts", method: "POST", path: "/users" },
      ]),
    );
  });

  it("detects Next.js API routes", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const result = await analyzer.analyze([
      {
        path: "pages/api/users.ts",
        content: `
          export function GET() { return new Response("ok"); }
          export function POST() { return new Response("created"); }
        `,
      },
    ]);
    expect(result.routes).toEqual(
      expect.arrayContaining([
        { file: "pages/api/users.ts", method: "GET", path: "/api/users" },
        { file: "pages/api/users.ts", method: "POST", path: "/api/users" },
      ]),
    );
  });
});

describe("TsMorphCodeStructureAnalyzer — integration detection (T2.5)", () => {
  it("flags pg and ioredis imports with correct package evidence", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const result = await analyzer.analyze([
      {
        path: "src/db.ts",
        content: `import { Pool } from "pg"; import Redis from "ioredis";`,
      },
    ]);
    expect(result.integrations).toEqual(
      expect.arrayContaining([
        { file: "src/db.ts", package: "pg", kind: "database" },
        { file: "src/db.ts", package: "ioredis", kind: "cache" },
      ]),
    );
    expect(result.integrations).toHaveLength(2);
  });

  it("yields no integration hits on a clean fixture", async () => {
    const analyzer = new TsMorphCodeStructureAnalyzer();
    const result = await analyzer.analyze([
      { path: "src/clean.ts", content: `import lodash from "lodash"; export const x = 1;` },
    ]);
    expect(result.integrations).toHaveLength(0);
  });
});

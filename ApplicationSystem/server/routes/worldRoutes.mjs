// Nodevision/ApplicationSystem/server/routes/worldRoutes.mjs
// This file registers endpoints that extract virtual world definitions from notebook HTML so that the client can load and render saved worlds.

import { createDefaultHtmlWorld } from "../../public/MetaWorld/DefaultHtmlWorld.mjs";
import fsPromises from "node:fs/promises";
import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { parseWorldJson } from "./worldJson.mjs";

import { validateAndNormalizePath } from "../pathUtils.mjs";

export function registerWorldRoutes(app, ctx) {
  const NOTEBOOK_DIR = ctx.notebookDir;

  app.post("/api/load-world", async (req, res) => {
    let { worldPath } = req.body;
    if (!worldPath) {
      return res.status(400).json({ error: "No world path provided" });
    }

    try {
      worldPath = String(worldPath)
        .replace(/\\/g, "/")
        .replace(/^\/+/, "")
        .replace(/^\.\//, "")
        .replace(/^Notebook\//, "");

      const filePath = validateAndNormalizePath(worldPath, NOTEBOOK_DIR);
      // The revision and parsed definition must refer to the same document bytes.
      const bytes = await fsPromises.readFile(filePath);
      const revision = createHash("sha256").update(bytes).digest("hex");
      const fileContent = bytes.toString("utf8");
      const $ = cheerio.load(fileContent);
      const canonical = $('script#nodevision-metaworld');
      if (canonical.length > 1) return res.status(400).json({error:'Ambiguous nodevision-metaworld blocks'});
      const worldScript = canonical.length ? canonical.first().html() : $('script[data-nodevision-meta-world], script[type="application/json"]').first().html();
      if (!worldScript) {
        if (!/\.html?$/i.test(worldPath)) return res.status(400).json({ error: "No world definition found in file" });
        return res.json({ worldDefinition: createDefaultHtmlWorld(worldPath), revision });
      }

      res.json({ worldDefinition: parseWorldJson(worldScript), revision });
    } catch (error) {
      res.status(500).json({ error: "Error loading world", details: error?.message || "Unknown error" });
    }
  });
}

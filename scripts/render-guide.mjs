import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

// Render docs/GETTING_STARTED.md to a standalone HTML file for GitHub Pages.
// The HTML file needs no build assets: the styles are inline in the page.
// Run with: npm run docs:build
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(rootDir, "docs");
const inputPath = path.join(docsDir, "GETTING_STARTED.md");
const outputPath = path.join(docsDir, "GETTING_STARTED.html");
const indexPath = path.join(docsDir, "index.html");
const repoBlobBase = "https://github.com/karangattu/seabird_nestcam_shiny_app/blob/main";

function plainText(html) {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

// Match GitHub heading anchors so links inside the guide keep working.
function slugify(text, seen = new Map()) {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-");
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

function rewriteLinks(html) {
  return html.replace(/href="([^"]+)"/g, (match, href) => {
    if (/^(https?:|mailto:|#)/i.test(href)) {
      return match;
    }
    if (href.startsWith("../") || href.startsWith("./")) {
      const repoPath = path.posix.normalize(path.posix.join("docs", href.split("#")[0]));
      const fragment = href.includes("#") ? `#${href.split("#")[1]}` : "";
      return `href="${repoBlobBase}/${repoPath}${fragment}"`;
    }
    return match;
  });
}

const markdown = readFileSync(inputPath, "utf8");
let body = await marked.parse(markdown, { gfm: true });

const seenSlugs = new Map();
const toc = [];
let title = "Seabird NestCam Annotation: beginner guide";
body = body.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (match, level, inner) => {
  const text = plainText(inner);
  const slug = slugify(text, seenSlugs);
  if (level === "1") title = text;
  if (level === "2") toc.push({ slug, text });
  return `<h${level} id="${slug}">${inner}</h${level}>`;
});

body = rewriteLinks(body);
body = body.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, "</table></div>");

const tocHtml = toc
  .map((entry) => `        <li><a href="#${entry.slug}">${entry.text}</a></li>`)
  .join("\n");

if (toc.length > 0) {
  const nav = `<nav class="toc" aria-label="Table of contents">\n  <p>On this page</p>\n  <ul>\n${tocHtml}\n  </ul>\n</nav>`;
  body = body.replace(/<\/h1>/, `</h1>\n${nav}`);
}

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="A beginner guide to install, configure, and use the Seabird NestCam Annotation app.">
<style>
  :root {
    color-scheme: light dark;
    --accent: #1f6f78;
    --accent-dark: #15545c;
    --text: #172326;
    --muted: #5f6f73;
    --border: #d9e2df;
    --surface: #fff;
    --surface-soft: #f4f7f6;
    --surface-strong: #e9f0ed;
    --banner-bg: #e6f4f5;
    --code-bg: #0c1316;
    --shadow: 0 0 24px rgba(23, 35, 38, 0.08);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --accent: #3ba3ae;
      --accent-dark: #66c4ce;
      --text: #e6eff1;
      --muted: #9cb0b5;
      --border: #28383d;
      --surface: #141f22;
      --surface-soft: #0c1316;
      --surface-strong: #1c2b30;
      --banner-bg: #132a2e;
      --code-bg: #091012;
      --shadow: 0 0 28px rgba(0, 0, 0, 0.45);
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: var(--text); background: var(--surface-soft); line-height: 1.6; }
  main { max-width: 860px; margin: 0 auto; padding: 40px 20px 64px; background: var(--surface); min-height: 100vh; box-shadow: var(--shadow); }
  h1 { font-size: 2rem; line-height: 1.25; margin: 0 0 16px; color: var(--accent-dark); }
  h2 { font-size: 1.45rem; margin: 40px 0 12px; padding-top: 16px; border-top: 2px solid var(--border); color: var(--accent-dark); }
  h3 { font-size: 1.15rem; margin: 28px 0 8px; }
  p, li { font-size: 1rem; }
  a { color: var(--accent); }
  a:hover { color: var(--accent-dark); }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; background: var(--surface-strong); border-radius: 4px; padding: 1px 5px; }
  pre { background: var(--code-bg); color: #e6eff1; border-radius: 8px; padding: 16px; overflow-x: auto; }
  pre code { background: transparent; padding: 0; color: inherit; }
  blockquote { margin: 16px 0; padding: 10px 16px; border-left: 4px solid var(--accent); background: var(--banner-bg); color: var(--text); }
  blockquote p { margin: 6px 0; }
  hr { border: 0; border-top: 2px solid var(--border); margin: 32px 0; }
  .table-wrap { overflow-x: auto; margin: 16px 0; }
  table { border-collapse: collapse; width: 100%; font-size: 0.95rem; }
  th, td { border: 1px solid var(--border); padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: var(--banner-bg); font-weight: 700; }
  tr:nth-child(even) td { background: var(--surface-soft); }
  nav.toc { border: 1px solid var(--border); border-radius: 8px; padding: 12px 20px 12px 8px; margin: 24px 0; background: var(--surface-soft); }
  nav.toc p { margin: 4px 0 8px 12px; font-weight: 700; color: var(--accent-dark); }
  nav.toc ul { margin: 0; }
  footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid var(--border); color: var(--muted); font-size: 0.9rem; }
  @media (max-width: 640px) { main { padding: 24px 14px 48px; } h1 { font-size: 1.6rem; } }
  @media print { body { background: #fff; color: #172326; } main { box-shadow: none; max-width: none; background: #fff; } nav.toc { break-inside: avoid; } }
</style>
</head>
<body>
<main>
${body}
<footer>
  <p>Generated from <a href="${repoBlobBase}/docs/GETTING_STARTED.md">docs/GETTING_STARTED.md</a> with <code>npm run docs:build</code>. Edit the Markdown source, not this HTML file.</p>
</footer>
</main>
</body>
</html>
`;

writeFileSync(outputPath, page, "utf8");

const indexPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=GETTING_STARTED.html">
<link rel="canonical" href="GETTING_STARTED.html">
<title>Seabird NestCam Annotation: beginner guide</title>
</head>
<body>
<p>Redirecting to the <a href="GETTING_STARTED.html">Seabird NestCam Annotation beginner guide</a>.</p>
</body>
</html>
`;
writeFileSync(indexPath, indexPage, "utf8");

console.log(`Wrote ${path.relative(rootDir, outputPath)} (${page.length} bytes, ${toc.length} sections)`);
console.log(`Wrote ${path.relative(rootDir, indexPath)} (redirect to GETTING_STARTED.html)`);
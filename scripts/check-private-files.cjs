"use strict";
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const privateName =
  /(?:^|\/)(?:\.env(?:\.[^/]+)?|browser-profile|local-agent-data)(?:\/|$)|(?:\.savor|\.sqlite(?:-\w+)?|\.db(?:-\w+)?|\.log|\.key|\.pem|backup[^/]*\.json)$/i;
const credentials = [
  /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  /\b(?:ghp_|github_pat_|gh[ousr]_)[a-zA-Z0-9_]{30,}\b/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
];
const findings = [];
const self = "scripts/check-private-files.cjs";
for (const file of files) {
  if (!fs.existsSync(file)) continue;
  if (privateName.test(file)) findings.push([file, "private file type"]);
  if (
    file === self ||
    !/\.(?:[cm]?js|json|ya?ml|html|md|txt|css|webmanifest)$/i.test(file)
  )
    continue;
  const source = fs.readFileSync(file, "utf8");
  if (credentials.some((pattern) => pattern.test(source)))
    findings.push([file, "credential pattern"]);
}
for (const [file, category] of findings)
  console.error(category + ": " + JSON.stringify(file));
if (findings.length) process.exitCode = 1;
else console.log("Tracked-file checks passed");

#!/usr/bin/env node

const childProcess = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const ignoredDirectories = new Set([".git", "dist", "node_modules"]);

function collectJavaScriptFiles(directory) {
	return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		if (entry.isDirectory()) {
			return ignoredDirectories.has(entry.name) ? [] : collectJavaScriptFiles(path.join(directory, entry.name));
		}

		return entry.isFile() && entry.name.endsWith(".js") ? [path.join(directory, entry.name)] : [];
	});
}

for (const filePath of collectJavaScriptFiles(projectRoot).sort()) {
	const result = childProcess.spawnSync(process.execPath, ["--check", filePath], {
		encoding: "utf8",
		windowsHide: true,
	});

	if (result.status !== 0) {
		process.stderr.write(result.stderr || result.stdout || `Syntax check failed: ${filePath}\n`);
		process.exit(result.status || 1);
	}
}

console.log("Syntax check passed for all JavaScript files.");

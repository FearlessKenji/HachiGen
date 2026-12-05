// Shared filesystem primitives for HachiGen's coordinator modules.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function ensureDir(dirPath) {
	fs.mkdirSync(dirPath, { recursive: true });
}

function fileExists(filePath) {
	return fs.existsSync(filePath);
}

function isPathInside(root, filePath) {
	const relative = path.relative(path.resolve(root), path.resolve(filePath));
	return !relative.startsWith("..") && !path.isAbsolute(relative);
}

function parseJsonText(text, fallback = {}) {
	try {
		return JSON.parse(String(text || ""));
	} catch {
		return fallback;
	}
}

function readJson(filePath, fallback = null) {
	try {
		return JSON.parse(fs.readFileSync(filePath, "utf8"));
	} catch {
		return fallback;
	}
}

function safeDiagnosticFileName(value, fallback = "log.txt") {
	const baseName = path.basename(String(value || "").trim())
		.split("")
		.map(char => (char.charCodeAt(0) < 32 || "<>:\"/\\|?*".includes(char) ? "_" : char))
		.join("")
		.replace(/^\.+$/u, "");

	return (baseName || fallback).slice(0, 80);
}

function sha256Buffer(buffer) {
	return crypto.createHash("sha256").update(buffer).digest("hex");
}

function writeJsonFile(filePath, value) {
	ensureDir(path.dirname(filePath));
	const temporaryPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;

	try {
		fs.writeFileSync(temporaryPath, `${JSON.stringify(value, null, "\t")}\n`, {
			encoding: "utf8",
			mode: 0o600,
		});
		fs.renameSync(temporaryPath, filePath);
	} finally {
		if (fileExists(temporaryPath)) {
			fs.rmSync(temporaryPath, { force: true });
		}
	}
}

module.exports = {
	ensureDir,
	fileExists,
	isPathInside,
	parseJsonText,
	readJson,
	safeDiagnosticFileName,
	sha256Buffer,
	writeJsonFile,
};

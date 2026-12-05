const CONFIG = /* HACHIGEN_CONFIG */ {};

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const databaseFields = {"keyFile":CONFIG.keyFile,"encryption":CONFIG.encryption,"key":CONFIG.key};
const excludedDirectories = new Set([".cache",".codex",".git",".next","build","coverage","dist","exports","logs","node_modules","tmp"]);
const excludedFiles = new Set([".DS_Store"]);
function normalizeArchivePath(value) {
	return String(value || "").replace(/\\/g, "/").replace(/^\/+/, "");
}
function parseDotEnvContent(content) {
	const values = {};
	for (const line of String(content || "").split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) {
			continue;
		}
		const equalsIndex = trimmed.indexOf("=");
		if (equalsIndex === -1) {
			continue;
		}
		let value = trimmed.slice(equalsIndex + 1).trim();
		if (value.startsWith('"') && value.endsWith('"')) {
			try {
				value = JSON.parse(value);
			} catch {
				value = value.slice(1, -1);
			}
		} else if (value.startsWith("'") && value.endsWith("'")) {
			value = value.slice(1, -1);
		}
		values[trimmed.slice(0, equalsIndex).trim()] = value;
	}
	return values;
}
function resolveRemotePath(value) {
	const text = String(value || "").trim();
	if (!text) {
		return "";
	}
	if (text === "~") {
		return os.homedir();
	}
	if (text.startsWith("~/")) {
		return path.join(os.homedir(), text.slice(2));
	}
	return path.isAbsolute(text) ? text : path.resolve(process.cwd(), text);
}
function isInsideRoot(filePath) {
	const relative = path.relative(process.cwd(), filePath);
	return relative && !relative.startsWith("..") && !path.isAbsolute(relative);
}
function isSensitiveRuntimeArchivePath(relativePath) {
	const normalized = normalizeArchivePath(relativePath).toLowerCase();
	return normalized === ".env" ||
		normalized.endsWith(".key") ||
		normalized.includes("/keys/") ||
		normalized.startsWith("database/") ||
		normalized.startsWith("manager/backups/database/");
}
function sha256Buffer(buffer) {
	const hash = crypto.createHash("sha256");
	hash.update(buffer);
	return hash.digest("hex");
}
const files = [];
const warnings = [];
function addFile(filePath, restoreKind, restorePath) {
	try {
		const content = fs.readFileSync(filePath);
		files.push({
			bytes: content.length,
			content: content.toString("base64"),
			restoreKind,
			restorePath: restorePath ? normalizeArchivePath(restorePath) : "",
			sensitive: restoreKind !== "project" || isSensitiveRuntimeArchivePath(restorePath),
			sha256: sha256Buffer(content),
			sourcePath: filePath,
		});
	} catch (error) {
		warnings.push(`Skipped ${filePath}: ${error.message || error}`);
	}
}
function visit(directory) {
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		if (entry.isDirectory()) {
			if (!excludedDirectories.has(entry.name.toLowerCase())) {
				visit(path.join(directory, entry.name));
			}
			continue;
		}
		if (!entry.isFile() || excludedFiles.has(entry.name)) {
			continue;
		}
		const fullPath = path.join(directory, entry.name);
		addFile(fullPath, "project", path.relative(process.cwd(), fullPath));
	}
}
function addExternalKey(env, field, restoreKind) {
	const keyPath = resolveRemotePath(env[field]);
	if (!keyPath || !fs.existsSync(keyPath) || isInsideRoot(keyPath)) {
		return;
	}
	addFile(keyPath, restoreKind, "");
}
visit(process.cwd());
const env = parseDotEnvContent(fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "");
addExternalKey(env, databaseFields.keyFile, "database-key");
addExternalKey(env, "HACHI_SECRETS_KEY_FILE", "secrets-key");
process.stdout.write(JSON.stringify({
	files,
	ok: true,
	path: process.cwd(),
	warnings,
}));

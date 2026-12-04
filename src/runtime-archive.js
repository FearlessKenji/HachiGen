// Runtime archive collection and parsing helpers.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { parseJsonText, sha256Buffer } = require("./filesystem.js");

const RUNTIME_ARCHIVE_FORMAT = "hachigen-runtime-archive-v1";
const RUNTIME_ARCHIVE_EXCLUDED_DIRECTORIES = new Set([
	".cache",
	".codex",
	".git",
	".next",
	"build",
	"coverage",
	"dist",
	"exports",
	"logs",
	"node_modules",
	"tmp",
]);
const RUNTIME_ARCHIVE_EXCLUDED_FILES = new Set([
	".DS_Store",
]);

function normalizeArchivePath(value) {
	return String(value || "").replace(/\\/gu, "/").replace(/^\/+/u, "");
}

function assertSafeRelativeArchivePath(value, label = "archive path") {
	const normalized = normalizeArchivePath(value);

	if (!normalized || normalized.split("/").some(part => !part || part === "." || part === "..")) {
		throw new Error(`Invalid ${label}: ${value || "empty"}.`);
	}

	return normalized;
}

function isRuntimeArchiveExcludedDirectory(name) {
	return RUNTIME_ARCHIVE_EXCLUDED_DIRECTORIES.has(String(name || "").toLowerCase());
}

function isRuntimeArchiveExcludedFile(name) {
	return RUNTIME_ARCHIVE_EXCLUDED_FILES.has(String(name || ""));
}

function isSensitiveRuntimeArchivePath(relativePath) {
	const normalized = normalizeArchivePath(relativePath).toLowerCase();
	return normalized === ".env" ||
		normalized.endsWith(".key") ||
		normalized.includes("/keys/") ||
		normalized.startsWith("database/") ||
		normalized.startsWith("manager/backups/database/");
}

function readTarOctal(buffer, offset, length) {
	const text = buffer.toString("ascii", offset, offset + length).replace(/\0.*$/u, "").trim();
	return text ? Number.parseInt(text, 8) || 0 : 0;
}

function readTarName(buffer, offset) {
	return buffer.toString("utf8", offset, offset + 100).replace(/\0.*$/u, "");
}

function readTarGzEntries(archivePath) {
	const archiveBuffer = zlib.gunzipSync(fs.readFileSync(archivePath));
	const entries = new Map();
	let offset = 0;

	while (offset + 512 <= archiveBuffer.length) {
		const header = archiveBuffer.subarray(offset, offset + 512);

		if (header.every(byte => byte === 0)) {
			break;
		}

		const name = readTarName(header, 0).replace(/^\.\//u, "");
		const size = readTarOctal(header, 124, 12);
		const typeFlag = header.toString("ascii", 156, 157);
		const contentStart = offset + 512;
		const contentEnd = contentStart + size;

		if (!name || contentEnd > archiveBuffer.length) {
			throw new Error("Runtime archive is damaged or incomplete.");
		}

		if (!typeFlag || typeFlag === "0") {
			entries.set(assertSafeRelativeArchivePath(name), Buffer.from(archiveBuffer.subarray(contentStart, contentEnd)));
		}

		offset = contentStart + Math.ceil(size / 512) * 512;
	}

	return entries;
}

function runtimeArchiveProjectFileEntry(filePath, restorePath, sourcePath = filePath) {
	const content = fs.readFileSync(filePath);

	return {
		bytes: content.length,
		content,
		restoreKind: "project",
		restorePath: normalizeArchivePath(restorePath),
		sensitive: isSensitiveRuntimeArchivePath(restorePath),
		sha256: sha256Buffer(content),
		sourcePath,
	};
}

function databaseArchivePaths(databaseRelativePath) {
	const databasePath = assertSafeRelativeArchivePath(databaseRelativePath, "database archive path");
	return [databasePath, `${databasePath}-journal`, `${databasePath}-wal`, `${databasePath}-shm`];
}

function databaseSnapshotArchiveEntry(root, databaseRelativePath, content) {
	const restorePath = databaseArchivePaths(databaseRelativePath)[0];
	return {
		bytes: content.length,
		content,
		restoreKind: "project",
		restorePath,
		sensitive: true,
		sha256: sha256Buffer(content),
		sourcePath: path.join(root, restorePath),
	};
}

function collectLocalProjectFiles(root, { excludedRestorePaths = [] } = {}) {
	const files = [];
	const excludedPaths = new Set(excludedRestorePaths);

	function visit(directory) {
		for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
			if (entry.isDirectory()) {
				if (!isRuntimeArchiveExcludedDirectory(entry.name)) {
					visit(path.join(directory, entry.name));
				}

				continue;
			}

			if (!entry.isFile() || isRuntimeArchiveExcludedFile(entry.name)) {
				continue;
			}

			const fullPath = path.join(directory, entry.name);
			const restorePath = normalizeArchivePath(path.relative(root, fullPath));
			if (excludedPaths.has(restorePath)) {
				continue;
			}
			files.push(runtimeArchiveProjectFileEntry(fullPath, restorePath));
		}
	}

	visit(root);
	return files;
}

function findProjectEnvironmentReference(root, candidates) {
	const excluded = new Set([".git", ".hachigen", "logs", "manager", "node_modules"]);
	let inspected = 0;
	function visit(directory) {
		for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
			if (inspected >= 1000) {
				return "";
			}
			if (entry.isDirectory()) {
				if (!excluded.has(entry.name.toLowerCase())) {
					const nested = visit(path.join(directory, entry.name));
					if (nested) {
						return nested;
					}
				}
				continue;
			}
			if (!entry.isFile() || !/\.(?:c?js|mjs|ts)$/iu.test(entry.name)) {
				continue;
			}
			const filePath = path.join(directory, entry.name);
			if (fs.statSync(filePath).size > 1024 * 1024) {
				continue;
			}
			inspected += 1;
			const source = fs.readFileSync(filePath, "utf8");
			for (const candidate of candidates) {
				if (source.includes(candidate)) {
					return candidate;
				}
			}
		}
		return "";
	}
	return visit(root) || "";
}

function readRuntimeArchiveManifest(archivePath) {
	const entries = readTarGzEntries(archivePath);
	const manifestBuffer = entries.get("manifest.json");

	if (!manifestBuffer) {
		throw new Error("Runtime archive is missing manifest.json.");
	}

	const manifest = parseJsonText(manifestBuffer.toString("utf8"), null);

	if (!manifest || manifest.format !== RUNTIME_ARCHIVE_FORMAT || !Array.isArray(manifest.entries)) {
		throw new Error("Choose a HachiGen runtime archive.");
	}

	for (const entry of manifest.entries) {
		entry.archivePath = assertSafeRelativeArchivePath(entry.archivePath, "payload path");

		if (!entries.has(entry.archivePath)) {
			throw new Error(`Runtime archive is missing payload file ${entry.archivePath}.`);
		}

		const content = entries.get(entry.archivePath);

		if (entry.sha256 && sha256Buffer(content) !== entry.sha256) {
			throw new Error(`Runtime archive payload failed checksum verification: ${entry.archivePath}.`);
		}

		if (entry.restoreKind === "project") {
			entry.restorePath = assertSafeRelativeArchivePath(entry.restorePath, "restore path");
		} else if (!["database-key", "secrets-key"].includes(entry.restoreKind)) {
			throw new Error(`Runtime archive contains an unsupported restore kind: ${entry.restoreKind || "unknown"}.`);
		}
	}

	return { entries, manifest };
}

module.exports = {
	RUNTIME_ARCHIVE_EXCLUDED_DIRECTORIES,
	RUNTIME_ARCHIVE_EXCLUDED_FILES,
	RUNTIME_ARCHIVE_FORMAT,
	assertSafeRelativeArchivePath,
	collectLocalProjectFiles,
	databaseArchivePaths,
	databaseSnapshotArchiveEntry,
	findProjectEnvironmentReference,
	isSensitiveRuntimeArchivePath,
	normalizeArchivePath,
	readRuntimeArchiveManifest,
	readTarGzEntries,
	runtimeArchiveProjectFileEntry,
};

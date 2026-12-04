const CONFIG = /* HACHIGEN_CONFIG */ {};

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const request = {"action":CONFIG.action};
const CIPHER_DRIVER_PACKAGE = "better-sqlite3-multiple-ciphers";
const SQLITE_HEADER = Buffer.from([
	0x53,
	0x51,
	0x4c,
	0x69,
	0x74,
	0x65,
	0x20,
	0x66,
	0x6f,
	0x72,
	0x6d,
	0x61,
	0x74,
	0x20,
	0x33,
	0x00,
]);
function parseDotEnv(content) {
	const values = {};
	for (const line of String(content || "").split(/\r?\n/u)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) {
			continue;
		}
		const equalsIndex = trimmed.indexOf("=");
		if (equalsIndex === -1) {
			continue;
		}
		const key = trimmed.slice(0, equalsIndex).trim();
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
		values[key] = value;
	}
	return values;
}
function formatEnvValue(value) {
	return JSON.stringify(String(value || ""));
}
function updateDotEnvContent(content, values) {
	const pending = new Map(Object.entries(values));
	const lines = String(content || "").split(/\r?\n/u);
	const output = [];
	for (const line of lines) {
		if (!line.trim()) {
			if (line || output.length) {
				output.push(line);
			}

			continue;
		}
		const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=/u);
		if (!match || !pending.has(match[1])) {
			output.push(line);
			continue;
		}
		const key = match[1];
		output.push(key + "=" + formatEnvValue(pending.get(key)));
		pending.delete(key);
	}
	for (const [key, value] of pending) {
		output.push(key + "=" + formatEnvValue(value));
	}
	return output.filter((line, index, collection) => line || index < collection.length - 1).join("\n") + "\n";
}
function enabled(value) {
	return ["1", "on", "true", "yes", "prepared", "key-ready", "encrypted", "runtime", "active"].includes(String(value || "").trim().toLowerCase());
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
function location() {
	return {
		label: "Recommended",
		path: path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "hachi", "db.key"),
		scope: "user",
		storage: "recommended",
	};
}
function keyStatus(filePath) {
	if (!filePath) {
		return { exists: false, path: "", readable: false };
	}
	try {
		const stats = fs.statSync(filePath);
		return {
			exists: stats.isFile(),
			modifiedAt: stats.mtime.toISOString(),
			path: filePath,
			readable: stats.isFile(),
			size: stats.size,
		};
	} catch {
		return { exists: false, path: filePath, readable: false };
	}
}
function databaseFileStatus(dbPath) {
	if (!dbPath || !fs.existsSync(dbPath)) {
		return {
			detail: "No database file found.",
			dot: "muted",
			encryptedLikely: false,
			label: "Missing",
			path: dbPath || "",
			status: "missing",
		};
	}
	const stats = fs.statSync(dbPath);
	if (!stats.isFile()) {
		return {
			detail: "Database path exists but is not a file.",
			dot: "bad",
			encryptedLikely: false,
			label: "Invalid Path",
			path: dbPath,
			status: "invalid",
		};
	}
	if (stats.size < SQLITE_HEADER.length) {
		return {
			detail: "Database file is too small to be a valid encrypted database.",
			dot: "bad",
			encryptedLikely: false,
			label: "Invalid Format",
			path: dbPath,
			size: stats.size,
			status: "invalid",
		};
	}
	const handle = fs.openSync(dbPath, "r");
	const header = Buffer.alloc(SQLITE_HEADER.length);
	try {
		fs.readSync(handle, header, 0, SQLITE_HEADER.length, 0);
	} finally {
		fs.closeSync(handle);
	}
	if (header.equals(SQLITE_HEADER)) {
		return {
			detail: "Database is still plain SQLite.",
			dot: "info",
			encryptedLikely: false,
			label: "Plain SQLite",
			path: dbPath,
			size: stats.size,
			status: "plaintext",
		};
	}
	return {
		detail: "Database file is encrypted. Open it with the configured key to verify access.",
		dot: "info",
		encryptedLikely: true,
		label: "Encrypted",
		path: dbPath,
		size: stats.size,
		status: "encrypted",
	};
}
function databaseAccessStatus(dbPath, key) {
	const status = databaseFileStatus(dbPath);
	if (!status.encryptedLikely) {
		return status;
	}
	if (!String(key || "").trim()) {
		return {
			...status,
			detail: "Database is encrypted. Configure the database key to verify access.",
			dot: "warn",
			label: "Encrypted",
			status: "encrypted",
		};
	}
	try {
		const dbEncryption = require("./database/dbEncryption.js");
		return dbEncryption.databaseAccessStatus({
			dbPath,
			key,
			root: process.cwd(),
		});
	} catch (error) {
		return {
			...status,
			detail: "Database could not be opened with the configured key: " + (error.message || String(error)),
			dot: "bad",
			encryptedLikely: false,
			label: "Invalid Format",
			status: "invalid",
		};
	}
}
function findPackageJson(modulePath, packageName) {
	let currentDir = path.dirname(modulePath);
	while (currentDir && currentDir !== path.dirname(currentDir)) {
		const packagePath = path.join(currentDir, "package.json");
		if (fs.existsSync(packagePath)) {
			try {
				const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
				if (packageJson.name === packageName) {
					return packagePath;
				}
			} catch {
				return "";
			}
		}
		currentDir = path.dirname(currentDir);
	}
	return "";
}
function cipherDriverStatus(root) {
	try {
		const modulePath = require.resolve(CIPHER_DRIVER_PACKAGE, { paths: [root] });
		const packagePath = findPackageJson(modulePath, CIPHER_DRIVER_PACKAGE);
		const packageJson = packagePath ? JSON.parse(fs.readFileSync(packagePath, "utf8")) : {};
		return {
			detail: "SQLCipher driver is installed and ready for encrypted database access.",
			dot: "good",
			installed: true,
			label: "Driver Installed",
			modulePath,
			packageName: CIPHER_DRIVER_PACKAGE,
			status: "installed",
			version: packageJson.version || "",
		};
	} catch (error) {
		return {
			detail: CIPHER_DRIVER_PACKAGE + " is not available in node_modules. Install / Validate installs Hachi dependencies normally.",
			dot: "warn",
			error: error.code || error.message || String(error),
			installed: false,
			label: "Driver Missing",
			packageName: CIPHER_DRIVER_PACKAGE,
			status: "missing",
			version: "",
		};
	}
}
function runtimeStatus() {
	return {
		detail: "Hachi uses SQLCipher for database access while HACHI_DB_ENCRYPTION=encrypted is set.",
		dot: "good",
		encryptedRuntimeReady: true,
		label: "Runtime Ready",
		status: "runtime-ready",
	};
}
function protectionDetail(prefix, databaseFile) {
	if (databaseFile.status === "encrypted") {
		return prefix + " Database encryption is active.";
	}
	if (databaseFile.status === "missing") {
		return prefix + " Hachi will create an encrypted database on first start.";
	}
	if (databaseFile.status === "plaintext") {
		return prefix + " Plaintext database must be converted before Hachi starts.";
	}
	if (databaseFile.status === "invalid") {
		return prefix + " Database file is not a valid encrypted Hachi database.";
	}
	return prefix + " Encrypted database runtime is ready.";
}
function summary(encryptionEnabled, directKeyConfigured, keyFileStatus, databaseFile) {
	if (encryptionEnabled && keyFileStatus.readable) {
		return {
			detail: protectionDetail("Key file ready.", databaseFile),
			dot: databaseFile.status === "invalid" ? "bad" : databaseFile.status === "plaintext" ? "warn" : "good",
			label: databaseFile.status === "invalid" ? "Invalid Database" : databaseFile.status === "plaintext" ? "Plaintext Database" : "Key Ready",
			status: "key-ready",
		};
	}
	if (encryptionEnabled && keyFileStatus.path && !keyFileStatus.readable) {
		return {
			detail: "Configured key file is missing or unreadable. Do not generate a replacement for an encrypted database.",
			dot: "bad",
			label: "Key Missing",
			status: "key-missing",
		};
	}
	if (encryptionEnabled && directKeyConfigured) {
		return {
			detail: protectionDetail("Direct key configured.", databaseFile),
			dot: databaseFile.status === "invalid" ? "bad" : "warn",
			label: databaseFile.status === "invalid" ? "Invalid Database" : "Direct Key",
			status: "direct-key",
		};
	}
	return {
		detail: "Database encryption is required. Generate a key to prepare this install.",
		dot: "muted",
		label: "Key Required",
		status: "not-configured",
	};
}
function state() {
	const envText = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
	const env = parseDotEnv(envText);
	const configuredKeyFile = resolveRemotePath(env.HACHI_DB_KEY_FILE || "");
	const keyFileStatus = keyStatus(configuredKeyFile);
	const encryptionEnabled = enabled(env.HACHI_DB_ENCRYPTION);
	const directKeyConfigured = Boolean(String(env.HACHI_DB_KEY || "").trim());
	const databaseKey = keyFileStatus.readable ? fs.readFileSync(configuredKeyFile, "utf8").trim() : String(env.HACHI_DB_KEY || "").trim();
	const databaseFile = databaseAccessStatus("database/database.sqlite", databaseKey);
	return {
		...summary(encryptionEnabled, directKeyConfigured, keyFileStatus, databaseFile),
		configuredKeyFile,
		databaseFile,
		directKeyConfigured,
		driver: cipherDriverStatus(process.cwd()),
		encryptionEnabled,
		keyFileStatus,
		locations: {
			recommended: location(),
		},
		runtime: runtimeStatus(),
		source: "remote",
		updatedAt: new Date().toISOString(),
	};
}
function readConfiguredKey() {
	const envText = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
	const env = parseDotEnv(envText);
	const configuredKeyFile = resolveRemotePath(env.HACHI_DB_KEY_FILE || "");
	if (configuredKeyFile) {
		if (!fs.existsSync(configuredKeyFile)) {
			throw new Error("Configured database key file is missing.");
		}
		return fs.readFileSync(configuredKeyFile, "utf8").trim();
	}
	return String(env.HACHI_DB_KEY || "").trim();
}
if (request.action === "read-key") {
	try {
		const key = readConfiguredKey();
		if (!key) {
			throw new Error("No database key is configured.");
		}
		process.stdout.write(JSON.stringify({ key, ok: true }));
	} catch (error) {
		process.stdout.write(JSON.stringify({ error: error.message || String(error), ok: false }));
	}
	process.exit(0);
}
if (request.action === "prepare") {
	const current = state();
	if (current.directKeyConfigured && !current.configuredKeyFile) {
		const envText = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
		fs.writeFileSync(".env", updateDotEnvContent(envText, {
			HACHI_DB_ENCRYPTION: "encrypted",
		}), "utf8");
		process.stdout.write(JSON.stringify({ ...state(), ok: true }));
		process.exit(0);
	}
	if (current.configuredKeyFile) {
		if (!current.keyFileStatus.readable) {
			process.stdout.write(JSON.stringify({
				...current,
				error: "Configured database key file is missing. HachiGen will not generate a replacement because encrypted databases require the original key.",
				ok: false,
			}));
			process.exit(0);
		}
		try {
			fs.chmodSync(path.dirname(current.configuredKeyFile), 0o700);
			fs.chmodSync(current.configuredKeyFile, 0o600);
		} catch {
			// Existing keys may live in locations where this user cannot chmod.
		}
		const envText = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
		fs.writeFileSync(".env", updateDotEnvContent(envText, {
			HACHI_DB_ENCRYPTION: "encrypted",
			HACHI_DB_KEY_FILE: current.configuredKeyFile,
		}), "utf8");
	} else {
		const selected = location();
		fs.mkdirSync(path.dirname(selected.path), { recursive: true });
		if (!fs.existsSync(selected.path)) {
			fs.writeFileSync(selected.path, crypto.randomBytes(32).toString("base64url") + "\n", {
				encoding: "utf8",
				mode: 0o600,
			});
		}
		fs.chmodSync(path.dirname(selected.path), 0o700);
		fs.chmodSync(selected.path, 0o600);
		const envText = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
		fs.writeFileSync(".env", updateDotEnvContent(envText, {
			HACHI_DB_ENCRYPTION: "encrypted",
			HACHI_DB_KEY_FILE: selected.path,
		}), "utf8");
	}
}
process.stdout.write(JSON.stringify({ ...state(), ok: true }));

const CONFIG = /* HACHIGEN_CONFIG */ {};

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const backupFileName = CONFIG.backupFileName;
const rotateBackups = Boolean(CONFIG.rotateBackups);

function output(payload) {
	process.stdout.write(JSON.stringify(payload));
}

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
	const outputLines = [];
	for (const line of lines) {
		if (!line.trim()) {
			if (line || outputLines.length) {
				outputLines.push(line);
			}
			continue;
		}
		const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=/u);
		if (!match || !pending.has(match[1])) {
			outputLines.push(line);
			continue;
		}
		const key = match[1];
		const value = pending.get(key);
		if (value !== null && value !== undefined) {
			outputLines.push(key + "=" + formatEnvValue(value));
		}
		pending.delete(key);
	}
	for (const [key, value] of pending) {
		if (value !== null && value !== undefined) {
			outputLines.push(key + "=" + formatEnvValue(value));
		}
	}
	return outputLines.filter((line, index, collection) => line || index < collection.length - 1).join("\n") + "\n";
}

function removeDatabaseSidecars(databasePath) {
	for (const filePath of [
		databasePath + "-wal",
		databasePath + "-shm",
		databasePath + "-journal",
	]) {
		try {
			if (fs.existsSync(filePath)) {
				fs.rmSync(filePath, { force: true });
			}
		} catch {
			// A stale sidecar cleanup failure should not hide the main result.
		}
	}
}

async function verifyRuntimeOpen(newKey, keyFilePath) {
	process.env.HACHI_DB_ENCRYPTION = "encrypted";
	process.env.HACHI_DB_KEY = newKey;
	if (keyFilePath) {
		process.env.HACHI_DB_KEY_FILE = keyFilePath;
	}
	const { sequelize } = require("./database/dbObjects.js");
	try {
		await sequelize.authenticate();
	} finally {
		await sequelize.close().catch(() => null);
	}
}

(async () => {
	const dbEncryption = require("./database/dbEncryption.js");
	const databasePath = path.resolve("database", "database.sqlite");
	const backupDir = path.resolve("manager", "backups", "database");
	const backupPath = path.join(backupDir, backupFileName);
	const envPath = path.resolve(".env");
	const originalEnv = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
	const env = parseDotEnv(originalEnv);
	const keyInfo = dbEncryption.readDatabaseKeyFromEnvFile(envPath, process.env, process.cwd());
	const oldKey = String(keyInfo.key || "").trim();
	const newKey = crypto.randomBytes(32).toString("base64url");
	const databaseStatus = dbEncryption.databaseFileStatus(databasePath);
	const usingDirectKey = keyInfo.source === "direct";
	const keyFilePath = keyInfo.keyFilePath || "";
	const originalKeyFile = keyFilePath && fs.existsSync(keyFilePath) ? fs.readFileSync(keyFilePath, "utf8") : null;

	if (!oldKey) {
		throw new Error("No database key is configured.");
	}

	if (databaseStatus.status === "plaintext") {
		throw new Error("Plaintext databases must be converted before rotating the encryption key.");
	}

	if (databaseStatus.encryptedLikely) {
		fs.mkdirSync(backupDir, { recursive: true });
		if (fs.existsSync(backupPath)) {
			throw new Error("Key rotation backup already exists: " + backupPath);
		}
		fs.copyFileSync(databasePath, backupPath);
		try {
			fs.chmodSync(backupPath, 0o600);
		} catch {
			// Windows ACLs may not map cleanly to POSIX modes.
		}
		dbEncryption.writeDatabaseBackupMetadata({
			backupPath,
			key: oldKey,
			reason: "pre-key-rotation",
			root: process.cwd(),
			source: "key-rotation",
		});
	}

	let databaseRekeyed = false;

	try {
		if (databaseStatus.encryptedLikely) {
			dbEncryption.rekeyEncryptedDatabase({
				dbPath: databasePath,
				newKey,
				oldKey,
				root: process.cwd(),
			});
			databaseRekeyed = true;
		}

		if (usingDirectKey) {
			fs.writeFileSync(envPath, updateDotEnvContent(originalEnv, {
				HACHI_DB_ENCRYPTION: "encrypted",
				HACHI_DB_KEY: newKey,
			}), "utf8");
		} else {
			if (!keyFilePath) {
				throw new Error("No database key file is configured.");
			}

			fs.mkdirSync(path.dirname(keyFilePath), { recursive: true });
			fs.writeFileSync(keyFilePath, newKey + "\n", {
				encoding: "utf8",
				mode: 0o600,
			});
			try {
				fs.chmodSync(keyFilePath, 0o600);
			} catch {
				// Windows ACLs may not map cleanly to POSIX modes.
			}
			fs.writeFileSync(envPath, updateDotEnvContent(originalEnv, {
				HACHI_DB_ENCRYPTION: "encrypted",
				HACHI_DB_KEY: env.HACHI_DB_KEY ? null : undefined,
				HACHI_DB_KEY_FILE: keyFilePath,
			}), "utf8");
		}

		if (databaseStatus.encryptedLikely) {
			await verifyRuntimeOpen(newKey, keyFilePath);
		}

		let backupRotation = null;
		if (rotateBackups) {
			try {
				backupRotation = dbEncryption.rotateDatabaseBackups({
					backupDir,
					includePlaintext: true,
					newKey,
					oldKey,
					root: process.cwd(),
					source: "key-rotation",
				});
			} catch (backupError) {
				backupRotation = {
					converted: 0,
					entries: [{
						error: backupError.message || String(backupError),
						ok: false,
						status: "skipped",
					}],
					ok: false,
					rekeyed: 0,
					skipped: 1,
					total: 0,
					verified: 0,
				};
			}
		}

		const backupMessage = backupRotation ?
			" " + dbEncryption.databaseBackupRotationSummary(backupRotation) :
			"";

		output({
			backupRotation,
			backupPath: databaseStatus.encryptedLikely ? backupPath : "",
			fileName: databaseStatus.encryptedLikely ? backupFileName : "",
			message: databaseStatus.encryptedLikely ?
				"Database key rotated. Encrypted safety backup created: " + backupFileName + "." + backupMessage :
				"Database key rotated. No database exists yet; first startup will create an encrypted database with the new key." + backupMessage,
			ok: true,
			status: dbEncryption.databaseFileStatus(databasePath),
		});
	} catch (error) {
		if (databaseRekeyed && fs.existsSync(backupPath)) {
			try {
				fs.copyFileSync(backupPath, databasePath);
				removeDatabaseSidecars(databasePath);
			} catch {
				// The thrown error below still explains the original failure.
			}
		}
		fs.writeFileSync(envPath, originalEnv, "utf8");
		if (keyFilePath && originalKeyFile !== null) {
			fs.writeFileSync(keyFilePath, originalKeyFile, "utf8");
		}
		throw error;
	}
})().catch(error => {
	output({
		error: error.message || String(error),
		ok: false,
	});
});

const CONFIG = /* HACHIGEN_CONFIG */ {};

const fs = require("node:fs");
const path = require("node:path");
const backupFileName = CONFIG.backupFileName;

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
		outputLines.push(key + "=" + formatEnvValue(pending.get(key)));
		pending.delete(key);
	}
	for (const [key, value] of pending) {
		outputLines.push(key + "=" + formatEnvValue(value));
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

function checkpointDatabase(databasePath) {
	let db = null;
	try {
		const Database = require("better-sqlite3-multiple-ciphers");
		db = new Database(databasePath, { fileMustExist: true });
		db.pragma("wal_checkpoint(FULL)");
	} catch {
		// The conversion backup still proceeds; any copy/lock issue is surfaced later.
	} finally {
		if (db) {
			db.close();
		}
	}
}

function applyRuntimeEnv(keyInfo) {
	process.env.HACHI_DB_ENCRYPTION = "encrypted";
	process.env.HACHI_DB_KEY = keyInfo.key;
	if (keyInfo.keyFilePath) {
		process.env.HACHI_DB_KEY_FILE = keyInfo.keyFilePath;
	}
}

async function verifyRuntimeOpen(keyInfo) {
	applyRuntimeEnv(keyInfo);
	const { sequelize } = require("./database/dbObjects.js");
	try {
		await sequelize.authenticate();
	} finally {
		await sequelize.close().catch(() => null);
	}
}

function restoreFromBackup({ backupPath, databasePath, envPath, originalEnv }) {
	if (fs.existsSync(backupPath)) {
		fs.copyFileSync(backupPath, databasePath);
	}
	removeDatabaseSidecars(databasePath);
	fs.writeFileSync(envPath, originalEnv, "utf8");
}

(async () => {
	const dbEncryption = require("./database/dbEncryption.js");
	const databasePath = path.resolve("database", "database.sqlite");
	const databaseDir = path.dirname(databasePath);
	const backupDir = path.resolve("manager", "backups", "database");
	const backupPath = path.join(backupDir, backupFileName);
	const encryptedTempPath = path.join(databaseDir, "database-encrypted-" + Date.now() + "-" + process.pid + ".tmp.sqlite");
	const envPath = path.resolve(".env");
	const originalEnv = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
	const keyInfo = dbEncryption.readDatabaseKeyFromEnvFile(envPath, process.env, process.cwd());

	if (!String(keyInfo.key || "").trim()) {
		throw new Error("No database key is configured.");
	}

	applyRuntimeEnv(keyInfo);
	const before = dbEncryption.databaseFileStatus(databasePath);

	if (before.encryptedLikely) {
		dbEncryption.verifyEncryptedDatabaseFile({
			dbPath: databasePath,
			key: keyInfo.key,
			root: process.cwd(),
		});
		fs.writeFileSync(envPath, updateDotEnvContent(originalEnv, {
			HACHI_DB_ENCRYPTION: "encrypted",
		}), "utf8");
		await verifyRuntimeOpen(keyInfo);
		output({
			alreadyEncrypted: true,
			backupPath: "",
			fileName: "",
			message: "Database is already encrypted. Runtime mode was verified.",
			ok: true,
			status: dbEncryption.databaseFileStatus(databasePath),
		});
		return;
	}

	if (before.status !== "plaintext") {
		throw new Error("Database conversion requires a plain SQLite database. Current status: " + before.label + ".");
	}

	fs.mkdirSync(backupDir, { recursive: true });
	if (fs.existsSync(backupPath)) {
		throw new Error("Recovery backup already exists: " + backupPath);
	}

	checkpointDatabase(databasePath);
	fs.copyFileSync(databasePath, backupPath);
	try {
		fs.chmodSync(backupPath, 0o600);
	} catch {
		// Windows ACLs may not map cleanly to POSIX modes.
	}
	dbEncryption.writeDatabaseBackupMetadata({
		backupPath,
		key: "",
		reason: "pre-encryption",
		root: process.cwd(),
		source: "conversion",
		status: before,
	});

	let databaseOverwritten = false;
	try {
		const conversion = dbEncryption.convertPlainDatabaseToEncrypted({
			key: keyInfo.key,
			root: process.cwd(),
			sourcePath: databasePath,
			targetPath: encryptedTempPath,
		});

		fs.copyFileSync(encryptedTempPath, databasePath);
		databaseOverwritten = true;
		removeDatabaseSidecars(databasePath);
		fs.writeFileSync(envPath, updateDotEnvContent(originalEnv, {
			HACHI_DB_ENCRYPTION: "encrypted",
		}), "utf8");
		await verifyRuntimeOpen(keyInfo);

		output({
			...conversion,
			backupPath,
			fileName: backupFileName,
			message: "Database encrypted. Plaintext recovery backup created: " + backupFileName,
			ok: true,
			status: dbEncryption.databaseFileStatus(databasePath),
		});
	} catch (error) {
		if (databaseOverwritten) {
			try {
				restoreFromBackup({ backupPath, databasePath, envPath, originalEnv });
			} catch (restoreError) {
				throw new Error((error.message || String(error)) + " Rollback failed: " + (restoreError.message || String(restoreError)));
			}
		} else {
			fs.writeFileSync(envPath, originalEnv, "utf8");
		}
		throw error;
	} finally {
		for (const filePath of [
			encryptedTempPath,
			encryptedTempPath + "-wal",
			encryptedTempPath + "-shm",
			encryptedTempPath + "-journal",
		]) {
			try {
				if (fs.existsSync(filePath)) {
					fs.rmSync(filePath, { force: true });
				}
			} catch {
				// Temporary cleanup can be retried by the OS or user later.
			}
		}
	}
})().catch(error => {
	output({
		error: error.message || String(error),
		ok: false,
	});
});

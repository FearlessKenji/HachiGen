const CONFIG = /* HACHIGEN_CONFIG */ {};

const path = require("node:path");

function output(payload) {
	process.stdout.write(JSON.stringify(payload));
}

try {
	const dbEncryption = require("./database/dbEncryption.js");
	const backupDir = path.resolve("manager", "backups", "database");
	const keyInfo = dbEncryption.readDatabaseKeyFromEnvFile(path.resolve(".env"), process.env, process.cwd());
	const currentKey = String(keyInfo.key || "").trim();

	if (!currentKey) {
		throw new Error("No database key is configured.");
	}

	const backupRotation = dbEncryption.rotateDatabaseBackups({
		backupDir,
		includePlaintext: true,
		newKey: currentKey,
		oldKey: currentKey,
		root: process.cwd(),
		source: "backup-rotation",
	});

	output({
		backupRotation,
		message: dbEncryption.databaseBackupRotationSummary(backupRotation),
		ok: backupRotation.ok !== false,
	});
} catch (error) {
	output({
		error: error.message || String(error),
		ok: false,
	});
}

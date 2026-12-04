const CONFIG = /* HACHIGEN_CONFIG */ {};

const path = require("node:path");
try {
	const dbEncryption = require("./database/dbEncryption.js");
	const keyInfo = dbEncryption.readDatabaseKeyFromEnvFile(path.resolve(".env"), process.env, process.cwd());
	const databasePath = path.resolve("database", "database.sqlite");
	const databaseStatus = dbEncryption.databaseFileStatus(databasePath);
	let cipherTest = null;

	if (databaseStatus.encryptedLikely) {
		try {
			const verification = dbEncryption.verifyEncryptedDatabaseFile({
				dbPath: databasePath,
				key: keyInfo.key,
				root: process.cwd(),
			});
			cipherTest = {
				...verification,
				detail: "Encrypted database opened successfully with the configured key.",
				dot: "good",
				ok: true,
				label: "Database Verified",
				status: "database-verified",
				target: "database",
			};
		} catch (databaseError) {
			cipherTest = {
				detail: "Database could not be opened with the configured key: " + (databaseError.message || String(databaseError)),
				dot: "bad",
				ok: false,
				label: "Database Check Failed",
				status: "database-invalid",
				target: "database",
			};
		}
	} else {
		cipherTest = dbEncryption.verifyCipherDriverCanOpen({
			key: keyInfo.key,
			root: process.cwd(),
		});
	}
	process.stdout.write(JSON.stringify({
		cipherTest: {
			...cipherTest,
			checkedAt: new Date().toISOString(),
			keySource: keyInfo.source,
		},
		ok: Boolean(cipherTest.ok),
	}));
} catch (error) {
	process.stdout.write(JSON.stringify({
		cipherTest: {
			detail: error.message || String(error),
			dot: "bad",
			ok: false,
			label: "Cipher Test Failed",
			status: "failed",
			checkedAt: new Date().toISOString(),
		},
		ok: false,
	}));
}

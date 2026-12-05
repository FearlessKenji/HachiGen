const CONFIG = /* HACHIGEN_CONFIG */ {};

const fs = require("node:fs");
const path = require("node:path");

function output(payload) {
	process.stdout.write(JSON.stringify(payload));
}

const chunks = [];
process.stdin.on("data", chunk => chunks.push(chunk));
process.stdin.on("end", () => {
	try {
		const request = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
		const dbEncryption = require("./database/dbEncryption.js");
		const sourcePath = path.resolve(String(request.sourcePath || ""));
		const targetPath = path.resolve(String(request.targetPath || ""));
		const sourceKey = String(request.sourceKey || "").trim();
		const destinationKey = String(request.destinationKey || "").trim();
		const sourceLabel = String(request.sourceLabel || "source");
		const destinationLabel = String(request.destinationLabel || "destination");

		if (!sourcePath || !fs.existsSync(sourcePath)) {
			throw new Error("Transfer source database file does not exist.");
		}

		if (!targetPath) {
			throw new Error("Transfer target database file was not provided.");
		}

		fs.mkdirSync(path.dirname(targetPath), { recursive: true });

		if (fs.existsSync(targetPath)) {
			fs.rmSync(targetPath, { force: true });
		}

		const before = dbEncryption.databaseFileStatus(sourcePath);
		let transform = "copied";

		if (before.status === "plaintext") {
			if (destinationKey) {
				dbEncryption.convertPlainDatabaseToEncrypted({
					key: destinationKey,
					root: process.cwd(),
					sourcePath,
					targetPath,
				});
				transform = "encrypted";
			} else {
				fs.copyFileSync(sourcePath, targetPath);
				transform = "copied-plaintext";
			}
		} else if (before.encryptedLikely) {
			if (!sourceKey) {
				throw new Error(sourceLabel + " database is encrypted, but the " + sourceLabel + " database key is not available.");
			}

			if (!destinationKey) {
				throw new Error(destinationLabel + " database key is not available.");
			}

			fs.copyFileSync(sourcePath, targetPath);

			if (sourceKey === destinationKey) {
				dbEncryption.verifyEncryptedDatabaseFile({
					dbPath: targetPath,
					key: destinationKey,
					root: process.cwd(),
				});
				transform = "verified";
			} else {
				dbEncryption.rekeyEncryptedDatabase({
					dbPath: targetPath,
					newKey: destinationKey,
					oldKey: sourceKey,
					root: process.cwd(),
				});
				transform = "rekeyed";
			}
		} else {
			throw new Error("Transfer source database is not a recognizable Hachi database.");
		}

		if (destinationKey) {
			dbEncryption.verifyEncryptedDatabaseFile({
				dbPath: targetPath,
				key: destinationKey,
				root: process.cwd(),
			});
		}

		const after = dbEncryption.databaseFileStatus(targetPath);
		output({
			after,
			before,
			bytes: fs.statSync(targetPath).size,
			ok: true,
			transform,
		});
	} catch (error) {
		output({
			error: error.message || String(error),
			ok: false,
		});
	}
});

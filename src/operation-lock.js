// Serializes destructive manager operations while allowing nested calls.
const { AsyncLocalStorage } = require("node:async_hooks");

class MutationQueue {
	constructor() {
		this.context = new AsyncLocalStorage();
		this.tail = Promise.resolve();
	}

	run(task) {
		if (this.context.getStore() === this) {
			return Promise.resolve().then(task);
		}

		const previous = this.tail;
		let release;
		this.tail = new Promise(resolve => {
			release = resolve;
		});

		return previous
			.catch(() => undefined)
			.then(() => this.context.run(this, task))
			.finally(release);
	}
}

const MUTATING_METHODS = [
	"setInstallPath",
	"addFleetDeployment",
	"reapproveFleetDeployment",
	"updateFleetDeployment",
	"deployFleetDiscordCommands",
	"runFleetDefinitionCommand",
	"controlFleetDeployment",
	"protectTestingDatabase",
	"resetTestingCommands",
	"startTestingBot",
	"stopTestingBot",
	"saveFleetDeploymentCredentials",
	"backupFleetDatabase",
	"restoreFleetDatabaseBackup",
	"encryptFleetDatabase",
	"rotateFleetDatabaseKey",
	"rotateFleetBackupKeys",
	"pruneFleetBackups",
	"pruneFleetLogs",
	"runFleetMaintenance",
	"prepareSecretProtection",
	"prepareDatabaseProtection",
	"verifyDatabaseProtection",
	"convertDatabaseEncryption",
	"rotateDatabaseKey",
	"rotateDatabaseBackups",
	"migrateDatabase",
	"checkpointDatabase",
	"backupDatabase",
	"pullRemoteDatabase",
	"pushLocalDatabaseToRemote",
	"restoreDatabaseFromBackup",
	"applyDatabaseSanitation",
	"writeConfiguration",
	"writeRemoteConfiguration",
	"checkVersionUpdates",
	"checkHachiGenUpdates",
	"downloadHachiGenUpdate",
	"applyUpdate",
	"restoreStashedChanges",
	"deleteStashedChanges",
	"deployCommands",
	"transferFleetRuntime",
	"exportRuntimeArchive",
	"restoreRuntimeArchive",
	"installOrValidate",
	"validateInstall",
	"validateRemoteInstall",
	"startBot",
	"stopBot",
	"restartBot",
];

function installMutationSerialization(managerClass) {
	for (const methodName of MUTATING_METHODS) {
		const original = managerClass.prototype[methodName];

		if (typeof original !== "function") {
			continue;
		}

		managerClass.prototype[methodName] = function serializedMutation(...args) {
			return this.runMutation(() => original.apply(this, args));
		};
	}
}

module.exports = {
	MUTATING_METHODS,
	MutationQueue,
	installMutationSerialization,
};

// Runtime-checked contracts for data exchanged across HachiGen boundaries.

/**
 * @typedef {Object} BackupRecord
 * @property {string} backupPath
 * @property {string} createdAt
 * @property {string} deploymentId
 * @property {string} key
 * @property {string} reason
 * @property {string} serverId
 * @property {string} [databaseRuntimeKey]
 * @property {string} [databaseRuntimeKeyFile]
 * @property {string} [databaseRuntimeKeySource]
 * @property {string} [legacySource]
 */

/**
 * @typedef {Object} UpdateState
 * @property {string} message
 * @property {string} status
 * @property {boolean} updateAvailable
 * @property {string|null} checkedAt
 * @property {string} [currentVersion]
 * @property {string} [latestTag]
 * @property {boolean} [canInstall]
 */

/**
 * @typedef {Object} FleetDeployment
 * @property {string} id
 * @property {string} name
 * @property {string} botTypeId
 * @property {string} serverId
 * @property {string} installPath
 * @property {string} pm2Name
 * @property {Record<string, boolean>} [approvedCapabilities]
 * @property {string} [definitionFingerprint]
 */

/**
 * @typedef {Object} RendererApiEvent
 * @property {string} message
 * @property {string} time
 * @property {string} type
 * @property {{ stream?: string, [key: string]: unknown }} [details]
 */

/**
 * @param {BackupRecord} record
 * @returns {BackupRecord}
 */
function assertBackupRecord(record) {
	for (const field of ["backupPath", "createdAt", "deploymentId", "key", "reason", "serverId"]) {
		if (!record || typeof record[field] !== "string" || !record[field]) {
			throw new Error(`Backup record is missing ${field}.`);
		}
	}

	return record;
}

/**
 * @param {Partial<UpdateState>} value
 * @param {UpdateState} base
 * @returns {UpdateState}
 */
function normalizeUpdateSnapshot(value, base) {
	return {
		...base,
		...value,
		checkedAt: value?.checkedAt ? String(value.checkedAt) : null,
		message: String(value?.message || base.message),
		status: String(value?.status || base.status),
		updateAvailable: Boolean(value?.updateAvailable ?? base.updateAvailable),
	};
}

module.exports = {
	assertBackupRecord,
	normalizeUpdateSnapshot,
};

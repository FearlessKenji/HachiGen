// Database-domain action routing for the HachiGen renderer.
(() => {
	/**
	 * @param {string} action
	 * @param {HTMLElement} button
	 * @param {Record<string, any>} context
	 * @returns {boolean}
	 */
	function handle(action, button, context) {
		if (action === "sort-database-column") {
			const column = button.dataset.column || "";
			const sort = context.getDatabaseSort();
			const direction = sort.column === column && sort.direction === "asc" ? "desc" : "asc";
			const nextSort = { column, direction };
			context.setDatabaseSort(nextSort);
			context.loadDatabaseViewer(context.getDatabaseView()?.selectedTable, nextSort);
			return true;
		}

		if (action === "verify-database-protection") {
			context.runAction("Verify database protection", () => context.api.verifyDatabaseProtection());
			return true;
		}

		if (action === "rotate-database-backups") {
			context.showConfirmModal({
				confirmText: "Rotate Backups",
				details: [
					"Plaintext backups will be encrypted with the current database key.",
					"Encrypted backups that already use the current key will be verified and tagged.",
					"Backups that need an older key will be skipped; keep old key backups if you still need those restore points.",
				],
				meta: "Database backup key maintenance",
				summary: "Rotate backup encryption to the current database key where possible?",
				title: "Rotate database backups?",
				variant: "warning",
			}).then(confirmed => {
				if (!confirmed) {
					context.toast("Database backup rotation canceled.");
					return;
				}

				context.runAction("Rotate database backups", () => context.api.rotateDatabaseBackups());
			});
			return true;
		}

		if (action === "rotate-fleet-backups") {
			context.showConfirmModal({
				confirmText: "Rotate Backups",
				details: [
					"Each HachiGen-managed backup will receive a new independent encryption key.",
					"Backup contents and retention are unchanged.",
					"A failed vault or file commit restores the previous protected key.",
				],
				meta: "Selected bot backup key maintenance",
				summary: "Rotate encryption keys for this installation's managed backups?",
				title: "Rotate database backup keys?",
				variant: "warning",
			}).then(confirmed => {
				if (confirmed) {
					context.runAction("Rotate database backups", () => context.api.rotateFleetBackupKeys(context.selectedBotId));
				}
			});
			return true;
		}

		if (action === "export-database-key-backup") {
			context.showConfirmModal({
				confirmText: "Export Key",
				details: [
					"This writes a copy of the database key to a file you choose.",
					"Anyone with this key and the encrypted database can decrypt it.",
					"Store the backup in a password manager, offline drive, or another protected location.",
				],
				meta: "Database key recovery",
				summary: "Export a recovery copy of the database key?",
				title: "Export database key backup?",
				variant: "warning",
			}).then(confirmed => {
				if (!confirmed) {
					context.toast("Database key backup export canceled.");
					return;
				}

				context.runAction(
					"Export database key backup",
					() => context.api.exportDatabaseKeyBackup(context.selectedBotId === context.hachiBotId ? "" : context.selectedBotId),
				);
			});
			return true;
		}

		if (action === "backup-database") {
			context.showDatabaseBackupTransferModal();
			return true;
		}

		if (action === "restore-database") {
			context.runDatabaseRestoreFlow();
			return true;
		}

		if (action === "database-transfer-close") {
			context.closeSharedModal();
			return true;
		}

		if (action === "database-transfer-backup") {
			context.closeSharedModal();
			context.runDatabaseBackupFlow();
			return true;
		}

		if (action === "database-transfer-restore") {
			const selectedBackupId = context.getRestoreBackupId();
			context.closeSharedModal();
			context.runDatabaseRestoreFlow(selectedBackupId);
			return true;
		}

		if (action === "database-transfer-pull") {
			context.closeSharedModal();
			context.runDatabasePullFlow();
			return true;
		}

		if (action === "database-transfer-push") {
			context.closeSharedModal();
			context.runDatabasePushFlow();
			return true;
		}

		if (action === "refresh-database-viewer") {
			context.loadDatabaseViewer(context.getDatabaseView()?.selectedTable, context.getDatabaseSort());
			return true;
		}

		if (action === "migrate-database") {
			context.confirmDatabaseMigration(false);
			return true;
		}

		if (action === "force-migrate-database") {
			context.confirmDatabaseMigration(true);
			return true;
		}

		if (action === "sanitize-database") {
			context.runAction("Sanitize database", () => context.api.reviewDatabaseSanitation())
				.then(result => {
					if (result?.ok) {
						context.renderSanitizeModal(result);
						context.refreshCurrentDatabaseViewer();
					}
				});
			return true;
		}

		if (action === "sanitize-close") {
			context.hideSanitizeModal();
			return true;
		}

		return false;
	}

	window.HachiGenDatabaseActions = Object.freeze({ handle });
})();

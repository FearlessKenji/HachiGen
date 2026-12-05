// Update-domain action routing for the HachiGen renderer.
(() => {
	function handle(action, _button, context) {
		if (action === "check-all-updates") {
			context.showView("updates");
			context.runCombinedUpdateCheck();
			return true;
		}

		if (action === "update" || action === "update-hachi") {
			context.runHachiUpdateFlow();
			return true;
		}

		if (action === "check-hachigen-update") {
			if (context.getState()?.hachiGenUpdate?.canInstall) {
				context.showHachiGenUpdateWizard();
				return true;
			}

			context.runAction("Check HachiGen updates", async () => {
				const update = await context.api.checkHachiGenUpdates();
				context.setState({ ...(context.getState() || {}), hachiGenUpdate: update });
				context.renderHachiGenUpdate(update);
				return update;
			});
			return true;
		}

		if (action === "hachigen-update-start") {
			context.startHachiGenUpdateWizard();
			return true;
		}

		if (action === "hachigen-update-close") {
			context.closeHachiGenUpdateWizard();
			return true;
		}

		if (action === "open-hachigen-release") {
			context.runAction("Open HachiGen releases", () => context.api.openHachiGenRelease());
			return true;
		}

		if (action === "restore-stash") {
			context.runAction("Restore changes", () => context.api.restoreStashedChanges());
			return true;
		}

		if (action === "delete-stash") {
			context.runAction("Delete changes", () => context.api.deleteStashedChanges());
			return true;
		}

		return false;
	}

	window.HachiGenUpdatesActions = Object.freeze({ handle });
})();

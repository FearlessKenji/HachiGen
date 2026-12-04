// Diagnostics-domain action routing for the HachiGen renderer.
(() => {
	function handle(action, _button, context) {
		if (action === "refresh-diagnostics") {
			context.runAction(
				"Refresh diagnostics",
				context.selectedBotId === context.hachiBotId ? context.loadDiagnostics : context.refreshFleetOverview,
			);
			return true;
		}

		if (action === "copy-diagnostic-info") {
			context.runAction(
				"Copy diagnostic info",
				() => context.api.copyDiagnosticInfo(context.selectedBotId === context.hachiBotId ? "" : context.selectedBotId),
			);
			return true;
		}

		if (action === "export-support-bundle") {
			context.runAction("Export diagnostics bundle", async () => {
				const result = await context.api.exportSupportBundle();

				if (result?.ok) {
					context.setDiagnosticsState(result.diagnostics || context.getDiagnosticsState());
					context.renderDiagnostics(context.getDiagnosticsState());
					context.setSupportBundleSummary(result.bundlePath || result.message || "Diagnostics bundle exported.");
				}

				return result;
			});
			return true;
		}

		if (action === "open-hachigen-log-folder") {
			context.runAction("Open HachiGen log folder", () => context.api.openHachiGenLogFolder());
			return true;
		}

		return false;
	}

	window.HachiGenDiagnosticsActions = Object.freeze({ handle });
})();

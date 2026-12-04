// Testing-domain action routing for the HachiGen renderer.
(() => {
	function handle(action, button, context) {
		if (action === "new-testing-profile") {
			context.renderTestingProfileEditor(null);
			context.focusTestingName();
			return true;
		}

		if (action === "edit-testing-profile") {
			context.renderTestingProfileEditor(
				context.getTestingProfiles().find(profile => profile.id === button.dataset.itemId) || null,
			);
			return true;
		}

		if (action === "copy-testing-secret") {
			const profileId = context.getSelectedTestingProfileId();
			if (!profileId) return true;
			context.runAction(
				"Copy testing credential",
				() => context.api.copyTestingSecret(profileId, button.dataset.secretField),
			);
			return true;
		}

		if (action === "delete-testing-profile") {
			const profileId = context.getSelectedTestingProfileId();
			if (!profileId) return true;
			const profile = context.getTestingProfiles().find(item => item.id === profileId);
			context.showConfirmModal({
				confirmText: "Delete Identity",
				meta: "This removes its locally protected credentials",
				summary: `${profile?.name || "This testing identity"} will be permanently removed from this computer.`,
				title: "Delete testing identity?",
				variant: "danger",
			}).then(confirmed => {
				if (!confirmed) return;
				context.runAction("Delete testing identity", () => context.api.deleteTestingProfile(profileId)).then(result => {
					if (!result) return;
					context.renderTestingProfiles(result.profiles);
					context.renderTestingProfileEditor(null);
				});
			});
			return true;
		}

		if (action === "refresh-testing-run") {
			context.runAction("Refresh testing process", async () => {
				await context.refreshFleet();
				return context.refreshTestingProfiles();
			});
			return true;
		}

		if (action === "reapprove-testing-profile") {
			const deploymentId = context.getTestingDeploymentId();
			const deployment = context.getFleetState()?.deployments?.find(item => item.id === deploymentId);
			const definition = context.getFleetState()?.botTypes?.find(item => item.id === deployment?.botTypeId);
			context.showConfirmModal({
				confirmText: "Validate & Approve",
				details: [
					`Local repository: ${deployment?.installPath || "Not found"}`,
					`Requested capabilities: ${Object.entries(definition?.capabilities || {}).filter(([, enabled]) => enabled).map(([name]) => name).join(", ") || "Status only"}`,
				],
				meta: "Local testing profile review",
				summary: "HachiGen will validate the local source repository before approving the changed bot profile for testing.",
				title: `Reapprove ${deployment?.name || "bot"} for testing?`,
				variant: "warning",
			}).then(confirmed => {
				if (!confirmed || !deployment) return;
				context.runAction("Reapprove local testing profile", async () => {
					context.renderFleet(await context.api.reapproveFleetDeployment(deployment.id));
					context.renderTestingRunner();
					return { message: "Local testing profile validated and reapproved." };
				});
			});
			return true;
		}

		if (["start-testing-bot", "stop-testing-bot", "reset-testing-commands"].includes(action)) {
			const deploymentId = context.getTestingDeploymentId();
			const botTypeId = context.getFleetState()?.deployments?.find(item => item.id === deploymentId)?.botTypeId ||
				context.getSelectedBotId();
			const profileId = context.getTestingProfileId();

			if (action === "start-testing-bot") {
				context.runAction("Start testing bot", () => context.api.startTestingBot(botTypeId, profileId)).then(result => {
					if (result) context.renderTestingRunner(result.runs);
				});
				return true;
			}

			if (action === "stop-testing-bot") {
				context.runAction("Stop testing bot", () => context.api.stopTestingBot(botTypeId)).then(result => {
					if (result) context.renderTestingRunner(result.runs);
				});
				return true;
			}

			const deployment = context.getFleetState()?.deployments?.find(item => item.id === deploymentId);
			const profile = context.getTestingProfiles().find(item => item.id === profileId);
			context.showConfirmModal({
				confirmText: "Delete & Redeploy",
				details: [
					"All global commands owned by the selected test application will be deleted.",
					"Guild commands will be deleted from its current guilds, then the selected bot's approved deployment scripts will run with test credentials.",
					"Production credentials and production commands are not used.",
				],
				meta: `${deployment?.name || "Selected bot"} · ${profile?.name || "Selected test identity"}`,
				summary: "Reset commands registered to this shared testing application?",
				title: "Reset test commands?",
				variant: "warning",
			}).then(confirmed => {
				if (!confirmed) return;
				context.runAction("Reset test commands", () => context.api.resetTestingCommands(botTypeId, profileId)).then(result => {
					if (result) context.setTestingOutput(result.message || "Test commands reset.");
				});
			});
			return true;
		}

		return false;
	}

	window.HachiGenTestingActions = Object.freeze({ handle });
})();

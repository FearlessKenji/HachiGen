// DOM, icon, formatting, and status helpers for the HachiGen renderer.
(() => {
	const { ACTION_ICONS, ICON_PATHS, VIEW_ICONS } = window.HachiGenIcons;

	function $(selector) {
		return document.querySelector(selector);
	}

	function $all(selector) {
		return Array.from(document.querySelectorAll(selector));
	}

	function createIcon(iconName) {
		const paths = ICON_PATHS[iconName];

		if (!paths) {
			return null;
		}

		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.classList.add("ui-icon");
		svg.setAttribute("aria-hidden", "true");
		svg.setAttribute("focusable", "false");
		svg.setAttribute("viewBox", "0 0 24 24");

		for (const shape of paths) {
			const [tagName, attrs] = Array.isArray(shape) ? shape : ["path", { d: shape }];
			const element = document.createElementNS("http://www.w3.org/2000/svg", tagName);

			for (const [name, value] of Object.entries(attrs)) {
				element.setAttribute(name, value);
			}

			svg.append(element);
		}

		return svg;
	}

	function setElementText(element, value) {
		if (element?.tagName === "BUTTON") {
			const icon = element.querySelector(".ui-icon")?.cloneNode(true);
			element.textContent = "";

			if (icon) {
				element.append(icon);
			}

			element.append(document.createTextNode(value ?? ""));
			return;
		}

		if (element) {
			element.textContent = value ?? "";
		}
	}

	function decorateControlIcon(element, iconName) {
		if (!element || !iconName || element.querySelector(".ui-icon")) {
			return;
		}

		const icon = createIcon(iconName);

		if (icon) {
			element.prepend(icon);
		}
	}

	function iconNameForControl(element) {
		if (!element) {
			return "";
		}

		if (element.dataset.view) {
			return VIEW_ICONS[element.dataset.view] || "";
		}

		return ACTION_ICONS[element.dataset.action] || "";
	}

	function decorateStaticIcons(root = document) {
		root.querySelectorAll("button[data-action], button[data-view]").forEach(button => {
			decorateControlIcon(button, iconNameForControl(button));
		});
	}

	function configureSecretCopyButton(button, copyable, unavailableTitle = "No saved value") {
		if (!button) {
			return;
		}

		button.disabled = !copyable;
		button.title = copyable ? "Copy saved value to clipboard for 60 seconds" : unavailableTitle;
		decorateControlIcon(button, "copy");
	}

	function setText(selector, value) {
		setElementText($(selector), value);
	}

	function setInputValue(selector, value) {
		const element = $(selector);

		if (element && document.activeElement !== element) {
			element.value = value ?? "";
		}
	}

	function setDot(selector, status) {
		const element = $(selector);

		if (!element) {
			return;
		}

		element.className = `dot ${status || "muted"}`;
	}

	function setDisabled(selector, disabled) {
		const element = $(selector);

		if (element) {
			element.disabled = disabled;
		}
	}

	function renderStatusCard(prefix, status) {
		setText(`#${prefix}Status`, status.label);
		setText(`#${prefix}Detail`, status.detail);
		setDot(`#${prefix}Dot`, status.dot);
	}

	function renderCheckList(selector, checks) {
		const container = $(selector);

		if (!container) {
			return;
		}

		container.replaceChildren(...checks.map(([label, ok, detail]) => {
			const item = document.createElement("div");
			item.className = "check-item";
			const dot = document.createElement("span");
			dot.className = `dot ${ok ? "good" : "warn"}`;
			const text = document.createElement("span");
			const strong = document.createElement("strong");
			strong.textContent = label;
			text.append(strong, `: ${detail}`);
			item.append(dot, text);
			return item;
		}));
	}

	function formatBytes(bytes) {
		if (!bytes) {
			return "0 MB";
		}

		return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	}

	function formatFileSize(bytes) {
		if (!bytes) {
			return "0 B";
		}

		const units = ["B", "KB", "MB", "GB"];
		let value = Number(bytes) || 0;
		let unitIndex = 0;

		while (value >= 1024 && unitIndex < units.length - 1) {
			value /= 1024;
			unitIndex += 1;
		}

		return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
	}

	function formatStatusLabel(status) {
		const text = String(status || "Unknown").trim();

		if (!text) {
			return "Unknown";
		}

		return text
			.split(/[-_\s]+/)
			.map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
			.join(" ");
	}

	function shortPath(filePath) {
		if (!filePath) {
			return "Not set";
		}

		if (filePath.length <= 44) {
			return filePath;
		}

		return `...${filePath.slice(-41)}`;
	}

	function shortRemoteUrl(remoteUrl) {
		if (!remoteUrl) {
			return "origin not set";
		}

		const text = String(remoteUrl).trim().replace(/\.git$/u, "");
		const githubMatch = text.match(/github\.com[:/](.+)$/u);
		const label = githubMatch ? githubMatch[1] : text;

		if (label.length <= 36) {
			return label;
		}

		return `...${label.slice(-33)}`;
	}

	function repositoryRemoteLabel(repository) {
		if (repository?.error) {
			return "Repo: Unavailable";
		}
		if (!repository?.isGit) {
			return "Repo: Not a Git checkout";
		}

		return `Repo: ${shortRemoteUrl(repository.originUrl)}`;
	}

	function repositoryBranchLabel(repository) {
		if (repository?.error) {
			return "Branch: Unavailable";
		}
		if (!repository?.isGit) {
			return "Branch: Not available";
		}

		return `Branch: ${repository.currentBranch || "Unknown"}`;
	}

	function hachiGenUpdateMetaLabel(update) {
		if (!update?.checkedAt) {
			return "Not checked";
		}

		const checkedAt = new Date(update.checkedAt).toLocaleString();
		const assetSize = update.assetSize ? ` | Download size: ${formatFileSize(update.assetSize)}` : "";

		return `Last checked: ${checkedAt}${assetSize}`;
	}

	function updateSummaryText(update) {
		if (!update || update.status === "unchecked") {
			return "Not checked";
		}

		if (update.status === "available" || update.updateAvailable || update.canInstall) {
			return "Update available";
		}

		if (update.status === "current") {
			return "Current";
		}

		if (update.status === "error") {
			return "Needs attention";
		}

		return formatStatusLabel(update.status || "checked");
	}

	function formatDateTime(value) {
		if (!value) {
			return "Unknown";
		}

		return new Date(value).toLocaleString();
	}

	function pluralize(count, singular, plural = `${singular}s`) {
		return count === 1 ? singular : plural;
	}

	window.HachiGenUi = Object.freeze({
		$,
		$all,
		configureSecretCopyButton,
		createIcon,
		decorateControlIcon,
		decorateStaticIcons,
		formatBytes,
		formatDateTime,
		formatFileSize,
		formatStatusLabel,
		hachiGenUpdateMetaLabel,
		iconNameForControl,
		pluralize,
		renderCheckList,
		renderStatusCard,
		repositoryBranchLabel,
		repositoryRemoteLabel,
		setDisabled,
		setDot,
		setElementText,
		setInputValue,
		setText,
		shortPath,
		shortRemoteUrl,
		updateSummaryText,
	});
})();

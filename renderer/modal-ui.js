// Shared modal construction and confirmation flow for the HachiGen renderer.
(() => {
	const {
		$,
		decorateControlIcon,
		iconNameForControl,
		setText,
	} = window.HachiGenUi;
	let confirmationResolve = null;

	function createModalSummary(text) {
		const summary = document.createElement("div");
		summary.className = "modal-summary";
		summary.textContent = text || "";
		return summary;
	}

	function createModalDetails(details) {
		const list = document.createElement("ul");
		list.className = "modal-details";

		for (const detail of details) {
			const item = document.createElement("li");
			item.textContent = detail;
			list.append(item);
		}

		return list;
	}

	function createModalCheckbox({ checked = false, description = "", id = "modalCheckbox", label = "" } = {}) {
		const wrapper = document.createElement("label");
		wrapper.className = "modal-choice";

		const input = document.createElement("input");
		input.checked = Boolean(checked);
		input.id = id;
		input.type = "checkbox";
		wrapper.append(input);

		const body = document.createElement("span");
		body.className = "modal-choice-body";

		const title = document.createElement("strong");
		title.textContent = label || "Enable option";
		body.append(title);

		if (description) {
			const detail = document.createElement("span");
			detail.textContent = description;
			body.append(detail);
		}

		wrapper.append(body);
		return wrapper;
	}

	function createModalSelect({ id, label, options = [] } = {}) {
		const field = document.createElement("label");
		field.className = "field";
		const title = document.createElement("span");
		title.textContent = label;
		const select = document.createElement("select");
		select.id = id;
		for (const option of options) {
			const element = document.createElement("option");
			element.value = option.value;
			element.textContent = option.label;
			select.append(element);
		}
		field.append(title, select);
		return field;
	}

	function createModalButton({ action, disabled = false, id, label, variant = "secondary" }) {
		const button = document.createElement("button");
		button.className = `button ${variant}`;
		button.disabled = disabled;
		button.textContent = label;
		button.type = "button";

		if (action) {
			button.dataset.action = action;
		}

		if (id) {
			button.id = id;
		}

		decorateControlIcon(button, iconNameForControl(button));
		return button;
	}

	function showSharedModal({ actions = [], content = [], meta, title }) {
		const modal = $("#sharedModal");
		const body = $("#sharedModalBody");
		const footer = $("#sharedModalActions");

		if (!modal || !body || !footer) {
			return false;
		}

		setText("#sharedModalTitle", title || "Review");
		setText("#sharedModalMeta", meta || "Review loaded");

		body.replaceChildren(...content.filter(Boolean));
		footer.replaceChildren(...actions.map(createModalButton));
		modal.hidden = false;
		return true;
	}

	function closeSharedModal() {
		const modal = $("#sharedModal");
		const body = $("#sharedModalBody");
		const footer = $("#sharedModalActions");

		if (modal) {
			modal.hidden = true;
		}

		if (body) {
			body.replaceChildren();
		}

		if (footer) {
			footer.replaceChildren();
		}
	}

	function closeConfirmModal(confirmed) {
		const resolve = confirmationResolve;
		confirmationResolve = null;
		closeSharedModal();

		if (resolve) {
			resolve(confirmed);
		}
	}

	function showConfirmModal({ checkbox = null, confirmText = "Confirm", details = [], meta, summary, title, variant = "warning" }) {
		return new Promise(resolve => {
			const checkboxNode = checkbox ? createModalCheckbox(checkbox) : null;
			const checkboxInput = checkboxNode?.querySelector("input") || null;
			confirmationResolve = confirmed => {
				if (!checkbox) {
					resolve(confirmed);
					return;
				}

				resolve({
					checked: Boolean(checkboxInput?.checked),
					confirmed,
				});
			};
			const opened = showSharedModal({
				actions: [
					{ action: "confirm-cancel", label: "Cancel", variant: "secondary" },
					{ action: "confirm-accept", label: confirmText, variant },
				],
				content: [createModalSummary(summary), createModalDetails(details), checkboxNode],
				meta: meta || "Review the action before continuing",
				title: title || "Confirm action",
			});

			if (!opened) {
				confirmationResolve = null;
				resolve(false);
			}
		});
	}

	window.HachiGenModals = Object.freeze({
		closeConfirmModal,
		closeSharedModal,
		createModalButton,
		createModalCheckbox,
		createModalDetails,
		createModalSelect,
		createModalSummary,
		showConfirmModal,
		showSharedModal,
	});
})();

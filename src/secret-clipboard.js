// Keep plaintext in the main process and share one expiry timer across all secret sources.
function createSecretCopier(clipboard, onClearError, timers = require("node:timers")) {
	let pending;
	return async function copySecret({ value, ttlMs }) {
		// A failed write must leave the previous secret's expiry in place.
		await clipboard.writeText(value);
		timers.clearTimeout(pending);
		const timer = timers.setTimeout(async () => {
			try {
				const text = await clipboard.readText();
				// Another copy can finish during the read, even with the same value.
				if (pending === timer && text === value) {
					clipboard.clear();
				}
			} catch {
				onClearError();
			}
		}, ttlMs);
		pending = timer;
		timer.unref();
	};
}

module.exports = { createSecretCopier };

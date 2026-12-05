// SSH settings, path quoting, and log-sanitization helpers.
const fs = require("node:fs");
const { redactHachiGenLogText } = require("./hachigenLogger.js");

const DEFAULT_SSH_PORT = 22;
const DEFAULT_REMOTE_SETTINGS = {
	host: "",
	username: "",
	sshKeyPath: "",
	portMode: "default",
	port: DEFAULT_SSH_PORT,
	remotePath: "",
	pm2Name: "Hachi",
};

function expandWindowsEnv(value) {
	return String(value || "").trim().replace(/%([^%]+)%/gu, (_match, key) => process.env[key] || _match);
}

function sshPrivateKeyValidationError(filePath) {
	const expandedPath = expandWindowsEnv(filePath);

	if (!expandedPath) {
		return "SSH private key path is required.";
	}

	let stats;

	try {
		stats = fs.statSync(expandedPath);
	} catch {
		return `SSH private key was not found at ${expandedPath}.`;
	}

	if (!stats.isFile()) {
		return "SSH private key path must point to a file.";
	}

	if (stats.size === 0) {
		return "SSH private key file is empty.";
	}

	if (stats.size > 1024 * 1024) {
		return "SSH private key file is too large to be a normal private key.";
	}

	const buffer = Buffer.alloc(Math.min(stats.size, 16384));
	const descriptor = fs.openSync(expandedPath, "r");

	try {
		fs.readSync(descriptor, buffer, 0, buffer.length, 0);
	} finally {
		fs.closeSync(descriptor);
	}

	const preview = buffer.toString("utf8").trimStart();
	const hasPemHeader = /^-----BEGIN (?:OPENSSH PRIVATE|RSA PRIVATE|DSA PRIVATE|EC PRIVATE|PRIVATE|ENCRYPTED PRIVATE) KEY-----/u.test(preview);
	const hasPuttyHeader = /^PuTTY-User-Key-File-\d+:/u.test(preview);

	return hasPemHeader || hasPuttyHeader ? "" : "Selected file does not look like an SSH private key.";
}

function assertSshPrivateKeyFile(filePath) {
	const error = sshPrivateKeyValidationError(filePath);

	if (error) {
		throw new Error(error);
	}

	return expandWindowsEnv(filePath);
}

function normalizeRemotePath(value) {
	const cleaned = String(value || "").trim().replace(/\\/gu, "/");

	if (!cleaned || cleaned === "~" || cleaned.startsWith("~/") || cleaned.startsWith("/")) {
		return cleaned;
	}

	return `~/${cleaned.replace(/^\/+/u, "")}`;
}

function normalizeRemoteSettings(values = {}) {
	const merged = {
		...DEFAULT_REMOTE_SETTINGS,
		...values,
	};
	const portMode = merged.portMode === "custom" ? "custom" : "default";
	const parsedPort = Number.parseInt(String(merged.port), 10);
	const customPort = Number.isInteger(parsedPort) ? parsedPort : null;

	return {
		host: String(merged.host || "").trim(),
		username: String(merged.username || "").trim(),
		sshKeyPath: String(merged.sshKeyPath || "").trim(),
		portMode,
		port: portMode === "custom" ? customPort : DEFAULT_SSH_PORT,
		remotePath: normalizeRemotePath(merged.remotePath),
		pm2Name: String(merged.pm2Name || DEFAULT_REMOTE_SETTINGS.pm2Name).trim() || DEFAULT_REMOTE_SETTINGS.pm2Name,
	};
}

function validateRemoteSettings(settings, { requireFields = true } = {}) {
	const errors = [];

	if (requireFields && !settings.host) {
		errors.push("Remote host is required.");
	}

	if (requireFields && !settings.username) {
		errors.push("Remote username is required.");
	}

	if (requireFields && !settings.sshKeyPath) {
		errors.push("SSH private key path is required.");
	}

	if (requireFields && !settings.remotePath) {
		errors.push("Remote Hachi path is required.");
	}

	if (requireFields && !settings.pm2Name) {
		errors.push("PM2 process name is required.");
	}

	if (settings.portMode === "custom" && (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535)) {
		errors.push("Custom SSH port must be between 1 and 65535.");
	}

	return errors;
}

function remoteConnectionLabel(settings = {}) {
	const host = settings.host ? `${settings.username || "user"}@${settings.host}` : "remote profile";
	return settings.remotePath ? `${host}:${settings.remotePath}` : host;
}

function normalizeRemoteTestState(value = null) {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		return null;
	}

	return {
		checkedAt: String(value.checkedAt || ""),
		message: redactHachiGenLogText(value.message || ""),
		ok: Boolean(value.ok),
		target: redactHachiGenLogText(value.target || ""),
	};
}

function quotePosix(value) {
	return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function quoteRemotePath(value) {
	const text = String(value || "");

	if (text === "~") {
		return "~";
	}

	if (text.startsWith("~/")) {
		return `~/${quotePosix(text.slice(2))}`;
	}

	return quotePosix(text);
}

function gitShellCommand(args) {
	return ["git", ...args.map(arg => quotePosix(arg))].join(" ");
}

function parseJsonResult(result, fallbackMessage) {
	const output = (result.stdout || "").trim();

	try {
		return JSON.parse(output);
	} catch {
		throw new Error(result.stderr || output || fallbackMessage);
	}
}

function sanitizeShellLogEntry(entry) {
	let message = redactHachiGenLogText(entry.message);

	if (entry.stream === "command" && /^> ssh(?:\s|$)/u.test(message)) {
		return {
			...entry,
			message: "> ssh [remote command hidden]",
		};
	}

	if (entry.stream === "command") {
		message = message
			.replace(/^> node -e\s+.+/u, "> node -e [inline script]")
			.replace(/^> ssh-keygen\s+.+/u, "> ssh-keygen [arguments hidden]");
	}

	return {
		...entry,
		message: message.replace(/(-i\s+)(?:"[^"]+"|\S+)/u, "$1[ssh-key]"),
	};
}

function shouldShowShellEntryInUi(entry) {
	if (entry.stream === "command") {
		return false;
	}

	const command = String(entry.command || "").toLowerCase();
	const args = Array.isArray(entry.args) ? entry.args.map(arg => String(arg)) : [];
	const firstArg = args[0] || "";

	if (command === "git") {
		return false;
	}

	if ((command === "node" || command === "npm") && ["--version", "-v", "version"].includes(firstArg)) {
		return false;
	}

	if (["where", "which"].includes(command)) {
		return false;
	}

	return true;
}

module.exports = {
	DEFAULT_REMOTE_SETTINGS,
	assertSshPrivateKeyFile,
	expandWindowsEnv,
	gitShellCommand,
	normalizeRemotePath,
	normalizeRemoteSettings,
	normalizeRemoteTestState,
	parseJsonResult,
	quotePosix,
	quoteRemotePath,
	remoteConnectionLabel,
	sanitizeShellLogEntry,
	shouldShowShellEntryInUi,
	sshPrivateKeyValidationError,
	validateRemoteSettings,
};

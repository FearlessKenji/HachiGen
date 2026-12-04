// Loads staged JavaScript assets used by local and remote Node processes.
const fs = require("node:fs");
const path = require("node:path");

const SCRIPT_DIRECTORY = path.join(__dirname, "scripts");
const CONFIG_PLACEHOLDER = "/* HACHIGEN_CONFIG */ {}";

function loadScriptAsset(fileName, config = {}) {
	if (!/^[a-z0-9-]+\.js$/u.test(fileName)) {
		throw new Error(`Invalid script asset name: ${fileName}`);
	}

	const filePath = path.join(SCRIPT_DIRECTORY, fileName);
	const source = fs.readFileSync(filePath, "utf8");
	const configText = JSON.stringify(config, null, "\t");

	if (!source.includes(CONFIG_PLACEHOLDER)) {
		throw new Error(`Script asset is missing its configuration marker: ${fileName}`);
	}

	return source.replace(CONFIG_PLACEHOLDER, configText);
}

module.exports = {
	SCRIPT_DIRECTORY,
	loadScriptAsset,
};

import { Platform, type TFile } from "obsidian";
import { type SyncthingFromAndroid } from "src/data/syncthing_android_datasource";
import { type SyncthingFromCLI } from "src/data/syncthing_local_datasource";
import { type SyncthingFromREST } from "src/data/syncthing_remote_datasource";
import type SyncthingPlugin from "src/main";
import {
	type SyncthingConfiguration,
	type SyncthingDevice,
	type SyncthingFolder,
	type ConflictFilename,
} from "src/models/entities";
import { CliFailure, Failure, RestFailure } from "src/models/failures";
import {
	isConflictFilename,
	parseConflictFilename,
	sortByConflictDate,
} from "./utils";

function getFolderPath(file: TFile): string {
	const separator = file.path.lastIndexOf("/");
	return separator === -1 ? "" : file.path.slice(0, separator);
}

function getOriginalPath(
	file: TFile,
	properties: ConflictFilename,
): string {
	const filename = `${properties.filename}.${properties.extension}`;
	const folder = getFolderPath(file);
	return folder ? `${folder}/${filename}` : filename;
}

function isConflictOf(
	file: TFile,
	filename: string,
	extension: string,
): boolean {
	if (!isConflictFilename(file.name)) return false;
	const properties = parseConflictFilename(file.name);
	return (
		!(properties instanceof Failure) &&
		properties.filename === filename &&
		properties.extension === extension
	);
}

/**
 * Main controller of the plugin.
 * Allows to easily connect with Syncthing.
 */
export class SyncthingController {
	constructor(
		/**
		 * CLI datasource to Syncthing
		 */
		public syncthingFromCLI: SyncthingFromCLI,
		/**
		 * REST datasource to Syncthing
		 */
		public syncthingFromREST: SyncthingFromREST,
		/**
		 * Android datasource to Syncthing
		 */
		public syncthingFromAndroid: SyncthingFromAndroid,
		/**
		 * The plugin instance.
		 * To make it easier to call plugin's methods.
		 * @see https://docs.obsidian.md/Reference/TypeScript+API/Plugin/Plugin
		 */
		public plugin: SyncthingPlugin,
	) {}

	/**
	 * Checks if Syncthing is running.
	 */
	async isRunning(): Promise<boolean> {
		console.log("isRunning");
		return this.syncthingFromREST
			.ping()
			.then((response) => {
				console.log(response);
				return true;
			})
			.catch((error) => {
				console.log(error);
				return false;
			});
	}

	/**
	 * Gets the Syncthing CLI status.
	 */
	getCLIStatus(): Promise<string> {
		return this.syncthingFromCLI.getVersion();
	}

	/**
	 * Gets the Syncthing API status.
	 */
	async getAPIStatus(): Promise<string> {
		if (!this.plugin.settings.api_key) {
			return "API key is not set.";
		}
		return this.syncthingFromREST.ping();
	}

	/**
	 * Checks if Syncthing is installed on the system.
	 */
	async hasSyncthing(): Promise<boolean> {
		// Mobile support
		if (Platform.isAndroidApp) {
			return await this.syncthingFromAndroid.hasSyncthing();
		} else if (Platform.isIosApp) {
			// IOS not supported.
			return false;
		}
		// Desktop support
		return await this.syncthingFromCLI
			.getVersion()
			.then((version) => {
				return true;
			})
			.catch(async (error) => {
				return await this.syncthingFromREST
					.ping()
					.then((response) => {
						return true;
					})
					.catch((error) => {
						return false;
					});
			});
	}

	async getConflictsWithOriginal(
		activeFile: TFile,
	): Promise<{ originalFile?: TFile; conflicts: TFile[] }> {
		const allFiles = this.plugin.app.vault.getFiles();
		const folder = getFolderPath(activeFile);
		if (isConflictFilename(activeFile.name)) {
			const properties = parseConflictFilename(activeFile.name);
			if (properties instanceof Failure) {
				console.error(properties.message);
				throw new Error("Error parsing conflict filename.");
			}
			const originalFile = allFiles.find(
				(file) => file.path === getOriginalPath(activeFile, properties),
			);
			const conflictFiles = allFiles.filter(
				(file) =>
					getFolderPath(file) === folder &&
					isConflictOf(
						file,
						properties.filename,
						properties.extension,
					),
			);
			return {
				originalFile: originalFile,
				conflicts: conflictFiles,
			};
		}
		const conflicts = allFiles.filter(
			(file) =>
				getFolderPath(file) === folder &&
				isConflictOf(file, activeFile.basename, activeFile.extension),
		);
		return {
			conflicts: conflicts,
		};
	}

	/**
	 * Gets the Syncthing conflicting files for the ConflictsModal.
	 * It returns a list of all files that are in conflict.
	 * (but only one version of each file, if applicable)
	 * @see https://docs.syncthing.net/users/syncing.html#conflicting-changes
	 */
	async getConflicts(): Promise<Map<string, TFile[]> | Failure> {
		// Get all conflicting files
		const allFiles = this.plugin.app.vault.getFiles();
		const conflictsFiles = allFiles.filter((currentFile) => {
			// TODO: enhance this with better pattern matching
			return currentFile.name.contains(".sync-conflict");
		});
		// Reorder conflicting files by filename in a Map
		const conflictsFilesMap = new Map<string, TFile[]>();
		for (const file of conflictsFiles) {
			const filenameProperties = parseConflictFilename(file.name);
			if (filenameProperties instanceof Failure) {
				return filenameProperties;
			}
			const filename = filenameProperties.filename;
			if (conflictsFilesMap.has(filename)) {
				// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
				conflictsFilesMap.get(filename)!.push(file);
				conflictsFilesMap.set(
					filename,
					// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
					conflictsFilesMap
						.get(filename)!
						.sort((a, b) => sortByConflictDate(a, b)),
				);
				continue;
			}
			conflictsFilesMap.set(filename, [file]);
		}
		return conflictsFilesMap;
	}

	/**
	 * Gets the Syncthing conflicting files for the DiffModal.
	 * @see https://docs.syncthing.net/users/syncing.html#conflicting-changes
	 */
	async getDiffFiles(file: TFile): Promise<{
		originalFile: TFile;
		conflictingFiles: TFile[] | Failure;
		conflictingFilesProperties: Map<TFile, ConflictFilename | Failure>;
	}> {
		const filenameProperties = parseConflictFilename(file.name);
		if (filenameProperties instanceof Failure) {
			return {
				originalFile: file,
				conflictingFiles: filenameProperties,
				conflictingFilesProperties: new Map<TFile, Failure>().set(
					file,
					filenameProperties,
				),
			};
		}
		const allFiles = this.plugin.app.vault.getFiles();
		const folder = getFolderPath(file);
		const conflictsFiles = allFiles.filter(
			(currentFile) =>
				getFolderPath(currentFile) === folder &&
				isConflictOf(
					currentFile,
					filenameProperties.filename,
					filenameProperties.extension,
				),
		);
		const originalFile = allFiles.find(
			(currentFile) =>
				currentFile.path ===
				getOriginalPath(file, filenameProperties),
		);
		if (originalFile) conflictsFiles.remove(originalFile);
		const conflictingFilesProperties = new Map<
			TFile,
			Failure | ConflictFilename
		>();
		for (const conflictingFile of conflictsFiles) {
			const properties = parseConflictFilename(conflictingFile.name);
			conflictingFilesProperties.set(conflictingFile, properties);
		}
		return {
			originalFile: originalFile ? originalFile : file,
			conflictingFiles: conflictsFiles,
			conflictingFilesProperties: conflictingFilesProperties,
		};
	}

	/**
	 * Gets the Syncthing API key from the CLI.
	 */
	async getAPIKey(): Promise<string | Failure> {
		if (Platform.isMobileApp) {
			return new Failure(
				"Cannot get API key on mobile. Please enter it manually.",
			);
		}
		if (!this.plugin.settings.api_key) {
			try {
				const apiKey = await this.syncthingFromCLI.getAPIkey();
				if (apiKey) {
					this.plugin.settings.api_key = apiKey;
					await this.plugin.saveSettings();
					return apiKey;
				}
			} catch (error) {
				return new CliFailure("Error getting API key.");
			}
		}
		return this.plugin.settings.api_key;
	}

	/**
	 * Gets the Syncthing configuration.
	 */
	async getConfiguration(): Promise<SyncthingConfiguration | Failure> {
		if (!(await this.isRunning()))
			return new Failure("Syncthing is not running.");
		try {
			const config = await this.syncthingFromREST.getConfiguration();
			return config;
		} catch (error) {
			if (Platform.isMobileApp) {
				console.error(error);
				return new RestFailure();
			}
			const config = await this.syncthingFromCLI.getConfiguration();
			return config;
		}
	}

	/**
	 * Gets the Syncthing devices.
	 */
	async getDevices(): Promise<SyncthingDevice[]> {
		return await this.syncthingFromREST.getDevices();
	}

	/**
	 * Gets the Syncthing folders.
	 */
	async getFolders(): Promise<SyncthingFolder[]> {
		return await this.syncthingFromREST.getAllFolders();
	}

	/**
	 * Starts the Syncthing service.
	 */
	async startSyncthing(): Promise<boolean> {
		return this.syncthingFromCLI.startSyncthing();
	}

	/**
	 * Stops the Syncthing service.
	 */
	async stopSyncthing(): Promise<boolean> {
		return this.syncthingFromCLI.stopSyncthing();
	}
}

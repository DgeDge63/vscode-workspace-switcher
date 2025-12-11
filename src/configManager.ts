import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { WorkspaceConfig } from './types';
import { t } from './i18n';

/**
 * Manager for reading and writing the workspace configuration file
 */
export class ConfigManager {
  private configPath: string;

  constructor() {
    // Use the .vscode folder of the current workspace
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (workspaceFolder) {
      this.configPath = path.join(workspaceFolder.uri.fsPath, '.vscode', 'workspaces.json');
    } else {
      // Fallback to home directory if no workspace is open
      const homeDir = process.env.HOME || process.env.USERPROFILE || '';
      this.configPath = path.join(homeDir, '.vscode', 'workspaces.json');
    }
  }

  /**
   * Reads and parses the configuration file
   */
  async readConfig(): Promise<WorkspaceConfig> {
    try {
      if (!fs.existsSync(this.configPath)) {
        return this.createDefaultConfig();
      }

      const content = await fs.promises.readFile(this.configPath, 'utf-8');
      return JSON.parse(content) as WorkspaceConfig;
    } catch (error) {
      vscode.window.showErrorMessage(`Erreur lors de la lecture de la configuration: ${error}`);
      return this.createDefaultConfig();
    }
  }

  /**
   * Writes the configuration to the file
   */
  async writeConfig(config: WorkspaceConfig): Promise<void> {
    try {
      const dir = path.dirname(this.configPath);
      if (!fs.existsSync(dir)) {
        await fs.promises.mkdir(dir, { recursive: true });
      }

      await fs.promises.writeFile(
        this.configPath,
        JSON.stringify(config, null, 2),
        'utf-8'
      );
    } catch (error) {
      vscode.window.showErrorMessage(t('errorWritingConfig', String(error)));
    }
  }

  /**
   * Creates a default configuration with examples
   */
  private createDefaultConfig(): WorkspaceConfig {
    return {
      tags: [
        { name: "work", color: "#007ACC" },
        { name: "personal", color: "#28A745" },
        { name: "learning", color: "#FFC107" },
        { name: "archived", color: "#6C757D" }
      ],
      workspaces: []
    };
  }

  /**
   * Opens the configuration file in the editor
   */
  async openConfigFile(): Promise<void> {
    const dir = path.dirname(this.configPath);
    if (!fs.existsSync(dir)) {
      await fs.promises.mkdir(dir, { recursive: true });
    }

    if (!fs.existsSync(this.configPath)) {
      await this.writeConfig(this.createDefaultConfig());
    }

    const document = await vscode.workspace.openTextDocument(this.configPath);
    await vscode.window.showTextDocument(document);
  }

  /**
   * Returns the path to the configuration file
   */
  getConfigPath(): string {
    return this.configPath;
  }
}

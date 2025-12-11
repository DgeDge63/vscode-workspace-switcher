import * as vscode from 'vscode';
import { ConfigManager } from './configManager';
import { WorkspaceWebviewProvider } from './webviewProvider';

export function activate(context: vscode.ExtensionContext) {

  const configManager = new ConfigManager();
  const webviewProvider = new WorkspaceWebviewProvider(configManager);

  // Commande pour changer de workspace
  const switchCommand = vscode.commands.registerCommand(
    'workspace-quick-shifter.switchWorkspace',
    async () => {
      await webviewProvider.show(context);
    }
  );

  // Commande pour éditer la configuration
  const editConfigCommand = vscode.commands.registerCommand(
    'workspace-quick-shifter.editConfig',
    async () => {
      await configManager.openConfigFile();
    }
  );

  context.subscriptions.push(switchCommand, editConfigCommand);
}

export function deactivate() {}

import * as vscode from 'vscode';
import { WorkspaceConfig, Preset } from './types';
import { ConfigManager } from './configManager';
import { t, getLocale } from './i18n';
import * as path from 'path';

export class WorkspaceWebviewProvider {
  private configManager: ConfigManager;
  private panel: vscode.WebviewPanel | undefined;

  constructor(configManager: ConfigManager) {
    this.configManager = configManager;
  }

  /**
   * Shows the WebView for workspace selection
   */
  async show(context: vscode.ExtensionContext): Promise<void> {
    const config = await this.configManager.readConfig();

    if (config.workspaces.length === 0) {
      const action = await vscode.window.showInformationMessage(
        t('noWorkspaceConfigured'),
        t('openConfiguration')
      );

      if (action) {
        await this.configManager.openConfigFile();
      }
      return;
    }

    // Create or show the WebView panel
    if (this.panel) {
      // Dispose existing panel to ensure clean state
      this.panel.dispose();
      this.panel = undefined;
    }

    // Always create a fresh panel
    this.panel = vscode.window.createWebviewPanel(
      'workspaceSwitcher',
      'Workspace Switch',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: false
      }
    );

    this.panel.onDidDispose(() => {
      this.panel = undefined;
    });

    // Handle WebView messages
    this.panel.webview.onDidReceiveMessage(
      async message => {
        switch (message.command) {
          case 'selectWorkspaces':
            await this.handleWorkspaceSelection(message.workspaces);
            break;
          case 'savePreset':
            await this.savePreset(message.paths, message.name);
            break;
          case 'deletePreset':
            await this.deletePreset(message.name);
            break;
          case 'editConfig':
            await this.configManager.openConfigFile();
            break;
          case 'close':
            this.panel?.dispose();
            break;
        }
      }
    );

    // Set HTML content
    this.panel.webview.html = this.getWebviewContent(config, this.getOpenWorkspacePaths(config));
  }

  /**
   * Resolves a configured path (absolute or relative to the config root)
   */
  private resolvePath(wsPath: string): string {
    const rootDir = path.dirname(path.dirname(this.configManager.getConfigPath()));
    return path.isAbsolute(wsPath) ? wsPath : path.resolve(rootDir, wsPath);
  }

  /**
   * Configured paths of the folders currently open in the window
   */
  private getOpenWorkspacePaths(config: WorkspaceConfig): string[] {
    const open = new Set((vscode.workspace.workspaceFolders || []).map(f => f.uri.fsPath));
    return config.workspaces
      .filter(ws => open.has(this.resolvePath(ws.path)))
      .map(ws => ws.path);
  }

  /**
   * Saves the selection as a preset; an existing name is overwritten
   */
  private async savePreset(paths: string[], currentName?: string): Promise<void> {
    const name = (await vscode.window.showInputBox({
      prompt: t('presetNamePrompt'),
      value: currentName || ''
    }))?.trim();
    if (!name) {
      return;
    }

    const config = await this.configManager.readConfig();
    const presets = (config.presets || []).filter(p => p.name !== name);
    presets.push({ name, paths });
    presets.sort((a, b) => a.name.localeCompare(b.name));
    config.presets = presets;
    await this.configManager.writeConfig(config);
    this.panel?.webview.postMessage({ command: 'presets', presets, active: name });
  }

  /**
   * Deletes a preset after confirmation
   */
  private async deletePreset(name: string): Promise<void> {
    const ok = await vscode.window.showWarningMessage(
      t('presetDeleteConfirm', name), { modal: true }, t('delete')
    );
    if (!ok) {
      return;
    }

    const config = await this.configManager.readConfig();
    config.presets = (config.presets || []).filter(p => p.name !== name);
    await this.configManager.writeConfig(config);
    this.panel?.webview.postMessage({ command: 'presets', presets: config.presets });
  }  /**
   * Handles workspace selection
   */
  private async handleWorkspaceSelection(selectedPaths: string[]): Promise<void> {
    if (selectedPaths.length === 0) {
      return;
    }

    const config = await this.configManager.readConfig();
    const selectedWorkspaces = config.workspaces.filter(ws =>
      selectedPaths.includes(ws.path)
    );

    try {
      const configPath = this.configManager.getConfigPath();
      const configDir = path.dirname(configPath); // .vscode
      const rootDir = path.dirname(configDir); // Parent folder of .vscode

      // Validate and resolve paths
      const validWorkspaces: Array<{ uri: vscode.Uri; name: string }> = [];

      for (const workspace of selectedWorkspaces) {
        const absolutePath = this.resolvePath(workspace.path);

        const folderName = workspace.name || path.basename(absolutePath);

        try {
          const workspaceUri = vscode.Uri.file(absolutePath);
          await vscode.workspace.fs.stat(workspaceUri);
          validWorkspaces.push({ uri: workspaceUri, name: folderName });
        } catch {
          vscode.window.showWarningMessage(
            t('workspaceDoesNotExist', folderName, absolutePath)
          );
        }
      }

      if (validWorkspaces.length === 0) {
        vscode.window.showErrorMessage(t('noValidWorkspaceSelected'));
        return;
      }

      // Add root folder (parent of .vscode) first
      const rootDirUri = vscode.Uri.file(rootDir);
      const rootDirName = path.basename(rootDir);

      const allFolders = [
        { uri: rootDirUri, name: rootDirName },
        ...validWorkspaces
      ];

      // Update workspace
      const currentFolderCount = vscode.workspace.workspaceFolders?.length || 0;
      const success = vscode.workspace.updateWorkspaceFolders(
        0,
        currentFolderCount,
        ...allFolders.map(wf => ({ uri: wf.uri, name: wf.name }))
      );

      if (success) {
        // Create a .vscode/settings.json file in root to hide the folder
        await this.hideRootFolder(rootDir);

        vscode.window.showInformationMessage(
          t('workspaceUpdated', validWorkspaces.length.toString())
        );
      } else {
        vscode.window.showErrorMessage(t('failedToUpdateWorkspace'));
      }

      // Always close the webview after attempting to update
      if (this.panel) {
        this.panel.dispose();
      }
    } catch (error) {
      vscode.window.showErrorMessage(
        t('errorUpdatingWorkspace', String(error))
      );
      // Close webview even on error
      if (this.panel) {
        this.panel.dispose();
      }
    }
  }

  /**
   * Hides the root folder in the explorer
   */
  private async hideRootFolder(configDir: string): Promise<void> {
    try {
      const vscodeDir = path.join(configDir, '.vscode');
      const settingsPath = path.join(vscodeDir, 'settings.json');

      // Create .vscode folder if it doesn't exist
      try {
        await vscode.workspace.fs.stat(vscode.Uri.file(vscodeDir));
      } catch {
        await vscode.workspace.fs.createDirectory(vscode.Uri.file(vscodeDir));
      }

      // Read existing settings or create empty object
      let settings: any = {};
      try {
        const content = await vscode.workspace.fs.readFile(vscode.Uri.file(settingsPath));
        settings = JSON.parse(content.toString());
      } catch {
        // File doesn't exist yet
      }

      // Add workspace root exclusion
      const configDirName = path.basename(configDir);
      if (!settings['files.exclude']) {
        settings['files.exclude'] = {};
      }

      // Mark all root files as excluded except .vscode and workspaces.json
      settings['files.exclude']['**'] = true;
      settings['files.exclude']['.vscode'] = false;
      settings['files.exclude']['workspaces.json'] = false;

      // Write settings
      const settingsContent = JSON.stringify(settings, null, 2);
      await vscode.workspace.fs.writeFile(
        vscode.Uri.file(settingsPath),
        Buffer.from(settingsContent, 'utf-8')
      );
    } catch (error) {
      console.error('Error creating settings file:', error);
    }
  }

  /**
   * Generates the HTML content for the WebView
   */
  private getWebviewContent(config: WorkspaceConfig, openPaths: string[]): string {
    const locale = getLocale();
    const workspacesJson = JSON.stringify(config.workspaces);
    const tagsJson = JSON.stringify(config.tags);
    const presetsJson = JSON.stringify(config.presets || []);
    const openPathsJson = JSON.stringify(openPaths);

    // Prepare i18n strings for the webview
    const i18nStrings = {
      editConfig: locale === 'fr' ? 'Éditer la config' : 'Edit Config',
      searchPlaceholder: locale === 'fr' ? 'Rechercher un workspace...' : 'Search workspace...',
      filterByTags: locale === 'fr' ? 'Filtrer par tags' : 'Filter by tags',
      selectAll: locale === 'fr' ? 'Tout sélectionner' : 'Select All',
      deselectAll: locale === 'fr' ? 'Tout désélectionner' : 'Deselect All',
      validate: locale === 'fr' ? 'Valider' : 'Validate',
      presets: 'Presets',
      savePreset: locale === 'fr' ? 'Enregistrer en preset' : 'Save as preset',
      noPresets: locale === 'fr' ? 'Aucun preset' : 'No presets',
      noWorkspaceMatches: locale === 'fr' ? 'Aucun workspace ne correspond aux critères' : 'No workspace matches the criteria',
      pleaseSelectAtLeastOne: t('pleaseSelectAtLeastOne')
    };
    const i18nJson = JSON.stringify(i18nStrings);

    // Using html`` tagged template for better syntax highlighting
    return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='0.9em' font-size='90'>🗂️</text></svg>" />
  <title>Workspace Switcher</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: var(--vscode-font-family);
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
      padding: 20px;
    }

    .header {
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    h1 {
      font-size: 24px;
      font-weight: 600;
    }

    .btn {
      background-color: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 8px 16px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 13px;
      font-family: var(--vscode-font-family);
    }

    .btn:hover {
      background-color: var(--vscode-button-hoverBackground);
    }

    .btn:focus {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 2px;
    }

    .btn-secondary {
      background-color: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }

    .btn-secondary:hover {
      background-color: var(--vscode-button-secondaryHoverBackground);
    }

    .filters {
      margin-bottom: 20px;
      padding: 15px;
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      border-radius: 6px;
    }

    .filter-title {
      font-weight: 600;
      margin-bottom: 10px;
      font-size: 14px;
    }

    .tag-filters {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .tag-filter {
      padding: 6px 12px;
      border-radius: 10px;
      cursor: pointer;
      font-size: 13px;
      border: 2px solid transparent;
      transition: opacity 0.2s, border-color 0.2s;
      opacity: 0.6;
    }

    .tag-filter.active {
      opacity: 1;
      border-color: rgba(255, 255, 255, 0.5);
    }

    .search-box {
      width: 100%;
      padding: 10px;
      margin-bottom: 20px;
      background-color: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      border-radius: 4px;
      font-size: 14px;
      font-family: var(--vscode-font-family);
    }

    .search-box:focus {
      outline: 1px solid var(--vscode-focusBorder);
    }

    .actions {
      margin-bottom: 20px;
      display: flex;
      gap: 10px;
      align-items: center;
    }

    .toggle-all-checkbox {
      width: 16px;
      height: 16px;
      margin-right: 6px;
      cursor: pointer;
      accent-color: var(--vscode-button-background);
    }

    .workspace-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .workspace-item {
      padding: 8px 12px;
      background-color: var(--vscode-list-inactiveSelectionBackground);
      border-radius: 6px;
      cursor: pointer;
      border: 2px solid transparent;
      transition: all 0.2s;
    }

    .workspace-item:hover {
      background-color: var(--vscode-list-hoverBackground);
    }

    .workspace-item.selected {
      border-color: var(--vscode-focusBorder);
      background-color: var(--vscode-list-activeSelectionBackground);
    }

    .workspace-item.hidden {
      display: none;
    }

    .workspace-info {
      flex: 1;
      min-width: 0;
    }

    .workspace-name {
      font-weight: 600;
      font-size: 13px;
      margin-bottom: 6px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .workspace-path {
      font-size: 10px;
      opacity: 0.5;
      margin-bottom: 6px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .workspace-tags {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .tag {
      padding: 3px 8px;
      border-radius: 10px;
      font-size: 10px;
      font-weight: 500;
      color: white;
    }

    .preset {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 6px 4px 12px;
      border-radius: 10px;
      font-size: 13px;
      cursor: pointer;
      background-color: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
      border: 2px solid transparent;
    }

    .preset.active {
      background-color: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border-color: var(--vscode-focusBorder);
      font-weight: 600;
    }

    .preset-delete {
      background: none;
      border: none;
      color: inherit;
      cursor: pointer;
      opacity: 0.6;
      font-size: 12px;
    }

    .preset-delete:hover {
      opacity: 1;
    }

    .empty-state {
      text-align: center;
      padding: 40px;
      opacity: 0.6;
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>Workspace Switch</h1>
    <button class="btn btn-secondary" onclick="editConfig()">⚙️ ${i18nStrings.editConfig}</button>
  </div>

  <input
    type="text"
    class="search-box"
    placeholder="🔍 ${i18nStrings.searchPlaceholder}"
    oninput="filterWorkspaces()"
    id="searchInput"
  />

  <div class="filters">
    <div class="filter-title">💾 ${i18nStrings.presets}</div>
    <div class="tag-filters" id="presetList"></div>
  </div>

  <div class="filters">
    <div class="filter-title">📌 ${i18nStrings.filterByTags}</div>
    <div class="tag-filters" id="tagFilters"></div>
  </div>

  <div class="actions">
    <button class="btn" onclick="toggleSelectAll()" id="toggleSelectBtn">
      <input type="checkbox" class="toggle-all-checkbox" id="toggleCheckbox" tabindex="-1" onclick="event.stopPropagation(); toggleSelectAll()" aria-label="Toggle select all">
      <span id="toggleSelectText">${i18nStrings.selectAll}</span>
    </button>
    <button class="btn btn-secondary" onclick="savePreset()" style="margin-left: auto;">💾 ${i18nStrings.savePreset}</button>
    <button class="btn" onclick="applySelection()">✅ ${i18nStrings.validate}</button>
  </div>

  <div class="workspace-list" id="workspaceList"></div>

  <script>
    const vscode = acquireVsCodeApi();
    const workspaces = ${workspacesJson};
    const tags = ${tagsJson};
    const i18n = ${i18nJson};
    const activeTags = new Set();
    // Preselect the folders already open in the window
    const selectedWorkspaces = new Set(${openPathsJson});
    let presets = ${presetsJson};
    let activePreset = null;

    // Highlighted preset = the one whose paths match the current selection exactly
    function matchesSelection(p) {
      return p.paths.length === selectedWorkspaces.size && p.paths.every(x => selectedWorkspaces.has(x));
    }

    const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

    // Render presets (index-based handlers: names are user input)
    function renderPresets() {
      const container = document.getElementById('presetList');
      if (presets.length === 0) {
        container.innerHTML = \`<span style="opacity: 0.6">\${i18n.noPresets}</span>\`;
        return;
      }
      container.innerHTML = presets.map((p, i) =>
        \`<span class="preset \${matchesSelection(p) ? 'active' : ''}" onclick="loadPreset(\${i})">
          \${matchesSelection(p) ? '✓ ' : ''}\${esc(p.name)} <small style="opacity: 0.6">(\${p.paths.length})</small>
          <button class="preset-delete" onclick="event.stopPropagation(); deletePreset(\${i})" aria-label="delete">✕</button>
        </span>\`
      ).join('');
    }

    // Load a preset into the selection (validate to apply)
    function loadPreset(i) {
      activePreset = presets[i].name;
      selectedWorkspaces.clear();
      presets[i].paths.forEach(p => selectedWorkspaces.add(p));
      renderPresets();
      renderWorkspaces();
      updateToggleButton();
    }

    // Name is asked by the extension: webviews block prompt()
    function savePreset() {
      if (selectedWorkspaces.size === 0) {
        return;
      }
      vscode.postMessage({ command: 'savePreset', paths: Array.from(selectedWorkspaces), name: activePreset });
    }

    function deletePreset(i) {
      vscode.postMessage({ command: 'deletePreset', name: presets[i].name });
    }

    window.addEventListener('message', e => {
      if (e.data.command === 'presets') {
        presets = e.data.presets;
        activePreset = e.data.active ?? (presets.some(p => p.name === activePreset) ? activePreset : null);
        renderPresets();
      }
    });

    // Initialize the interface
    function init() {
      // On reopen, the open folders may match a preset: remember it to prefill the save name
      activePreset = presets.find(matchesSelection)?.name ?? null;
      renderPresets();
      renderTagFilters();
      renderWorkspaces();
      updateToggleButton();

      // Focus on the search bar
      const searchInput = document.getElementById('searchInput');
      if (searchInput) {
        searchInput.focus();
      }
    }

    // Render tag filters
    function renderTagFilters() {
      const container = document.getElementById('tagFilters');
      container.innerHTML = tags.map(tag =>
        \`<div
          class="tag-filter"
          style="background-color: \${tag.color}; color: white;"
          onclick="toggleTag('\${tag.name}')"
          data-tag="\${tag.name}"
        >
          \${tag.name}
        </div>\`
      ).join('');
    }

    // Render workspace list
    function renderWorkspaces() {
      const container = document.getElementById('workspaceList');
      const filtered = getFilteredWorkspaces();

      if (filtered.length === 0) {
        container.innerHTML = \`<div class="empty-state">\${i18n.noWorkspaceMatches}</div>\`;
        return;
      }

      container.innerHTML = filtered.map(ws => {
        const wsName = ws.name || ws.path.split('/').pop();
        const wsTags = (ws.tags || [])
          .map(tagName => {
            const tag = tags.find(t => t.name === tagName);
            return tag ? \`<span class="tag" style="background-color: \${tag.color}">\${tag.name}</span>\` : '';
          })
          .join('');

        return \`
          <div
            class="workspace-item \${selectedWorkspaces.has(ws.path) ? 'selected' : ''}"
            onclick="toggleWorkspace('\${ws.path}')"
            data-path="\${ws.path}"
          >
            <div class="workspace-info">
              <div class="workspace-name">📁 \${wsName}</div>
              <div class="workspace-path">\${ws.path}</div>
              <div class="workspace-tags">\${wsTags}</div>
            </div>
          </div>
        \`;
      }).join('');
    }

    // Filter workspaces
    function getFilteredWorkspaces() {
      const searchTerm = document.getElementById('searchInput').value.toLowerCase();

      return workspaces.filter(ws => {
        const wsName = (ws.name || ws.path).toLowerCase();
        const matchesSearch = wsName.includes(searchTerm);

        if (activeTags.size === 0) {
          return matchesSearch;
        }

        const matchesTags = ws.tags && ws.tags.some(tag => activeTags.has(tag));
        return matchesSearch && matchesTags;
      });
    }

    // Toggle a tag
    function toggleTag(tagName) {
      if (activeTags.has(tagName)) {
        activeTags.delete(tagName);
      } else {
        activeTags.add(tagName);
      }

      document.querySelectorAll('.tag-filter').forEach(el => {
        if (el.dataset.tag === tagName) {
          el.classList.toggle('active', activeTags.has(tagName));
        }
      });

      renderWorkspaces();
      updateToggleButton();
    }

    // Toggle a workspace
    function toggleWorkspace(path) {
      if (selectedWorkspaces.has(path)) {
        selectedWorkspaces.delete(path);
      } else {
        selectedWorkspaces.add(path);
      }
      renderPresets();
      renderWorkspaces();
      updateToggleButton();
    }

    // Toggle select all/deselect all
    function toggleSelectAll() {
      const filtered = getFilteredWorkspaces();
      const allSelected = filtered.every(ws => selectedWorkspaces.has(ws.path));

      if (allSelected) {
        // Deselect all
        filtered.forEach(ws => selectedWorkspaces.delete(ws.path));
      } else {
        // Select all
        filtered.forEach(ws => selectedWorkspaces.add(ws.path));
      }

      renderPresets();
      renderWorkspaces();
      updateToggleButton();
    }

    // Update the toggle button checkbox and text
    function updateToggleButton() {
      const filtered = getFilteredWorkspaces();
      const checkbox = document.getElementById('toggleCheckbox');
      const text = document.getElementById('toggleSelectText');

      if (filtered.length === 0) {
        checkbox.checked = false;
        checkbox.indeterminate = false;
        text.textContent = i18n.selectAll;
        return;
      }

      const selectedCount = filtered.filter(ws => selectedWorkspaces.has(ws.path)).length;
      const allSelected = selectedCount === filtered.length;
      const someSelected = selectedCount > 0 && selectedCount < filtered.length;

      if (allSelected) {
        checkbox.checked = true;
        checkbox.indeterminate = false;
        text.textContent = i18n.deselectAll;
      } else if (someSelected) {
        checkbox.checked = false;
        checkbox.indeterminate = true;
        text.textContent = i18n.selectAll;
      } else {
        checkbox.checked = false;
        checkbox.indeterminate = false;
        text.textContent = i18n.selectAll;
      }
    }

    // Filter workspaces by search
    function filterWorkspaces() {
      renderWorkspaces();
      updateToggleButton();
    }

    // Apply selection
    function applySelection() {
      if (selectedWorkspaces.size === 0) {
        alert(i18n.pleaseSelectAtLeastOne);
        return;
      }

      vscode.postMessage({
        command: 'selectWorkspaces',
        workspaces: Array.from(selectedWorkspaces)
      });
    }

    // Edit config
    function editConfig() {
      vscode.postMessage({ command: 'editConfig' });
    }

    // Initialize on load
    init();
  </script>
</body>
</html>`;
  }
}


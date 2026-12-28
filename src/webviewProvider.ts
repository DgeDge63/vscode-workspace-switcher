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
      t('panelTitle'),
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
  }

  /**
   * Replaces all the folders of the window
   */
  private async replaceFolders(folders: Array<{ uri: vscode.Uri; name: string }>): Promise<boolean> {
    const current = vscode.workspace.workspaceFolders || [];
    const kept = new Set(folders.map(f => f.uri.fsPath));
    await this.closeTabsOf(current.map(f => f.uri.fsPath).filter(p => !kept.has(p)));
    return vscode.workspace.updateWorkspaceFolders(0, current.length, ...folders);
  }

  /**
   * Closes the saved tabs of removed folders: the Git extension keeps a
   * repository open as long as one of its files is visible in an editor
   */
  private async closeTabsOf(removedPaths: string[]): Promise<void> {
    const isRemoved = (uri: vscode.Uri) =>
      removedPaths.some(p => uri.fsPath.startsWith(p + path.sep));

    const tabs = vscode.window.tabGroups.all
      .flatMap(group => group.tabs)
      .filter(tab => !tab.isDirty && this.getTabUris(tab).some(isRemoved));
    if (tabs.length > 0) {
      await vscode.window.tabGroups.close(tabs);
    }
  }

  private getTabUris(tab: vscode.Tab): vscode.Uri[] {
    const input = tab.input;
    if (input instanceof vscode.TabInputTextDiff || input instanceof vscode.TabInputNotebookDiff) {
      return [input.original, input.modified];
    }
    if (
      input instanceof vscode.TabInputText ||
      input instanceof vscode.TabInputCustom ||
      input instanceof vscode.TabInputNotebook
    ) {
      return [input.uri];
    }
    return [];
  }

  /**
   * Handles workspace selection; an empty one only leaves the root folder
   */
  private async handleWorkspaceSelection(selectedPaths: string[]): Promise<void> {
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

      if (selectedPaths.length > 0 && validWorkspaces.length === 0) {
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
      const success = await this.replaceFolders(allFolders);

      if (success) {
        // Create a .vscode/settings.json file in root to hide the folder
        await this.hideRootFolder(rootDir);

        vscode.window.showInformationMessage(
          validWorkspaces.length === 0
            ? t('workspaceCleared')
            : t('workspaceUpdated', validWorkspaces.length.toString())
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
      editConfig: t('editConfig'),
      searchPlaceholder: t('searchPlaceholder'),
      tags: t('tags'),
      selectAll: t('selectAll'),
      clear: t('clear'),
      validate: t('validate'),
      presets: t('presets'),
      savePreset: t('savePreset'),
      noPresets: t('noPresets'),
      noWorkspaceMatches: t('noWorkspaceMatches'),
      deletePreset: t('deletePreset'),
      selected: t('selected')
    };
    const shortcutsHtml = t('shortcuts')
      .replace(/\{mod\}/g, process.platform === 'darwin' ? '⌘' : 'Ctrl+')
      .split('\n')
      .map(line => line.split('|'))
      .map(([keys, action]) => `<dt><kbd>${keys}</kbd></dt><dd>${action}</dd>`)
      .join('');
    const i18nJson = JSON.stringify(i18nStrings);

    // Using html`` tagged template for better syntax highlighting
    return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${t('panelTitle')}</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
      padding: 0 20px 20px;
    }

    /* Native controls (checkboxes, scrollbars) follow the theme */
    body.vscode-dark,
    body.vscode-high-contrast:not(.vscode-high-contrast-light) {
      color-scheme: dark;
    }

    .toolbar {
      position: sticky;
      top: 0;
      z-index: 1;
      padding: 12px 0 8px;
      background-color: var(--vscode-editor-background);
      border-bottom: 1px solid var(--vscode-panel-border);
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 8px;
    }

    .row:last-child {
      margin-bottom: 0;
    }

    .row-label {
      min-width: 56px;
      color: var(--vscode-descriptionForeground);
    }

    .chips {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      gap: 4px;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-left: auto;
    }

    button {
      font: inherit;
      cursor: pointer;
    }

    :focus-visible {
      outline: 1px solid var(--vscode-focusBorder);
      outline-offset: -1px;
    }

    .btn {
      padding: 4px 11px;
      line-height: 18px;
      border: 1px solid var(--vscode-button-border, transparent);
      border-radius: 2px;
      color: var(--vscode-button-foreground);
      background-color: var(--vscode-button-background);
    }

    .btn:hover {
      background-color: var(--vscode-button-hoverBackground);
    }

    .btn:focus-visible {
      outline-offset: 2px;
    }

    .btn:disabled {
      opacity: 0.4;
      cursor: default;
    }

    .btn-secondary {
      color: var(--vscode-button-secondaryForeground);
      background-color: var(--vscode-button-secondaryBackground);
    }

    .btn-secondary:hover {
      background-color: var(--vscode-button-secondaryHoverBackground);
    }

    .search-box {
      flex: 1;
      min-width: 0;
      padding: 3px 6px;
      line-height: 20px;
      font: inherit;
      color: var(--vscode-input-foreground);
      background-color: var(--vscode-input-background);
      border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
      border-radius: 2px;
    }

    .search-box::placeholder {
      color: var(--vscode-input-placeholderForeground);
    }

    .search-box:focus {
      outline: 1px solid var(--vscode-focusBorder);
      outline-offset: -1px;
    }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 8px;
      line-height: 20px;
      color: inherit;
      background: none;
      border: 1px solid var(--vscode-panel-border);
      border-radius: 2px;
    }

    .chip:hover {
      background-color: var(--vscode-toolbar-hoverBackground);
    }

    .chip.active {
      color: var(--vscode-inputOption-activeForeground);
      background-color: var(--vscode-inputOption-activeBackground);
      border-color: var(--vscode-inputOption-activeBorder);
    }

    .preset {
      display: inline-flex;
    }

    .preset .chip:first-child {
      border-radius: 2px 0 0 2px;
    }

    .preset .chip:last-child {
      padding: 0 6px;
      border-left: none;
      border-radius: 0 2px 2px 0;
    }

    .dot {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }

    .muted {
      color: var(--vscode-descriptionForeground);
    }

    input[type="checkbox"] {
      flex: none;
      width: 14px;
      height: 14px;
      accent-color: var(--vscode-button-background);
    }

    .select-all {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding-left: 8px;
      cursor: pointer;
    }

    .workspace-list {
      padding-top: 4px;
    }

    .workspace-item {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 24px;
      padding: 0 8px;
      white-space: nowrap;
      cursor: pointer;
    }

    .workspace-item:hover {
      background-color: var(--vscode-list-hoverBackground);
    }

    .workspace-item:has(:focus-visible) {
      outline: 1px solid var(--vscode-list-focusOutline, var(--vscode-focusBorder));
      outline-offset: -1px;
    }

    .workspace-item input:focus-visible {
      outline: none;
    }

    .workspace-item.selected {
      color: var(--vscode-list-inactiveSelectionForeground, inherit);
      background-color: var(--vscode-list-inactiveSelectionBackground);
    }

    .workspace-path {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 0.9em;
    }

    .tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.9em;
    }

    .search-row {
      flex-wrap: nowrap;
      white-space: nowrap;
    }

    .help {
      position: relative;
    }

    .help-popup {
      display: none;
      position: absolute;
      top: calc(100% + 4px);
      right: 0;
      padding: 8px 12px;
      white-space: nowrap;
      color: var(--vscode-editorHoverWidget-foreground);
      background-color: var(--vscode-editorHoverWidget-background);
      border: 1px solid var(--vscode-editorHoverWidget-border);
      border-radius: 3px;
      box-shadow: 0 2px 8px var(--vscode-widget-shadow);
    }

    .help:hover .help-popup,
    .help:focus-within .help-popup {
      display: block;
    }

    .help-popup dl {
      display: grid;
      grid-template-columns: auto auto;
      gap: 6px 12px;
      align-items: center;
      margin-top: 8px;
    }

    kbd {
      padding: 1px 5px;
      font: inherit;
      font-size: 0.9em;
      color: var(--vscode-keybindingLabel-foreground);
      background-color: var(--vscode-keybindingLabel-background);
      border: 1px solid var(--vscode-keybindingLabel-border);
      border-radius: 3px;
    }

    .empty-state {
      padding: 12px 8px;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="row search-row">
      <input
        type="text"
        class="search-box"
        placeholder="${i18nStrings.searchPlaceholder}"
        aria-label="${i18nStrings.searchPlaceholder}"
        oninput="filterWorkspaces()"
        id="searchInput"
      />
      <button class="btn btn-secondary" onclick="editConfig()">${i18nStrings.editConfig}</button>
      <div class="help">
        <button class="btn btn-secondary" aria-label="${t('shortcutsTitle')}" aria-describedby="shortcuts">?</button>
        <div class="help-popup" id="shortcuts" role="tooltip">
          <div>${t('shortcutsTitle')}</div>
          <dl>${shortcutsHtml}</dl>
        </div>
      </div>
    </div>
    <div class="row">
      <span class="row-label">${i18nStrings.presets}</span>
      <div class="chips" id="presetList"></div>
    </div>
    <div class="row">
      <span class="row-label">${i18nStrings.tags}</span>
      <div class="chips" id="tagFilters"></div>
    </div>
    <div class="row">
      <label class="select-all">
        <input type="checkbox" id="toggleCheckbox" onchange="toggleSelectAll()">
        <span>${i18nStrings.selectAll}</span>
        <span class="muted" id="selectionCount"></span>
      </label>
      <div class="actions">
        <button class="btn btn-secondary" onclick="clearSelection()" id="clearBtn">${i18nStrings.clear}</button>
        <button class="btn btn-secondary" onclick="savePreset()" id="savePresetBtn">${i18nStrings.savePreset}</button>
        <button class="btn" onclick="applySelection()" id="validateBtn">${i18nStrings.validate}</button>
      </div>
    </div>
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
        container.innerHTML = \`<span class="muted">\${i18n.noPresets}</span>\`;
        return;
      }
      container.innerHTML = presets.map((p, i) =>
        \`<span class="preset">
          <button class="chip \${matchesSelection(p) ? 'active' : ''}" aria-pressed="\${matchesSelection(p)}" onclick="loadPreset(\${i})">
            \${esc(p.name)} <span class="muted">\${p.paths.length}</span>
          </button>
          <button class="chip" onclick="deletePreset(\${i})" title="\${i18n.deletePreset}" aria-label="\${i18n.deletePreset} \${esc(p.name)}">×</button>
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
        \`<button class="chip" onclick="toggleTag(this.dataset.tag)" data-tag="\${esc(tag.name)}" aria-pressed="false">
          <span class="dot" style="background-color: \${esc(tag.color)}"></span>\${esc(tag.name)}
        </button>\`
      ).join('');
    }

    // Render workspace list
    function renderWorkspaces() {
      const container = document.getElementById('workspaceList');
      const filtered = getFilteredWorkspaces();
      const focusedPath = container.contains(document.activeElement) ? document.activeElement.value : null;

      if (filtered.length === 0) {
        container.innerHTML = \`<div class="empty-state muted">\${i18n.noWorkspaceMatches}</div>\`;
        return;
      }

      container.innerHTML = filtered.map(ws => {
        const wsName = ws.name || ws.path.split('/').pop();
        const wsTags = (ws.tags || [])
          .map(tagName => {
            const tag = tags.find(t => t.name === tagName);
            return tag ? \`<span class="tag muted"><span class="dot" style="background-color: \${esc(tag.color)}"></span>\${esc(tag.name)}</span>\` : '';
          })
          .join('');

        const selected = selectedWorkspaces.has(ws.path);
        return \`
          <label class="workspace-item \${selected ? 'selected' : ''}" title="\${esc(ws.path)}">
            <input type="checkbox" value="\${esc(ws.path)}" \${selected ? 'checked' : ''} onchange="toggleWorkspace(this)" onfocus="setTabStop(this)">
            <span>\${esc(wsName)}</span>
            <span class="workspace-path muted">\${esc(ws.path)}</span>
            \${wsTags}
          </label>
        \`;
      }).join('');

      // One tab stop for the whole list, arrows move inside it
      const rows = getRows();
      const focused = rows.find(row => row.value === focusedPath);
      setTabStop(focused || rows[0]);
      focused?.focus();
    }

    function getRows() {
      return Array.from(document.querySelectorAll('.workspace-item input'));
    }

    // The sticky toolbar must not cover the row that scrolls into view
    const toolbar = document.querySelector('.toolbar');
    new ResizeObserver(() => {
      document.documentElement.style.scrollPaddingTop = toolbar.offsetHeight + 'px';
    }).observe(toolbar);

    function focusRow(row) {
      setTabStop(row);
      row.focus({ preventScroll: true });
      row.closest('.workspace-item').scrollIntoView({ block: 'nearest' });
    }

    function setTabStop(row) {
      getRows().forEach(other => { other.tabIndex = other === row ? 0 : -1; });
    }

    // Keyboard shortcuts; handled keys are not forwarded to VS Code
    document.addEventListener('keydown', e => {
      if (!e.isComposing && handleKey(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    });

    function handleKey(e) {
      const search = document.getElementById('searchInput');
      const rows = getRows();
      const index = rows.indexOf(document.activeElement);
      const inSearch = document.activeElement === search;

      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        // In a non-empty search box, the text editing shortcuts come first
        const textSelected = search.selectionEnd - search.selectionStart === search.value.length;
        switch (e.key) {
          case 'Enter':
            applySelection();
            return true;
          case 'a':
            if (inSearch && !textSelected) {
              return false;
            }
            toggleSelectAll();
            return true;
          case 'Backspace':
            if (inSearch && search.value) {
              return false;
            }
            clearSelection();
            return true;
        }
        return false;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) {
        return false;
      }

      switch (e.key) {
        case 'Escape':
          if (search.value) {
            search.value = '';
            filterWorkspaces();
            search.focus();
          } else {
            vscode.postMessage({ command: 'close' });
          }
          return true;
        case 'ArrowDown':
          if (rows.length > 0) {
            focusRow(rows[index + 1] || rows[index] || rows[0]);
          }
          return true;
        case 'ArrowUp':
          if (index === -1) {
            return false;
          }
          if (index === 0) {
            search.focus();
          } else {
            focusRow(rows[index - 1]);
          }
          return true;
        case 'Enter':
          if (index === -1) {
            return false;
          }
          rows[index].click();
          return true;
      }

      // Typing from the list resumes the search
      if (index !== -1 && e.key.length === 1 && e.key !== ' ') {
        search.focus();
      }
      return false;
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

      document.querySelectorAll('[data-tag]').forEach(el => {
        if (el.dataset.tag === tagName) {
          el.classList.toggle('active', activeTags.has(tagName));
          el.setAttribute('aria-pressed', activeTags.has(tagName));
        }
      });

      renderWorkspaces();
      updateToggleButton();
    }

    // Toggle a workspace (no list re-render: it would drop the keyboard focus)
    function toggleWorkspace(checkbox) {
      if (checkbox.checked) {
        selectedWorkspaces.add(checkbox.value);
      } else {
        selectedWorkspaces.delete(checkbox.value);
      }
      checkbox.closest('.workspace-item').classList.toggle('selected', checkbox.checked);
      renderPresets();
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

    // Sync the select-all checkbox, the counter and the buttons with the selection
    function updateToggleButton() {
      const filtered = getFilteredWorkspaces();
      const selectedCount = filtered.filter(ws => selectedWorkspaces.has(ws.path)).length;
      const checkbox = document.getElementById('toggleCheckbox');
      checkbox.checked = filtered.length > 0 && selectedCount === filtered.length;
      checkbox.indeterminate = selectedCount > 0 && selectedCount < filtered.length;

      document.getElementById('selectionCount').textContent = i18n.selected.replace('{0}', selectedWorkspaces.size);
      const empty = selectedWorkspaces.size === 0;
      document.getElementById('savePresetBtn').disabled = empty;
      document.getElementById('clearBtn').disabled = empty;
    }

    // Filter workspaces by search
    function filterWorkspaces() {
      renderWorkspaces();
      updateToggleButton();
    }

    // Apply selection (an empty one empties the workspace)
    function applySelection() {
      vscode.postMessage({
        command: 'selectWorkspaces',
        workspaces: Array.from(selectedWorkspaces)
      });
    }

    // Unselect every workspace, including those hidden by the filters
    function clearSelection() {
      selectedWorkspaces.clear();
      renderPresets();
      renderWorkspaces();
      updateToggleButton();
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


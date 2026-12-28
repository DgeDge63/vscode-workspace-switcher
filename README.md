# Workspace Quick Shifter

VS Code extension to manage and switch between different workspaces with a custom tagging system.

## Features

- **Custom tags**: Organize your workspaces with colored tags
- **Advanced filtering**: Filter workspaces by name or tags
- **Quick switching**: Switch between workspaces quickly
- **Simple configuration**: Easy-to-edit JSON file

## Usage

### 1. Initial configuration

Use the command `Workspace Quick Shifter: Edit Workspace Configuration` to open the configuration file.

The configuration file has the following structure:

```json
{
  "tags": [
    { "name": "work", "color": "#007ACC" },
    { "name": "personal", "color": "#28A745" },
    { "name": "learning", "color": "#FFC107" },
    { "name": "archived", "color": "#6C757D" }
  ],
  "workspaces": [
    {
      "name": "My Main Project",
      "path": "/Users/nom/Projects/mon-projet",
      "tags": ["work"]
    },
    {
      "name": "Personal Project",
      "path": "/Users/nom/Projects/perso",
      "tags": ["personal", "learning"]
    }
  ]
}
```

### 2. Adding tags

Tags are defined in the `tags` array with:
- `name`: Tag name
- `color`: Hex color for display

### 3. Adding workspaces

Each workspace contains:
- `name`: Display name
- `path`: Full path to the folder
- `tags`: (optional) List of associated tag names

### 4. Switching workspaces

Use the command `Workspace Quick Shifter: Switch Workspace` (or Cmd+Shift+P and search for "Switch Workspace") to:
- See all your workspaces
- Filter by tags (click a tag to enable/disable it)
- Search by name
- Open in a new window or the current window

Folders already open in the window are preselected.

**Clear workspace** unselects every workspace, including those hidden by the filters. Validating an empty selection removes all the open folders (only the root folder holding the configuration stays).

When folders are removed, their saved tabs are closed so that their repositories also leave the Source Control panel. Tabs with unsaved changes stay open.

#### Keyboard

The search box has the focus when the panel opens (Cmd on macOS, Ctrl elsewhere):

| Key | Action |
|---|---|
| `↓` / `↑` | Move from the search box into the list and back |
| `Space` or `Enter` | Check the focused workspace |
| `Cmd+A` | Select or unselect all the listed workspaces (with text in the search box, the first press selects the text) |
| `Cmd+Backspace` | Clear workspace (in the search box, only when it is empty) |
| `Cmd+Enter` | Validate |
| `Escape` | Empty the search box, then close the panel |

Typing from the list resumes the search. The `?` button of the panel recalls these shortcuts.

### 5. Presets

Save a selection under a name to reopen it later (e.g. one preset per ticket):

- **Save as preset**: saves the current selection. Saving under an existing name overwrites it, which is how you edit a preset.
- **Click a preset**: loads its selection, then **Validate** to apply it. The preset matching the current selection is highlighted.
- **×**: deletes the preset.

Presets are stored in `workspaces.json`:

```json
"presets": [
  { "name": "TICKET-123", "paths": ["/Users/nom/Projects/mon-projet"] }
]
```

## Language

The extension is available in English and French, and follows the display language of VS Code.

## Commands

- `Workspace Quick Shifter: Switch Workspace`: Opens the workspace selection interface
- `Workspace Quick Shifter: Edit Workspace Configuration`: Opens the configuration file

## Configuration File Location

The configuration file is always located at `.vscode/workspaces.json` in your workspace root. This ensures each project has its own workspace configuration.

## Full configuration example

```json
{
  "tags": [
    { "name": "frontend", "color": "#61DAFB" },
    { "name": "backend", "color": "#68A063" },
    { "name": "mobile", "color": "#3DDC84" },
    { "name": "client-A", "color": "#FF6B6B" },
    { "name": "client-B", "color": "#4ECDC4" },
    { "name": "archived", "color": "#95A5A6" }
  ],
  "workspaces": [
    {
      "name": "Client A Website",
      "path": "/Users/nom/Projects/clientA-website",
      "tags": ["frontend", "client-A"]
    },
    {
      "name": "Client A API",
      "path": "/Users/nom/Projects/clientA-api",
      "tags": ["backend", "client-A"]
    },
    {
      "name": "Client B Mobile App",
      "path": "/Users/nom/Projects/clientB-mobile",
      "tags": ["mobile", "client-B"]
    }
  ]
}
```

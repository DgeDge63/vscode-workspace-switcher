/**
 * Represents a tag with a name and color
 */
export interface Tag {
  name: string;
  color: string; // Hexadecimal color
}

/**
 * Represents a workspace entry with its tags
 */
export interface WorkspaceEntry {
  name?: string;
  path: string;
  tags?: string[]; // Associated tag names
}

/**
 * A named selection of workspaces (paths as written in `workspaces`)
 */
export interface Preset {
  name: string;
  paths: string[];
}

/**
 * Structure of the workspace configuration file
 */
export interface WorkspaceConfig {
  tags: Tag[];
  workspaces: WorkspaceEntry[];
  presets?: Preset[];
}

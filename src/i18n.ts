import * as vscode from 'vscode';

type Locale = 'en' | 'fr';

interface Messages {
  noWorkspaceConfigured: string;
  openConfiguration: string;
  workspaceDoesNotExist: string;
  noValidWorkspaceSelected: string;
  workspaceUpdated: string;
  workspaceCleared: string;
  failedToUpdateWorkspace: string;
  errorUpdatingWorkspace: string;
  errorWritingConfig: string;
  presetNamePrompt: string;
  presetDeleteConfirm: string;
  delete: string;
  errorReadingConfig: string;
  panelTitle: string;
  editConfig: string;
  searchPlaceholder: string;
  tags: string;
  selectAll: string;
  clear: string;
  validate: string;
  presets: string;
  savePreset: string;
  noPresets: string;
  noWorkspaceMatches: string;
  deletePreset: string;
  selected: string;
  shortcutsTitle: string;
  shortcuts: string;
}

const translations: Record<Locale, Messages> = {
  en: {
    noWorkspaceConfigured: 'No workspace configured. Would you like to open the configuration file?',
    openConfiguration: 'Open configuration',
    workspaceDoesNotExist: 'Workspace "{0}" does not exist at path: {1}',
    noValidWorkspaceSelected: 'No valid workspace selected',
    workspaceUpdated: 'Workspace updated with {0} folder(s)',
    workspaceCleared: 'Workspace cleared',
    failedToUpdateWorkspace: 'Failed to update workspace',
    errorUpdatingWorkspace: 'Error updating workspace: {0}',
    errorWritingConfig: 'Error writing configuration: {0}',
    presetNamePrompt: 'Preset name (an existing name overwrites it)',
    presetDeleteConfirm: 'Delete preset "{0}"?',
    delete: 'Delete',
    errorReadingConfig: 'Error reading configuration: {0}',
    panelTitle: 'Switch Workspace',
    editConfig: 'Edit configuration',
    searchPlaceholder: 'Search workspaces...',
    tags: 'Tags',
    selectAll: 'Select all',
    clear: 'Clear workspace',
    validate: 'Validate',
    presets: 'Presets',
    savePreset: 'Save as preset',
    noPresets: 'No presets',
    noWorkspaceMatches: 'No workspace matches the criteria',
    deletePreset: 'Delete preset',
    selected: '{0} selected',
    shortcutsTitle: 'Keyboard shortcuts',
    // One "keys|action" pair per line
    shortcuts: [
      '↑ ↓|Move through the list',
      'Space|Check the active workspace',
      '{mod}A|Select or unselect all',
      '{mod}⌫|Clear workspace',
      '{mod}↵|Validate',
      'Esc|Empty the search, then close'
    ].join('\n')
  },
  fr: {
    noWorkspaceConfigured: 'Aucun workspace configuré. Voulez-vous ouvrir le fichier de configuration ?',
    openConfiguration: 'Ouvrir la configuration',
    workspaceDoesNotExist: 'Le workspace "{0}" n\'existe pas au chemin : {1}',
    noValidWorkspaceSelected: 'Aucun workspace valide sélectionné',
    workspaceUpdated: 'Workspace mis à jour avec {0} dossier(s)',
    workspaceCleared: 'Workspace vidé',
    failedToUpdateWorkspace: 'Échec de la mise à jour du workspace',
    errorUpdatingWorkspace: 'Erreur lors de la mise à jour du workspace : {0}',
    errorWritingConfig: 'Erreur lors de l\'écriture de la configuration : {0}',
    presetNamePrompt: 'Nom du preset (un nom existant est écrasé)',
    presetDeleteConfirm: 'Supprimer le preset "{0}" ?',
    delete: 'Supprimer',
    errorReadingConfig: 'Erreur lors de la lecture de la configuration : {0}',
    panelTitle: 'Changer de workspace',
    editConfig: 'Modifier la configuration',
    searchPlaceholder: 'Rechercher un workspace...',
    tags: 'Tags',
    selectAll: 'Tout sélectionner',
    clear: 'Vider le workspace',
    validate: 'Valider',
    presets: 'Presets',
    savePreset: 'Enregistrer en preset',
    noPresets: 'Aucun preset',
    noWorkspaceMatches: 'Aucun workspace ne correspond aux critères',
    deletePreset: 'Supprimer le preset',
    selected: '{0} sélectionné(s)',
    shortcutsTitle: 'Raccourcis clavier',
    // One "keys|action" pair per line
    shortcuts: [
      '↑ ↓|Parcourir la liste',
      'Espace|Cocher le workspace actif',
      '{mod}A|Tout sélectionner ou désélectionner',
      '{mod}⌫|Vider le workspace',
      '{mod}↵|Valider',
      'Échap|Effacer la recherche, puis fermer'
    ].join('\n')
  }
};

/**
 * Get the current user locale from VS Code settings
 */
function getUserLocale(): Locale {
  const vsCodeLocale = vscode.env.language;

  // Check if the locale starts with 'fr' (fr, fr-FR, fr-CA, etc.)
  if (vsCodeLocale.startsWith('fr')) {
    return 'fr';
  }

  // Default to English
  return 'en';
}

/**
 * Get a translated message
 */
export function t(key: keyof Messages, ...args: string[]): string {
  const locale = getUserLocale();
  let message = translations[locale][key];

  // Replace placeholders {0}, {1}, etc. with arguments
  args.forEach((arg, index) => {
    message = message.replace(`{${index}}`, arg);
  });

  return message;
}

/**
 * Get the current locale
 */
export function getLocale(): Locale {
  return getUserLocale();
}

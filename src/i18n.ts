import * as vscode from 'vscode';

type Locale = 'en' | 'fr';

interface Messages {
  noWorkspaceConfigured: string;
  openConfiguration: string;
  workspaceDoesNotExist: string;
  noValidWorkspaceSelected: string;
  workspaceUpdated: string;
  failedToUpdateWorkspace: string;
  errorUpdatingWorkspace: string;
  errorWritingConfig: string;
  pleaseSelectAtLeastOne: string;
  presetNamePrompt: string;
  presetDeleteConfirm: string;
  delete: string;
}

const translations: Record<Locale, Messages> = {
  en: {
    noWorkspaceConfigured: 'No workspace configured. Would you like to open the configuration file?',
    openConfiguration: 'Open configuration',
    workspaceDoesNotExist: 'Workspace "{0}" does not exist at path: {1}',
    noValidWorkspaceSelected: 'No valid workspace selected',
    workspaceUpdated: 'Workspace updated with {0} folder(s)',
    failedToUpdateWorkspace: 'Failed to update workspace',
    errorUpdatingWorkspace: 'Error updating workspace: {0}',
    errorWritingConfig: 'Error writing configuration: {0}',
    pleaseSelectAtLeastOne: 'Please select at least one workspace',
    presetNamePrompt: 'Preset name (an existing name overwrites it)',
    presetDeleteConfirm: 'Delete preset "{0}"?',
    delete: 'Delete'
  },
  fr: {
    noWorkspaceConfigured: 'Aucun workspace configuré. Voulez-vous ouvrir le fichier de configuration ?',
    openConfiguration: 'Ouvrir la configuration',
    workspaceDoesNotExist: 'Le workspace "{0}" n\'existe pas au chemin : {1}',
    noValidWorkspaceSelected: 'Aucun workspace valide sélectionné',
    workspaceUpdated: 'Workspace mis à jour avec {0} dossier(s)',
    failedToUpdateWorkspace: 'Échec de la mise à jour du workspace',
    errorUpdatingWorkspace: 'Erreur lors de la mise à jour du workspace : {0}',
    errorWritingConfig: 'Erreur lors de l\'écriture de la configuration : {0}',
    pleaseSelectAtLeastOne: 'Veuillez sélectionner au moins un workspace',
    presetNamePrompt: 'Nom du preset (un nom existant est écrasé)',
    presetDeleteConfirm: 'Supprimer le preset "{0}" ?',
    delete: 'Supprimer'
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

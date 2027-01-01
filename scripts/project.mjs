import project from '../src/config/project.json' with { type: 'json' }

// The client, browser checks and release reports identify the same hosted project.
export const confirmedProjectUrl = project.supabaseUrl
export const confirmedProjectRef = new URL(confirmedProjectUrl).hostname.split('.')[0]

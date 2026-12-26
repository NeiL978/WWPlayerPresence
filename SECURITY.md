# Sensitive data

Do not include API keys, Discord tokens, account settings, credential JSON files, or screenshots containing secrets in issues or pull requests.

The plugin never needs a Discord token, client secret, Emby password, or Emby administrator API key. Only enter a personal TMDB API key in the plugin's masked settings field. Application IDs are public identifiers.

Credentials stay outside this repository in Vencord's local data directory and are encrypted with Electron safeStorage. They are not part of the ordinary Vencord settings sync. Encryption does not protect against malicious software running as the same Windows user.

If a key is accidentally published, revoke or rotate it through TMDB. Removing a visible file alone does not remove secrets from Git history.

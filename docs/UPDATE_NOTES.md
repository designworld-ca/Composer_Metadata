# Upgrade and rollback

## Browser v3.7.5 with plugin v1.2.3

Follow the [installation steps](../README.md#install-composer-browser-v375). The browser upgrade requires no database migration, plugin rebuild or metadata rescan. Keep the previous script locally until you finish testing.

- Open an album with a known cover. Its artwork should still appear.
- Open an album without cover art. After checking available album and tagged track artwork, the browser looks for a matching album artist by ID or exact name. The composer's own portrait qualifies only when the composer is that album artist. A missing picture should leave the album link usable.
- Check a saved portrait in a second browser. For missing images, inspect the request status and [server logs](LOGGING.md). Remove private paths, identifiers, authentication headers and image data before sharing diagnostics.

To roll back, replace the script with the saved copy, disable any duplicate entries and hard-refresh. Leave the plugin configuration directory intact.

## Server troubleshooting

Plugin v1.2.3 fixes a SQLite dependency loading failure in v1.2.2. If the log shows CSM510 with a missing Microsoft.Data.Sqlite assembly, check that the installed plugin contains the managed SQLite dependencies and lists them in meta.json. Verify the downloaded archive with the [build instructions](../BUILD_REQUIRED.txt) before reinstalling. Preserve the complete configuration backup.

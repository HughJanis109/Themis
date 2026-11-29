# Themis

Themis is an offline-first Solana wallet investigation workspace. Use the Windows desktop installer or open `index.html` in a modern browser; no server or internet connection is required for local analysis. Imported activity is saved on this device so named investigation sessions can be reopened. The data is not encrypted. Themis does not upload imported CSVs; clicking an optional Solscan link opens the selected public address, mint, or signature in the system browser and requires internet access. Original CSV files are not retained.

## Windows desktop build

The Windows app wraps the local interface in Electron. The app does not load remote scripts or perform background network lookups. External Solscan links open in the system browser only when clicked.

To build it from source on Windows:

1. Install the current Node.js LTS release.
2. Open PowerShell in this folder and run `npm ci`.
3. Run `npm run build:win:dir` to create a directly runnable app at `dist\win-unpacked\Themis.exe`.
4. Run `npm run build:win` to create the versioned Windows installer in `dist` (for example, `Themis-1.0.1-Setup.exe`).

The installer is a standard guided wizard with a welcome screen, install-location selection, installation progress, and a finish screen. It installs per-user, creates Start Menu and desktop shortcuts, and launches Themis when **Finish** is selected. The initial dependency install and packaging step require internet access to download Electron and build tools. The resulting app works offline. Desktop investigations are stored separately under `%APPDATA%\Themis\Investigations`, with one folder per investigation named from its session name. Each folder contains saved analysis data only, not copies of the original CSVs. Uninstalling Themis leaves that local data in place.

The offline library is split into five CSV registries under `Databank`: general tokens, memecoins, stablecoins, commodities, and stocks. The supplied data currently has 35 general tokens, 30 memecoins, and 7 stablecoins. No commodity or stock entries were present, so those registries contain headers only and are ready for additions. The three entries originally supplied as confirmed memecoins retain their source and vetting fields; the 27 entries categorized as memecoins in the general list were moved into the memecoin registry without adding a verification claim. All labels and risk fields are shown as supplied; they are not independently verified or proof of safety.

## Start an investigation

1. Export wallet transaction CSVs from Solscan.
2. Open `index.html` and select **Import CSVs**.
3. Add one or more wallet CSVs. When a row has no wallet/address column, its CSV filename is used as the wallet label.
4. Optionally add a separate token CSV and a local token metadata registry. Token rows recognize wallet, owner, and holder address columns; their addresses are matched exactly against addresses in the uploaded wallet CSVs to connect those holders to token activity. Metadata can be a CSV with `mint`/`address`, `symbol`, and `decimals` columns, or a Solana token-list JSON file (including the common `tokens` array format).
5. Review **Wallets**, **Transactions**, **Review queue**, **Connections**, **Token activity**, **Token library**, and **Investigation report**. The report starts with a plain-language working hypothesis, connected wallets, observed assets, and the clues that triggered follow-up. Click wallet, transaction, or token links to open their Solscan pages in a new tab; use Solscan's available export controls for follow-up (internet required). Export the Themis report as a text file when ready.

Use **Find** in the top bar or press **Ctrl+K** ( **⌘K** on Mac) to search wallets, transactions, and tokens already present in the open investigation. Select a result to jump to its wallet or matching transaction rows. Search is local and does not query Solscan or any network service.

## Sessions and token library

- Use the **Private sessions** selector to create, rename, switch, and delete investigations. Imported activity and session-specific metadata stay isolated between sessions.
- In the browser version, sessions persist in the browser's local storage. In the Windows app, each session has its own folder under `%APPDATA%\Themis\Investigations`. Only parsed investigation data is saved; source CSVs are not retained. This is local-only, not password-protected or encrypted; deleting a session removes its saved investigation folder. Clearing imported data does not delete the session or shared token edits.
- Starting, switching, deleting, or clearing a session opens a **Save / Discard / Cancel** prompt. Changes are auto-saved locally; **Save** commits the current state, while **Discard** restores the session to its state when it was opened in the current app run. Shared wallet annotations and token-library edits are global and are not rolled back by discarding a session.
- Closing or reloading the app uses Chromium's native leave-page confirmation. Themis cannot replace that prompt with custom Save/Discard buttons; it attempts to persist the current session before requesting confirmation. Choose **Stay** to continue working or **Leave** to close.
- Each app launch opens to a blank chooser. Select a saved investigation or start a new one; the last active investigation is never loaded automatically.
- The Connections view maps all loaded wallets and tokens. Bubbles can be searched, filtered to follow-up flags, selected for details, dragged into a custom layout, and reset. Layout positions are saved with the current investigation. Larger bubbles indicate more linked follow-up clues and higher review priority, not a safety verdict.
- The **Wallets** view creates a navigation tab for every wallet address loaded in the current session. Each tab filters to that wallet and shows direct links to other loaded wallets, computed from shared transaction signatures or explicit counterparty addresses across the session.
- In **Advanced** mode, select multiple wallets in the Wallets table to compare their deduplicated activity rows, direction counts, review clues, and direct links. The selection is saved with the current investigation. **View selected activity** opens a combined activity view filtered to rows owned by or naming a selected wallet. **Export selected evidence** downloads a local JSON package with the selected wallets, observed pair links, and each matching source row in original and corrected form, including its source file and row number. The package describes CSV evidence only and does not establish common ownership or coordination.
- Use **Quick / Advanced** in the top bar to switch between a compact, beginner-facing workspace and the full investigation tools. In Advanced mode, transaction and token evidence rows can be corrected without changing their imported source values; choose **Restore original values** to remove a correction. Corrections are saved only in the current session and are applied before analysis and deduplication.
- The **Token activity** view shows how many holder addresses in the token CSV match uploaded wallet CSVs. The Connections map links token rows to wallet CSV evidence only when their addresses match exactly; this indicates matching CSV address evidence, not common ownership or intent. The empty state offers a direct **Add token CSV** action.
- Edit a wallet to add a shared display name, comma-separated tags, and investigation notes. These annotations follow that address across sessions and appear in wallet summaries and reports. They do not alter any imported wallet address or CSV row.
- The **Token library** keeps general tokens, memecoins, stablecoins, commodities, and stocks in separate lists, with search and an add/edit/delete form. User changes are stored in a shared local catalog and apply across sessions; the bundled CSV lists are not changed by those edits.
- Right-click a wallet, transaction, review item, connection, token-activity row, report wallet, or token-library entry for applicable edit, copy, Solscan, wallet-tag, and local JSON evidence-export actions. Form fields keep the browser's normal context menu.
- Added token details should be treated as user-supplied information. A label such as `blue_chip_verified` is preserved from the memecoin CSV and does not guarantee safety.

The CSV importer recognizes common header variants for wallet/owner/address, from/to/counterparty, transaction signature/hash, token/symbol/mint, program/instruction, transaction type/direction, amount, raw amount, decimals, and time. Price and USD columns are ignored. It accepts comma-, semicolon-, and tab-delimited text with standard quoted fields.

Transactions are classified from the evidence present in each row: program IDs, instructions, transaction labels, token mints, and asset labels. Confidence is shown per row. When a raw amount field is present, it is converted using row decimals, imported mint metadata, or the built-in native SOL / wrapped SOL decimals. A normal `Amount` field is treated as already human-readable; it is not rescaled. No metadata is fetched from the internet.

The review queue explains why each follow-up appeared and suggests a next step. Checks include raw amounts without decimals, transfers whose asset/program is unclear, token metadata flags, and selected wallet activity patterns. These are transparent heuristics to prioritize manual review rather than a security verdict. No market prices or USD values are used or displayed.

## How to interpret the results

- Role clues describe direction or labels found in the rows; they do not prove an address's identity, intent, or role.
- A wallet link requires a shared transaction signature or an explicit counterparty address that is also loaded.
- A transaction may contain multiple instructions; if the export omits them, the classification may be incomplete or low-confidence.
- The bundled registries are static snapshots; after changing a registry CSV, regenerate all five offline bundles with `powershell -ExecutionPolicy Bypass -File .\Databank\build-token-registry.ps1`. Empty commodity and stock CSVs are valid. A local registry can also be imported through the UI to supplement the current session.
- Review signals and queue entries are descriptive patterns, not a risk score or a finding of malicious behavior.
- The report groups wallets only when loaded rows share a transaction signature or explicitly name one another as counterparties. Assets shown for a linked group were observed in those wallets' rows; that does not make the assets suspicious or prove common wallet ownership.
- No RPC, explorer API, wallet connection, or other background network lookup is performed. Solscan opens only when a user clicks an external link; exports and page access depend on Solscan. Results can be incomplete when exports omit rows or columns.
- Session data and shared token-library edits are stored locally and are not encrypted. In a browser, the browser profile's storage settings can remove saved data; export reports you need to keep separately.

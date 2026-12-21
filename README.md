# AF OmniDoc: desktop app (v4)

Offline document cleaner and PDF tools, packaged as a Mac/Windows app with Tauri.
Nothing is uploaded: the page's security policy blocks all network access, and the only thing it can talk to is the app's own save command.

## Build on your Mac (simplest)
1. Unzip this folder somewhere permanent, e.g. `~/Apps/af-omnidoc`.
2. Double-click `build-mac.command`. If macOS refuses to open it, right-click → Open.
   It installs Apple's command line tools, Rust and the Tauri build tool on first run (about 10 minutes, once), then builds.
3. Finder opens with **AF OmniDoc.app**. Drag it to Applications.
Needs macOS 13.3 or later. Because you built it yourself, macOS opens it without the "unidentified developer" warning.

## Windows installer
A ready-made `AF-OmniDoc-Windows-setup.exe` was cross-built on Linux. To rebuild it on Linux:
`npx tauri build --target x86_64-pc-windows-gnu --bundles nsis` (needs mingw-w64 and nsis installed).
Or put the folder in a private GitHub repo and run the **Build desktop apps** workflow (Actions tab).
It produces a `.dmg` (Apple silicon + Intel) and a Windows `-setup.exe` to download.
These builds aren't code-signed, so Windows SmartScreen shows "More info → Run anyway", and macOS needs right-click → Open the first time.

## Layout
- `app/index.html`: the whole app (same as the browser version, plus a small block that saves files to Downloads).
- `src-tauri/`: the Rust shell. `save_file` is the only command; it writes to the Downloads folder and adds "(1)" instead of overwriting.
- `source/`: the editable parts. To rebuild after changing them:
  `python3 source/assemble.py source <libs folder> AF-OmniDoc.html` then
  `python3 tools/make_desktop_html.py AF-OmniDoc.html app/index.html`.
  The libs folder holds the unpacked npm packages pdfjs-dist@3.11.174, tesseract.js@5.1.1, tesseract.js-core@5.1.1 and @tesseract.js-data/eng@1.0.0.

## Licences of bundled libraries
pdf-lib (MIT), fflate (MIT), pdf.js (Apache-2.0), Tesseract.js and tesseract.js-core (Apache-2.0), Tesseract English data (Apache-2.0).

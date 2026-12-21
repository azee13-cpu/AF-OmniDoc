#!/bin/bash
# Double-click in Finder (or run in Terminal) to build AF OmniDoc.app on this Mac.
set -e
cd "$(dirname "$0")"
if ! xcode-select -p >/dev/null 2>&1; then
  echo "Installing Apple's command line tools. Click Install in the window that appears, then run this again."
  xcode-select --install; exit 1
fi
if ! command -v cargo >/dev/null 2>&1; then
  echo "Installing Rust (one-off, about 2 minutes)…"
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  source "$HOME/.cargo/env"
fi
if ! cargo tauri --version >/dev/null 2>&1; then
  echo "Installing the Tauri build tool (one-off, about 5 minutes)…"
  cargo install tauri-cli --version "^2" --locked
fi
echo "Building the app (first build takes about 3–5 minutes)…"
cargo tauri build --bundles app dmg
open src-tauri/target/release/bundle/macos
echo "Done. Drag 'AF OmniDoc' into Applications."

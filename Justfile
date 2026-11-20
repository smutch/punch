dev:
	deno task tauri dev

build:
	deno task tauri build

# Set the app version in tauri.conf.json, Cargo.toml and Cargo.lock, e.g. `just bump-version 0.1.8`.
bump-version version:
	perl -pi -e 's/^  "version": "[^"]*"/  "version": "{{version}}"/' src-tauri/tauri.conf.json
	perl -pi -e 's/^version = "[^"]*"/version = "{{version}}"/' src-tauri/Cargo.toml
	perl -0pi -e 's/(name = "punch"\nversion = )"[^"]*"/$1"{{version}}"/' src-tauri/Cargo.lock

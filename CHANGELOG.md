# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Added
- `--compactos-never` and an Undo CompactOS button in the Decompress tab
- CompactOS reports the space it saved, for example `Saved 20.51 GB`

### Changed
- The Windows binaries section stays visible when the program is not elevated, greyed out with a note explaining that it needs Administrator privileges

## [v0.8.2] - 2026-10-18

### Fixed
- A whole bunch of bugs
- Stopping the compression drops the queued files

### Changed
- A whole bunch of subpar functions that were causing various issues
- Python 3.13 is now the preferred version - though 3.11 is still accepted
- Build script made more verbose `%TEMP%\tc-pip.log`, `tc-maturin.log`, `tc-pyinstaller.log`, and `tc-build-verify.log`.
- Updated dependencies

## [v0.8.1] - 2026-09-17

### Added 
- A lot of edge-case handling logic for non-existing directories, failed file compression and race conditions
- Support for Intel's hybrid CPU core architectures of 12th Gen and newer

### Changed
- Worker counts on mixed-core CPUs leave a P-core and an E-core free and skip extra low-power cores
- The walker waits for the next batch without Python's GIL, keeping the GUI responsive while a scan runs
- Entropy windows skip file headers for all window counts instead of only 3
- A directory deleted after caching is treated as stale
- The scan root is probed by the native sampler and consulted in the cache like any other directory
- Up to 4 workers for LZX compression for very high core CPUs, up from 2

### Fixed
- Multi-threaded performance regression introduced in recent commits. Compression is now much faster 
- Queued `compact.exe` batches are being cancelled instead of running, if the stop button is pressed
- The incompressible cache is rewritten on each commit and stops growing between runs


## [v0.8.0] - 2026-09-12

### Added
- Extra logic and filters to skip DirectStorage games under Steam, Epic Games Studio, and EA Origin
- Decompression runs

### Changed
- Compression shows a batch-start status while `compact.exe` is running a file batch
- Hard drive type check now runs at the beginning to avoid any hangups
- Process priority changed to Below Normal to avoid slowdowns
- Other small behavioural tweaks 

### Fixed
- Improved responsiveness and update speed of the GUI
- Progress bar completion (`final`) now reaches the frontend instead of being dropped on dispatch

## [v0.8.0-beta] - 2026-08-30

## [v0.8.0-alpha] - 2026-08-29

### Added
- DirectStorage games are skipped before the entropy pass and listed in the analysis page and the log (based on dstorage.dll)
- User path exclusions via `--exclude`, `TRASH_COMPACTOR_EXCLUDE`, and a Settings page editor
- Extensionless SQLite files and `-wal`, `-shm`, `-journal` sidecars are skipped based on headers
- Per-algorithm breakdown in the dry-run and compression summaries
- `--log-file [PATH]` for scheduled or scripted runs
- `--compactos-always` to opt into CompactOS in 1-click mode (default off, requires Administrator, ignored on a non-interactive console)

### Changed
- Size projection display is down to 0.01 GB instead of 0.1 GB
- A non-interactive console without `--yes` refuses to run on an HDD and skips the 1-click countdown
- Prompts that would block on a non-interactive console return a documented default on `EOFError` or `OSError`

### Fixed
- `compact.exe` no longer flashes a window on some ancient Windows 10 builds
- A dedicated error is shown when `wof.sys` is not attached
- A redirected stdin is preserved instead of being rebound to the parent console
- The 1-click countdown now catches `Ctrl+C` on the Windows branch
- `locale.getdefaultlocale` replaced with `locale.getlocale` for Python 3.15 compatibility

## [v0.7.1] - 2026-08-20

### Changed
- Rust entropy sampling now selects the largest files in a single bounded pass to drastically reduce the list of files in memory
- GUI scan results now stream straight into the planner instead of being buffered
- Planner logic improved to skip per-file scanning of directories in case they're all badly compressible 
- Webview calls fixed to avoid stalling the scanning and compression processes

All of this brought about a 3-10x memory consumption improvement, depending on the absolute number of files.

## [v0.7.0] - 2026-08-19

### Added
- HDD mode: a gentler single-worker pipeline for spinning drives with a defrag hint after the run
- Deterministic CLI exit codes and a `-y` flag for scripted dry-runs
- Shared path validation for CLI and GUI before any scanning begins

### Changed
- Incompressible cache is now bound to the volume and re-validated against directory changes
- No-compress zones now cover all fixed NTFS drives, not just the system drive
- CompactOS runs get a timeout and safer log handling
- Dead code removed; build date and version now come from a single source
- Native entropy budget accounting now matches the Python sampler
- Program feedback and verbose output have been changed for the better

### Fixed
- Program no longer closes the console it's launched from
- Crash on non-interactive CLI runs
- Crash when the executable was double-clicked with CLI arguments and no console available
- Stale cache entries persisting after interrupted runs
- Empty interactive input and folder-picker errors now handled gracefully
- GUI no longer flashes a "Stopped" state after a completed run

## [v0.7.0-beta] - 2026-06-29
### Added
- Progress bar for GUI mode

### Changed
- GUI was made more modern and user-friendly
- Scanning logic has been changed to a sliding window algorithm, to decrease average RAM usage by 95%

### Fixed
- Minimum window size increased, as it wasn't enough to house all items

## [v0.6.0] - 2026-03-23
### Added
- GUI mode

### Changed
- If the directory isn't passed as an argument, a GUI dialog will be shown instead of the CLI

### Known issues
- If run from a terminal, the terminal will close immediately if the GUI dialog is spawned


## [v0.5.4] - 2026-03-16

### Changed
- Entropy scanning is now done more thoroughly for large files to avoid false positives
- Some extra performance overhead shaved off

### Fixed
- Fixed UTF-8 bugs


## [v0.5.3] - 2026-03-15
### Added
- Prompting the user to compress Windows binaries instead of immediately compressing without asking

### Changed and fixed
- Redundant scanning calls and checks removed, improving scanning performance by 2% for regular runs and **50% for runs with Microsoft Defender's real-time protection enabled**
- Locales' updated, now the design is very human


## [v0.5.2] - 2026-03-14
### Added
- Persistent incompressible-directory cache (`incompressible.db`) backed by `xxhash64` path hashes to skip known high-entropy directories across runs
- LZ4 pre-check in entropy sampling to fast-path certainly incompressible data before zlib probing
- Added more one-click target directories (`Documents` and `ProgramData`) and result-log parsing after CompactOS execution

### Changed
- Removed legacy `--thorough`, `--brand-files` modes
- Entropy directory evaluation now uses process-based parallelism, making entropy scanning run even faster
- Added a timeout to avoid indefinite stalls on problematic paths
- Dry-run conservative projection now uses per-algorithm factors
- Updated locales

### Fixed
- (potentially) Improved performance with an active antivirus
- Entropy worker failures are now logged with diagnostics instead of being silently ignored
- Worker allocation edge-cases

## [v0.5.1] - 2025-12-21
### Added
- Hidden `--debug-scan-all` flag to scan all files which helped fix the entropy sampling algorithm

### Changed
- Entropy sampling algorithm is now a lot more accurate 

## [v0.5.0] - 2025-12-20
### Added
- 1-click run mode to get things done fast 
- A simple benchmark to test whether the computer is too slow to use LZX compression

### Changed
- Refactored dry-run mode to remove WET code and improve performance by 40%
- Refactored launch logic to remove WET code and have a centralised menu
- Set zlib level to 2 to improve savings estimation accuracy with a tiny 3% entropy analysis performance penalty

### Fixed
- Bugs that were occuring with the old approach to the CLI interface because of two different menus
- Buggy progress reporting
- Estimated savings' accuracy

## [v0.5.0-beta2] - 2025-11-26

## [v0.5.0-beta] - 2025-11-25


## [v0.4.5] - 2025-11-24
### Added
- Simple directory browser for choosing which directory to compress with Windows Explorer for better compatibility with Windows' varying flavours of CLI terminals


## [v0.4.4] - 2025-11-24
### Added
- French localization
- German localization
- Spanish localization
- Portuguese localization
- Russian localization


## [v0.4.3] - 2025-11-23
### Changed
- Replaced spinner with a timer for progress report
- Now reports entropy scanning progress
- Primitive cache directory checks removed

### Fixed
- Total directory size is now counted correctly after removing the cache directory check
- Further scanning speed improvements - it's like 30% faster idk thanks to removing cache directory checks (aka optimising code) and other tweaks
- Progress report fixes


## [v0.4.2] - 2025-11-22
### Changed
- Minimum savings threshold increased from 10% to 15%
- Shuffled verbose output levels around to make it more sensible
- More readable documentation provided

### Fixed
- Estimated savings are counted accurately now because previous changes broke total directory size calculation
- Initial scanning speed is improved by 68.8% thanks to alleviating bottlenecks and disabling faux multi-threading - overall scanning performance improved by some 8%
- Various bug fixes, necessary foundation for further development if God wills it


## [v0.4.1] - 2025-11-20
### Changed
- Entropy scanning is now being done in three 16KB bites - at the start, the middle, and the end of the file, instead of just the first 64KB of the file, improving the accuracy of entropy analysis
- Stats are now displayed during `--dry-run` operation as well

### Fixed
- Estimated savings are counted accurately now as a result of the change to the entropy scanning approach
- Scanning speed is now 61% faster just from optimising the entropy scanning by switching to a lightweight `zlib` implementation instead of counting up the entropy by hand
- The spinner now spins at a fixed rate and the progress report isn't being spammed during entropy analysis stage anymore


## [v0.4.0] - 2025-10-12
### Added
- `-m/--min-savings` CLI flag and interactive control to configure the minimum percentage a directory must save before compression runs
- Estimated savings are now recorded in skip statistics and surfaced in verbose mode so you can review why directories were skipped
- Additional verbose and debug messaging around entropy sampling helps validate cache avoidance decisions in real time
- Dry-run entropy analysis (`-d/--dry-run`) to preview projected savings across subdirectories without compressing files
- Estimated savings during dry-run analysis (works badly)

### Changed
- Verbosity level guidance and summaries report savings and entropy figures in percentages instead of raw bit counts for easier interpretation
- Interactive launcher preserves the configured savings threshold between adjustments and final execution
- Base directory entropy sampling now ignores files at the root level so subdirectories drive the savings estimate
- Entropy sampling that runs for every directory, expanding the sample window to deliver consistent savings estimates


## [v0.4.0-beta2] - 2025-10-11

## [0.4.0-beta] - 2025-10-10

## [0.3.2] - 2025-10-08
### Added
- `-s/--single-worker` flag (and interactive toggle) to run compression sequentially when fragile storage needs a gentler touch
- HDD safeguard now offers an opt-in prompt to downgrade to single-worker mode and honours manual overrides automatically

### Changed
- Volume detection inspects only the target drive, blocks remote or non-NTFS paths up front, and logs flash controllers that omit seek-penalty hints
- Compression and branding worker pools respect the new runtime worker cap, with user-facing messaging when throttling is active

## [0.3.1] - 2025-10-06

### Added
- Now using batch compression for a reduction in separate compact.exe calls, resulting in a further 20-25% performance increase
- Activating flags straight from the UI

### Changed
- Reworked the progress info
- UI completely overhauled a bit

### Fixed
- Stats fixes

## [0.3.0] - 2025-10-05
### Added
- XPRESS compression multi-threading (!!!)
- Performance monitoring block that displays total time, per-stage timings, and throughput after each run

### Changed
- Reworked the compression pipeline to plan work up front, split XPRESS and LZX batches, and run them in dedicated thread pools for better throughput
- Refined the non-verbose spinner to greatly improve performance show processed/total counters
- Normalized configuration constants with typed collections so large files default to LZX when the CPU check allows it
- Refactored the code to remove some AI-generated slop code

### Fixed
- Branding mode now re-validates each file after `compact` runs so stubborn files are counted under "still unmarked" instead of reported as successful

## [0.2.7] - 2025-05-20
### Added
- Hard Drive check, to discourage using the program with a hard drive so as to keep the performance high (more testing with a hard drive needs to be done to evaluate performance loss)
- More extensions of poorly compressable files that are to be skipped

## [0.2.6] - 2025-03-15
### Added
- New operation modes to handle different use cases:
  - Normal mode (default): Fast compression with basic detection
  - Thorough mode (-t flag): More accurate but slower compression checks for daily/scheduled tasks
  - Branding mode (-b flag): For marking files as compressed after initial compression
- Performance improvements in file compression detection:
  - Avoiding slow "compact /a" checks in normal mode
  - Optimized file detection logic to speed up initial compression runs
- Better guidance on optimal usage patterns for different scenarios:
  - One-time compression of new directories
  - Regular scheduled compression tasks
  - Post-compression branding for Windows compatibility
- Improved command-line argument handling with mutually exclusive operation modes

### Changed
- Reduced unnecessary file checks during normal compression mode
- Made thorough checking an explicit opt-in feature for scheduled tasks
- Clarified help text and documentation for different operation modes
- Updated guidance for optimal configuration based on use case

### Fixed
- Performance bottleneck during compression checks by making thorough checks optional
- Potential reprocessing of already compressed files in daily operations

## [0.2.5] - 2025-03-11
### Added
- New `-b` flag for cleanup mode that only brands files as compressed using legacy method
- Skip main compression when using `-b` flag to avoid redundant work
- More thorough compression verification to prevent re-compression attempts
- Improved compression state detection using legacy Windows APIs
- Better handling of already compressed files to prevent unnecessary reprocessing
- Non-verbose mode now shows a dynamic spinner during compression
- Improved file path display in non-verbose mode:
    - Shows relative paths instead of absolute paths
    - Condenses deep paths with ellipses (e.g., "folder/.../subfolder/file.txt")
    - Maintains full path visibility for files near the root
- Better terminal output handling with proper line clearing

### Changed
- Separated compression and branding into distinct operations
- Improved status reporting for compression verification
- Updated help text and pro tips to include new cleanup mode functionality
- Non-verbose mode now provides better visual feedback during compression
- Improved path formatting for better readability

### Fixed
- Fixed issue where some compressed files were not properly marked in Windows
- Resolved the persistent bug causing files to be recompressed unnecessarily

## [0.2.4] - 2025-03-10
### Added
- Improved CPU detection for LZX compression with minimum threshold requirements
- New `-f` flag to force LZX compression on less capable CPUs
- "Press any key to exit" prompt after compression completes
- More specific error handling for better troubleshooting

### Fixed
- Incorrect reporting of space saved after compression
- More robust file checking with improved error handling
- Better detection of system limitations for compression

## [0.2.3] - 2024-12-04
### Added
- More file formats that are poorly compressable

## [0.2.2] - 2024-12-03
### Added
- Toggling LZX compression on/off with the `-x` flag - useful when your CPU is very slow or old (Intel Atom, Intel Celeron)
- Flag stacking
- A To-Do list of improvements for future releases (because I will not be making any new improvements any time soon)

## [0.2.1] - 2024-12-02
### Added
- CPU capability detection for optimal compression settings
- User prompt to optionally enable LZX on slower systems with dual-core CPUs
- Display of physical cores and logical threads count

### Changed
- XPRESS16K is now used by default on lower-end systems instead of LZX
- Improved system responsiveness on dual-core systems

## [0.2.0] - 2024-12-01
### Added
- A splash screen
- Path sanitizing to handle various input formats
- Unicode support for file paths with non-ASCII characters
- Significant speed improvements in file compression checks

### Changed
- Improved logging format for better readability
- Enhanced compression summary to include already compressed files

### Fixed
- Correctly identify and skip already compressed files
- Handle exceptions more gracefully during file size checks

### Known issues
Some files are erroneously reported as being compressed, when they have already been compressed before. Even though they are not being compressed again, it must be checked 

### To-Do
The app has to sense how many cores there are and run with lower priority, so as not to impact the performance of other apps when the compression is running.

## [0.1.0] - 2024-11-30
### Added
- Initial release with basic file compression functionality.
- Smart algorithm selection based on file size.
- Detailed compression statistics.
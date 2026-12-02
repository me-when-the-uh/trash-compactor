import logging
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from colorama import Fore, Style

from . import entropy_dry_run, execute_compression_plan_wrapper
from .cli_log import pretty_size
from .console import _interactive_console, cprint
from .i18n import _
from .skip_logic import log_directory_skips
from .stats import (
    CompressionStats,
    accumulate_stats,
    log_estimated_savings,
    print_compression_summary,
    print_dry_run_summary,
)
from .file_utils import (
    decode_oem,
    is_admin,
    kill_process_tree,
    terminate_tracked_processes,
    track_process,
    untrack_process,
    windows_system_executable,
)
from .timer import PerformanceMonitor, TimingStats
from .config import COMPRESSION_ALGORITHMS


@dataclass(frozen=True)
class OneClickTargets:
    directories: tuple[Path, ...]


def _clear_screen() -> None:
    if getattr(sys.stdout, "isatty", lambda: False)():
        os.system("cls" if os.name == "nt" else "clear")


def resolve_targets() -> OneClickTargets:
    candidates: list[Path] = []

    for env_key in ("ProgramFiles", "ProgramFiles(x86)"):
        raw = os.environ.get(env_key)
        if raw:
            candidates.append(Path(raw))

    user_profile = os.environ.get("USERPROFILE")
    home = Path(user_profile) if user_profile else Path.home()
    candidates.append(home / "AppData")
    candidates.append(home / "Downloads")
    candidates.append(home / "Documents")

    prog_data = os.environ.get("ProgramData")
    if prog_data:
        candidates.append(Path(prog_data))

    seen: set[str] = set()
    selected: list[Path] = []
    for candidate in candidates:
        normalized = os.path.normcase(os.path.normpath(str(candidate)))
        if normalized in seen:
            continue
        seen.add(normalized)
        if candidate.exists():
            selected.append(candidate)

    return OneClickTargets(tuple(selected))


def _compactos_log_path() -> Path:
    import tempfile

    # mkstemp owns the name: no other process can pre-create it.
    handle, path = tempfile.mkstemp(prefix="compactos_result_", suffix=".txt")
    os.close(handle)
    return Path(path)


def _parse_int_token(token: str) -> int:
    return int(re.sub(r"[^\d]", "", token))


_NUMBER_TOKEN = re.compile(r"\d[\d.,\u00a0]*(?:[^\S\n][\d.,\u00a0]*)*\d|\d")


def _numbers_in(line: str) -> list[int]:
    return [_parse_int_token(token) for token in _NUMBER_TOKEN.findall(line)]


def _parse_compactos_summary(output: str) -> dict[str, object]:
    if not output:
        return {}
    info: dict[str, object] = {}
    m = re.search(r"([\d,]+)\s+files?\s+within\s+([\d,]+)\s+dir", output, re.I)
    if m:
        info["files"] = _parse_int_token(m.group(1))
        info["dirs"] = _parse_int_token(m.group(2))
    m = re.search(
        r"([\d,]+)\s+total bytes of data are stored in ([\d,]+)\s+bytes", output, re.I
    )
    if m:
        orig = _parse_int_token(m.group(1))
        comp = _parse_int_token(m.group(2))
        info["original_bytes"] = orig
        info["compressed_bytes"] = comp
        info["saved_bytes"] = max(0, orig - comp)
    m = re.search(r"compression ratio is ([\d.]+)\s+to\s+1", output, re.I)
    if m:
        info["ratio"] = float(m.group(1))

    # compact.exe is localized. The summary line is the only one whose leading
    # numbers are a descending pair of totals, so match by shape, not wording.
    if "saved_bytes" not in info:
        totals: Optional[tuple[int, int]] = None
        for line in output.splitlines():
            if ":" in line or "=" in line:
                continue
            numbers = _numbers_in(line)
            if len(numbers) < 2 or numbers[0] < 1_000_000 or numbers[0] <= numbers[1]:
                continue
            if totals is None or numbers[0] > totals[0]:
                totals = (numbers[0], numbers[1])
        if totals is not None:
            info["original_bytes"] = totals[0]
            info["compressed_bytes"] = totals[1]
            info["saved_bytes"] = totals[0] - totals[1]

    if "files" not in info:
        for line in output.splitlines():
            if ":" in line or "=" in line:
                continue
            numbers = _numbers_in(line)
            if len(numbers) >= 2 and all(value < 1_000_000 for value in numbers[:2]):
                info["files"] = numbers[0]
                info["dirs"] = numbers[1]
                break

    if "ratio" not in info:
        m = re.search(r"([\d.,]+)\s*(?:to|:)\s*1\b", output, re.I)
        if m:
            info["ratio"] = float(m.group(1).replace(",", "."))

    return info


COMPACTOS_TIMEOUT_SECONDS = 2 * 60 * 60  # CompactOS can run for over an hour


def _system_free_bytes() -> Optional[int]:
    drive = os.environ.get("SystemDrive") or os.path.splitdrive(
        os.environ.get("SystemRoot", r"C:\Windows")
    )[0]
    try:
        return shutil.disk_usage((drive or "C:") + os.sep).free
    except OSError:
        return None


def run_compactos_hidden(
    progress_callback=None,
    line_callback=None,
    timeout: int = COMPACTOS_TIMEOUT_SECONDS,
    stop_check=None,
    decompress: bool = False,
) -> tuple[bool, str, dict]:
    """Run compact.exe CompactOS on or off, hidden (no visible window)."""
    if os.name != "nt":
        return False, "Not Windows", {}

    comp_log = _compactos_log_path()
    executable = windows_system_executable("compact.exe")
    mode_flag = "/compactos:never" if decompress else "/compactos:always"
    free_before = _system_free_bytes()

    try:
        proc = subprocess.Popen(
            [executable, mode_flag],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW | 0x00004000,  # BELOW_NORMAL_PRIORITY_CLASS
        )
    except OSError:
        return False, "Failed to start compact.exe", {}

    track_process(proc)
    try:
        output_lines: list[str] = []
        timed_out = False

        def _read_output() -> None:
            if proc.stdout is None:
                return
            for raw in proc.stdout:
                line = decode_oem(raw).rstrip("\r\n")
                if not line:
                    continue
                output_lines.append(line)
                if line_callback:
                    line_callback(line)
                if progress_callback:
                    progress_callback(line, None)

        if progress_callback:
            progress_callback(
                _("Decompressing Windows binaries...") if decompress else _("Compressing Windows binaries..."),
                None,
            )

        reader = threading.Thread(target=_read_output, daemon=True)
        reader.start()
        stopped = False
        try:
            deadline = time.monotonic() + max(0, timeout)
            while True:
                if stop_check is not None and stop_check():
                    stopped = True
                    kill_process_tree(proc)
                    break
                try:
                    proc.wait(timeout=0.5)
                    break
                except subprocess.TimeoutExpired:
                    if time.monotonic() >= deadline:
                        raise
        except subprocess.TimeoutExpired:
            timed_out = True
            kill_process_tree(proc)
        reader.join(timeout=5)

        output = "\n".join(output_lines)
        if stopped:
            output += _("\nStopped by user.")
        elif timed_out:
            output += _("\n[timed out after {seconds}s]").format(seconds=timeout)
        success = not timed_out and not stopped and proc.returncode == 0
        parsed = _parse_compactos_summary(output)
        if success and not decompress and "saved_bytes" not in parsed:
            free_after = _system_free_bytes()
            if free_before is not None and free_after is not None and free_after > free_before:
                parsed["saved_bytes"] = free_after - free_before

        if progress_callback:
            if success:
                progress_callback(
                    _("CompactOS decompression complete.") if decompress else _("CompactOS compression complete."),
                    100.0,
                )
            else:
                failed = (
                    _("CompactOS decompression failed (exit code {code}).")
                    if decompress
                    else _("CompactOS compression failed (exit code {code}).")
                )
                progress_callback(failed.format(code=proc.returncode), 100.0)

        # compact.exe's own totals are preferred. When the localized wording does
        # not parse, the system drive's free-space delta fills in the saving.
        try:
            comp_log.write_text(output, encoding="utf-8")
            os.environ["COMPACTOS_LOG"] = str(comp_log)
        except Exception:
            pass

        return success, output, parsed
    finally:
        untrack_process(proc)


def _attention_beep() -> None:
    if os.name != "nt":
        sys.stdout.write("\a")
        sys.stdout.flush()
        return

    try:
        import winsound

        winsound.MessageBeep(winsound.MB_ICONEXCLAMATION)
    except Exception:
        sys.stdout.write("\a")
        sys.stdout.flush()


def _prompt_yes_no(prompt: str, *, default: bool = False) -> bool:
    suffix = "[Y/n]" if default else "[y/N]"
    while True:
        try:
            answer = input(f"{prompt} {suffix}: ").strip().lower()
        except EOFError:
            return default

        if not answer:
            return default
        if answer in {"y", "yes"}:
            return True
        if answer in {"n", "no"}:
            return False

        print(_("Please answer with Y or N."))


def countdown_to_compress(seconds: int = 300) -> bool:
    """Return True to proceed, False to cancel."""
    seconds = max(0, int(seconds))

    if os.name != "nt":
        print(_("\nAuto-starting compression in {seconds}s.").format(seconds=seconds))
        answer = input(_("Proceed? [Y/n]: ")).strip().lower()
        return answer in {"", "y", "yes"}

    import msvcrt

    _attention_beep()
    print(
        Fore.YELLOW
        + _("\nAuto-starting compression in {seconds}s.").format(seconds=seconds)
        + Style.RESET_ALL
    )
    print(_("Press [Y] to start now, [N] to cancel."))

    deadline = time.monotonic() + seconds
    last_shown: Optional[int] = None

    try:
        while True:
            remaining = max(0, int(round(deadline - time.monotonic())))
            if remaining != last_shown:
                if remaining in {300, 120, 60, 30, 10, 5, 4, 3, 2, 1}:
                    _attention_beep()
                sys.stdout.write("\r" + _( "Time remaining: {remaining:3d}s" ).format(remaining=remaining) + " " * 10)
                sys.stdout.flush()
                last_shown = remaining

            if remaining <= 0:
                sys.stdout.write("\n")
                sys.stdout.flush()
                return True

            if msvcrt.kbhit():
                key = msvcrt.getwch()
                key = key.lower()

                if key in {"y", "\r", "\n"}:
                    sys.stdout.write("\n")
                    sys.stdout.flush()
                    return True
                if key in {"n", "\x1b"}:
                    sys.stdout.write("\n")
                    sys.stdout.flush()
                    return False

            time.sleep(0.1)
    except KeyboardInterrupt:
        sys.stdout.write("\n")
        sys.stdout.flush()
        return False


def run_one_click_mode(
    *,
    verbosity: int,
    min_savings: float,
    compactos_requested: bool = False,
    yes: bool = False,
) -> tuple[list[str], int]:
    """1-click compression. Returns target paths and the process exit code"""
    targets = resolve_targets()
    target_paths = [str(p) for p in targets.directories]
    non_interactive = not _interactive_console()
    if non_interactive:
        logging.info(
            "Non-interactive console detected. Running 1-click unattended. "
            "Pass --no to abort."
        )

    _clear_screen()
    print(Fore.CYAN + Style.BRIGHT + _("1-click mode (unattended)") + Style.RESET_ALL)
    if not targets.directories:
        print(Fore.YELLOW + _("No default targets were found on this system.") + Style.RESET_ALL)
        return target_paths, 0

    print(_("The following directories will be analysed for compression:"))
    for directory in targets.directories:
        print(f"  - {directory}")

    print()
    compactos_thread: Optional[threading.Thread] = None
    compactos_result: list[tuple[bool, str, dict]] = []
    if compactos_requested and not is_admin():
        print(
            Fore.YELLOW
            + _("Re-run this application with administrator privileges to use this feature")
            + Style.RESET_ALL
        )
    elif compactos_requested and not non_interactive:
        should_compress_windows = _prompt_yes_no(
            _("Compress Windows binaries now for extra memory savings?"),
            default=False,
        )
        if should_compress_windows:
            print(
                Fore.YELLOW
                + _("Starting Windows binaries compression in the background...")
                + Style.RESET_ALL
            )

            def _run_compactos() -> None:
                compactos_result.append(run_compactos_hidden())

            compactos_thread = threading.Thread(target=_run_compactos, daemon=True)
            compactos_thread.start()
        else:
            print(
                Fore.YELLOW
                + _("Skipping Windows binaries compression by user choice.")
                + Style.RESET_ALL
            )
    elif compactos_requested and non_interactive:
        logging.info(
            "1-click: ignoring --compactos-always on a non-interactive console."
        )
    else:
        print(
            Fore.YELLOW
            + _("Skipping Windows compression: pass --compactos-always (requires Administrator privileges) to run 'compact.exe /compactos:always'.")
            + Style.RESET_ALL
        )
        print(
            Fore.YELLOW
            + _("1-click mode will compress accessible user directories.")
            + Style.RESET_ALL
        )

    per_dir: list[tuple[Path, CompressionStats, list[tuple[str, int, str]]]] = []
    had_errors = False

    total_original = 0
    total_compressed_lzx = 0
    total_compressed_xpress = 0
    total_timing = TimingStats()

    for directory in targets.directories:
        print(Fore.CYAN + _("\nDry-run: {directory}").format(directory=str(directory)) + Style.RESET_ALL)
        stats, monitor, plan = entropy_dry_run(
            str(directory),
            verbosity=verbosity,
            min_savings_percent=min_savings,
        )

        print_dry_run_summary(
            min_savings_percent=min_savings,
            projected_original_bytes=stats.entropy_projected_original_bytes,
            projected_compressed_lzx_bytes=stats.entropy_projected_size,
            projected_compressed_xpress_bytes=stats.entropy_projected_size_conservative,
        )
        log_directory_skips(stats, verbosity, min_savings)

        total_original += int(stats.entropy_projected_original_bytes or 0)
        total_compressed_lzx += int(stats.entropy_projected_size or 0)
        total_compressed_xpress += int(stats.entropy_projected_size_conservative or 0)
        total_timing.total_time += float(getattr(monitor.stats, 'total_time', 0.0) or 0.0)
        total_timing.file_scan_time += float(getattr(monitor.stats, 'file_scan_time', 0.0) or 0.0)
        total_timing.entropy_analysis_time += float(getattr(monitor.stats, 'entropy_analysis_time', 0.0) or 0.0)
        total_timing.total_files += int(getattr(monitor.stats, 'total_files', 0) or 0)
        total_timing.files_analyzed_for_entropy += int(getattr(monitor.stats, 'files_analyzed_for_entropy', 0) or 0)

        if stats.error_count:
            had_errors = True
        per_dir.append((directory, stats, plan))

    print_dry_run_summary(
        min_savings_percent=min_savings,
        projected_original_bytes=total_original,
        projected_compressed_lzx_bytes=total_compressed_lzx,
        projected_compressed_xpress_bytes=total_compressed_xpress,
        title=_("Dry Run Summary (all targets)"),
    )
    total_timing.print_dry_run_metrics(min_percent=0.5)

    if not non_interactive:
        if yes:
            logging.info("1-click: skipping the 300-second countdown (--yes).")
        elif not countdown_to_compress(300):
            terminate_tracked_processes()
            print(Fore.CYAN + _( "\nCompression cancelled." ) + Style.RESET_ALL)
            return target_paths, 130

    print(Fore.CYAN + _( "\nStarting compression..." ) + Style.RESET_ALL)

    total_comp_stats = CompressionStats()
    total_comp_stats.min_savings_percent = float(min_savings)
    total_comp_timing = TimingStats()
    any_compression = False

    for directory, stats, plan in per_dir:
        if not plan:
            print(Fore.YELLOW + _( "Skipping {directory}: nothing scheduled for compression." ).format(directory=str(directory)) + Style.RESET_ALL)
            continue

        monitor = PerformanceMonitor()
        monitor.start_operation()
        monitor.stats.total_files = len(plan)

        any_compression = True

        stats, monitor = execute_compression_plan_wrapper(
            stats,
            monitor,
            plan,
            verbosity_level=max(0, int(verbosity)),
            interactive_output=True,
            min_savings_percent=min_savings,
        )

        # The run fills the compressed and skipped counts only. Derive the total.
        monitor.stats.total_files = int(monitor.stats.files_compressed + monitor.stats.files_skipped)

        monitor.print_summary()

        if stats.error_count:
            had_errors = True
        accumulate_stats(total_comp_stats, stats)

        total_comp_timing.total_time += monitor.stats.total_time
        total_comp_timing.compression_time += monitor.stats.compression_time
        total_comp_timing.total_files += monitor.stats.total_files
        total_comp_timing.files_compressed += monitor.stats.files_compressed
        total_comp_timing.files_skipped += monitor.stats.files_skipped

    if any_compression:
        print_compression_summary(total_comp_stats)
        total_comp_timing.print_summary()

    if compactos_thread is not None:
        if compactos_thread.is_alive():
            print(Fore.CYAN + _("\nWaiting for Windows binaries compression to finish...") + Style.RESET_ALL)
        compactos_thread.join()
        print_compactos_result(*compactos_result[0] if compactos_result else (False, "", {}))

    print(Fore.CYAN + _( "\n1-click mode finished." ) + Style.RESET_ALL)
    return target_paths, (1 if had_errors else 0)


def discard_compactos_log() -> None:
    """Delete the temp log the last hidden CompactOS run left behind."""
    comp_log = os.environ.pop("COMPACTOS_LOG", None)
    if not comp_log:
        return
    try:
        Path(comp_log).unlink(missing_ok=True)
    except OSError:
        pass


def print_compactos_result(success: bool, output: str, parsed: dict, *, decompress: bool = False) -> None:
    """Print the CompactOS outcome in the same words the GUI uses."""
    discard_compactos_log()
    if not success:
        message = (
            _("CompactOS decompression failed.")
            if decompress
            else _("CompactOS compression failed.")
        )
        print(Fore.YELLOW + message + Style.RESET_ALL)
        return
    if decompress:
        print(Fore.GREEN + _("Done decompressing Windows binaries.") + Style.RESET_ALL)
        return
    if not parsed and output:
        parsed = _parse_compactos_summary(output)
    saved = int(parsed.get("saved_bytes") or 0)
    if saved:
        print(
            Fore.GREEN
            + _("Done compressing Windows binaries. Saved {size}").format(
                size=pretty_size(saved)
            )
            + Style.RESET_ALL
        )
    else:
        print(Fore.GREEN + _("Done compressing Windows binaries.") + Style.RESET_ALL)

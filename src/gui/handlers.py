import logging
from typing import TYPE_CHECKING, Callable, Optional

from ..config import DEFAULT_MIN_SAVINGS_PERCENT
from ..drive_inspector import VolumeDetails, get_volume_details_fast
from ..file_utils import is_admin, sanitize_path
from ..i18n import _
from ..one_click import resolve_targets
from .message_types import (
    ExclusionsResponse,
    GuiRequest,
    GuiResponse,
    QuickCompressionTargetsResponse,
    StateResponse,
    StatusResponse,
    WarningResponse,
)

if TYPE_CHECKING:
    from .backend import GuiBackend


def _save_config(backend: "GuiBackend", request: GuiRequest) -> GuiResponse:
    backend.min_savings = getattr(request, "min_savings", backend.min_savings)
    backend.decimal = getattr(request, "decimal", backend.decimal)
    backend.no_lzx = getattr(request, "no_lzx", backend.no_lzx)
    backend.force_lzx = getattr(request, "force_lzx", backend.force_lzx)
    sw = getattr(request, "single_worker", backend.single_worker)
    backend._mark_single_worker_override(sw)
    return backend._current_config_response()


def _reset_config(backend: "GuiBackend", _request: GuiRequest) -> GuiResponse:
    from ..workers import set_hdd_mode

    backend.min_savings = DEFAULT_MIN_SAVINGS_PERCENT
    backend.decimal = False
    backend.no_lzx = backend.default_no_lzx
    backend.force_lzx = False
    backend.single_worker = False
    backend.hdd_mode = False
    set_hdd_mode(False)
    backend._user_overrode_single_worker = False
    return backend._current_config_response()


def _cached_volume_details(backend: "GuiBackend", directory: str) -> VolumeDetails:
    candidate = sanitize_path(directory)
    if candidate == backend._cached_validation_path and backend._cached_volume_details is not None:
        return backend._cached_volume_details

    details = get_volume_details_fast(candidate)
    backend._cached_validation_path = candidate
    backend._cached_volume_details = details
    return details


def _apply_drive_recommendation(backend: "GuiBackend", directory: str) -> None:
    """If not user-overridden, auto-enable HDD mode for detected hard drives."""
    from ..drive_inspector import DRIVE_REMOTE, is_hard_drive
    from ..workers import set_hdd_mode
    try:
        fast = _cached_volume_details(backend, directory)
        if fast.drive_type != DRIVE_REMOTE and fast.anchor:
            if is_hard_drive(directory) and not backend._user_overrode_single_worker:
                set_hdd_mode(True)
                backend.hdd_mode = True
                if not backend.single_worker:
                    logging.info("Auto-enabled HDD mode (1-worker compression) for detected hard drive: %s", directory)
            else:
                set_hdd_mode(False)
                backend.hdd_mode = False
    except Exception as exc:
        logging.debug("Drive recommendation skipped: %s", exc)


def _validate_target_path(
    backend: "GuiBackend",
    directory: str,
    *,
    allow_user_exclusion: bool = False,
) -> Optional[GuiResponse]:
    from ..file_utils import validate_target_path

    reason = validate_target_path(directory, allow_user_exclusion=allow_user_exclusion)
    if reason:
        return WarningResponse(_("Warning"), reason)

    # Prime the volume cache used by the drive recommendation.
    _cached_volume_details(backend, directory)
    return None


def _adopt_folder(backend: "GuiBackend", requested_path: str) -> None:
    backend.current_folder = requested_path
    try:
        backend._send(backend._current_config_response())
    except Exception:
        pass


def _worker_is_running(backend: "GuiBackend") -> bool:
    thread = backend.worker_thread
    return thread is not None and thread.is_alive()


def _refuse_if_busy(backend: "GuiBackend") -> Optional[GuiResponse]:
    if _worker_is_running(backend):
        return WarningResponse(_("Warning"), _("Could not start. Wait for the current task to finish."))
    return None


def _launch(backend: "GuiBackend", worker: Callable[[], None]) -> GuiResponse:
    if not backend.start_worker(worker):
        return WarningResponse(_("Warning"), _("Could not start. Wait for the current task to finish."))
    return StateResponse("Scanning")


def _start_compression(backend: "GuiBackend", request: GuiRequest) -> GuiResponse:
    busy = _refuse_if_busy(backend)
    if busy is not None:
        return busy
    requested_path = backend._requested_path(request)
    if not requested_path and backend.last_analysis_plan is None and not backend.quick_analysis_results:
        return WarningResponse(_("Warning"), _("No folder selected"))

    if not backend.quick_analysis_results:
        if requested_path:
            validation = _validate_target_path(backend, requested_path)
            if validation is not None:
                return validation

        if requested_path and requested_path != backend.current_folder:
            backend._clear_quick_analysis_results()
            backend._clear_analysis_state()

    if requested_path:
        _adopt_folder(backend, requested_path)

    min_savings = getattr(request, "min_savings", None)
    if min_savings is not None:
        backend.min_savings = min_savings

    return _launch(backend, backend._run_compression)


def _analyse_folder(backend: "GuiBackend", request: GuiRequest) -> GuiResponse:
    busy = _refuse_if_busy(backend)
    if busy is not None:
        return busy
    requested_path = backend._requested_path(request)
    validation = _validate_target_path(backend, requested_path)
    if validation is not None:
        return validation

    backend._clear_quick_analysis_results()
    if requested_path and requested_path != backend.current_folder:
        backend._clear_analysis_state()

    _adopt_folder(backend, requested_path)
    return _launch(backend, backend._run_analysis)


def _quick_targets(_backend: "GuiBackend", _request: GuiRequest) -> GuiResponse:
    targets = resolve_targets()
    return QuickCompressionTargetsResponse(
        directories=[str(directory) for directory in targets.directories],
        allow_compactos=is_admin(),
    )


def _start_quick_compression(backend: "GuiBackend", request: GuiRequest) -> GuiResponse:
    busy = _refuse_if_busy(backend)
    if busy is not None:
        return busy
    compactos = getattr(request, "compactos", False)
    backend._clear_quick_analysis_results()
    backend._clear_analysis_state()
    return _launch(backend, lambda: backend._run_quick_compression(compactos=compactos))


def _start_decompression(backend: "GuiBackend", request: GuiRequest) -> GuiResponse:
    busy = _refuse_if_busy(backend)
    if busy is not None:
        return busy
    requested_path = backend._requested_path(request)
    validation = _validate_target_path(backend, requested_path, allow_user_exclusion=True)
    if validation is not None:
        return validation

    backend._clear_quick_analysis_results()
    backend._clear_analysis_state()
    _adopt_folder(backend, requested_path)
    add_exclusion = getattr(request, "add_exclusion", True)
    return _launch(backend, lambda: backend._run_decompression(add_exclusion=add_exclusion))


def _start_compactos_undo(backend: "GuiBackend", _request: GuiRequest) -> GuiResponse:
    busy = _refuse_if_busy(backend)
    if busy is not None:
        return busy
    if not is_admin():
        return WarningResponse(
            _("Warning"),
            _("Re-run this application with administrator privileges to use this feature"),
        )
    backend._clear_quick_analysis_results()
    backend._clear_analysis_state()
    return _launch(backend, backend._run_compactos_undo)


def _pause(backend: "GuiBackend", _request: GuiRequest) -> GuiResponse:
    backend.pause_event.set()
    return StateResponse("Paused")


def _resume(backend: "GuiBackend", _request: GuiRequest) -> GuiResponse:
    backend.pause_event.clear()
    return StateResponse("Resumed")


def _stop(backend: "GuiBackend", _request: GuiRequest) -> GuiResponse:
    backend.stop_event.set()
    return StateResponse("Stopped")


def _exclusions_response() -> ExclusionsResponse:
    from ..exclusions import load_persisted_exclusions

    return ExclusionsResponse(paths=load_persisted_exclusions())


def _get_exclusions(_backend: "GuiBackend", _request: GuiRequest) -> GuiResponse:
    return _exclusions_response()


def _add_exclusion(_backend: "GuiBackend", request: GuiRequest) -> GuiResponse:
    from ..exclusions import add_user_exclusion

    error = add_user_exclusion(getattr(request, "path", "") or "")
    if error:
        return WarningResponse(_("Warning"), error)
    return _exclusions_response()


def _remove_exclusion(_backend: "GuiBackend", request: GuiRequest) -> GuiResponse:
    from ..exclusions import remove_user_exclusion

    error = remove_user_exclusion(getattr(request, "path", "") or "")
    if error:
        return WarningResponse(_("Warning"), error)
    return _exclusions_response()


_DISPATCH: dict[str, Callable[["GuiBackend", GuiRequest], GuiResponse]] = {
    "SaveConfig": _save_config,
    "ResetConfig": _reset_config,
    "StartCompression": _start_compression,
    "AnalyseFolder": _analyse_folder,
    "GetQuickCompressionTargets": _quick_targets,
    "StartQuickCompression": _start_quick_compression,
    "StartDecompression": _start_decompression,
    "StartCompactOSUndo": _start_compactos_undo,
    "PauseCompression": _pause,
    "ResumeCompression": _resume,
    "StopCompression": _stop,
    "GetExclusions": _get_exclusions,
    "AddExclusion": _add_exclusion,
    "RemoveExclusion": _remove_exclusion,
}


def dispatch_request(backend: "GuiBackend", request: GuiRequest) -> GuiResponse:
    handler = _DISPATCH.get(getattr(request, "type", ""))
    if handler is None:
        return StatusResponse(_("Unknown request"), None)
    return handler(backend, request)
from typing import TYPE_CHECKING

from ...i18n import _
from ...one_click import discard_compactos_log, run_compactos_hidden
from ..message_types import CompactOSIndicatorResponse

if TYPE_CHECKING:
    from ..backend import GuiBackend


def run_compactos_undo_pipeline(backend: "GuiBackend") -> None:
    """Undo CompactOS compression, replacing the quick-compression result views."""
    backend._clear_quick_analysis_results()
    backend._clear_analysis_state()

    backend._send(
        CompactOSIndicatorResponse(
            show=True,
            text=_("Decompressing Windows binaries..."),
            decompress=True,
        )
    )

    def _progress(text: str, _pct=None) -> None:
        backend._send(CompactOSIndicatorResponse(show=True, text=text, decompress=True))

    success, _output, parsed = run_compactos_hidden(
        progress_callback=_progress,
        line_callback=_progress,
        stop_check=backend.stop_event.is_set,
        decompress=True,
    )
    discard_compactos_log()

    if backend.stop_event.is_set():
        text = _("CompactOS decompression stopped.")
    elif success:
        text = _("Done decompressing Windows binaries.")
    else:
        text = _("CompactOS decompression failed.")

    saved = int(parsed.get("saved_bytes") or 0) if isinstance(parsed, dict) else 0
    backend._send(
        CompactOSIndicatorResponse(
            show=True,
            text=text,
            done=success,
            saved_bytes=saved,
            decompress=True,
        )
    )

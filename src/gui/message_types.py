"""JSON-serializable request and response types for the GUI bridge."""

import json
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, Optional


@dataclass
class GuiRequest:
    type: str = field(init=False, default="")

    def to_json(self) -> str:
        return json.dumps(asdict(self))


@dataclass
class GuiResponse:
    type: str = field(init=False, default="")

    def to_json(self) -> str:
        return json.dumps(asdict(self))


@dataclass
class StartCompressionRequest(GuiRequest):
    type: str = field(init=False, default="StartCompression")
    path: str = ""
    min_savings: Optional[float] = None


@dataclass
class PauseCompressionRequest(GuiRequest):
    type: str = field(init=False, default="PauseCompression")


@dataclass
class ResumeCompressionRequest(GuiRequest):
    type: str = field(init=False, default="ResumeCompression")


@dataclass
class StopCompressionRequest(GuiRequest):
    type: str = field(init=False, default="StopCompression")


@dataclass
class AnalyseFolderRequest(GuiRequest):
    type: str = field(init=False, default="AnalyseFolder")
    path: str = ""


@dataclass
class GetQuickCompressionTargetsRequest(GuiRequest):
    type: str = field(init=False, default="GetQuickCompressionTargets")


@dataclass
class StartQuickCompressionRequest(GuiRequest):
    type: str = field(init=False, default="StartQuickCompression")
    compactos: bool = False


@dataclass
class StartDecompressionRequest(GuiRequest):
    type: str = field(init=False, default="StartDecompression")
    path: str = ""
    add_exclusion: bool = True


@dataclass
class StartCompactOSUndoRequest(GuiRequest):
    type: str = field(init=False, default="StartCompactOSUndo")


@dataclass
class SaveConfigRequest(GuiRequest):
    type: str = field(init=False, default="SaveConfig")
    decimal: bool = False
    min_savings: float = 15.0
    no_lzx: bool = False
    force_lzx: bool = False
    single_worker: bool = False


@dataclass
class ResetConfigRequest(GuiRequest):
    type: str = field(init=False, default="ResetConfig")


@dataclass
class GetExclusionsRequest(GuiRequest):
    type: str = field(init=False, default="GetExclusions")


@dataclass
class AddExclusionRequest(GuiRequest):
    type: str = field(init=False, default="AddExclusion")
    path: str = ""


@dataclass
class RemoveExclusionRequest(GuiRequest):
    type: str = field(init=False, default="RemoveExclusion")
    path: str = ""


@dataclass
class ExclusionsResponse(GuiResponse):
    type: str = field(init=False, default="Exclusions")
    paths: list[str] = field(default_factory=list)


@dataclass
class ConfigResponse(GuiResponse):
    type: str = field(init=False, default="Config")
    decimal: bool = False
    min_savings: float = 15.0
    no_lzx: bool = False
    force_lzx: bool = False
    single_worker: bool = False
    hdd_mode: bool = False
    lzx_warning: str = ""
    lzx_benchmark_failed: bool = False
    administrator: bool = False


@dataclass
class StatusResponse(GuiResponse):
    type: str = field(init=False, default="Status")
    status: str = ""
    pct: Optional[float] = None


@dataclass
class FolderSummaryResponse(GuiResponse):
    type: str = field(init=False, default="FolderSummary")
    info: Dict[str, Any] = field(default_factory=dict)
    directory: str = ""
    scope: str = ""


@dataclass
class QuickCompressionTargetsResponse(GuiResponse):
    type: str = field(init=False, default="QuickCompressionTargets")
    directories: list[str] = field(default_factory=list)
    allow_compactos: bool = False


@dataclass
class ProgressUpdateResponse(GuiResponse):
    type: str = field(init=False, default="ProgressUpdate")
    status: str = ""
    pct: Optional[float] = None
    quick_history: bool = False
    final: bool = False
    decompressing: bool = False


@dataclass
class CompactOSIndicatorResponse(GuiResponse):
    type: str = field(init=False, default="CompactOSIndicator")
    show: bool = False
    text: str = ""
    done: bool = False
    saved_bytes: int = 0
    decompress: bool = False


@dataclass
class StateResponse(GuiResponse):
    """Generic state change (Paused, Resumed, Stopped, Scanning, Compacting)."""
    type: str = "State"

    def __init__(self, state: str = "State"):
        self.type = state


@dataclass
class WarningResponse(GuiResponse):
    type: str = field(init=False, default="Warning")
    title: str = ""
    message: str = ""


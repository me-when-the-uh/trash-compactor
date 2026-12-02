/* jshint strict: true, esversion: 5, browser: true */

	var I18n = (function()
	{
		"use strict";

		var payload = window.__TRASH_COMPACTOR_I18N__ || {};
		var translations = payload.translations || {};
		var locale = payload.locale || "en";

		function format_text(text, params) {
			if (!params) {
				return text;
			}

			return text.replace(/\{([a-zA-Z0-9_]+)\}/g, function(match, name) {
				if (Object.prototype.hasOwnProperty.call(params, name)) {
					return params[name];
				}
				return match;
			});
		}

		return {
			locale: locale,
			t: function(text, params) {
				return format_text(translations[text] || text, params);
			}
		};
	})();

	var bootConfig = window.__TRASH_COMPACTOR_BOOT_CONFIG__ || {};
	var ISSUES_URL = "https://github.com/me-when-the-uh/trash-compactor/issues";

	var Util = (function()
	{
		"use strict";

		var powers = '_KMGTPEZY';

		return {
			format_number: function(number, digits) {
				if (digits === undefined) digits = 2;
				return number.toLocaleString(I18n.locale || "en", {minimumFractionDigits: digits, maximumFractionDigits: digits});
			},

			bytes_to_human_dec: function(bytes) {
				for (var i = powers.length - 1; i > 0; i--) {
					var div = Math.pow(10, 3 * i);
					if (bytes >= div) {
						return Util.format_number(bytes / div, 2) + " " + powers[i] + 'B';
					}
				}
				return Util.format_number(bytes, 0) + ' B';
			},

			bytes_to_human_bin: function(bytes) {
				for (var i = powers.length - 1; i > 0; i--) {
					var div = Math.pow(2, 10*i);
					if (bytes >= div) {
						return Util.format_number(bytes / div, 2) + " " + powers[i] + 'iB';
					}
				}
				return Util.format_number(bytes, 0) + ' B';
			},

			escape_html: function(value) {
				return String(value)
					.replace(/&/g, "&amp;")
					.replace(/</g, "&lt;")
					.replace(/>/g, "&gt;")
					.replace(/"/g, "&quot;");
			}
		};
	})();

	Util.bytes_to_human = Util.bytes_to_human_bin;

	var Action = (function() {
		"use strict";

	return {
		open_url: function(url) {
			pywebview.api.open_url(url).then(_dispatch_if_message);
		},

		reset_config: function() {
			pywebview.api.reset_config().then(_dispatch_if_message);
		},

		save_config: function(config) {
			config.type = 'SaveConfig';
			pywebview.api.save_config(config).then(_dispatch_if_message);
		},

		choose_folder: function() {
			pywebview.api.choose_folder().then(function(res) {
				if (res && res.type === 'Folder') {
					Response.dispatch(res);
					Gui.exit_quick_history_mode();
					Action.analyse();
					return;
				}
				if (res && res.type === 'Error') {
					Gui.show_warning(I18n.t('Warning'), res.message || I18n.t('No folder selected'));
				}
			});
		},

		start_compression: function() {
			pywebview.api.start_compression().then(_dispatch_if_message);
		},

		quick_compression: function() {
			if (Gui.is_busy()) {
				return;
			}
			if (Gui.in_quick_history_mode()) {
				Action.start_quick_compression();
				return;
			}
			pywebview.api.get_quick_compression_targets().then(_dispatch_if_message);
		},

		start_quick_compression: function() {
			var compactos = $("#Quick_CompactOS").is(":checked") && !$("#Quick_CompactOS").prop("disabled");
			last_compactos_saved = 0;
			pywebview.api.start_quick_compression(compactos).then(_dispatch_if_message);
		},

		undo_compactos: function() {
			if (Gui.is_busy()) {
				return;
			}
			pywebview.api.undo_compactos().then(_dispatch_if_message);
		},

		show_decompression: function() {
			if (Gui.is_busy()) {
				return;
			}
			Gui.show_decompress_mode();
		},

		start_decompression: function() {
			if (Gui.is_busy()) {
				return;
			}
			var addExclusion = $("#Decompress_Add_Exclusion").is(":checked");
			pywebview.api.choose_decompress_folder(addExclusion).then(function(res) {
				if (res && res.type === "Folder") {
					Gui.begin_decompression();
					Response.dispatch(res);
					Gui.exit_quick_history_mode();
					Gui.hide_decompress_mode();
					return;
				}
				if (res && res.type === "Error") {
					Gui.show_warning(I18n.t("Warning"), res.message || I18n.t("No folder selected"));
					return;
				}
				_dispatch_if_message(res);
			});
		},

		pause: function() {
			pywebview.api.pause_compression().then(_dispatch_if_message);
		},

		resume: function() {
			pywebview.api.resume_compression().then(_dispatch_if_message);
		},

		analyse: function() {
			pywebview.api.analyse_folder().then(_dispatch_if_message);
		},

		stop: function() {
			pywebview.api.stop_compression().then(_dispatch_if_message);
		},

		get_exclusions: function() {
			pywebview.api.get_exclusions().then(_dispatch_if_message);
		},

		add_exclusion: function() {
			pywebview.api.choose_exclusion_folder().then(_dispatch_if_message);
		},

		remove_exclusion: function(path) {
			pywebview.api.remove_exclusion(path).then(_dispatch_if_message);
		}
	};
})();

function _dispatch_if_message(res) {
	if (res && typeof res === "object" && res.type) {
		Response.dispatch(res);
	}
}

var Response = (function() {
	"use strict";

	return {
		batch: function(msgs) {
			if (!msgs) {
				return;
			}
			if (!Array.isArray(msgs)) {
				Response.dispatch(msgs);
				return;
			}
			for (var i = 0; i < msgs.length; i++) {
				Response.dispatch(msgs[i]);
			}
		},

		dispatch: function(msg) {
			switch(msg.type) {
				case "Config":
					Gui.apply_config(msg);
					break;

				case "Folder":
					Gui.set_folder(msg.path);
					break;

				case "Status":
						Gui.queue_status(msg.status, msg.pct, !!msg.quick_history, !!msg.final, !!msg.decompressing);
					break;

				case "Paused":
				case "Resumed":
				case "Stopped":
				case "Scanning":
				case "Compacting":
					Gui[msg.type.toLowerCase()]();
					break;

				case "FolderSummary":
					Gui.queue_folder_summary(msg);
					break;

				case "QuickCompressionTargets":
					if (!Gui.is_busy()) {
						Gui.show_quick_mode(msg.directories || [], !!msg.allow_compactos);
					}
					break;

				case "ProgressUpdate":
						Gui.queue_status(msg.status, msg.pct, !!msg.quick_history, !!msg.final, !!msg.decompressing);
					break;

				case "CompactOSIndicator":
						Gui.set_compactos_indicator(!!msg.show, msg.text, !!msg.done, msg.saved_bytes || 0, !!msg.decompress);
					break;

				case "Warning":
					Gui.show_warning(msg.title, msg.message);
					break;

				case "Error":
						Gui.show_warning(I18n.t("Error"), msg.message || I18n.t("Unknown error"));
					break;

				case "Exclusions":
					Gui.render_exclusions(msg.paths || []);
					break;
			}
		}
	};
})();

var Gui = (function() {
	"use strict";

	var status_queue = null;
	var current_summary_queue = null;
	var total_summary_queue = null;
	var directory_summary_pending = [];
	var directory_summary_history = [];
	var current_summary_state = null;
	var total_summary_state = null;
	var current_summary_directory = "";
	var total_summary_directory = "";
	var directory_summary_index = 0;
	var quick_history_mode = false;
	var config_save_timer = null;
	var last_saved_config = null;
	var ignore_config_changes = false;
	var default_lzx_help = "";
	var compactos_active = false;
	var decompress_active = false;
	var total_analysis_timing = null;
	var last_lz4_certain_files = 0;
	var lzx_benchmark_failed = false;
	var administrator = false;
	var last_compactos_saved = 0;

	function _upsert_directory_summary(payload) {
		var i;
		for (i = 0; i < directory_summary_history.length; i++) {
			if (directory_summary_history[i].directory === payload.directory) {
				directory_summary_history[i] = payload;
				return;
			}
		}
		directory_summary_history.push(payload);
	}

	function _empty_summary() {
		return {
			logical_size: 0,
			physical_size: 0,
			potential_savings_bytes: 0,
			compressed: {count: 0, logical_size: 0, physical_size: 0},
			compressible: {count: 0, logical_size: 0, physical_size: 0},
			skipped: {count: 0, logical_size: 0, physical_size: 0}
		};
	}

	function _lzx_enabled() {
		if ($("#No_LZX").is(":checked")) {
			return false;
		}
		return $("#Force_LZX").is(":checked") || !lzx_benchmark_failed;
	}

	function _summary_override(data) {
		var table = data ? data.projections : null;
		if (!table) {
			return null;
		}
		return table[_lzx_enabled() ? "lzx" : "xpress"] || null;
	}

	function _summary_metrics(data) {
		var isAnalysis = data.is_analysis !== undefined ? data.is_analysis : (data.compressible.count > 0 && data.compressed.count === 0);
		var logicalSize = data.logical_size || 0;
		var projectedOnDisk = data.projected_on_disk_size != null ? data.projected_on_disk_size : (data.physical_size || 0);
		var currentOnDisk = data.current_size_on_disk != null ? data.current_size_on_disk : logicalSize;
		var override = isAnalysis ? _summary_override(data) : null;
		if (override && override.projected_on_disk_size != null) {
			projectedOnDisk = override.projected_on_disk_size;
		}
		var savedBytes = isAnalysis ? Math.max(0, currentOnDisk - projectedOnDisk) : Math.max(0, logicalSize - currentOnDisk);
		var savedPct = logicalSize > 0 ? (savedBytes * 100.0 / logicalSize) : 0;
		var minSavingsPct = data.min_savings_percent != null ? data.min_savings_percent : parseFloat($("#Min_Savings").val() || 15);
		var savingsRatio = minSavingsPct > 0 ? (savedPct / minSavingsPct) : 999;
		return {
			isAnalysis: isAnalysis,
			logicalSize: logicalSize,
			projectedOnDisk: projectedOnDisk,
			currentOnDisk: currentOnDisk,
			savedPct: savedPct,
			minSavingsPct: minSavingsPct,
			savingsRatio: savingsRatio,
			override: override
		};
	}

	function _apply_estimate_tone(estimateTo, estimateRecovery, savedPct, minSavingsPct, savingsRatio) {
		estimateTo.removeClass("estimate-tone-low estimate-tone-good estimate-tone-great");
		estimateRecovery.removeClass("estimate-tone-low estimate-tone-good estimate-tone-great");
		var toneClass = "estimate-tone-low";
		if (savedPct < minSavingsPct || savingsRatio < 1.01) {
			toneClass = "estimate-tone-low";
		} else if (savingsRatio >= 2.0) {
			toneClass = "estimate-tone-great";
		} else {
			toneClass = "estimate-tone-good";
		}
		estimateTo.addClass(toneClass);
		estimateRecovery.addClass(toneClass);
	}

	function _sort_directory_summary_history() {
		directory_summary_history.sort(function(a, b) {
			var aSize = (a.data && a.data.logical_size) || 0;
			var bSize = (b.data && b.data.logical_size) || 0;
			return bSize - aSize;
		});
	}

	var flush_raf = 0;
	var flush_timer = null;

	function _cancel_scheduled_flush() {
		if (flush_raf && typeof cancelAnimationFrame === "function") {
			cancelAnimationFrame(flush_raf);
			flush_raf = 0;
		}
		if (flush_timer) {
			clearTimeout(flush_timer);
			flush_timer = null;
		}
	}

	function schedule_flush() {
		if (flush_raf || flush_timer) {
			return;
		}
		if (typeof requestAnimationFrame === "function") {
			flush_raf = requestAnimationFrame(function() {
				flush_raf = 0;
				if (flush_timer) {
					clearTimeout(flush_timer);
					flush_timer = null;
				}
				_flush_queued_updates();
			});
		}
		flush_timer = setTimeout(function() {
			flush_timer = null;
			if (flush_raf && typeof cancelAnimationFrame === "function") {
				cancelAnimationFrame(flush_raf);
				flush_raf = 0;
			}
			_flush_queued_updates();
		}, 50);
	}

	function _flush_queued_updates() {
		var activateQuickHistory = false;
		var had_work = !!(current_summary_queue || total_summary_queue || directory_summary_pending.length || status_queue);

		_cancel_scheduled_flush();

		if (current_summary_queue) {
			current_summary_state = current_summary_queue.data;
			current_summary_directory = current_summary_queue.directory || "";
			current_summary_queue = null;
		}
		if (total_summary_queue) {
			total_summary_state = total_summary_queue.data;
			total_summary_directory = total_summary_queue.directory || "";
			total_summary_queue = null;
		}
		if (directory_summary_pending.length) {
			directory_summary_pending.forEach(_upsert_directory_summary);
			directory_summary_pending = [];
		}
		if (status_queue) {
			activateQuickHistory = status_queue.quick_history;
			Gui.set_status(status_queue.status, status_queue.pct, status_queue.final, status_queue.decompressing);
			status_queue = null;
		}
		if (activateQuickHistory) {
			quick_history_mode = true;
			if (directory_summary_history.length) {
				_sort_directory_summary_history();
				directory_summary_index = 0;
			}
		}
		if (had_work) {
			Gui.render_summaries();
		}
	}

	return {
		request_initial_config: function() {
			var attempts = 0;
			var max_attempts = 60;

			function try_reset() {
				attempts += 1;
				if (window.pywebview && pywebview.api && typeof pywebview.api.reset_config === "function") {
					Action.reset_config();
					return;
				}
				if (attempts < max_attempts) {
					setTimeout(try_reset, 50);
				}
			}

			try_reset();
		},

		apply_config: function(msg) {
			ignore_config_changes = true;
			Gui.set_decimal(msg.decimal);
			Gui.set_min_savings(msg.min_savings);
			Gui.set_checkbox("No_LZX", msg.no_lzx);
			$("#No_LZX_Help").text(msg.lzx_warning || default_lzx_help).toggleClass("warning", !!msg.lzx_warning);
			lzx_benchmark_failed = !!msg.lzx_benchmark_failed;
			administrator = !!msg.administrator;
			Gui.set_checkbox("Force_LZX", msg.force_lzx);
			Gui.set_checkbox("Single_Worker", msg.single_worker);
			last_saved_config = Gui.get_config_payload();
			ignore_config_changes = false;
			Gui.render_summaries();
		},

		apply_boot_config: function() {
			if (!bootConfig || bootConfig.type !== "Config") {
				return;
			}

			Gui.apply_config(bootConfig);
		},

		localize: function() {
			document.title = "Trash Compactor";
			$("#Button_Page_Compress").html("⌛ " + I18n.t("Compress"));
			$("#Button_Page_Settings").html("☸ " + I18n.t("Settings"));
			$("#Button_Page_About").html("⌕ " + I18n.t("About"));
			$("#Button_Quick").text(I18n.t("Quick compression"));
			$("#Quick_Action_Or").text(I18n.t("or"));
			$("#Button_Folder").text(I18n.t("Choose a folder"));
			$("#Button_Decompress").attr("title", I18n.t("Decompress")).attr("aria-label", I18n.t("Decompress"));
			$("#Quick_Mode .quick-mode-title").text(I18n.t("1-click mode"));
			$("#Quick_Mode .quick-mode-note").text(I18n.t("This runs the analysis first before anything is compressed."));
			$("#Decompress_Mode .quick-mode-title").text(I18n.t("Decompress"));
			$("#Decompress_Mode .quick-mode-note").text(I18n.t("Normally, you don't have to decompress any directories."));
			$("#Decompress_Mode_Message").html(I18n.t(
				"However, if you stumble into an issue with a certain program, you can choose a directory to be decompressed. It would also be appreciated if you let the program maintainer know about it by opening an {link}. Tick the checkbox below to add the decompressed folder to exclusions.",
				{link: '<a href="' + ISSUES_URL + '">' + I18n.t("Issue") + "</a>"}
			));
			$("#Decompress_Add_Exclusion_Label").text(I18n.t("Exclude this folder from being compressed in the future"));
			$("#Decompress_Add_Exclusion_Help").text(I18n.t("The folder is added to Excluded folders."));
			$("#Decompress_CompactOS_Label").text(I18n.t("Windows binaries (CompactOS)"));
			$("#Button_CompactOS_Undo").text(I18n.t("Undo CompactOS"));
			$("#Decompress_CompactOS_Help").text(I18n.t("Re-expands the Windows system binaries that CompactOS compressed."));
			$("#Button_Decompress_Start").text(I18n.t("Choose a folder"));
			$("#Button_Decompress_Cancel").text(I18n.t("Cancel"));
			$("#Button_Quick_Start").text(I18n.t("Start quick analysis"));
			$("#Button_Quick_Cancel").text(I18n.t("Cancel"));
			$("#Quick_CompactOS_Label").text(I18n.t("Compress Windows binaries (CompactOS)"));
			$("#Quick_CompactOS_Help").text(I18n.t("This will compress Windows system binaries to save additional space."));
			$("#Button_Pause").text("⏸️ " + I18n.t("Pause"));
			$("#Button_Resume").text("▶️ " + I18n.t("Resume"));
			$("#Button_Stop").text("⏹️ " + I18n.t("Stop"));
			$("#Button_Analyse").text("🔍 " + I18n.t("Analyse"));
			$("#Button_Compress").text("🗜 " + I18n.t("Compress"));
			$("#Defender_Notice").text(I18n.t("Real-time antivirus (e.g. Windows Defender) rescans every read and every compressed file and can halve speed. Consider temporarily excluding target folders on first runs."));
			$("#Current_Directory_Header_Text").text(I18n.t("Current Directory"));
			$("#Current_Directory_Name").text(I18n.t("Waiting for analysis..."));
			$("#Estimate_Recovery_Label, #Current_Estimate_Recovery_Label").text(I18n.t("will be recovered"));
			$("#Space_Saved_Label").text(I18n.t("can be compressed in total"));
			$("#Compressed_Size_Label").text(I18n.t("already compressed"));
			$("#Compressible_Size_Label").text(I18n.t("are compressible"));
			$("#Skipped_Size_Label").text(I18n.t("excluded"));
			$("#Quick_Estimate .total-card .estimate-card-title").text(I18n.t("Total"));
			$("#Current_Disk_Line strong, #Current_Directory_Disk_Line strong").text(I18n.t("Currently on-disk:"));
			$("#Placeholder_0B_1, #Placeholder_0B_2, #Placeholder_0B_3, #Placeholder_0B_4, #Placeholder_0B_5, #Placeholder_0B_6, #Placeholder_0B_7, #Placeholder_0B_8, #Placeholder_0B_9, #Placeholder_0B_10, #Placeholder_0B_11").text(I18n.t("0 B"));
			$("#Settings .settings-title").text(I18n.t("Compression settings"));
			$("#Settings .settings-note").text(I18n.t("These options decide how aggressively Trash Compactor searches for savings and how it behaves on slower drives."));
			$("#Button_Reset").text(I18n.t("Reset to recommended"));
			$("label[for='Min_Savings']").text(I18n.t("Minimum savings"));
			$("#Settings .setting-item").eq(0).find(".setting-help").text(I18n.t("Only files that can save at least this much space will be compressed. Higher values are more selective and faster; lower values squeeze out more space."));
			$("label[for='No_LZX'] .setting-label").text(I18n.t("Disable LZX compression"));
			$("label[for='Force_LZX'] .setting-label").text(I18n.t("Force LZX compression"));
			$("#Force_LZX_Help").text(I18n.t("Runs LZX compression even when the startup benchmark says this system is too slow for it. Leave it off to accept the benchmark."));
			default_lzx_help = I18n.t("Skips the strongest compression method, which can speed things up on systems where LZX would be too slow. Leave it enabled if you want the best balance of speed and savings.");
			$("#No_LZX_Help").text(default_lzx_help).removeClass("warning");
			$("label[for='Single_Worker'] .setting-label").text(I18n.t("Slow HDD mode"));
			$("label[for='Single_Worker'] + .setting-help").text(I18n.t("Limits the app to one worker at a time for older hard drives and noisy storage setups. On SSDs and modern drives, leaving it off usually gives better throughput."));
			$("label[for='SI_Units']").text(I18n.t("Units"));
			$("#SI_Units option[value='I']").text(I18n.t("Binary (MiB)"));
			$("#SI_Units option[value='D']").text(I18n.t("Decimal (MB)"));
			$("#Units_Help").text(I18n.t("Chooses how file sizes are displayed in the interface. This changes the labels you see, but not the compression results themselves."));
			$("#Exclusions_Label").text(I18n.t("Excluded folders"));
			$("#Exclusions_Help").text(I18n.t("Folders in this list are never scanned or compressed. Protected system folders cannot be removed."));
			$("#Exclusions_Empty").text(I18n.t("No excluded folders"));
			$("#Button_Exclusion_Add").text(I18n.t("Add folder"));
			$("#About p strong").text(I18n.t("Where we're going, we don't need backups!"));
			$("#About p:nth-of-type(2)").html(I18n.t("Report problems to:") + " <a href=\"https://github.com/me-when-the-uh/trash-compactor\">https://github.com/me-when-the-uh/trash-compactor</a>.");
			$("#About_Description").text(I18n.t("A (hopefully) easy-to-use graphical interface for Windows NTFS compression using entropy-based heuristics."));
			$("#About_Rarely_Change").text(I18n.t("For use with files and programs that rarely change. Any change to a file undoes the compression for that file, and a periodic re-run keeps the folder compact."));
			$("#About_Exclusions").text(I18n.t("If an application misbehaves after compression, add its folder under Excluded folders in Settings. Database files and DirectStorage games (dstorage.dll) are skipped automatically."));
			$("#About p:nth-of-type(7)").text(I18n.t("Vibe-coded in Python and with Rust duct-taped to this hackjob."));
			$("#About p:nth-of-type(8)").html(I18n.t("GUI adapted from") + " <a href=\"https://github.com/Freaky/Compactor\">Compactor</a>");
		},

		boot: function() {
			Gui.localize();
			$(document).on("click", "a[href]", function(e) {
				e.preventDefault();
				Action.open_url($(this).attr("href"));
				return false;
			});

			$("#Settings input, #Settings select").on("change input", function(event) {
				if (event.target && (event.target.id === "No_LZX" || event.target.id === "Force_LZX")) {
					Gui.render_summaries();
				}
				Gui.schedule_config_save();
			});

			$("#Button_Reset").on("click", function() {
				Action.reset_config();
			});

			$("#Button_Exclusion_Add").on("click", function() {
				Action.add_exclusion();
			});

			$(document).on("keydown", function(e) {
				if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === "a" || e.key === "A")) {
					e.preventDefault();
					Gui.analyse();
					return;
				}
				if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key === "Enter") {
					e.preventDefault();
					if (!$("#Button_Compress").is(":hidden") && !$("#Button_Compress").prop("disabled")) {
						Action.start_compression();
					}
					return;
				}
				if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === "q" || e.key === "Q")) {
					e.preventDefault();
					Action.quick_compression();
					return;
				}
				if (e.key === "Escape" && Gui.is_busy()) {
					e.preventDefault();
					Action.stop();
				}
			});

			Gui.apply_boot_config();
			Gui.request_initial_config();
		},

		queue_status: function(status, pct, quick_history, final, decompressing) {
			status_queue = {
				status: status,
				pct: pct,
				quick_history: !!quick_history,
				final: !!final,
				decompressing: !!decompressing
			};
			schedule_flush();
		},

		queue_folder_summary: function(data) {
			var directory = data.directory || "";
			var scope = data.scope || "";
			var summary = data.info || data;
			var payload = {
				data: summary,
				directory: directory
			};

			if (scope === "total") {
				total_summary_queue = payload;
			} else if (scope === "directory") {
				directory_summary_pending.push(payload);
			} else if (scope === "current") {
				current_summary_queue = payload;
			} else {
				current_summary_queue = payload;
				total_summary_queue = payload;
			}
			schedule_flush();
		},

		is_busy: function() {
			return $("#Button_Stop").is(":visible");
		},

		in_quick_history_mode: function() {
			return quick_history_mode && !Gui.is_busy();
		},

		exit_quick_history_mode: function() {
			quick_history_mode = false;
			directory_summary_history = [];
			directory_summary_index = 0;
			Gui.update_directory_navigation();
		},

		analyse: function() {
			if (Gui.is_busy()) {
				return;
			}
			Gui.exit_quick_history_mode();
			Action.analyse();
		},

		page: function(page) {
			$("nav button").removeClass("active");
			$("#Button_Page_" + page).addClass("active");
			$("section.page").hide();
			$("#" + page).show();
			if (page === "Settings") {
				Action.get_exclusions();
			}
		},

		render_exclusions: function(paths) {
			var list = $("#Exclusions_List");
			var empty = $("#Exclusions_Empty");
			list.empty();
			if (!paths || !paths.length) {
				empty.show();
				return;
			}
			empty.hide();
			paths.forEach(function(path) {
				var item = $("<li></li>");
				item.append($("<span class=\"exclusion-path\"></span>").text(path).attr("title", path));
				item.append(
					$("<button type=\"button\" class=\"exclusion-remove\"></button>")
						.text(I18n.t("Remove"))
						.on("click", function() {
							Action.remove_exclusion(path);
						})
				);
				list.append(item);
			});
		},

		set_decimal: function(dec) {
			var field = $("#SI_Units");
			if (dec) {
				field.val("D");
				Util.bytes_to_human = Util.bytes_to_human_dec;
			} else {
				field.val("I");
				Util.bytes_to_human = Util.bytes_to_human_bin;
			}
		},

		set_checkbox: function(id, val) {
                        $("#" + id).prop("checked", !!val);
                },

		get_config_payload: function() {
			return {
				decimal: $("#SI_Units").val() == "D",
				min_savings: parseFloat($("#Min_Savings").val()),
				no_lzx: $("#No_LZX").is(":checked"),
				force_lzx: $("#Force_LZX").is(":checked"),
				single_worker: $("#Single_Worker").is(":checked")
			};
		},

		schedule_config_save: function() {
			if (ignore_config_changes) {
				return;
			}

			if (config_save_timer) {
				clearTimeout(config_save_timer);
			}

			config_save_timer = setTimeout(function() {
				config_save_timer = null;
				var payload = Gui.get_config_payload();
				if (isNaN(payload.min_savings)) {
					return;
				}
				if (last_saved_config && JSON.stringify(payload) === JSON.stringify(last_saved_config)) {
					return;
				}
				last_saved_config = payload;
				Action.save_config(payload);
			}, 120);
		},

		begin_decompression: function() {
			decompress_active = true;
		},

		show_decompress_mode: function() {
			Gui.hide_quick_mode();
			$("#Decompress_Add_Exclusion").prop("checked", true);
			Gui.apply_compactos_availability({
				available: administrator,
				container: "#Decompress_CompactOS_Container",
				control: "#Button_CompactOS_Undo",
				help: "#Decompress_CompactOS_Help",
				help_text: "Re-expands the Windows system binaries that CompactOS compressed."
			});
			$("#Decompress_Mode").show();
		},

		hide_decompress_mode: function() {
			$("#Decompress_Mode").hide();
		},

		show_quick_mode: function(directories, allow_compactos) {
			var list = $("#Quick_Mode_Targets");
			var message = $("#Quick_Mode_Message");
			var startButton = $("#Button_Quick_Start");
			var note;

			list.empty();
			if (directories && directories.length) {
				directories.forEach(function(directory) {
					list.append($("<li></li>").text(directory));
				});
				note = I18n.t("The program will analyse {count} folders for compressibility.", {count: directories.length});
				startButton.prop("disabled", false);
			} else {
				note = I18n.t("No default quick-analysis targets were found on this system.");
				startButton.prop("disabled", true);
			}

			if (allow_compactos) {
				note += " " + I18n.t("Administrator privileges are available, but they are not necessary for analysing folders.");
			}

			Gui.apply_compactos_availability({
				available: allow_compactos,
				container: "#Quick_CompactOS_Container",
				control: "#Quick_CompactOS",
				help: "#Quick_CompactOS_Help",
				help_text: "This will compress Windows system binaries to save additional space.",
				show_saved: true
			});

			message.text(note);

			Gui.hide_decompress_mode();
			$("#Quick_Mode").show();
		},

		apply_compactos_availability: function(options) {
			var container = $(options.container);
			var control = $(options.control);
			var help = $(options.help);
			var available = !!options.available;

			container.show().toggleClass("unavailable", !available);
			control.prop("disabled", !available);
			if (control.is("input")) {
				control.prop("checked", false);
			}
			if (available) {
				var helpText = I18n.t(options.help_text);
				if (options.show_saved && last_compactos_saved > 0) {
					helpText += " " + Gui._saved_note(last_compactos_saved);
				}
				help.text(helpText).removeClass("warning");
			} else {
				help.text(I18n.t("Re-run this application with administrator privileges to use this feature")).addClass("warning");
			}
		},

		hide_quick_mode: function() {
			$("#Quick_Mode").hide();
			$("#Quick_Mode_Targets").empty();
			$("#Quick_Mode_Message").text("");
			$("#Button_Quick_Start").prop("disabled", false);
		},

		set_min_savings: function(min_savings) {
				$("#Min_Savings").val(min_savings != null ? min_savings : 15);
		},

		set_folder: function(folder) {
			var button = $("#Button_Folder");
			button.text(folder);
			button.attr("title", folder);

			Gui.scanning();
		},

		set_progress: function(pct, final, decompressing) {
			var track = $("#Activity_Progress");
			var fill = $("#Activity_Progress_Fill");
			track.removeClass("indeterminate complete");
			track.toggleClass("decompressing", !!decompressing);

			if (pct == null || pct < 0) {
				track.addClass("indeterminate");
				fill.css("width", "");
				track.attr("aria-valuenow", "");
				return;
			}

			var clamped = Math.max(0, Math.min(100, pct));
			fill.css("width", clamped + "%");
			track.attr("aria-valuenow", String(Math.round(clamped)));
			if (!decompressing && clamped >= 100 && final) {
				track.addClass("complete");
			}
		},

		set_status: function(status, pct, final, decompressing) {
			if (decompressing) {
				decompress_active = true;
				$("#Analysis").hide();
			}
			$("#Activity_Text").text(status);
			Gui.set_progress(pct, final, decompressing);
		},

		scanning: function() {
			Gui.reset_folder_summary();
			Gui.hide_quick_mode();
			Gui.hide_decompress_mode();
			$("#Activity").show();
			if (decompress_active) {
				$("#Analysis").hide();
			} else {
				$("#Analysis").show();
			}
			Gui.set_progress(-1);

			$("#Button_Pause").show();
			$("#Button_Resume").hide();
			$("#Button_Stop").show();
			$("#Button_Analyse").hide();
			$("#Button_Compress").hide();
			$("#Command").show();
		},

		compacting: function() {
			Gui.hide_quick_mode();
			Gui.hide_decompress_mode();
			$("#Button_Pause").show();
			$("#Button_Resume").hide();
			$("#Button_Stop").show();
			$("#Button_Analyse").hide();
			$("#Button_Compress").hide();
		},

		paused: function() {
			$("#Button_Pause").hide();
			$("#Button_Resume").show();
		},

		resumed: function() {
			$("#Button_Pause").show();
			$("#Button_Resume").hide();
		},

		stopped: function() {
			_flush_queued_updates();
			Gui.hide_quick_mode();
			Gui.hide_decompress_mode();
			decompress_active = false;
			$("#Activity").hide();
			Gui.scanned();
		},

		scanned: function() {
			Gui.hide_quick_mode();
			Gui.hide_decompress_mode();
			$("#Button_Pause").hide();
			$("#Button_Resume").hide();
			$("#Button_Stop").hide();
			$("#Button_Analyse").show();
			$("#Analysis").show();
			if (total_analysis_timing) {
				Gui.set_analysis_timing(total_analysis_timing, last_lz4_certain_files);
			}

			if ($("#File_Count_Compressible").text() != "0") {
				$("#Button_Compress").show();
			} else {
				$("#Button_Compress").hide();
			}
		},

		reset_folder_summary: function() {
			total_analysis_timing = null;
			last_lz4_certain_files = 0;
			$("#Analysis_Timing").text("");
			current_summary_queue = null;
			total_summary_queue = null;
			directory_summary_pending = [];
			directory_summary_history = [];
			current_summary_state = null;
			total_summary_state = null;
			current_summary_directory = "";
			total_summary_directory = "";
			directory_summary_index = 0;
			quick_history_mode = false;
			$("#DirectStorage_Notice").hide().text("");
			Gui.set_folder_summary(_empty_summary());
			Gui.set_current_folder_summary(_empty_summary(), "");
		},

		render_summaries: function() {
			var current = current_summary_state || total_summary_state || _empty_summary();
			var total = total_summary_state || current_summary_state || current;
			if (quick_history_mode && directory_summary_history.length) {
				var selected = directory_summary_history[Math.max(0, Math.min(directory_summary_index, directory_summary_history.length - 1))];
				current = selected.data;
				current_summary_directory = selected.directory || current_summary_directory;
				Gui.update_directory_navigation();
			}

			Gui.set_folder_summary(total);
			Gui.set_current_folder_summary(current, current_summary_directory || total_summary_directory || "");
		},

		update_directory_navigation: function() {
			var nav = $("#Current_Directory_Nav");
			var label = $("#Current_Directory_Header_Text");
			var prev = $("#Directory_Prev");
			var next = $("#Directory_Next");
			var position = $("#Directory_Position");

			if (!quick_history_mode || !directory_summary_history.length) {
				nav.hide();
				label.show();
				return;
			}

			label.hide();
			nav.show();
			prev.prop("disabled", directory_summary_index <= 0);
			next.prop("disabled", directory_summary_index >= directory_summary_history.length - 1);
			position.text(I18n.t("{index} / {total}", {
				index: directory_summary_index + 1,
				total: directory_summary_history.length
			}));
		},

		previous_directory: function() {
			if (!quick_history_mode || directory_summary_index <= 0) {
				return;
			}
			directory_summary_index -= 1;
			Gui.render_summaries();
		},

		next_directory: function() {
			if (!quick_history_mode || directory_summary_index >= directory_summary_history.length - 1) {
				return;
			}
			directory_summary_index += 1;
			Gui.render_summaries();
		},

		set_analysis_timing: function(timing, lz4CertainFiles) {
			if (timing) {
				total_analysis_timing = timing;
				if (lz4CertainFiles != null) {
					last_lz4_certain_files = lz4CertainFiles;
				}
			} else if (!total_analysis_timing) {
				$("#Analysis_Timing").text("");
				return;
			}

			timing = timing || total_analysis_timing;
			lz4CertainFiles = lz4CertainFiles != null ? lz4CertainFiles : last_lz4_certain_files;

			var scanSeconds = timing.scan_seconds;
			if (scanSeconds == null) {
				scanSeconds = timing.combined_scan_seconds || timing.walk_seconds || 0;
			}
			var totalSeconds = timing.total_seconds;
			if (totalSeconds == null) {
				totalSeconds = scanSeconds + (timing.entropy_seconds || 0);
			}

			var timingText = I18n.t(
				"Scan {scan_seconds}s @ {scan_rate} files/s",
				{
					scan_seconds: Util.format_number(scanSeconds, 1),
					scan_rate: Util.format_number(timing.scan_rate || 0, 0)
				}
			);
			if (timing.entropy_seconds > 0) {
				timingText += "\n" + I18n.t(
					"Entropy {entropy_seconds}s @ {entropy_rate} dirs/s",
					{
						entropy_seconds: Util.format_number(timing.entropy_seconds || 0, 1),
						entropy_rate: Util.format_number(timing.entropy_rate || 0, 0)
					}
				);
			}
			timingText += "\n" + I18n.t(
				"Total {total_seconds}s",
				{total_seconds: Util.format_number(totalSeconds, 1)}
			);
			$("#Analysis_Timing").text(timingText);
		},

		set_folder_summary: function(data) {
			var m = _summary_metrics(data);
			var isAnalysis = m.isAnalysis;
			var logicalSize = m.logicalSize;
			var currentOnDisk = m.currentOnDisk;
			var currentDisplaySize = isAnalysis ? m.projectedOnDisk : currentOnDisk;
			var savedPct = m.savedPct;
			var minSavingsPct = m.minSavingsPct;
			var savingsRatio = m.savingsRatio;

			$("#Size_Logical").text(Util.bytes_to_human(data.logical_size));
			$("#Size_Physical").text(Util.bytes_to_human(currentDisplaySize));
			$("#Estimate_From").text(Util.bytes_to_human(logicalSize));
			$("#Estimate_To").text(Util.bytes_to_human(currentDisplaySize));
			$("#Estimate_Current_On_Disk").text(Util.bytes_to_human(currentOnDisk));
			$("#Estimate_Recovery").text(Util.format_number(savedPct, 1) + "%");
			$("#Estimate_Recovery_Label").text(isAnalysis ? I18n.t("will be recovered") : I18n.t("has been recovered"));

			_apply_estimate_tone($("#Estimate_To"), $("#Estimate_Recovery"), savedPct, minSavingsPct, savingsRatio);

			if (data.logical_size > 0) {
				var ratio = (currentDisplaySize / data.logical_size);
				$("#Compress_Ratio").text(Util.format_number(ratio, 2));
			} else {
				$("#Compress_Ratio").text("1.00");
			}

			if (data.logical_size > 0) {
				var total = data.logical_size;
				var compressedPhysical = data.compressed && data.compressed.physical_size ? data.compressed.physical_size : 0;
				var compressiblePhysical = m.override && m.override.compressible_physical_size != null ? m.override.compressible_physical_size : (data.compressible && data.compressible.physical_size ? data.compressible.physical_size : 0);
				var skippedPhysical = data.skipped && data.skipped.physical_size ? data.skipped.physical_size : 0;

				$("#Compressed_Size").text(Util.bytes_to_human(compressedPhysical));
				$("#Compressible_Size").text(Util.bytes_to_human(compressiblePhysical));
				$("#Skipped_Size").text(Util.bytes_to_human(skippedPhysical));

				document.getElementById("Breakdown_Compressed").style.width = "" + (100 * compressedPhysical / total).toFixed(2) + "%";
				document.getElementById("Breakdown_Compressible").style.width = "" + (100 * compressiblePhysical / total).toFixed(2) + "%";
				document.getElementById("Breakdown_Skipped").style.width = "" + (100 * skippedPhysical / total).toFixed(2) + "%";
			}

			var potentialSavings = m.override && m.override.potential_savings_bytes != null ? m.override.potential_savings_bytes : data.potential_savings_bytes;
			if (potentialSavings === undefined || potentialSavings === null) {
				potentialSavings = Math.max(0, (data.logical_size || 0) - (data.physical_size || 0));
			}

			if (isAnalysis) {
				$("#Space_Saved").text(Util.bytes_to_human(potentialSavings));
			} else {
				$("#Space_Saved").text(Util.bytes_to_human(Math.max(0, (data.logical_size || 0) - currentOnDisk)));
			}

			$("#Space_Saved_Label").text(isAnalysis ? I18n.t("can be compressed in total") : I18n.t("has been compressed in total"));
			$("#Space_Saved_Down_To").text(I18n.t("down to"));
			$("#Compressed_Size_Label").text(isAnalysis ? I18n.t("already compressed") : I18n.t("already compressed before run"));
			$("#File_Count_Compressed_Label, #File_Count_Compressible_Label, #File_Count_Skipped_Label").text(I18n.t("files"));
			$("#Compressible_Size_Label").text(isAnalysis ? I18n.t("are compressible") : I18n.t("compressed in this run"));
			$("#Skipped_Size_Label").text(I18n.t("excluded"));

			Gui.set_analysis_timing(
				data.analysis_timing,
				data.lz4_certain_incompressible_files || 0
			);

			$("#File_Count_Compressed").text(Util.format_number(data.compressed.count, 0));
			$("#File_Count_Compressible").text(Util.format_number(data.compressible.count, 0));
			$("#File_Count_Skipped").text(Util.format_number(data.skipped.count, 0));

			var dsSkips = data.directstorage_skips || [];
			var dsNotice = $("#DirectStorage_Notice");
			if (dsSkips.length) {
				var items = [];
				for (var i = 0; i < dsSkips.length; i++) {
					var skip = dsSkips[i];
					var display = skip.display_path || skip.relative_path || skip.path || "";
					var full = skip.path || display;
					var line = '<li><span class="ds-skip-name">' + Util.escape_html(display) + "</span>";
					if (full && full !== display) {
						line += '<span class="ds-skip-path">' + Util.escape_html(full) + "</span>";
					}
					line += "</li>";
					items.push(line);
				}
				dsNotice.html(
					"<p>" + Util.escape_html(I18n.t("DirectStorage games were skipped. compact.exe compression breaks BypassIO (the fast I/O path those titles use).")) + "</p>"
					+ '<p class="ds-skip-heading">' + Util.escape_html(I18n.t("Skipped directories:")) + "</p>"
					+ '<ul class="ds-skip-list">' + items.join("") + "</ul>"
				).show();
			} else {
				dsNotice.hide().empty();
			}
		},

		set_current_folder_summary: function(data, directory) {
			var m = _summary_metrics(data);
			var isAnalysis = m.isAnalysis;
			var projectedOnDisk = m.projectedOnDisk;
			var currentOnDisk = m.currentOnDisk;

			$("#Current_Directory_Name").text(directory || I18n.t("Current Directory"));
			Gui.update_directory_navigation();
			$("#Current_Estimate_From").text(Util.bytes_to_human(m.logicalSize));
			$("#Current_Estimate_To").text(Util.bytes_to_human(isAnalysis ? projectedOnDisk : currentOnDisk));
			$("#Current_Estimate_Current_On_Disk").text(Util.bytes_to_human(currentOnDisk));
			$("#Current_Estimate_Recovery").text(Util.format_number(m.savedPct, 1) + "%");
			$("#Current_Estimate_Recovery_Label").text(isAnalysis ? I18n.t("will be recovered") : I18n.t("has been recovered"));

			_apply_estimate_tone($("#Current_Estimate_To"), $("#Current_Estimate_Recovery"), m.savedPct, m.minSavingsPct, m.savingsRatio);
		},

		show_warning: function(title, message) {
			alert(title + "\n\n" + message);
		},

		set_compactos_indicator: function(active, text, done, savedBytes, decompress) {
			compactos_active = active && !done;
			var indicator = $("#CompactOS_Indicator");
			var indicatorText = $("#CompactOS_Indicator_Text");
			var icon = indicator.find(".compactos-icon");
			if (active) {
				Gui._reserve_compactos_size(indicator, indicatorText, icon);
				indicator.removeClass("stopped");
				if (done) {
					indicator.addClass("done");
					var base = text || I18n.t("Done compressing Windows binaries.");
					if (savedBytes > 0 && !decompress) {
						base += " " + Gui._saved_note(savedBytes);
						last_compactos_saved = savedBytes;
					}
					indicatorText.text(base);
					icon.text("✓");
				} else if (text && /fail|error/i.test(text)) {
					indicator.removeClass("done").addClass("stopped");
					icon.text("!");
				} else {
					indicator.removeClass("done");
					indicatorText.text(text || I18n.t("Compressing Windows binaries..."));
					icon.text("");
				}
				indicator.show();
			} else {
				indicator.hide().removeClass("done stopped");
				icon.text("");
			}
		},

		_saved_note: function(savedBytes) {
			return I18n.t("Saved {size}").replace("{size}", Util.bytes_to_human(savedBytes));
		},

		_reserve_compactos_size: function($ind, $txt, $icon) {
			if ($ind.data("sized")) return;
			var probe = $ind.clone().css({
				display: "inline-flex", visibility: "hidden",
				position: "absolute", left: "-9999px"
			}).appendTo("body");
			var pTxt = probe.find(".compactos-text");
			var pIcon = probe.find(".compactos-icon");
			var maxW = 0;
			[
				{t: I18n.t("Compressing Windows binaries..."), d: false},
				{t: I18n.t("Done compressing Windows binaries."), d: true},
				{t: I18n.t("Done compressing Windows binaries.") + " " + I18n.t("Saved {size}").replace("{size}", Util.bytes_to_human(20.51 * 1024 * 1024 * 1024)), d: true}
			].forEach(function(c) {
				probe.toggleClass("done", c.d);
				pTxt.text(c.t);
				pIcon.text(c.d ? "✓" : "");
				void probe[0].offsetWidth;
				var w = probe[0].scrollWidth;
				if (w > maxW) maxW = w;
			});
			probe.remove();
			if (maxW > 80) $ind.css("min-width", maxW + "px");
			$ind.data("sized", true);
		}
	};
})();

$(document).ready(Gui.boot);

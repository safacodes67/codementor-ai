import { loadPyodide } from "pyodide";

let pyodideInstance = null;

self.onmessage = async (event) => {
  const { code, id, stdin = "", debug = false } = event.data;

  let output = "";
  let errors = "";

  try {
    if (!pyodideInstance) {
      pyodideInstance = await loadPyodide();
    }

    pyodideInstance.setStdout({
      batched: (text) => {
        output += text;
      },
    });

    pyodideInstance.setStderr({
      batched: (text) => {
        errors += text;
      },
    });

    // Program Input values are supplied one line at a time.
    let inputText = String(stdin ?? "").replace(/\r\n/g, "\n");
    const inputLines = inputText.length ? inputText.split("\n") : [];
    if (inputText.endsWith("\n")) inputLines.pop();
    let inputIndex = 0;

    pyodideInstance.setStdin({
      stdin: () => {
        if (inputIndex >= inputLines.length) return undefined;
        return inputLines[inputIndex++];
      },
      isatty: false,
    });

    self.postMessage({ id, ready: true });

    await pyodideInstance.loadPackagesFromImports(code);

    if (!debug) {
      await pyodideInstance.runPythonAsync(code);
      self.postMessage({ id, success: true, output, errors });
      return;
    }

    // Trace only the user's code and save a snapshot of variables per executed line.
    pyodideInstance.globals.set("__cm_user_code", code);

    const debuggerRunner = `
import sys
import json
import traceback

_cm_steps = []
_cm_error = ""
_cm_globals = {"__name__": "__main__"}


def _cm_trace(frame, event, arg):
    if event == "line" and frame.f_code.co_filename == "<codementor-user-code>":
        if len(_cm_steps) < 3000:
            _cm_vars = {}
            for _cm_name, _cm_value in frame.f_locals.items():
                if not _cm_name.startswith("__"):
                    try:
                        _cm_repr = repr(_cm_value)
                    except Exception:
                        _cm_repr = "<unavailable>"
                    if len(_cm_repr) > 300:
                        _cm_repr = _cm_repr[:297] + "..."
                    _cm_vars[_cm_name] = _cm_repr
            _cm_steps.append({"line": frame.f_lineno, "variables": _cm_vars})
    return _cm_trace


sys.settrace(_cm_trace)
try:
    exec(compile(__cm_user_code, "<codementor-user-code>", "exec"), _cm_globals, _cm_globals)
except Exception:
    _cm_error = traceback.format_exc()
finally:
    sys.settrace(None)

_cm_trace_json = json.dumps(_cm_steps)
_cm_trace_error = _cm_error
`;

    await pyodideInstance.runPythonAsync(debuggerRunner);

    const debugStepsJson = pyodideInstance.globals.get("_cm_trace_json");
    const debugError = pyodideInstance.globals.get("_cm_trace_error") || "";
    let debugSteps = [];

    try {
      debugSteps = JSON.parse(debugStepsJson || "[]");
    } catch (parseError) {
      errors += `\nCould not read debugger trace: ${parseError.message}`;
    }

    pyodideInstance.globals.delete("__cm_user_code");
    pyodideInstance.globals.delete("_cm_trace_json");
    pyodideInstance.globals.delete("_cm_trace_error");

    self.postMessage({
      id,
      debugMode: true,
      success: !debugError,
      output,
      errors,
      debugSteps,
      debugError,
    });
  } catch (error) {
    self.postMessage({
      id,
      debugMode: Boolean(debug),
      success: false,
      output,
      errors: error?.message || String(error),
      debugSteps: [],
      debugError: error?.message || String(error),
    });
  }
};

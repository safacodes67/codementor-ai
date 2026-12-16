import { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";

import {
  Play, Bug, Sparkles, Wrench, ClipboardPaste,
  Trash2, Copy, Code2, Terminal, History,
  CheckCircle2, AlertCircle, Loader2, BookOpen,
  ChevronDown, FileCode2
} from "lucide-react";

import "./App.css";


const API = "https://codementorai-1bp4.onrender.com";

const starterCode = `# Welcome to CodeMentor AI!

numbers = [1, 2, 3, 4]

print("Welcome to Python!")
print(numbers[5])
`;

const examples = {
  "Hello World": `print("Hello, World!")`,
  "List Error": `numbers = [1, 2, 3, 4]\nprint(numbers[5])`,
  "Division Error": `a = 10\nb = 0\nprint(a / b)`,
  "Syntax Error": `def greet(name)\n    print("Hello", name)`,
  "Loop": `for i in range(1, 6):\n    print("Number:", i)`,
  "Functions": `def add(a, b):\n    return a + b\n\nprint(add(10, 20))`
};

function App() {
  const [code, setCode] = useState(starterCode);
  const [output, setOutput] = useState(
    "Your program output will appear here."
  );

  // Values supplied to Python input() calls.
  const [programInput, setProgramInput] = useState("");

  const [issues, setIssues] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [explanation, setExplanation] = useState("");
  const [correction, setCorrection] = useState(null);

  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("analysis");
  const [status, setStatus] = useState("Ready");

  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("codementor-history") || "[]"
      );
    } catch {
      return [];
    }
  });

  const [showHistory, setShowHistory] = useState(false);
  // AI CODE GENERATOR
  const [generatorPrompt, setGeneratorPrompt] = useState("");
  const [generatedResult, setGeneratedResult] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [generatorError, setGeneratorError] = useState("");

  // AI CODE REVIEWER
  const [reviewResult, setReviewResult] = useState(null);
  const [reviewing, setReviewing] = useState(false);

  // AI COMPLEXITY ANALYZER
  const [complexityResult, setComplexityResult] = useState(null);
  const [analyzingComplexity, setAnalyzingComplexity] = useState(false);

  // AI TEST CASE GENERATOR
  const [testCaseResult, setTestCaseResult] = useState(null);
  const [generatingTestCases, setGeneratingTestCases] = useState(false);

  // VISUAL PYTHON DEBUGGER
  const [debugSteps, setDebugSteps] = useState([]);
  const [debugIndex, setDebugIndex] = useState(0);
  const [debugError, setDebugError] = useState("");
  const [debugging, setDebugging] = useState(false);
  const editorRef = useRef(null);
  const debugDecorationsRef = useRef([]);

  const workerRef = useRef(null);
  const timerRef = useRef(null);
  const requestId = useRef(0);
  const pendingRef = useRef(null);

  // PYTHON WORKER SETUP

  function createWorker() {
    workerRef.current?.terminate();

    workerRef.current = new Worker(
      new URL("./python.worker.js", import.meta.url),
      { type: "module" }
    );

    workerRef.current.onmessage = (event) => {
      if (event.data.id !== requestId.current) return;

      // Pyodide has finished initializing.
      // Now start the actual 5-second execution timer.

      if (event.data.ready) {
        clearTimeout(timerRef.current);

        timerRef.current = setTimeout(() => {
          workerRef.current?.terminate();
          createWorker();

          setOutput(
            "Execution stopped: 30-second time limit exceeded."
          );

          setStatus("Timed out");

          pendingRef.current?.resolve({
            success: false,
            timeout: true
          });

          pendingRef.current = null;

        }, 30000);

        return;
      }

      clearTimeout(timerRef.current);

      const result = event.data;

      if (result.debugMode) {
        const steps = Array.isArray(result.debugSteps) ? result.debugSteps : [];
        setDebugSteps(steps);
        setDebugIndex(0);
        setDebugError(result.debugError || "");
        setDebugging(false);
        setActiveTab("debugger");
        setOutput(
          [result.output, result.errors]
            .filter(Boolean)
            .join("\n") || "Visual debugging finished. Use Step Forward to inspect each line."
        );
        setStatus(steps.length ? `Debug trace ready · ${steps.length} steps` : "Debug trace completed");
        pendingRef.current?.resolve(result);
        pendingRef.current = null;
        return;
      }

      const resultOutput = event.data;

      setOutput(
        [resultOutput.output, resultOutput.errors]
          .filter(Boolean)
          .join("\n") ||
        (
          resultOutput.success
            ? "Program executed successfully. No output."
            : "Execution failed."
        )
      );

      setStatus(
        resultOutput.success
          ? "Executed successfully"
          : "Execution error"
      );

      pendingRef.current?.resolve(resultOutput);
      pendingRef.current = null;
    };

    workerRef.current.onerror = (event) => {
      clearTimeout(timerRef.current);

      setOutput("Worker error: " + event.message);
      setStatus("Execution failed");

      pendingRef.current?.resolve({
        success: false
      });

      pendingRef.current = null;
    };
  }

  useEffect(() => {
    createWorker();

    return () => {
      clearTimeout(timerRef.current);
      workerRef.current?.terminate();
    };
  }, []);

  // RUN PYTHON CODE

  async function runPython() {
    if (!code.trim()) {
      setStatus("Enter some Python code first");
      return;
    }

    if (pendingRef.current) {
      setStatus("Python is already running");
      return;
    }

    setOutput("Loading Python runtime...");
    setStatus("Initializing Python");

    const id = ++requestId.current;

    const promise = new Promise((resolve) => {
      pendingRef.current = { resolve };
    });

    workerRef.current.postMessage({
        code,
        id,
        stdin: programInput
      });

    // Maximum 30 seconds for initial startup.
    timerRef.current = setTimeout(() => {
      workerRef.current?.terminate();
      createWorker();

      setOutput(
        "Python runtime initialization timed out. Please try again."
      );

      setStatus("Initialization timeout");

      pendingRef.current?.resolve({
        success: false,
        timeout: true
      });

      pendingRef.current = null;

    }, 30000);

    await promise;
  }

  // VISUAL PYTHON DEBUGGER
  async function runVisualDebugger() {
    if (!code.trim()) {
      setStatus("Enter some Python code first");
      return;
    }

    if (pendingRef.current) {
      setStatus("Python is already running");
      return;
    }

    setDebugSteps([]);
    setDebugIndex(0);
    setDebugError("");
    setDebugging(true);
    setActiveTab("debugger");
    setOutput("Preparing visual debugging trace...");
    setStatus("Initializing visual debugger");

    const id = ++requestId.current;
    const promise = new Promise((resolve) => {
      pendingRef.current = { resolve };
    });

    workerRef.current.postMessage({
      code,
      id,
      stdin: programInput,
      debug: true
    });

    timerRef.current = setTimeout(() => {
      workerRef.current?.terminate();
      createWorker();
      setDebugging(false);
      setOutput("Visual debugging timed out. Check for an infinite loop or a program waiting for input.");
      setStatus("Debugger timed out");
      pendingRef.current?.resolve({ success: false, timeout: true });
      pendingRef.current = null;
    }, 30000);

    await promise;
  }

  function showDebugStep(nextIndex) {
    if (!debugSteps.length) return;
    const safeIndex = Math.max(0, Math.min(nextIndex, debugSteps.length - 1));
    setDebugIndex(safeIndex);
    const line = debugSteps[safeIndex]?.line;
    const editor = editorRef.current;
    if (editor && Number.isInteger(line)) {
      const model = editor.getModel();
      if (model) {
        debugDecorationsRef.current = editor.deltaDecorations(
          debugDecorationsRef.current,
          [{
            range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
            options: {
              isWholeLine: true,
              className: "codementor-debug-current-line",
              glyphMarginClassName: "codementor-debug-glyph"
            }
          }]
        );
        editor.revealLineInCenter(line);
      }
    }
  }

  useEffect(() => {
    if (debugSteps.length) showDebugStep(debugIndex);
  }, [debugSteps, debugIndex]);

  // SAVE CODING HISTORY

  function saveHistory(action) {
    const item = {
      id: Date.now(),
      code,
      action,
      date: new Date().toLocaleString()
    };

    setHistory((previous) => {
      const updated = [item, ...previous].slice(0, 30);

      localStorage.setItem(
        "codementor-history",
        JSON.stringify(updated)
      );

      return updated;
    });
  }

  // BASIC CODE ANALYSIS

  async function analyzeCode() {
    if (!code.trim()) {
      setStatus("Enter some Python code first");
      return;
    }

    setLoading(true);
    setActiveTab("analysis");
    setStatus("Checking Python code...");

    try {
      const response = await fetch(`${API}/analyze`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ code })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Analysis failed");
      }

      setAnalysis(data);
      setIssues(data.issues || []);
      setExplanation("");
      setCorrection(null);

      setStatus("Analysis completed");

      saveHistory("Analysis");

    } catch (error) {
      setStatus("Analysis failed");
      setOutput(
        error.message + "\nCheck that FastAPI is running."
      );
    } finally {
      setLoading(false);
    }
  }

  // AI EXPLANATION

  async function explainCode() {
    if (!code.trim()) {
      setStatus("Enter some Python code first");
      return;
    }

    setLoading(true);
    setActiveTab("explanation");
    setStatus("Generating explanation...");

    try {
      const response = await fetch(`${API}/explain`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ code })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Explanation failed");
      }

      setAnalysis(data.analysis);
      setIssues(data.analysis.issues || []);
      setExplanation(data.explanation || "No explanation available.");

      setStatus(
        data.ai_enabled
          ? "AI explanation ready"
          : "Local fallback explanation ready"
      );

      saveHistory("Explanation");

    } catch (error) {
      setStatus("Explanation failed");
      setOutput(error.message);
    } finally {
      setLoading(false);
    }
  }

  // AI CODE CORRECTION

  async function fixCode() {
    if (!code.trim()) {
      setStatus("Enter some Python code first");
      return;
    }

    setLoading(true);
    setActiveTab("correction");
    setStatus("Finding and correcting issues...");

    try {
      const response = await fetch(`${API}/fix`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ code })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Code correction failed");
      }

      setAnalysis(data.analysis);
      setIssues(data.analysis.issues || []);
      setCorrection(data.correction);

      setStatus("Suggested correction ready");

      saveHistory("Code Fix");

    } catch (error) {
      setStatus("Code correction unavailable");
      setOutput(error.message);
    } finally {
      setLoading(false);
    }
  }

  // APPLY CORRECTED CODE

  function applyCorrection() {
    if (!correction?.corrected_code) return;

    setCode(correction.corrected_code);

    setOutput(
      "Corrected code applied. Run it to verify the result."
    );

    setStatus("Correction applied");
    setCorrection(null);
    setAnalysis(null);
    setIssues([]);
    setExplanation("");
    setActiveTab("analysis");
  }

  // PASTE CODE

  async function pasteCode() {
    try {
      const text = await navigator.clipboard.readText();

      if (text) {
        setCode(text);
        setAnalysis(null);
        setIssues([]);
        setCorrection(null);
        setExplanation("");

        setStatus("Code pasted successfully");
      }
    } catch {
      setStatus(
        "Clipboard access denied. Use Ctrl + V inside the editor."
      );
    }
  }

  // LOAD SAMPLE PROGRAMS

  function loadExample(name) {
    if (!name || !examples[name]) return;

    setCode(examples[name]);

    setOutput("Example loaded. Click Run to execute.");

    setAnalysis(null);
    setIssues([]);
    setCorrection(null);
    setExplanation("");
  }

  // CLEAR EDITOR

  function clearCode() {
    setCode("");
    setOutput("Console cleared.");

    setAnalysis(null);
    setIssues([]);
    setExplanation("");
    setCorrection(null);

    setStatus("Editor cleared");
  }

  // COPY CODE

  async function copyCode(text) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied to clipboard");
    } catch {
      setStatus("Could not access clipboard");
    }
  }

  // GENERATE PYTHON CODE
async function generatePythonCode() {
  if (!generatorPrompt.trim()) {
    setGeneratorError("Please describe the Python program you want.");
    return;
  }

  setGenerating(true);
  setGeneratorError("");
  setGeneratedResult(null);
  setStatus("Generating Python code...");

  try {
    const response = await fetch(`${API}/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        description: generatorPrompt
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Code generation failed.");
    }

    setGeneratedResult(data);
    setStatus("Python code generated successfully");

  } catch (error) {
    setGeneratorError(error.message || "Could not connect to the AI service.");
    setStatus("Generation failed");
  } finally {
    setGenerating(false);
  }
}

// INSERT GENERATED CODE INTO MONACO
function insertGeneratedCode() {
  if (!generatedResult?.generated_code) return;

  setCode(generatedResult.generated_code);
  setOutput("AI-generated code inserted. Click Run Python to execute it.");

  setAnalysis(null);
  setIssues([]);
  setCorrection(null);
  setExplanation("");

  setStatus("Generated code inserted into editor");
}

  // AI CODE REVIEW
  async function runCodeReview() {
    if (!code.trim()) {
      setStatus("Enter some Python code first");
      return;
    }

    setReviewing(true);
    setReviewResult(null);
    setActiveTab("review");
    setStatus("Reviewing your Python code...");

    try {
      const response = await fetch(`${API}/review`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ code })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Code review failed.");
      }

      if (!data.review) {
        throw new Error("The review response was empty.");
      }

      setReviewResult(data.review);
      setStatus("AI code review completed");
      saveHistory("AI Code Review");

    } catch (error) {
      setStatus("Code review failed");
      setOutput(
        `${error.message || "Could not complete the AI review."}\nCheck that FastAPI and Gemini are available.`
      );
    } finally {
      setReviewing(false);
    }
  }

  function applyReviewedCode() {
    const improvedCode = reviewResult?.improved_code;

    if (!improvedCode) return;

    setCode(improvedCode);
    setOutput("AI-reviewed code inserted. Run it to verify the result.");
    setStatus("Reviewed code applied");
    setAnalysis(null);
    setIssues([]);
    setCorrection(null);
    setExplanation("");
    setReviewResult(null);
    setActiveTab("analysis");
  }

  // AI COMPLEXITY ANALYSIS
  async function runComplexityAnalysis() {
    if (!code.trim()) {
      setStatus("Enter some Python code first");
      return;
    }

    setAnalyzingComplexity(true);
    setComplexityResult(null);
    setActiveTab("complexity");
    setStatus("Analyzing time and space complexity...");

    try {
      const response = await fetch(`${API}/complexity`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ code })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Complexity analysis failed.");
      }

      if (!data.complexity) {
        throw new Error("The complexity analysis response was empty.");
      }

      setComplexityResult(data.complexity);
      setStatus("AI complexity analysis completed");
      saveHistory("AI Complexity Analysis");

    } catch (error) {
      setStatus("Complexity analysis failed");
      setOutput(
        `${error.message || "Could not analyze complexity."}\nCheck that FastAPI and Gemini are available.`
      );
    } finally {
      setAnalyzingComplexity(false);
    }
  }

  // AI TEST CASE GENERATOR
  async function generateTestCases() {
    if (!code.trim()) {
      setStatus("Enter some Python code first");
      return;
    }

    setGeneratingTestCases(true);
    setTestCaseResult(null);
    setActiveTab("testcases");
    setStatus("Generating test cases...");

    try {
      const response = await fetch(`${API}/test-cases`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ code })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Test case generation failed."
        );
      }

      // The backend returns the generated results inside test_generation.
      const generated = data.test_generation;

      if (
        !generated ||
        !Array.isArray(generated.test_cases)
      ) {
        throw new Error(
          "The test case response was empty or invalid."
        );
      }

      setTestCaseResult(generated);
      setStatus("AI test cases generated successfully");
      saveHistory("AI Test Case Generation");

    } catch (error) {
      setStatus("Test case generation failed");
      setOutput(
        `${error.message || "Could not generate test cases."}\nCheck that FastAPI and Gemini are available.`
      );

    } finally {
      setGeneratingTestCases(false);
    }
  }

  function applyOptimizedCode() {
    const optimizedCode = complexityResult?.optimized_code;

    if (!optimizedCode) return;

    setCode(optimizedCode);
    setOutput("Optimized code inserted. Run it and compare its behavior.");
    setStatus("Optimized code applied");
    setAnalysis(null);
    setIssues([]);
    setCorrection(null);
    setExplanation("");
    setReviewResult(null);
    setComplexityResult(null);
    setActiveTab("analysis");
  }

  return (
    <div className="app">

      {/* HEADER */}

      <header className="topbar">

        <div className="brand">

          <div className="brand-icon">
            <Code2 size={23} />
          </div>

          <div>
            <h1>
              CodeMentor <span>AI</span>
            </h1>
            <p>Learn. Debug. Improve.</p>
          </div>

        </div>

        <div className="top-actions">

          <span className="online">
            <span />
            Python Workspace
          </span>

          <button
            className="icon-button"
            onClick={() => setShowHistory(!showHistory)}
          >
            <History size={17} />
            History
          </button>

        </div>

      </header>

      {/* MAIN WORKSPACE */}

      <main className="workspace">

        {/* PYTHON EDITOR */}

        <section className="editor-panel panel">

          {/* AI CODE GENERATOR */}
          <div className="generator-panel">
            <div className="generator-title">
              <div>
                <Sparkles size={19} />
                <span>AI Code Generator</span>
              </div>
              <span className="ai-label">POWERED BY GEMINI</span>
            </div>

            <p className="generator-description">
              Describe what you want to build and let AI create your Python program.
            </p>

            <textarea
              className="generator-input"
              placeholder="Example: Create a student management system with options to add, view and search students."
              value={generatorPrompt}
              onChange={(event) => setGeneratorPrompt(event.target.value)}
              rows={3}
            />

            <button
              className="generate-button"
              onClick={generatePythonCode}
              disabled={generating || !generatorPrompt.trim()}
            >
              {generating ? (
                <>
                  <Loader2 size={16} className="spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  Generate Python Code
                </>
              )}
            </button>

            {generatorError && (
              <div className="generator-error" role="alert">
                <AlertCircle size={15} />
                <span>{generatorError}</span>
              </div>
            )}

            {generatedResult && (
              <div className="generated-result">
                <div className="generated-heading">
                  <h3>Generated Python Program</h3>
                  <button
                    className="icon-button small"
                    onClick={() => copyCode(generatedResult.generated_code)}
                  >
                    <Copy size={14} />
                    Copy
                  </button>
                </div>

                <pre className="generated-code"><code>{generatedResult.generated_code}</code></pre>

                {generatedResult.explanation && (
                  <div className="generated-explanation">
                    <h4>How it works</h4>
                    <p>{generatedResult.explanation}</p>
                  </div>
                )}

                {Array.isArray(generatedResult.features) && generatedResult.features.length > 0 && (
                  <div className="generated-features">
                    <h4>Features included</h4>
                    <ul>
                      {generatedResult.features.map((feature, index) => (
                        <li key={`${index}-${feature}`}>{feature}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {generatedResult.usage && (
                  <div className="generated-explanation">
                    <h4>How to use it</h4>
                    <p>{generatedResult.usage}</p>
                  </div>
                )}

                <button
                  className="insert-code-button"
                  onClick={insertGeneratedCode}
                >
                  <Code2 size={16} />
                  Insert into Python Editor
                </button>
              </div>
            )}
          </div>

          <div className="panel-heading">

            <div>
              <FileCode2 size={17} />
              <span>Python Editor</span>
              <span className="file-label">main.py</span>
            </div>

            <button
              className="icon-button small"
              onClick={clearCode}
            >
              <Trash2 size={15} />
            </button>

          </div>

          <div className="editor-toolbar">

            <div className="example-select">

              <BookOpen size={15} />

              <select
                defaultValue=""
                onChange={(e) => loadExample(e.target.value)}
              >
                <option value="">Load example</option>

                {Object.keys(examples).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}

              </select>

              <ChevronDown size={13} />

            </div>

            <button
              className="icon-button small"
              onClick={pasteCode}
            >
              <ClipboardPaste size={15} />
              Paste
            </button>

          </div>

          <div className="editor-container">

            <Editor
              height="100%"
              language="python"
              theme="vs-dark"
              value={code}
              onChange={(value) => setCode(value || "")}
              onMount={(editor) => { editorRef.current = editor; }}
              options={{
                fontSize: 14,
                minimap: { enabled: false },
                automaticLayout: true,
                scrollBeyondLastLine: false,
                wordWrap: "on",
                tabSize: 4,
                insertSpaces: true,
                padding: { top: 18 },
                lineNumbers: "on",
                renderLineHighlight: "all",
                suggestOnTriggerCharacters: true
              }}
            />

          </div>

          <div className="editor-footer">
            <span>Python · Monaco Editor</span>
            <span>{code.split("\n").length} lines</span>
          </div>

          <div className="run-actions">

            <button
              className="run-button"
              onClick={runPython}
              disabled={status === "Running" || status === "Initializing Python"}
            >
              <Play size={16} fill="currentColor" />
              Run Python
            </button>

            <button
              className="secondary-button"
              onClick={analyzeCode}
              disabled={loading}
            >
              <Bug size={16} />
              Check Code
            </button>

            <button
              className="secondary-button visual-debug-button"
              onClick={runVisualDebugger}
              disabled={debugging || status === "Initializing Python"}
            >
              {debugging ? <Loader2 size={16} className="spin" /> : <Bug size={16} />}
              {debugging ? "Debugging..." : "Visual Debug"}
            </button>

          </div>

        </section>

        {/* RIGHT PANEL */}

        <section className="right-panel">

          {/* AI ASSISTANT */}

          <div className="panel analysis-panel">

            <div className="panel-heading">

              <div>
                <Sparkles size={17} />
                <span>CodeMentor Assistant</span>
              </div>

              <span className="ai-label">
                AI POWERED
              </span>

            </div>

            <div className="analysis-actions">

              <button
                onClick={analyzeCode}
                disabled={loading}
              >
                <Bug size={15} />
                Analyse
              </button>

              <button
                onClick={explainCode}
                disabled={loading}
              >
                <Sparkles size={15} />
                Explain
              </button>

              <button
                onClick={fixCode}
                disabled={loading || reviewing}
              >
                <Wrench size={15} />
                Fix Code
              </button>

              <button
                onClick={runCodeReview}
                disabled={loading || reviewing || analyzingComplexity}
              >
                {reviewing ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                {reviewing ? "Reviewing..." : "Review"}
              </button>

              <button
                onClick={runComplexityAnalysis}
                disabled={loading || reviewing || analyzingComplexity}
              >
                {analyzingComplexity ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Sparkles size={15} />
                )}
                {analyzingComplexity ? "Analyzing..." : "Complexity"}
              </button>

              <button
                onClick={generateTestCases}
                disabled={loading || reviewing || analyzingComplexity || generatingTestCases}
              >
                {generatingTestCases ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                {generatingTestCases ? "Generating tests..." : "Test Cases"}
              </button>

            </div>

            {/* TABS */}

            <div className="tabs">

              <button
                className={activeTab === "analysis" ? "active" : ""}
                onClick={() => setActiveTab("analysis")}
              >
                Issues
              </button>

              <button
                className={activeTab === "explanation" ? "active" : ""}
                onClick={() => setActiveTab("explanation")}
              >
                Explanation
              </button>

              <button
                className={activeTab === "correction" ? "active" : ""}
                onClick={() => setActiveTab("correction")}
              >
                Corrected Code
              </button>

              <button
                className={activeTab === "review" ? "active" : ""}
                onClick={() => setActiveTab("review")}
              >
                AI Review
              </button>

              <button
                className={activeTab === "complexity" ? "active" : ""}
                onClick={() => setActiveTab("complexity")}
              >
                Complexity
              </button>

              <button
                className={activeTab === "debugger" ? "active" : ""}
                onClick={() => setActiveTab("debugger")}
              >
                Debugger
              </button>

              <button
                className={activeTab === "testcases" ? "active" : ""}
                onClick={() => setActiveTab("testcases")}
              >
                Test Cases
              </button>

            </div>

            {/* RESULTS */}

            <div className="result-area">

              {loading && (

                <div className="empty-state">
                  <Loader2 className="spin" size={30} />
                  <p>Analysing your code...</p>
                </div>

              )}

              {!loading && activeTab === "analysis" && (

                <div className="result-content">

                  {!analysis ? (

                    <div className="empty-state">
                      <Bug size={35} />
                      <h3>Ready to inspect your code</h3>
                      <p>
                        Click Analyse to discover potential problems.
                      </p>
                    </div>

                  ) : (

                    <>

                      <div className="result-summary">

                        {analysis.valid ? (
                          <CheckCircle2 color="#4ade80" size={20} />
                        ) : (
                          <AlertCircle color="#fb7185" size={20} />
                        )}

                        <div>
                          <strong>
                            {analysis.valid
                              ? "Syntax check passed"
                              : "Syntax error detected"}
                          </strong>

                          <p>
                            {analysis.summary || "Analysis completed."}
                          </p>
                        </div>

                      </div>

                      {issues.length === 0 ? (

                        <p className="success-text">
                          No potential issues detected by the basic analyzer.
                        </p>

                      ) : (

                        issues.map((issue, index) => (

                          <div className="issue-card" key={index}>

                            <div className="issue-top">
                              <span>{issue.type}</span>
                              <span>Line {issue.line}</span>
                            </div>

                            <strong>{issue.message}</strong>

                            <p>{issue.explanation}</p>

                            <div className="suggestion">
                              <Wrench size={14} />
                              {issue.suggestion}
                            </div>

                          </div>

                        ))

                      )}

                    </>

                  )}

                </div>

              )}

              {!loading && activeTab === "explanation" && (

                <div className="result-content">

                  {!explanation ? (

                    <div className="empty-state">
                      <Sparkles size={35} />
                      <h3>Understand your code</h3>
                      <p>
                        Click Explain to receive a beginner-friendly explanation.
                      </p>
                    </div>

                  ) : (

                    <div className="ai-explanation">

                      <div className="result-summary">
                        <Sparkles color="#a78bfa" size={20} />
                        <strong>AI Code Explanation</strong>
                      </div>

                      <pre>{explanation}</pre>

                    </div>

                  )}

                </div>

              )}

              {!loading && activeTab === "correction" && (

                <div className="result-content">

                  {!correction ? (

                    <div className="empty-state">
                      <Wrench size={35} />
                      <h3>Ready to fix your code?</h3>
                      <p>
                        Click Fix Code to generate a corrected version.
                      </p>
                    </div>

                  ) : (

                    <div className="correction-view">

                      <div className="result-summary">
                        <CheckCircle2 color="#4ade80" size={20} />
                        <strong>Suggested correction</strong>
                      </div>

                      <pre className="corrected-code">
                        {correction.corrected_code}
                      </pre>

                      <button
                        className="run-button apply-button"
                        onClick={applyCorrection}
                      >
                        <CheckCircle2 size={16} />
                        Apply correction
                      </button>

                      <button
                        className="secondary-button"
                        onClick={() => copyCode(correction.corrected_code)}
                      >
                        <Copy size={15} />
                        Copy corrected code
                      </button>

                      <h4>What changed?</h4>

                      {correction.changes?.map((change, index) => (

                        <div className="issue-card" key={index}>

                          <strong>Line {change.line}</strong>

                          <p>
                            <b>Problem:</b> {change.problem}
                          </p>

                          <p>
                            <b>Solution:</b> {change.solution}
                          </p>

                          <p>
                            <b>Reason:</b> {change.reason}
                          </p>

                        </div>

                      ))}

                      <p>{correction.explanation}</p>

                    </div>

                  )}

                </div>

              )}

              {!loading && activeTab === "review" && (
                <div className="result-content review-content">
                  {reviewing ? (
                    <div className="empty-state">
                      <Loader2 className="spin" size={30} />
                      <p>Gemini is reviewing your code...</p>
                    </div>
                  ) : !reviewResult ? (
                    <div className="empty-state">
                      <CheckCircle2 size={35} />
                      <h3>Ready for an AI code review</h3>
                      <p>
                        Click Review to inspect bugs, security concerns,
                        code quality and best practices.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="review-score-card">
                        <div>
                          <span className="review-eyebrow">CODE QUALITY SCORE</span>
                          <strong>{reviewResult.overall_score}/100</strong>
                          <span>{reviewResult.quality || "Review complete"}</span>
                        </div>
                        <div className="review-score-track">
                          <div
                            className="review-score-fill"
                            style={{
                              width: `${Math.max(0, Math.min(100, Number(reviewResult.overall_score) || 0))}%`
                            }}
                          />
                        </div>
                      </div>

                      <div className="review-summary">
                        <h3>Review summary</h3>
                        <p>{reviewResult.summary}</p>
                      </div>

                      <div className="review-section">
                        <h3>Bugs and potential issues</h3>
                        {reviewResult.bugs?.length ? (
                          reviewResult.bugs.map((item, index) => (
                            <div className="review-item" key={`bug-${index}`}>
                              <div className="review-item-heading">
                                <strong>{item.issue}</strong>
                                <span className={`severity-badge severity-${(item.severity || "low").toLowerCase()}`}>
                                  {item.severity || "Unspecified"}
                                </span>
                              </div>
                              {item.line != null && <small>Line {item.line}</small>}
                              <p>{item.suggestion}</p>
                            </div>
                          ))
                        ) : (
                          <p className="review-empty">No bugs reported by the AI reviewer.</p>
                        )}
                      </div>

                      <div className="review-section">
                        <h3>Security review</h3>
                        {reviewResult.security?.length ? (
                          reviewResult.security.map((item, index) => (
                            <div className="review-item" key={`security-${index}`}>
                              <div className="review-item-heading">
                                <strong>{item.issue}</strong>
                                <span className={`severity-badge severity-${(item.severity || "low").toLowerCase()}`}>
                                  {item.severity || "Unspecified"}
                                </span>
                              </div>
                              <p>{item.suggestion}</p>
                            </div>
                          ))
                        ) : (
                          <p className="review-empty">No security concerns reported by the AI reviewer.</p>
                        )}
                      </div>

                      {reviewResult.improvements?.length > 0 && (
                        <div className="review-section">
                          <h3>Suggested improvements</h3>
                          <ul>
                            {reviewResult.improvements.map((item, index) => (
                              <li key={`improvement-${index}`}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {reviewResult.best_practices?.length > 0 && (
                        <div className="review-section">
                          <h3>Best practices</h3>
                          <ul>
                            {reviewResult.best_practices.map((item, index) => (
                              <li key={`practice-${index}`}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {reviewResult.improved_code && (
                        <div className="review-section">
                          <div className="review-code-heading">
                            <h3>Improved code suggestion</h3>
                            <button
                              className="icon-button small"
                              onClick={() => copyCode(reviewResult.improved_code)}
                            >
                              <Copy size={14} />
                              Copy
                            </button>
                          </div>
                          <pre className="review-improved-code">
                            {reviewResult.improved_code}
                          </pre>
                          <button
                            className="run-button apply-button"
                            onClick={applyReviewedCode}
                          >
                            <CheckCircle2 size={16} />
                            Apply improved code to editor
                          </button>
                        </div>
                      )}

                      <p className="review-disclaimer">
                        AI suggestions may be incomplete. Review changes and run tests
                        before relying on the code.
                      </p>
                    </>
                  )}
                </div>
              )}

              {!loading && activeTab === "complexity" && (
                <div className="result-content complexity-content">
                  {analyzingComplexity ? (
                    <div className="empty-state">
                      <Loader2 className="spin" size={30} />
                      <p>Gemini is analyzing time and space complexity...</p>
                    </div>
                  ) : !complexityResult ? (
                    <div className="empty-state">
                      <Sparkles size={35} />
                      <h3>Understand your algorithm's efficiency</h3>
                      <p>
                        Click Complexity to estimate Big O time and space,
                        identify bottlenecks and explore optimizations.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="complexity-metrics">
                        <div className="complexity-metric-card">
                          <span className="complexity-eyebrow">TIME COMPLEXITY</span>
                          <strong>{complexityResult.time_complexity}</strong>
                          <p>How runtime may grow as input size increases.</p>
                        </div>
                        <div className="complexity-metric-card">
                          <span className="complexity-eyebrow">SPACE COMPLEXITY</span>
                          <strong>{complexityResult.space_complexity}</strong>
                          <p>Extra memory used as input size increases.</p>
                        </div>
                      </div>

                      <div className="complexity-summary">
                        <h3>Overall explanation</h3>
                        <p>{complexityResult.overall_summary}</p>
                      </div>

                      <div className="complexity-section">
                        <h3>Time complexity breakdown</h3>
                        {complexityResult.time_analysis?.length ? (
                          complexityResult.time_analysis.map((item, index) => (
                            <div className="complexity-item" key={`time-${index}`}>
                              <div className="complexity-item-heading">
                                <strong>{item.operation}</strong>
                                <span>{item.complexity}</span>
                              </div>
                              <p>{item.reason}</p>
                            </div>
                          ))
                        ) : (
                          <p className="review-empty">No time-analysis details returned.</p>
                        )}
                      </div>

                      <div className="complexity-section">
                        <h3>Space complexity breakdown</h3>
                        {complexityResult.space_analysis?.length ? (
                          complexityResult.space_analysis.map((item, index) => (
                            <div className="complexity-item" key={`space-${index}`}>
                              <div className="complexity-item-heading">
                                <strong>{item.operation}</strong>
                                <span>{item.complexity}</span>
                              </div>
                              <p>{item.reason}</p>
                            </div>
                          ))
                        ) : (
                          <p className="review-empty">No space-analysis details returned.</p>
                        )}
                      </div>

                      <div className="complexity-section">
                        <h3>Performance bottlenecks</h3>
                        {complexityResult.bottlenecks?.length ? (
                          <ul>
                            {complexityResult.bottlenecks.map((item, index) => (
                              <li key={`bottleneck-${index}`}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="review-empty">No bottlenecks reported.</p>
                        )}
                      </div>

                      <div className="complexity-section">
                        <h3>Optimization suggestions</h3>
                        {complexityResult.optimizations?.length ? (
                          <ul>
                            {complexityResult.optimizations.map((item, index) => (
                              <li key={`optimization-${index}`}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="review-empty">No optimization suggestions returned.</p>
                        )}
                      </div>

                      {complexityResult.optimized_code && (
                        <div className="complexity-section">
                          <div className="review-code-heading">
                            <h3>Optimized code suggestion</h3>
                            <button
                              className="icon-button small"
                              onClick={() => copyCode(complexityResult.optimized_code)}
                            >
                              <Copy size={14} />
                              Copy
                            </button>
                          </div>
                          <pre className="review-improved-code">
                            {complexityResult.optimized_code}
                          </pre>
                          <button
                            className="run-button apply-button"
                            onClick={applyOptimizedCode}
                          >
                            <CheckCircle2 size={16} />
                            Apply optimized code
                          </button>
                        </div>
                      )}

                      <p className="review-disclaimer">
                        Complexity is an AI-generated estimate based on the submitted
                        code. Verify important performance claims with tests and
                        benchmarks; optimized code should be reviewed before use.
                      </p>
                    </>
                  )}
                </div>
              )}

              {!loading && activeTab === "testcases" && (
                <div className="result-content review-content">
                  {generatingTestCases ? (
                    <div className="empty-state">
                      <Loader2 className="spin" size={30} />
                      <p>Gemini is designing test cases for your Python code...</p>
                    </div>
                  ) : !testCaseResult ? (
                    <div className="empty-state">
                      <CheckCircle2 size={35} />
                      <h3>AI Test Case Generator</h3>
                      <p>Click Test Cases to create normal, boundary, edge and invalid-input tests for the code in your editor.</p>
                    </div>
                  ) : (
                    <>
                      {testCaseResult.summary && (
                        <div className="review-summary">
                          <h3>Test plan summary</h3>
                          <p>{testCaseResult.summary}</p>
                        </div>
                      )}
                      {testCaseResult.test_cases.map((item, index) => (
                        <div className="review-item" key={`test-${index}`}>
                          <div className="review-item-heading">
                            <strong>Test {index + 1}: {item.title || item.category || "Test case"}</strong>
                            <span className="severity-badge">{item.category || "General"}</span>
                          </div>
                          {item.input !== undefined && (
                            <p><b>Input:</b> <code>{String(item.input)}</code></p>
                          )}
                          {item.expected_output !== undefined && (
                            <p><b>Expected output:</b> <code>{String(item.expected_output)}</code></p>
                          )}
                          {item.expected_behavior && (
                            <p><b>Expected behavior:</b> {item.expected_behavior}</p>
                          )}
                          {item.reason && <p><b>Why it matters:</b> {item.reason}</p>}
                        </div>
                      ))}
                      <p className="review-disclaimer">These are AI-generated test suggestions. Run them against your program and verify the expected results before relying on them.</p>
                    </>
                  )}
                </div>
              )}

              {!loading && activeTab === "debugger" && (
                <div className="result-content debugger-content">
                  {debugging ? (
                    <div className="empty-state">
                      <Loader2 className="spin" size={30} />
                      <p>Tracing Python line by line...</p>
                    </div>
                  ) : debugSteps.length === 0 ? (
                    <div className="empty-state">
                      <Bug size={35} />
                      <h3>Visual Python Debugger</h3>
                      <p>Click Visual Debug to run your program and capture each executed line and its variables.</p>
                    </div>
                  ) : (
                    <>
                      <div className="debugger-toolbar">
                        <span className="debug-step-count">Step {debugIndex + 1} of {debugSteps.length}</span>
                        <div className="debugger-controls">
                          <button className="secondary-button" onClick={() => showDebugStep(0)} disabled={debugIndex === 0}>First</button>
                          <button className="secondary-button" onClick={() => showDebugStep(debugIndex - 1)} disabled={debugIndex === 0}>Back</button>
                          <button className="run-button" onClick={() => showDebugStep(debugIndex + 1)} disabled={debugIndex >= debugSteps.length - 1}>Step Forward</button>
                          <button className="secondary-button" onClick={() => showDebugStep(debugSteps.length - 1)} disabled={debugIndex >= debugSteps.length - 1}>Last</button>
                        </div>
                      </div>

                      <div className="debug-current-line">
                        <span>EXECUTED LINE</span>
                        <strong>Line {debugSteps[debugIndex]?.line ?? "—"}</strong>
                      </div>

                      <div className="debug-variables-panel">
                        <h3>Variable values at this step</h3>
                        {Object.keys(debugSteps[debugIndex]?.variables || {}).length === 0 ? (
                          <p className="review-empty">No user variables have been created yet.</p>
                        ) : (
                          <div className="debug-variable-list">
                            {Object.entries(debugSteps[debugIndex].variables).map(([name, value]) => (
                              <div className="debug-variable-row" key={name}>
                                <code>{name}</code>
                                <span>{value}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {debugError && (
                        <div className="debug-error-panel">
                          <strong>Program stopped with an error</strong>
                          <pre>{debugError}</pre>
                        </div>
                      )}

                      <p className="review-disclaimer">The program is traced first, then you can move through the captured execution steps. Input values come from the Program Input box.</p>
                    </>
                  )}
                </div>
              )}

            </div>

          </div>

          {/* PROGRAM INPUT (STDIN) */}
          <div className="panel program-input-panel">
            <div className="panel-heading">
              <div>
                <Terminal size={17} />
                <span>Program Input (stdin)</span>
              </div>
              <button
                type="button"
                className="icon-button small"
                onClick={() => setProgramInput("")}
                disabled={!programInput}
              >
                Clear input
              </button>
            </div>
            <textarea
              className="program-input-textarea"
              value={programInput}
              onChange={(event) => setProgramInput(event.target.value)}
              placeholder={"Enter input values here, one per line.\nExample:\n10\n20"}
              rows={4}
              spellCheck={false}
              aria-label="Program input for Python input() calls"
            />
            <p className="program-input-help">
              Enter one value per line. Each Python input() call reads the next
              line. These values are supplied when you click Run Python.
            </p>
          </div>

          {/* OUTPUT CONSOLE */}

          <div className="panel console-panel">

            <div className="panel-heading">

              <div>
                <Terminal size={17} />
                <span>Output Console</span>
              </div>

              <button
                className="icon-button small"
                onClick={() => setOutput("")}
              >
                <Trash2 size={15} />
              </button>

            </div>

            <div className="console-status">

              <span
                className={
                  status.toLowerCase().includes("error") ||
                  status.toLowerCase().includes("failed") ||
                  status.toLowerCase().includes("timed out")
                    ? "status-error"
                    : ""
                }
              />

              {status}

            </div>

            <pre className="console-output">
              {output}
            </pre>

          </div>

        </section>

      </main>

      {/* HISTORY DRAWER */}

      {showHistory && (

        <div className="history-overlay">

          <div className="history-drawer">

            <div className="panel-heading">

              <div>
                <History size={18} />
                <span>Coding History</span>
              </div>

              <button
                className="icon-button"
                onClick={() => setShowHistory(false)}
              >
                ✕
              </button>

            </div>

            {history.length === 0 ? (

              <p className="empty-history">
                Your coding history will appear here.
              </p>

            ) : (

              history.map((item) => (

                <button
                  className="history-item"
                  key={item.id}
                  onClick={() => {
                    setCode(item.code);
                    setShowHistory(false);
                    setStatus("Previous code restored");
                  }}
                >

                  <strong>{item.action}</strong>

                  <small>{item.date}</small>

                  <code>{item.code.slice(0, 90)}</code>

                </button>

              ))

            )}

            <button
              className="secondary-button"
              onClick={() => {
                setHistory([]);
                localStorage.removeItem("codementor-history");
              }}
            >
              <Trash2 size={15} />
              Clear history
            </button>

          </div>

        </div>

      )}

      {/* FOOTER */}

      <footer className="footer">

        <span>
          CodeMentor AI · Your personal Python coding assistant
        </span>

        <span>
          Built for learning and improving
        </span>

      </footer>

    </div>
  );
}

export default App;

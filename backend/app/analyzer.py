
import ast
import re
import io
import tokenize


def analyze_code(code: str):
    issues = []

    if not code.strip():
        return {
            "valid": False,
            "issues": [{
                "type": "Empty Code",
                "line": 1,
                "message": "No Python code was provided.",
                "explanation": "Write or paste some Python code first.",
                "suggestion": "Enter a Python statement."
            }]
        }

    # 1. Syntax analysis
    try:
        tree = ast.parse(code)
    except SyntaxError as error:
        issues.append({
            "type": "SyntaxError",
            "line": error.lineno or 1,
            "message": error.msg,
            "explanation": (
                "Python cannot understand this statement. "
                "Check your brackets, quotes, indentation "
                "and punctuation."
            ),
            "suggestion": "Correct the syntax on the reported line."
        })

        return {
            "valid": False,
            "issues": issues
        }

    # 2. AST-based code checks
    for node in ast.walk(tree):

        if isinstance(node, ast.Compare):
            for operator in node.ops:
                if isinstance(operator, ast.Is) and isinstance(
                    node.comparators[0], ast.Constant
                ):
                    issues.append({
                        "type": "Code Quality",
                        "line": node.lineno,
                        "message": "Possible incorrect use of 'is'.",
                        "explanation": (
                            "The 'is' operator checks object identity. "
                            "For value comparisons, use '=='."
                        ),
                        "suggestion": "Use == when comparing values."
                    })

        if isinstance(node, ast.ExceptHandler) and node.type is None:
            issues.append({
                "type": "Code Quality",
                "line": node.lineno,
                "message": "Bare except statement.",
                "explanation": (
                    "A bare except catches almost every exception "
                    "and can hide important errors."
                ),
                "suggestion": "Catch a specific exception instead."
            })

        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                if node.func.id == "eval":
                    issues.append({
                        "type": "Security Warning",
                        "line": node.lineno,
                        "message": "Use of eval() detected.",
                        "explanation": (
                            "eval() executes dynamically supplied "
                            "Python expressions and can be dangerous "
                            "with untrusted input."
                        ),
                        "suggestion": "Prefer safer alternatives."
                    })

    # 3. Basic unused variable detection
    assigned = {}
    used = set()

    class VariableVisitor(ast.NodeVisitor):
        def visit_Name(self, node):
            if isinstance(node.ctx, ast.Store):
                assigned[node.id] = node.lineno
            elif isinstance(node.ctx, ast.Load):
                used.add(node.id)

    VariableVisitor().visit(tree)

    for name, line in assigned.items():
        if name not in used and not name.startswith("_"):
            issues.append({
                "type": "Code Quality",
                "line": line,
                "message": f"Variable '{name}' may be unused.",
                "explanation": (
                    "This variable is assigned a value but "
                    "is not referenced elsewhere in the code."
                ),
                "suggestion": "Remove it if it is unnecessary."
            })

    # 4. Check common risky patterns
    if re.search(r"\bwhile\s+True\s*:", code):
        issues.append({
            "type": "Potential Runtime Issue",
            "line": next(
                (i for i, line in enumerate(code.splitlines(), 1)
                 if "while True:" in line),
                1
            ),
            "message": "Infinite loop pattern detected.",
            "explanation": (
                "A while True loop continues indefinitely unless "
                "a break condition or another exit mechanism is used."
            ),
            "suggestion": "Check that the loop has a valid exit condition."
        })

    return {
        "valid": True,
        "issues": issues,
        "summary": (
            "No syntax errors found."
            if not issues
            else f"Found {len(issues)} potential issue(s)."
        )
    }

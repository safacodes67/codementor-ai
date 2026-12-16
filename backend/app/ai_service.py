
import os
import json
import re
import httpx
import asyncio

from dotenv import load_dotenv

load_dotenv()

API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")



async def ask_gemini(prompt: str):

    if not API_KEY:
        print("Gemini API key is missing.")
        return None

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/"
        f"models/{MODEL}:generateContent?key={API_KEY}"
    )

    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt}
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.2,
            "maxOutputTokens": 4000
        }
    }

    retry_status_codes = {429, 500, 502, 503, 504}

    async with httpx.AsyncClient(timeout=60) as client:

        for attempt in range(3):

            try:
                response = await client.post(
                    url,
                    json=payload
                )

                response.raise_for_status()

                data = response.json()

                candidates = data.get("candidates", [])

                if not candidates:
                    print("Gemini returned no candidates.")
                    return None

                parts = candidates[0].get(
                    "content", {}
                ).get("parts", [])

                text_parts = [
                    part["text"]
                    for part in parts
                    if isinstance(part.get("text"), str)
                ]

                if not text_parts:
                    print("Gemini returned no text.")
                    return None

                return "\n".join(text_parts)

            except httpx.HTTPStatusError as error:

                status = error.response.status_code

                if status in retry_status_codes and attempt < 2:

                    wait_time = 2 ** (attempt + 1)

                    print(
                        f"Gemini temporarily unavailable "
                        f"(HTTP {status}). Retrying in "
                        f"{wait_time} seconds..."
                    )

                    await asyncio.sleep(wait_time)
                    continue

                print(
                    f"Gemini API HTTP error: {status}"
                )
                return None

            except (httpx.TimeoutException, httpx.NetworkError) as error:

                if attempt < 2:
                    wait_time = 2 ** (attempt + 1)

                    print(
                        f"Gemini connection issue. "
                        f"Retrying in {wait_time} seconds..."
                    )

                    await asyncio.sleep(wait_time)
                    continue

                print(
                    "Gemini connection failed:",
                    type(error).__name__
                )
                return None

            except Exception as error:

                print(
                    "Unexpected Gemini error:",
                    type(error).__name__
                )
                return None

    return None


def parse_ai_json(result: str):

    if not result:
        return None

    try:
        cleaned = re.sub(
            r"^```(?:json)?\s*|\s*```$",
            "",
            result.strip(),
            flags=re.IGNORECASE
        )

        parsed = json.loads(cleaned)

        if isinstance(parsed, dict):
            return parsed

        return None

    except (json.JSONDecodeError, AttributeError):
        return None


async def explain_code(code: str, analysis: dict):

    prompt = f"""
You are CodeMentor AI, a friendly Python programming teacher.

Explain the user's Python code to a beginner.

CODE:
{code}

STATIC ANALYSIS:
{json.dumps(analysis, ensure_ascii=False)}

Return a helpful response containing:
1. Overall code status.
2. Each error or potential issue.
3. Exact line number where possible.
4. Why the issue happened.
5. How to fix it.
6. How to avoid this mistake.
7. Code quality suggestions.

Be accurate. Do not invent errors.
Clearly distinguish actual errors from possible improvements.
If the code has no detected issue, say so honestly.
"""

    return await ask_gemini(prompt)


async def fix_code(code: str, analysis: dict):

    prompt = f"""
You are an expert Python debugging assistant.

Find and correct problems in the following Python code.

ORIGINAL CODE:
{code}

STATIC ANALYSIS:
{json.dumps(analysis, ensure_ascii=False)}

Return ONLY a valid JSON object with these fields:

{{
  "corrected_code": "complete corrected Python code",
  "changes": [
    {{
      "line": 1,
      "problem": "What was wrong",
      "solution": "What you changed",
      "reason": "Why the correction works"
    }}
  ],
  "explanation": "A beginner-friendly explanation",
  "improvements": ["Additional suggestions"]
}}

Rules:
- Preserve the original intended functionality.
- Do not invent requirements.
- Do not claim that code was executed or tested.
- If the code is already correct, preserve it.
- Return the complete code, not only a fragment.
- Return valid JSON only.
"""

    result = await ask_gemini(prompt)
    parsed = parse_ai_json(result)

    if not parsed or not isinstance(
        parsed.get("corrected_code"), str
    ):
        return None

    return parsed


async def generate_code(description: str):

    prompt = f"""
You are CodeMentor AI, an expert Python programming teacher.

Generate a complete Python program based on the user's request.

USER REQUEST:
{description}

Return ONLY a valid JSON object with these fields:

{{
    "generated_code": "complete Python source code",
    "explanation": "Beginner-friendly explanation of the program",
    "features": ["Feature 1", "Feature 2"],
    "usage": "How to use the program"
}}

Rules:
- Generate Python only.
- Keep the program beginner-friendly unless the user requests advanced code.
- Preserve all requested functionality.
- Include helpful comments where appropriate.
- Do not use external packages unless necessary.
- Never claim that the code has been executed or tested.
- Return valid JSON only.
"""

    result = await ask_gemini(prompt)
    parsed = parse_ai_json(result)

    if not parsed or not isinstance(
        parsed.get("generated_code"), str
    ):
        return None

    if not isinstance(parsed.get("explanation"), str):
        return None

    return parsed


async def review_code(code: str):

    prompt = f"""
You are CodeMentor AI, a senior Python code reviewer.

Review the following Python code carefully.

CODE:
{code}

Return ONLY a valid JSON object with these fields:

{{
    "overall_score": 85,
    "summary": "Short overall review",
    "quality": "Good, Average, or Needs Improvement",
    "bugs": [
        {{
            "severity": "High, Medium, or Low",
            "line": 1,
            "issue": "Description of the issue",
            "suggestion": "How to fix it"
        }}
    ],
    "security": [
        {{
            "severity": "High, Medium, or Low",
            "issue": "Security concern",
            "suggestion": "How to improve security"
        }}
    ],
    "improvements": [
        "Improvement suggestion"
    ],
    "best_practices": [
        "Best practice recommendation"
    ],
    "improved_code": "Complete improved Python code"
}}

Rules:
- Score code quality from 0 to 100.
- Do not invent bugs or security vulnerabilities.
- Distinguish definite bugs from possible risks.
- Use line numbers from the submitted code when possible.
- If no bugs or security concerns are found, return empty arrays.
- Preserve the intended functionality in improved_code.
- Explain meaningful improvements.
- Do not claim that the code was executed or tested.
- Return valid JSON only.
"""

    result = await ask_gemini(prompt)
    parsed = parse_ai_json(result)

    if not parsed:
        return None

    score = parsed.get("overall_score")

    if not isinstance(score, (int, float)) or not 0 <= score <= 100:
        return None

    if not isinstance(parsed.get("improved_code"), str):
        return None

    return parsed

async def analyze_complexity(code: str):

    prompt = f"""
You are CodeMentor AI, an expert Python algorithm and
data structures teacher.

Analyze the time and space complexity of the submitted
Python code.

PYTHON CODE:
{code}

Return ONLY a valid JSON object with these fields:

{{
    "time_complexity": "O(n)",
    "space_complexity": "O(1)",
    "overall_summary": "Short beginner-friendly summary",
    "time_analysis": [
        {{
            "operation": "Description of the operation",
            "complexity": "O(n)",
            "reason": "Why this complexity occurs"
        }}
    ],
    "space_analysis": [
        {{
            "operation": "Description of memory usage",
            "complexity": "O(1)",
            "reason": "Why this memory complexity occurs"
        }}
    ],
    "bottlenecks": [
        "Performance bottleneck, if any"
    ],
    "optimizations": [
        "Practical optimization suggestion"
    ],
    "optimized_code": "Complete optimized Python code"
}}

Rules:
- Analyze the actual submitted code carefully.
- Use standard Big O notation.
- Explain complexity in beginner-friendly language.
- Consider loops, nested loops, recursion, data structures,
  sorting, searching and function calls.
- Distinguish best, average and worst cases when relevant.
- Do not assume input sizes or behavior that are not specified.
- Explain auxiliary space separately from input storage when relevant.
- If complexity depends on input, clearly identify the input variable.
- Do not invent bottlenecks.
- If the code is already efficient, say so.
- Preserve the original program's intended functionality.
- Do not claim that the code was executed or benchmarked.
- Return valid JSON only.
"""

    result = await ask_gemini(prompt)
    parsed = parse_ai_json(result)

    if not parsed:
        return None

    required_fields = [
        "time_complexity",
        "space_complexity",
        "overall_summary",
        "time_analysis",
        "space_analysis",
        "bottlenecks",
        "optimizations",
        "optimized_code"
    ]

    for field in required_fields:
        if field not in parsed:
            return None

    if not isinstance(parsed["time_complexity"], str):
        return None

    if not isinstance(parsed["space_complexity"], str):
        return None

    if not isinstance(parsed["overall_summary"], str):
        return None

    if not isinstance(parsed["optimized_code"], str):
        return None

    if not isinstance(parsed["time_analysis"], list):
        return None

    if not isinstance(parsed["space_analysis"], list):
        return None

    if not isinstance(parsed["bottlenecks"], list):
        return None

    if not isinstance(parsed["optimizations"], list):
        return None

    return parsed


async def generate_test_cases(code: str):
    prompt = f"""
You are an expert Python software tester.

Analyze the following Python code and generate useful test cases.

PYTHON CODE:
{code}

Generate test cases covering:
1. Normal test cases
2. Edge cases
3. Invalid input cases
4. Boundary conditions wherever relevant

For every test case, provide:
- category: Normal, Edge, or Invalid
- description: What is being tested
- input: The input or function arguments used
- expected_output: The expected result or error
- reason: Why this test case is important

Important:
- Understand the actual code before generating test cases.
- Use realistic inputs based on the code.
- Do not invent functions or variables that do not exist.
- If the code uses input(), show the values entered.
- If the code defines functions, use their actual parameters.
- Do not claim that test cases have been executed.
- Generate at least 6 useful test cases when possible.
- Return ONLY valid JSON. No Markdown code fences.

Use this exact JSON structure:
{{
    "summary": "Short explanation of what is being tested",
    "test_cases": [
        {{
            "category": "Normal",
            "description": "Description of the test",
            "input": "Input values",
            "expected_output": "Expected result",
            "reason": "Why this test matters"
        }}
    ]
}}
"""

    result = await ask_gemini(prompt)

    if not result:
        return None

    parsed = parse_ai_json(result)

    if not parsed:
        return None

    test_cases = parsed.get("test_cases")

    if not isinstance(test_cases, list) or not test_cases:
        return None

    required_fields = [
        "category",
        "description",
        "input",
        "expected_output",
        "reason"
    ]

    valid_cases = []

    for case in test_cases:
        if not isinstance(case, dict):
            continue

        if all(
            isinstance(case.get(field), str)
            for field in required_fields
        ):
            valid_cases.append({
                field: case[field]
                for field in required_fields
            })

    if not valid_cases:
        return None

    return {
        "summary": str(parsed.get("summary", "Test cases generated successfully.")),
        "test_cases": valid_cases
    }

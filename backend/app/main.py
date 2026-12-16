
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.analyzer import analyze_code
from app.ai_service import (
    explain_code,
    fix_code,
    generate_code,
    review_code,
    analyze_complexity,
    generate_test_cases
)


app = FastAPI(
    title="CodeMentor AI",
    description="AI-powered Python coding assistant",
    version="1.2.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class CodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=30000)


class GenerateRequest(BaseModel):
    description: str = Field(min_length=5, max_length=5000)


@app.get("/")
def home():
    return {
        "message": "Welcome to CodeMentor AI",
        "status": "running",
        "features": [
            "Python Code Analysis",
            "AI Error Explanation",
            "AI Code Correction",
            "AI Code Generation",
            "AI Code Review",
            "AI Test Case Generation"
            "AI Complexity Analysis"
        ]
    }


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.post("/analyze")
def analyze(request: CodeRequest):
    return analyze_code(request.code)


@app.post("/explain")
async def explain(request: CodeRequest):

    analysis = analyze_code(request.code)

    explanation = await explain_code(
        request.code,
        analysis
    )

    if not explanation:
        return {
            "analysis": analysis,
            "explanation": (
                "AI service is currently unavailable. "
                "Please check your API key, model availability "
                "or free-tier quota. Static analysis is still available."
            ),
            "ai_enabled": False
        }

    return {
        "analysis": analysis,
        "explanation": explanation,
        "ai_enabled": True
    }


@app.post("/fix")
async def fix(request: CodeRequest):

    analysis = analyze_code(request.code)

    result = await fix_code(
        request.code,
        analysis
    )

    if not result:
        raise HTTPException(
            status_code=503,
            detail=(
                "AI correction is unavailable. "
                "Check the API key, model and free-tier quota."
            )
        )

    return {
        "original_code": request.code,
        "analysis": analysis,
        "correction": result
    }


@app.post("/generate")
async def generate(request: GenerateRequest):

    result = await generate_code(request.description)

    if not result:
        raise HTTPException(
            status_code=503,
            detail=(
                "AI code generation is unavailable. "
                "Check your Gemini API key, model and quota."
            )
        )

    return result


@app.post("/review")
async def review(request: CodeRequest):

    result = await review_code(request.code)

    if not result:
        raise HTTPException(
            status_code=503,
            detail=(
                "AI code review is unavailable. "
                "Check your Gemini API key, model and quota."
            )
        )

    return {
        "original_code": request.code,
        "review": result
    }


@app.post("/complexity")
async def complexity(request: CodeRequest):

    result = await analyze_complexity(request.code)

    if not result:
        raise HTTPException(
            status_code=503,
            detail=(
                "AI complexity analysis is unavailable. "
                "Check your Gemini API key, model and quota."
            )
        )

    return {
        "original_code": request.code,
        "complexity": result
    }

@app.post("/test-cases")
async def test_cases(request: CodeRequest):

    result = await generate_test_cases(request.code)

    if not result:
        raise HTTPException(
            status_code=503,
            detail=(
                "AI test case generation is unavailable. "
                "Check your Gemini API key, model and quota."
            )
        )

    return {
        "original_code": request.code,
        "test_generation": result
    }
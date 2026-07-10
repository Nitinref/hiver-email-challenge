# Hiver 100-Minute Open Challenge

## Project Overview

This project is an AI-powered Email Reply Suggestion System with an Evaluation Engine.

The goal is to generate professional email replies using Claude and evaluate them against a benchmark dataset of business email scenarios. The benchmark dataset is used exclusively for evaluation and benchmarking, not for model training.

The implementation is intentionally simple and local:
- Node.js
- Express.js
- JavaScript
- Anthropic Claude API
- No database
- No frontend
- No Docker
- No Redis

## Architecture

```text
                    Incoming Email
                          │
                          ▼
                 Claude Reply Generator
                          │
                          ▼
                 AI Generated Reply
                          │
                          ▼
               Benchmark Evaluation Engine
       ┌─────────────────────────────────────┐
       │ • Key Point Coverage                │
       │ • Must Include / Must Not Include   │
       │ • Hallucination Detection           │
       │ • Tone Consistency                  │
       │ • Information Preservation          │
       │ • LLM-as-a-Judge                    │
       └─────────────────────────────────────┘
                          │
                          ▼
                Structured Evaluation Report
```

## Features

- AI Email Reply Generation
- Benchmark Dataset
- Evaluation Engine
- LLM-as-a-Judge
- Hallucination Detection
- REST API

## Dataset

The benchmark dataset lives in `data/dataset.json`. Each record represents one email scenario and includes:

- `email_subject`: the original email subject
- `email_body`: the original email body
- `expected_reply`: a reference reply for comparison
- `key_points`: the important content points the reply should cover
- `evaluation_criteria`: the machine-readable scoring rules
- `entities`: extracted names, dates, times, IDs, amounts, and other critical facts

Important fields used by the evaluator:

- `key_points`
  - A list of important points extracted from the scenario.
  - Each point includes a `mandatory` flag.
  - Used for key point coverage scoring.

- `must_include`
  - Required phrases or facts that should appear in the generated reply.
  - Used as a strict inclusion check.

- `must_not_include`
  - Forbidden phrases or behaviors that should not appear in the generated reply.
  - Used as a strict exclusion check.

- `critical_information`
  - High-value facts that must be preserved, such as names, dates, invoice numbers, ticket IDs, currencies, amounts, project names, and meeting links.
  - Used to reduce accidental omission or factual drift.

## Evaluation Methodology

The evaluation engine combines deterministic checks with Claude-based judgment.

### 1. Key Point Coverage

This checks how many benchmark `key_points` are reflected in the generated reply.

- Mandatory points are weighted more heavily than optional points.
- The scorer returns:
  - matched mandatory points
  - matched optional points
  - missing points
  - a percentage score
  - reasoning

Why this matters:
- It ensures the reply addresses the actual intent of the email.
- It avoids over-scoring replies that sound polished but miss the core action.

### 2. Must Include

The evaluator verifies that every item in `evaluation_criteria.must_include` appears in the generated reply.

Why this matters:
- Some replies must explicitly confirm a date, a decision, a deadline, or a next step.
- This prevents incomplete answers from being scored too highly.

### 3. Must Not Include

The evaluator checks that none of the items in `evaluation_criteria.must_not_include` appear in the reply.

Why this matters:
- A reply can be factually close but still wrong if it confirms the wrong date, a wrong option, or an unsupported promise.
- This catches negative constraints that are easy to miss in free-form generation.

### 4. Hallucination Detection

Hallucination detection is implemented using both:

- lightweight rule-based checks
- Claude as a judge

The rule-based layer looks for explicit factual additions such as IDs, dates, times, links, and amounts that are not grounded in the original email or benchmark metadata.

Why this matters:
- Email replies must be grounded in the source message.
- Small invented details can create serious business errors.

### 5. Tone Consistency

The evaluator checks whether the reply matches the benchmark’s expected tone, such as:

- Friendly
- Formal
- Professional
- Apologetic
- Urgent

Why this matters:
- A correct reply can still be a poor response if the tone is inappropriate.
- Tone is especially important for customer support, HR, sales, and internal business communication.

### 6. Information Preservation

The evaluator verifies that important entities from `critical_information` are preserved in the reply.

Examples:
- names
- dates
- times
- invoice numbers
- ticket IDs
- currencies
- amounts
- project names
- meeting links

Why this matters:
- These facts are often the most fragile parts of a reply.
- Preserving them reduces the risk of factual drift even when the reply is otherwise well-written.

### 7. LLM-as-a-Judge

Claude also produces a structured judgment with scores for:

- correctness
- completeness
- tone
- hallucination
- professionalism

The model is forced to return valid JSON so the result can be parsed reliably by the application.

Why this matters:
- Deterministic rules are strong for exact checks, but weaker for nuance.
- The judge adds a softer evaluation layer for overall quality and business realism.

## 8. Engineering Decisions

- Chose a benchmark-driven evaluation pipeline instead of relying solely on LLM judgments.
- Combined deterministic rule-based evaluation with LLM-as-a-Judge to improve explainability.
- Kept the architecture modular so each evaluator can evolve independently.
- Prioritized evaluation quality over retrieval, as the challenge explicitly emphasizes measuring AI-generated reply accuracy.

### 9. Final Score

The final score is a weighted combination of the benchmark weights:

- correctness: 40%
- completeness: 25%
- tone: 15%
- hallucination: 20%

The evaluator combines the deterministic signals and the judge output into a final `overallScore` from 0 to 100.

Why this matters:
- The scoring favors factual correctness and completeness.
- Hallucination remains a major penalty because it can make a reply unusable.

## API

### `GET /health`

Returns a basic service health response.

Example response:

```json
{
  "status": "ok",
  "service": "hiver-email-challenge",
  "timestamp": "2026-07-10T15:00:00.000Z"
}
```

### `POST /generate`

Generates a reply for an email.

Example request:

```json
{
  "email_subject": "Quick shift on Thursday sync?",
  "email_body": "Hi Tom, I need to move our weekly product sync from Thursday 10 AM to Thursday 2 PM..."
}
```

Example response:

```json
{
  "reply": "Hi Priya, Thursday at 2 PM works perfectly for me...",
  "model": "claude-sonnet-4-6",
  "usage": {
    "input_tokens": 0,
    "output_tokens": 0
  }
}
```

### `POST /evaluate`

Evaluates a generated reply against the benchmark dataset.

Example request:

```json
{
  "email_subject": "Quick shift on Thursday sync?",
  "email_body": "Hi Tom, I need to move our weekly product sync from Thursday 10 AM to Thursday 2 PM...",
  "expected_reply": "Hi Priya, Thursday at 2 PM works perfectly for me...",
  "generated_reply": "Hi Priya, Thursday at 2 PM works perfectly for me...",
  "benchmark_id": 1
}
```

Example response:

```json
{
  "overallScore": 91,
  "keyPointCoverage": {
    "percentageScore": 80
  },
  "mustInclude": {
    "score": 100
  },
  "mustNotInclude": {
    "score": 100
  },
  "hallucination": {
    "hallucinationDetected": false,
    "hallucinatedFacts": [],
    "confidence": 0.2
  },
  "tone": {
    "expectedTone": "Friendly",
    "detectedTone": "Friendly",
    "score": 70
  },
  "informationPreservation": {
    "score": 100
  },
  "llmJudge": {
    "correctness": 9,
    "completeness": 9,
    "tone": 9,
    "hallucination": 10,
    "professionalism": 9,
    "overall": 9.4
  }
}
```

## Demo Screenshots

The following screenshots are included from the `public/` folder to show the working local UI:

### Main Interface

<img src="./public/Screenshot%202026-07-10%20220737.png" alt="Main interface of the email reply demo" width="100%" />

### Reply Generation

<img src="./public/Screenshot%202026-07-10%20220745.png" alt="Reply generation view" width="100%" />

### Evaluation Output

<img src="./public/Screenshot%202026-07-10%20220755.png" alt="Evaluation output view" width="100%" />

## Running Locally

Install dependencies:

```bash
npm install
```

Start the server:

```bash
npm run dev
```

### Environment Variables

Create a `.env` file with:

```env
ANTHROPIC_API_KEY=your_key_here
ANTHROPIC_MODEL=claude-sonnet-4-6
PORT=3000
```

## Folder Structure

```text
project/
├─ data/
│  └─ dataset.json
├─ scripts/
│  └─ generateDataset.js
├─ src/
│  ├─ app.js
│  ├─ middleware/
│  │  └─ validateRequest.js
│  ├─ prompts/
│  │  ├─ judgePrompt.js
│  │  └─ replyPrompt.js
│  ├─ routes/
│  │  ├─ evaluate.js
│  │  ├─ generate.js
│  │  ├─ health.js
│  │  └─ index.js
│  ├─ services/
│  │  ├─ evaluator.js
│  │  ├─ hallucinationChecker.js
│  │  ├─ keyPointScorer.js
│  │  ├─ llmJudge.js
│  │  └─ replyGenerator.js
│  └─ utils/
│     ├─ env.js
│     └─ http.js
├─ .env
└─ README.md
```

## Trade-offs

With more time, the system could be improved by:

- Embedding-based similarity for more robust semantic matching
- Better entity extraction for names, dates, IDs, and domain-specific entities
- More sophisticated hallucination detection
- Streaming generation for faster perceived response time
- Better dataset coverage across more business scenarios

These were not added in order to keep the submission focused, maintainable, and realistic for the challenge constraints.

## Trade-offs

Given the 100-minute challenge constraint, the implementation focuses on a robust evaluation pipeline rather than retrieval augmentation.

The benchmark dataset is currently used for evaluation only. A future version could retrieve semantically similar email examples before generation to provide in-context examples (RAG/Few-shot Retrieval), potentially improving reply quality.

## Why no Retrieval Layer?

The benchmark dataset is intentionally used as an evaluation corpus rather than a retrieval corpus.

Since the challenge primarily emphasizes measuring response quality and factual accuracy, engineering effort was focused on building a transparent evaluation engine.

The architecture remains compatible with adding semantic retrieval in the future without changing the evaluator.

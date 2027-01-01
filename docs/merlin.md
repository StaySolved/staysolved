# How Merlin works

Merlin is StaySolved's AI assistant. People ask it about their plant in plain words ("what fixed the underweight packs on Line 2 before?", "which shift takes longest to fix things?") and it answers from the plant's own data: issues and their fixes, root causes, PM, changeovers, quality holds and the team.

Merlin is optional. It switches on when an AI key is set (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GOOGLE_API_KEY` in `server/.env`, or in the app under AI settings) and stays hidden without one. The public demo never calls an AI: it shows answers recorded once from the real Merlin.

The code is in `server/services/aiService.js` (the pipeline, `_chatV2`), `merlinTools.js` and `merlinToolHandlers.js` (what it can look up), and the services each step names below.

## The steps of one answer

1. **Context.** Who is asking (their role and permissions), the conversation so far, and what is happening in the plant now.
2. **Hard blocks.** Some requests are refused before any AI runs, with a firm answer and the safe way to do it. Example: "can I reach into the wrapper without locking it out?" (`riskScorer.js`).
3. **Intent.** A small, cheap model reads the question: what kind it is (status, troubleshooting, analytics, safety...) and which machines and data it is about (`intentEngine.js`).
4. **Risk tier.** The intent and the words in the question set how careful the answer must be: critical (safety), high (quality, troubleshooting), standard, analytical or low. Three or more open issues on a machine the question names make it critical.
5. **Clarification.** A question too vague to answer well ("the mixer isn't working") gets a short question back instead of a guess.
6. **Retrieval.** Data the question obviously needs is fetched up front: open issues, PM, changeovers, work notes (`dataRetrievalService.js`), and past fixes and uploaded documents (`documentRetrievalService.js`). Machines the plant doesn't have are named as such, so Merlin says "this plant has no Line 4" instead of inventing one.
7. **Evidence.** What was found is assembled into a numbered evidence package the answer must stand on (`evidenceAssembler.js`).
8. **Sufficiency gate.** On the critical and high tiers, if the evidence is too thin, Merlin says what it doesn't know instead of answering (`sufficiencyGate.js`).
9. **Answer, with lookups.** The main model writes the answer. It can look more up first with tools: query issues, PM, changeovers and the team; get statistics (the same numbers as the Issue Analytics page); search past fixes and documents. Every tool checks the person's permissions, so Merlin never shows someone data their role can't see. Lookups are available on every tier; the tier decides how strictly the answer must stick to evidence, not whether Merlin may look.
10. **Post-processing.** Claims are checked against the evidence, citations are tidied, and a safety notice is added only when the answer tells someone to do something physical at a machine (`responsePostProcessor.js`).

The chat page streams the answer as it is written, with the lookups shown under it ("Data retrieved").

## What the plant tells it

An administrator can write short texts for Merlin under its settings (how the plant is set up, what it calls things), for everyone or for the roles they name. They go with every question (`MerlinKnowledge`, `merlinKnowledgeLoader.js`). Uploaded manuals and procedures are searched instead, and quoted with their page.

## Memory

- **The conversation.** Its last messages, a summary of the earlier ones and the machines it is about go with every question (`conversationService.js`).
- **Things worth remembering across conversations** ("the Line 3 splice table was realigned on Nov 2"). Merlin saves one with `remember_insight` and looks for one with `recall_memories`; from the second question of a conversation on, the three that fit its last answer best are also given to it (`memoryService.js`, `MerlinMemory`). On the high tier it can save and not look; on the critical tier it has neither tool.
- **Notes about a person.** The machines they ask about and what they say about how they like answers (`observe_user`, `MerlinUserProfile`). Nobody is rated: a note about a strength, a gap or a mistake is refused. Each person sees their notes on their Profile and can clear them. **They are kept and shown, and no answer uses them yet.**

## In the code and not used by an answer yet

- The notes about a person, as above.
- Patterns mentioned unasked, such as the same machine coming up again this week (`proactiveService.js`).
- `_chatV1` in `aiService.js` and `agents/CognitiveAgent.js`, an earlier way of answering that `FEATURES.PIPELINE_V2` keeps off. It reads the person's notes, the knowledge entries and the patterns.

## Search without Atlas

On MongoDB Atlas, past fixes and documents are found by meaning (vector search; see the README for the indexes). On any other MongoDB, Merlin matches words instead, ignoring plural and -ing endings, so "film breaks" still finds "Film break".

## Measuring it

`npm run bench:merlin` (in `server/`) builds the demo plant in a throwaway database and asks 21 questions with known answers, scoring each one and whether Merlin looked the data up. Read the answers as well as the score. On January 1, 2027 OpenAI's models (`gpt-6-sol`, with `gpt-6-luna` for the light jobs) got 21 and 20 of the 21 fully right in two runs, for about $0.70 each; Claude and Gemini have not been measured. A run costs nothing on your own AI server. Each question has five minutes; one that gets no answer scores 0 and the run goes on.

## Models

Each job has a strong or a light model (`server/services/llm/modelConfig.js`, the one place that names them); with only one provider's key, every job uses that provider's model of the same strength. An administrator can name another model in the AI settings for the answers, for reading the question, for a conversation's summary and title, for an issue's analysis, for what the resolve form suggests, and for the diagram and table pages of manuals. What a model takes in a request (a temperature, how much it may think, how its answer is limited) is decided at the top of each provider's file in the same folder, so that is where to look when a provider brings out a model that asks for something new. When a provider switches a model off, Merlin says so and sends the person to an administrator. With `AI_BASE_URL` and `AI_MODEL` set, every job goes to your own AI server instead (Ollama, LM Studio, vLLM or anything with an OpenAI-compatible API), and no cloud provider is used at all; `AI_MODEL_LIGHT` names a smaller model for the light jobs (`server/services/llm/localAI.js`). A small local model looks the data up but misreads it about half the time (54% on the benchmark with a 3-billion-parameter model, against 99% and 100% with `gpt-6-sol`), so measure the model you plan to use: see the README, "Merlin on your own AI server".

/**
 * LLM Configuration
 *
 * Sets up the language model that powers the agent's reasoning.
 *
 * We use Groq's hosted Llama 3.1 8B model for fast inference.
 * `temperature: 0` makes the model deterministic — it always picks the
 * most likely token, which is ideal for tool-calling tasks where we want
 * reliable, predictable behavior (not creative writing).
 *
 * `.bindTools(todoTools)` tells the model about the available tools
 * (create, list, update, delete) so it can generate structured tool_call
 * messages instead of plain text when it decides an action is needed.
 */
import { ChatGroq } from "@langchain/groq";
import { todoTools } from "./tools/todoTools.js";

export const model = new ChatGroq({
  model: "llama-3.1-8b-instant",
  temperature: 0,
}).bindTools(todoTools);

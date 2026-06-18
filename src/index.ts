/**
 * Entry Point — Demo Runner
 *
 * This script demonstrates the LangGraph todo agent by simulating a
 * multi-turn conversation. It sends a sequence of natural language
 * messages and prints each agent response.
 *
 * The conversation maintains state across turns — the agent remembers
 * previous messages so it can refer back to earlier todos by description
 * (e.g., "Mark the LangGraph demo task as done" works because the agent
 * can list todos and find the matching one).
 *
 * Run with: npm start (or: npx tsx src/index.ts)
 */
import "dotenv/config";
import { HumanMessage } from "@langchain/core/messages";
import { graph } from "./graph.js";

async function main() {
  // Simulated user inputs — each is processed sequentially
  const inputs = [
    "Add a todo to buy oat milk tomorrow.",
    "Add a todo to finish the LangGraph demo by Friday.",
    "What todos are still open?",
    "Mark the LangGraph demo task as done.",
    "Show me all todos.",
  ];

  // Message history — accumulates across turns so the agent has context
  let messages: any[] = [];

  for (const input of inputs) {
    console.log("\nUser:", input);

    // Invoke the graph with the full conversation history + new message.
    // The graph runs the agent → tool → agent loop until it produces
    // a final text response (no more tool calls).
    const result = await graph.invoke({
      messages: [...messages, new HumanMessage(input)],
    });

    // Carry forward the full message history for the next turn
    messages = result.messages;

    // The last message in the result is always the agent's final response
    const lastMessage = result.messages[result.messages.length - 1];
    console.log("Agent:", lastMessage.content);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {});

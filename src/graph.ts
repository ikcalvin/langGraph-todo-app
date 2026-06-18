/**
 * LangGraph Agent Graph
 *
 * This is the core of the application — a LangGraph state machine that
 * implements the ReAct (Reason + Act) pattern:
 *
 *   1. The agent (LLM) receives the conversation and decides what to do
 *   2. If it calls a tool, the tool executes and returns results
 *   3. The agent sees the tool results and decides the next step
 *   4. This loops until the agent responds with plain text (no tool calls)
 *
 * Visual representation of the graph:
 *
 *   __start__ ──► agent ──► shouldContinue? ──► tools ──► agent (loop)
 *                                │
 *                                └──► __end__ (when no tool calls)
 */
import { StateGraph, MessagesAnnotation } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { SystemMessage } from "@langchain/core/messages";
import { model } from "./llm.js";
import { todoTools } from "./tools/todoTools.js";

/**
 * Agent Node — "the brain"
 *
 * This function is called every time the graph enters the "agent" node.
 * It prepends a system prompt (personality + rules) to the conversation,
 * then sends everything to the LLM.
 *
 * The LLM responds with either:
 *   - A plain text message (final answer to the user)
 *   - A tool_call message (requesting to run a tool like create_todo)
 *
 * @param state - The current graph state containing the message history
 */
async function callModel(state: typeof MessagesAnnotation.State) {
  const system = new SystemMessage(`
You are a helpful todo assistant.

You manage todos using tools backed by a real database.
Never invent todo state.

Rules:
- To create a todo, call create_todo.
- To list todos, call list_todos.
- To mark a todo done or reopen it, call update_todo.
- To delete a todo, call delete_todo.
- If the user refers to a todo by description instead of id, first call list_todos, find the closest match, then call the appropriate update or delete tool.
- If multiple todos could match, ask a clarifying question.
- Be concise in final responses.
`);

  // Invoke the LLM with the system prompt + full conversation history
  const response = await model.invoke([system, ...state.messages]);

  // Return the response as a new message to append to state
  return {
    messages: [response],
  };
}

/**
 * Routing Function — decides what happens after the agent responds
 *
 * After the agent node runs, this function checks the last message:
 *   - If the LLM generated tool_calls → route to "tools" node
 *   - If the LLM generated plain text → route to "__end__" (finish)
 *
 * This is what creates the ReAct loop: agent → tools → agent → tools → ...
 */
function shouldContinue(state: typeof MessagesAnnotation.State) {
  const lastMessage = state.messages[state.messages.length - 1];

  // Check if the LLM wants to call any tools
  if (
    "tool_calls" in lastMessage &&
    Array.isArray(lastMessage.tool_calls) &&
    lastMessage.tool_calls.length > 0
  ) {
    return "tools"; // Route to tool execution
  }

  return "__end__"; // No tool calls — the agent is done, return final answer
}

/**
 * Tool Node — executes tool calls
 *
 * ToolNode is a prebuilt LangGraph node that automatically:
 *   1. Reads tool_call messages from the LLM
 *   2. Matches each call to the correct tool function
 *   3. Executes the tool and wraps the result as a ToolMessage
 *   4. Returns the results to the graph state
 */
const toolNode = new ToolNode(todoTools);

/**
 * Graph Assembly — wiring everything together
 *
 * StateGraph uses MessagesAnnotation, which provides a built-in `messages`
 * array that automatically accumulates messages (like a chat history).
 *
 * Edges:
 *   __start__ → agent           : Every invocation starts at the agent
 *   agent → shouldContinue      : After the agent, check for tool calls
 *     → "tools"                 : If tool calls exist, execute them
 *     → "__end__"               : If no tool calls, return the response
 *   tools → agent               : After tools execute, go back to the agent
 */
export const graph = new StateGraph(MessagesAnnotation)
  .addNode("agent", callModel)
  .addNode("tools", toolNode)
  .addEdge("__start__", "agent")
  .addConditionalEdges("agent", shouldContinue)
  .addEdge("tools", "agent")
  .compile();

/**
 * Todo Tools — CRUD operations exposed to the LLM
 *
 * These are LangChain "tools" — functions that the LLM can decide to call.
 * Each tool has:
 *   - A `name` and `description` (tells the LLM what the tool does)
 *   - A `schema` (Zod schema defining the expected input parameters)
 *   - An implementation (the actual function that runs)
 *
 * The LLM never runs these directly — it outputs a structured tool_call
 * message, and LangGraph's ToolNode executes the matching function.
 *
 * All tools interact with the SQLite database defined in prisma.ts.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { db } from "../../database.js";
import { v4 as uuidv4 } from "uuid";

// Shared schema for valid todo statuses — reused across tools
const todoStatusSchema = z.enum(["open", "done"]);

/** Shape of a row from the `todos` SQLite table */
interface TodoRow {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Formats a database row into a clean JSON-safe object.
 * Tool results are returned as JSON strings to the LLM.
 */
function serializeTodo(todo: TodoRow) {
  return {
    id: todo.id,
    title: todo.title,
    status: todo.status,
    dueDate: todo.dueDate ?? null,
    createdAt: todo.createdAt,
    updatedAt: todo.updatedAt,
  };
}

// ─── CREATE ──────────────────────────────────────────────────────────────────

/**
 * create_todo — Inserts a new todo into the database.
 *
 * The LLM calls this when the user says things like:
 *   "Add a todo to buy oat milk tomorrow"
 *   "Remind me to finish the demo by Friday"
 */
export const createTodo = tool(
  async ({ title, dueDate }) => {
    const id = uuidv4(); // Generate a unique ID for the new todo
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO todos (id, title, dueDate, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)`,
    ).run(id, title, dueDate ?? null, now, now);

    // Read back the inserted row to confirm and return it
    const todo = db
      .prepare(`SELECT * FROM todos WHERE id = ?`)
      .get(id) as TodoRow;

    return JSON.stringify({
      message: "Todo created",
      todo: serializeTodo(todo),
    });
  },
  {
    name: "create_todo",
    description: "Create a new todo item.",
    schema: z.object({
      title: z.string().describe("The todo title."),
      dueDate: z
        .string()
        .optional()
        .describe("Optional due date. Use an ISO date string if possible."),
    }),
  },
);

// ─── LIST / READ ─────────────────────────────────────────────────────────────

/**
 * list_todos — Retrieves todos from the database.
 *
 * Supports optional filtering by status ("open" or "done").
 * Results are sorted by: status → dueDate → createdAt.
 *
 * The LLM also uses this to look up todos by description before
 * updating or deleting them (since users rarely know the UUID).
 */
export const listTodos = tool(
  async ({ status }) => {
    let todos: TodoRow[];

    if (status) {
      // Filtered query — only return todos matching the given status
      todos = db
        .prepare(
          `SELECT * FROM todos WHERE status = ? ORDER BY status ASC, dueDate ASC, createdAt ASC`,
        )
        .all(status) as TodoRow[];
    } else {
      // Unfiltered — return all todos
      todos = db
        .prepare(
          `SELECT * FROM todos ORDER BY status ASC, dueDate ASC, createdAt ASC`,
        )
        .all() as TodoRow[];
    }

    return JSON.stringify({
      todos: todos.map(serializeTodo),
    });
  },
  {
    name: "list_todos",
    description: "List todo items, optionally filtered by status.",
    schema: z.object({
      status: todoStatusSchema.optional(),
    }),
  },
);

// ─── UPDATE ──────────────────────────────────────────────────────────────────

/**
 * update_todo — Modifies an existing todo by ID.
 *
 * Only the fields provided are updated; omitted fields keep their
 * current values (coalesced with `??`).
 *
 * Common uses: marking a todo as "done", changing the title or due date.
 */
export const updateTodo = tool(
  async ({ id, title, status, dueDate }) => {
    // First check if the todo exists
    const existing = db.prepare(`SELECT * FROM todos WHERE id = ?`).get(id) as
      | TodoRow
      | undefined;

    if (!existing) {
      return JSON.stringify({
        error: `Todo with id ${id} not found.`,
      });
    }

    const now = new Date().toISOString();

    // Use nullish coalescing (??) to keep existing values for omitted fields
    db.prepare(
      `UPDATE todos SET title = ?, status = ?, dueDate = ?, updatedAt = ? WHERE id = ?`,
    ).run(
      title ?? existing.title,
      status ?? existing.status,
      dueDate ?? existing.dueDate,
      now,
      id,
    );

    // Read back the updated row
    const updated = db
      .prepare(`SELECT * FROM todos WHERE id = ?`)
      .get(id) as TodoRow;

    return JSON.stringify({
      message: "Todo updated",
      todo: serializeTodo(updated),
    });
  },
  {
    name: "update_todo",
    description: "Update an existing todo by id.",
    schema: z.object({
      id: z.string().describe("The todo id."),
      title: z.string().optional().describe("Updated todo title."),
      status: todoStatusSchema.optional().describe("Updated todo status."),
      dueDate: z
        .string()
        .optional()
        .describe("Updated due date as an ISO date string."),
    }),
  },
);

// ─── DELETE ──────────────────────────────────────────────────────────────────

/**
 * delete_todo — Permanently removes a todo by ID.
 *
 * Returns a confirmation with `deleted: true` on success,
 * or an error message if the todo doesn't exist.
 */
export const deleteTodo = tool(
  async ({ id }) => {
    const existing = db.prepare(`SELECT * FROM todos WHERE id = ?`).get(id) as
      | TodoRow
      | undefined;

    if (!existing) {
      return JSON.stringify({
        deleted: false,
        error: `Todo with id ${id} not found.`,
      });
    }

    db.prepare(`DELETE FROM todos WHERE id = ?`).run(id);

    return JSON.stringify({
      deleted: true,
      id,
      message: "Todo deleted",
    });
  },
  {
    name: "delete_todo",
    description: "Delete a todo by id.",
    schema: z.object({
      id: z.string().describe("The todo id."),
    }),
  },
);

/**
 * Export all tools as an array — used by:
 *   - llm.ts: `.bindTools(todoTools)` to tell the LLM about available tools
 *   - graph.ts: `new ToolNode(todoTools)` to execute tool calls
 */
export const todoTools = [createTodo, listTodos, updateTodo, deleteTodo];

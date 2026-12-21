import type { z } from "zod";
import type { ChatMessage, Complete, ToolSpec } from "./llm";

interface ToolBase {
  name: string;
  description: string;
  /** JSON Schema shown to the model. */
  parameters: Record<string, unknown>;
  /** The same rules, checked before the tool runs: the model's arguments are untrusted. */
  schema: z.ZodType;
}

/** Reads data. A result may carry `attachments` for the page; they are not shown to the model. */
export interface ReadTool<Context> extends ToolBase {
  kind: "read";
  run: (args: never, context: Context) => Promise<unknown>;
}

/**
 * Changes something. The agent cannot do it: `propose` checks the request
 * and describes it, and the user approves or declines it later.
 */
export interface ActionTool<Context> extends ToolBase {
  kind: "action";
  action: string;
  propose: (args: never, context: Context) => Promise<{ summary: string; payload: Record<string, unknown> } | { error: string }>;
}

export type AgentTool<Context> = ReadTool<Context> | ActionTool<Context>;

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface Proposal {
  id: string;
  summary: string;
  expiresAt: string;
}

export interface ToolEvent {
  tool: string;
  decision: "executed" | "proposed" | "invalid_input" | "unknown_tool" | "failed" | "limit_reached";
  detail?: string;
}

export type RunStatus = "completed" | "step_limit" | "time_limit" | "failed";

export interface AgentResult {
  status: RunStatus;
  reply: string;
  toolsUsed: string[];
  attachments: unknown[];
  proposals: Proposal[];
  events: ToolEvent[];
  usage: { inputTokens: number; outputTokens: number };
}

export const LIMITS = {
  /** Model calls per answer. */
  maxSteps: 5,
  /** Tool calls per answer, however the model batches them. */
  maxToolCalls: 8,
  /** Changes one answer may propose. */
  maxProposals: 3,
  /** The whole answer, model calls included. */
  runTimeMs: 45_000,
  /** One tool. */
  toolTimeoutMs: 10_000,
};

const FALLBACK: Record<Exclude<RunStatus, "completed">, string> = {
  step_limit: "That took too many steps. Could you ask in a simpler way?",
  time_limit: "Sorry, that took too long. Please try again.",
  failed: "The assistant could not answer just now. Please try again.",
};

const withTimeout = <T>(work: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("tool timed out")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

/**
 * Runs one answer: the model may call tools, each result going back to it,
 * within the step, tool-call and time limits, before it must answer in words.
 */
export const runAgent = async <Context>(input: {
  system: string;
  history: HistoryMessage[];
  tools: AgentTool<Context>[];
  context: Context;
  complete: Complete;
  /** Stores a proposed change for the user to approve. */
  propose: (action: string, payload: Record<string, unknown>, summary: string) => Promise<Proposal>;
  limits?: Partial<typeof LIMITS>;
  now?: () => number;
}): Promise<AgentResult> => {
  const limits = { ...LIMITS, ...input.limits };
  const now = input.now ?? Date.now;
  const started = now();
  const specs: ToolSpec[] = input.tools.map((tool) => ({
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }));
  const messages: ChatMessage[] = [{ role: "system", content: input.system }, ...input.history];
  const result: AgentResult = {
    status: "completed",
    reply: "",
    toolsUsed: [],
    attachments: [],
    proposals: [],
    events: [],
    usage: { inputTokens: 0, outputTokens: 0 },
  };
  let toolCalls = 0;
  const finish = (status: Exclude<RunStatus, "completed">) => ({ ...result, status, reply: FALLBACK[status] });

  const runTool = async (name: string, rawArgs: string): Promise<unknown> => {
    toolCalls += 1;
    const tool = input.tools.find((candidate) => candidate.name === name);
    if (!tool) {
      result.events.push({ tool: name, decision: "unknown_tool" });
      return { error: `There is no tool called ${name}.` };
    }
    if (toolCalls > limits.maxToolCalls) {
      result.events.push({ tool: name, decision: "limit_reached" });
      return { error: "Tool limit reached for this answer. Answer with what you have." };
    }
    const timeLeft = limits.runTimeMs - (now() - started);
    if (timeLeft <= 0) {
      result.events.push({ tool: name, decision: "limit_reached", detail: "out of time" });
      return { error: "No time left. Answer with what you have." };
    }
    let args: unknown;
    try {
      args = JSON.parse(rawArgs || "{}");
    } catch {
      args = undefined;
    }
    const parsed = tool.schema.safeParse(args);
    if (!parsed.success) {
      result.events.push({ tool: name, decision: "invalid_input" });
      return { error: `Invalid arguments: ${parsed.error.issues.map((issue) => issue.message).join("; ")}` };
    }

    try {
      if (tool.kind === "action") {
        if (result.proposals.length >= limits.maxProposals) {
          result.events.push({ tool: name, decision: "limit_reached", detail: "too many proposals" });
          return { error: "Enough changes proposed for now. Ask the user to review them first." };
        }
        const prepared = await withTimeout(tool.propose(parsed.data as never, input.context), Math.min(limits.toolTimeoutMs, timeLeft));
        if ("error" in prepared) {
          result.events.push({ tool: name, decision: "failed", detail: prepared.error });
          return prepared;
        }
        const proposal = await input.propose(tool.action, prepared.payload, prepared.summary);
        result.proposals.push(proposal);
        result.toolsUsed.push(name);
        result.events.push({ tool: name, decision: "proposed", detail: proposal.id });
        return {
          status: "awaiting_approval",
          proposed: prepared.summary,
          note: "Nothing has changed yet. The user must press Approve below your answer. Say what you proposed; never say it is done.",
        };
      }
      const output = await withTimeout(tool.run(parsed.data as never, input.context), Math.min(limits.toolTimeoutMs, timeLeft));
      result.toolsUsed.push(name);
      result.events.push({ tool: name, decision: "executed" });
      if (output && typeof output === "object" && "attachments" in output && Array.isArray(output.attachments)) {
        const { attachments, ...forModel } = output;
        result.attachments.push(...attachments);
        return forModel;
      }
      return output;
    } catch (error) {
      // The model is told only that it failed; details stay in the server log.
      console.error(`Agent tool ${name} failed`, error);
      result.events.push({ tool: name, decision: "failed" });
      return { error: "That did not work. Try again later." };
    }
  };

  for (let step = 0; step < limits.maxSteps; step += 1) {
    if (now() - started >= limits.runTimeMs) return finish("time_limit");
    let answer;
    try {
      answer = await input.complete(messages, specs);
    } catch (error) {
      // What was spent and proposed so far is still returned, so it is counted.
      console.error("The model call failed", error);
      return finish("failed");
    }
    result.usage.inputTokens += answer.usage?.inputTokens ?? 0;
    result.usage.outputTokens += answer.usage?.outputTokens ?? 0;
    if (!answer.toolCalls.length) {
      result.reply = answer.content?.trim() || "Sorry, I have no answer to that.";
      return result;
    }
    messages.push({ role: "assistant", content: answer.content, tool_calls: answer.toolCalls });
    for (const call of answer.toolCalls) {
      const output = await runTool(call.function.name, call.function.arguments);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(output) });
    }
  }
  return finish("step_limit");
};

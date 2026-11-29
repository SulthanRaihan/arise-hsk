/**
 * LLM providers (PRD "Worker AI"). Question generation always runs as the OWNER's job (scheduled or by
 * admin command), never on behalf of another user, so it may use the owner's Claude Pro login via
 * `claude -p`. Writing grading for other users will use OpenAICompatProvider (Ollama) — added in step 5.
 */
import { spawn } from "node:child_process";

export interface LLMProvider {
  readonly name: string;
  /** one prompt in, JSON matching `schema` out */
  json(prompt: string, schema: object, opts?: { system?: string }): Promise<{ data: unknown; cost: number }>;
}

export class ClaudeCliProvider implements LLMProvider {
  readonly name: string;
  constructor(private model = process.env.CLAUDE_MODEL ?? "sonnet", private timeoutMs = 10 * 60_000) {
    this.name = `claude-cli:${model}`;
  }

  json(prompt: string, schema: object, opts: { system?: string } = {}) {
    // the CLI must not inherit this process's Claude/Anthropic variables (it would think it runs nested)
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC_)/.test(k)));
    const args = ["-p", prompt, "--model", this.model, "--output-format", "json", "--json-schema", JSON.stringify(schema),
      "--tools", "",
      // without these, every call would also carry the user's MCP servers, skills and plugins (~150k tokens)
      "--strict-mcp-config", "--disable-slash-commands", "--setting-sources", "project", "--no-session-persistence",
      "--system-prompt", opts.system ?? "You write accurate HSK exam material. Reply only through the required JSON."];
    return new Promise<{ data: unknown; cost: number }>((resolve, reject) => {
      const child = spawn("claude", args, { env, stdio: ["ignore", "pipe", "pipe"] });
      let out = "", err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      const timer = setTimeout(() => child.kill("SIGTERM"), this.timeoutMs);
      child.on("error", (e) => { clearTimeout(timer); reject(e); });
      child.on("close", (code) => {
        clearTimeout(timer);
        try {
          const res = JSON.parse(out);
          if (res.is_error) return reject(new Error(String(res.result ?? "claude error")));
          if (res.structured_output == null) return reject(new Error("no structured_output"));
          resolve({ data: res.structured_output, cost: Number(res.total_cost_usd ?? 0) });
        } catch {
          reject(new Error(`claude exited ${code}: ${(err || out).slice(0, 300)}`));
        }
      });
    });
  }
}

/**
 * Any OpenAI-compatible chat endpoint: local Ollama (http://ollama:11434/v1) for grading other users'
 * writing; later DeepSeek / Qwen APIs by changing the base URL and model. Never Anthropic (PRD).
 */
export class OpenAICompatProvider implements LLMProvider {
  readonly name: string;
  constructor(private baseUrl: string, private model: string, private apiKey = "ollama", private timeoutMs = 4 * 60_000) {
    this.name = `openai-compat:${model}`;
  }

  async json(prompt: string, schema: object, opts: { system?: string } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          messages: [
            ...(opts.system ? [{ role: "system", content: opts.system }] : []),
            { role: "user", content: prompt },
          ],
          response_format: { type: "json_schema", json_schema: { name: "result", strict: true, schema } },
        }),
      });
      if (!res.ok) throw new Error(`${this.name} HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const body = await res.json() as { choices?: { message?: { content?: string } }[] };
      const content = body.choices?.[0]?.message?.content ?? "";
      const start = content.indexOf("{"), end = content.lastIndexOf("}");
      if (start < 0 || end < start) throw new Error(`${this.name}: no JSON in reply`);
      return { data: JSON.parse(content.slice(start, end + 1)) as unknown, cost: 0 };
    } finally {
      clearTimeout(timer);
    }
  }
}

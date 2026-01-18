import { spawn, ChildProcess } from 'child_process';
import { workspace } from 'coc.nvim';

export interface ClaudeResponse {
  type: string;
  subtype?: string;
  content?: string;
  message?: {
    role: string;
    content: Array<{
      type: string;
      text?: string;
    }>;
  };
  session_id?: string;
  error?: string;
}

export interface ClaudeStreamMessage {
  type: string;
  message?: {
    role: string;
    content: Array<{ type: string; text?: string }>;
  };
  content_block_delta?: {
    delta: { text: string };
  };
}

export interface ClaudeClientConfig {
  cliPath: string;
  model: string;
  timeout: number;
  systemPrompt: string;
  workingDirectory?: string;
}

export class ClaudeClient {
  private config: ClaudeClientConfig;
  private sessionId: string | null = null;

  constructor(config: ClaudeClientConfig) {
    this.config = config;
  }

  private getArgs(prompt: string, streaming: boolean = false): string[] {
    const args: string[] = ['-p', '--output-format', streaming ? 'stream-json' : 'json'];

    if (this.config.model) {
      args.push('--model', this.config.model);
    }

    if (this.config.systemPrompt) {
      args.push('--system-prompt', this.config.systemPrompt);
    }

    if (this.sessionId) {
      args.push('--resume', this.sessionId);
    }

    args.push(prompt);

    return args;
  }

  async ask(prompt: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const args = this.getArgs(prompt, false);
      const cwd = this.config.workingDirectory || workspace.cwd;

      const child = spawn(this.config.cliPath, args, {
        cwd,
        env: { ...process.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data: Buffer) => {
        stdout += data.toString();
      });

      child.stderr.on('data', (data: Buffer) => {
        stderr += data.toString();
      });

      const timeout = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error(`Claude CLI timed out after ${this.config.timeout}ms`));
      }, this.config.timeout);

      child.on('close', (code: number | null) => {
        clearTimeout(timeout);

        if (code !== 0) {
          reject(new Error(`Claude CLI exited with code ${code}: ${stderr}`));
          return;
        }

        try {
          const response = this.parseResponse(stdout);
          resolve(response);
        } catch (e) {
          reject(new Error(`Failed to parse Claude response: ${e}`));
        }
      });

      child.on('error', (err: Error) => {
        clearTimeout(timeout);
        reject(new Error(`Failed to spawn Claude CLI: ${err.message}`));
      });
    });
  }

  async *askStream(prompt: string): AsyncGenerator<string, void, unknown> {
    const args = this.getArgs(prompt, true);
    const cwd = this.config.workingDirectory || workspace.cwd;

    const child = spawn(this.config.cliPath, args, {
      cwd,
      env: { ...process.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let buffer = '';

    const processLine = (line: string): string | null => {
      if (!line.trim()) return null;

      try {
        const data: ClaudeStreamMessage = JSON.parse(line);

        if (data.type === 'assistant' && data.message) {
          const textContent = data.message.content.find(c => c.type === 'text');
          if (textContent?.text) {
            return textContent.text;
          }
        }

        if (data.type === 'content_block_delta' && data.content_block_delta) {
          return data.content_block_delta.delta.text;
        }

        if (data.type === 'result' && data.session_id) {
          this.sessionId = data.session_id;
        }
      } catch {
        // Skip invalid JSON lines
      }

      return null;
    };

    for await (const chunk of child.stdout) {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const text = processLine(line);
        if (text) {
          yield text;
        }
      }
    }

    // Process remaining buffer
    if (buffer.trim()) {
      const text = processLine(buffer);
      if (text) {
        yield text;
      }
    }
  }

  private parseResponse(output: string): string {
    const lines = output.trim().split('\n');

    for (const line of lines) {
      if (!line.trim()) continue;

      try {
        const data: ClaudeResponse = JSON.parse(line);

        if (data.type === 'result') {
          if (data.session_id) {
            this.sessionId = data.session_id;
          }

          if (data.subtype === 'success' && data.message) {
            const textContent = data.message.content.find(c => c.type === 'text');
            if (textContent?.text) {
              return textContent.text;
            }
          }

          if (data.subtype === 'error_max_turns') {
            throw new Error('Max turns exceeded');
          }
        }
      } catch (e) {
        // Continue parsing other lines
      }
    }

    // Fallback: try to find any text content
    for (const line of lines) {
      try {
        const data = JSON.parse(line);
        if (data.content) {
          return data.content;
        }
      } catch {
        // Skip
      }
    }

    throw new Error('No valid response found in Claude output');
  }

  clearSession(): void {
    this.sessionId = null;
  }

  getSessionId(): string | null {
    return this.sessionId;
  }
}

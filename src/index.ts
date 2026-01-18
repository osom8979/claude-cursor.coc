import {
  commands,
  ExtensionContext,
  window,
  workspace,
  FloatFactory,
} from 'coc.nvim';
import { ClaudeClient, ClaudeClientConfig } from './claude-client';

let client: ClaudeClient | null = null;

function getConfig(): ClaudeClientConfig {
  const config = workspace.getConfiguration('claude');
  return {
    cliPath: config.get<string>('cliPath', 'claude'),
    model: config.get<string>('model', ''),
    timeout: config.get<number>('timeout', 120000),
    systemPrompt: config.get<string>('systemPrompt', ''),
    workingDirectory: workspace.cwd,
  };
}

function getClient(): ClaudeClient {
  if (!client) {
    client = new ClaudeClient(getConfig());
  }
  return client;
}

async function getSelectedText(): Promise<string | null> {
  const doc = await workspace.document;
  if (!doc) return null;

  const mode = await workspace.nvim.call('mode') as string;

  if (mode === 'v' || mode === 'V' || mode === '\x16') {
    // Visual mode - get selected text
    await workspace.nvim.command('normal! "vy');
    const text = await workspace.nvim.call('getreg', ['v']) as string;
    return text || null;
  }

  // Try to get visual selection marks
  const [startLine, startCol] = await workspace.nvim.call('getpos', ["'<"]) as number[];
  const [endLine, endCol] = await workspace.nvim.call('getpos', ["'>"]) as number[];

  if (startLine > 0 && endLine > 0) {
    const lines = doc.textDocument.getText().split('\n');
    const selectedLines = lines.slice(startLine - 1, endLine);
    if (selectedLines.length > 0) {
      // Adjust first and last line based on columns
      if (selectedLines.length === 1) {
        selectedLines[0] = selectedLines[0].substring(startCol - 1, endCol);
      } else {
        selectedLines[0] = selectedLines[0].substring(startCol - 1);
        selectedLines[selectedLines.length - 1] = selectedLines[selectedLines.length - 1].substring(0, endCol);
      }
      return selectedLines.join('\n');
    }
  }

  return null;
}

async function getCurrentFileContext(): Promise<string> {
  const doc = await workspace.document;
  if (!doc) return '';

  const filePath = doc.uri;
  const content = doc.textDocument.getText();
  const languageId = doc.textDocument.languageId;

  return `File: ${filePath}\nLanguage: ${languageId}\n\n\`\`\`${languageId}\n${content}\n\`\`\``;
}

async function showOutput(title: string, content: string): Promise<void> {
  const lines = content.split('\n');

  // Create output channel for the response
  const outputChannel = window.createOutputChannel('Claude');
  outputChannel.clear();
  outputChannel.appendLine(`=== ${title} ===\n`);
  outputChannel.appendLine(content);
  outputChannel.show();
}

async function showFloatingWindow(content: string): Promise<void> {
  const doc = await workspace.document;
  if (!doc) return;

  const floatFactory = new FloatFactory(workspace.nvim);
  const lines = content.split('\n').map(line => ({ content: line, filetype: 'markdown' }));

  await floatFactory.show([{
    content: content,
    filetype: 'markdown'
  }]);
}

async function askClaude(prompt: string, showInFloat: boolean = false): Promise<void> {
  const statusItem = window.createStatusBarItem(0, { progress: true });
  statusItem.text = 'Claude is thinking...';
  statusItem.show();

  try {
    const claudeClient = getClient();
    const response = await claudeClient.ask(prompt);

    if (showInFloat) {
      await showFloatingWindow(response);
    } else {
      await showOutput('Claude Response', response);
    }
  } catch (e) {
    window.showErrorMessage(`Claude error: ${e}`);
  } finally {
    statusItem.dispose();
  }
}

export async function activate(context: ExtensionContext): Promise<void> {
  const config = workspace.getConfiguration('claude');
  const isEnabled = config.get<boolean>('enable', true);

  if (!isEnabled) {
    return;
  }

  // Initialize client
  client = new ClaudeClient(getConfig());

  // Watch for configuration changes
  context.subscriptions.push(
    workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('claude')) {
        client = new ClaudeClient(getConfig());
      }
    })
  );

  // Command: Ask about selected code
  context.subscriptions.push(
    commands.registerCommand('claude.ask', async () => {
      const selectedText = await getSelectedText();

      const question = await window.requestInput('Ask Claude about this code:');
      if (!question) return;

      let prompt: string;
      if (selectedText) {
        prompt = `Here is some code:\n\n\`\`\`\n${selectedText}\n\`\`\`\n\nQuestion: ${question}`;
      } else {
        const context = await getCurrentFileContext();
        prompt = `${context}\n\nQuestion: ${question}`;
      }

      await askClaude(prompt);
    })
  );

  // Command: Explain selected code
  context.subscriptions.push(
    commands.registerCommand('claude.explain', async () => {
      const selectedText = await getSelectedText();
      if (!selectedText) {
        window.showWarningMessage('Please select some code first');
        return;
      }

      const prompt = `Please explain the following code in detail:\n\n\`\`\`\n${selectedText}\n\`\`\``;
      await askClaude(prompt);
    })
  );

  // Command: Refactor selected code
  context.subscriptions.push(
    commands.registerCommand('claude.refactor', async () => {
      const selectedText = await getSelectedText();
      if (!selectedText) {
        window.showWarningMessage('Please select some code first');
        return;
      }

      const instruction = await window.requestInput('How should I refactor this code?');
      if (!instruction) {
        // Default refactoring
        const prompt = `Please refactor the following code to improve its quality, readability, and maintainability. Explain the changes you made:\n\n\`\`\`\n${selectedText}\n\`\`\``;
        await askClaude(prompt);
      } else {
        const prompt = `Please refactor the following code according to this instruction: "${instruction}"\n\n\`\`\`\n${selectedText}\n\`\`\``;
        await askClaude(prompt);
      }
    })
  );

  // Command: Fix errors in code
  context.subscriptions.push(
    commands.registerCommand('claude.fix', async () => {
      const selectedText = await getSelectedText();
      if (!selectedText) {
        window.showWarningMessage('Please select some code first');
        return;
      }

      const errorMessage = await window.requestInput('What error are you seeing? (optional)');

      let prompt: string;
      if (errorMessage) {
        prompt = `Please fix the following code. The error is: "${errorMessage}"\n\n\`\`\`\n${selectedText}\n\`\`\``;
      } else {
        prompt = `Please identify and fix any bugs or errors in the following code:\n\n\`\`\`\n${selectedText}\n\`\`\``;
      }

      await askClaude(prompt);
    })
  );

  // Command: Review code
  context.subscriptions.push(
    commands.registerCommand('claude.review', async () => {
      const selectedText = await getSelectedText();

      let prompt: string;
      if (selectedText) {
        prompt = `Please review the following code. Check for bugs, security issues, performance problems, and suggest improvements:\n\n\`\`\`\n${selectedText}\n\`\`\``;
      } else {
        const context = await getCurrentFileContext();
        prompt = `Please review the following file. Check for bugs, security issues, performance problems, and suggest improvements:\n\n${context}`;
      }

      await askClaude(prompt);
    })
  );

  // Command: Open chat
  context.subscriptions.push(
    commands.registerCommand('claude.chat', async () => {
      const input = await window.requestInput('Chat with Claude:');
      if (!input) return;

      const context = await getCurrentFileContext();
      const prompt = `Current file context:\n${context}\n\nUser message: ${input}`;

      await askClaude(prompt);
    })
  );

  // Command: Clear session
  context.subscriptions.push(
    commands.registerCommand('claude.clearSession', async () => {
      getClient().clearSession();
      window.showInformationMessage('Claude session cleared');
    })
  );

  window.showInformationMessage('coc-claude activated');
}

export function deactivate(): void {
  client = null;
}

# coc-claude

Claude Code integration for [coc.nvim](https://github.com/neoclide/coc.nvim).

This plugin allows you to interact with Claude directly from Neovim/Vim using the Claude CLI.

## Requirements

- [coc.nvim](https://github.com/neoclide/coc.nvim)
- [Claude Code CLI](https://claude.ai/code) installed and configured

## Installation

### Using vim-plug

```vim
Plug 'neoclide/coc.nvim', {'branch': 'release'}
```

Then install coc-claude:

```vim
:CocInstall coc-claude
```

Or install from source:

```vim
Plug 'user/coc-claude', {'do': 'npm install && npm run build'}
```

### Manual Installation

```bash
cd ~/.config/coc/extensions
npm install /path/to/coc-claude
```

Or link for development:

```bash
cd /path/to/coc-claude
npm install
npm run build
cd ~/.config/coc/extensions
npm install /path/to/coc-claude
```

## Commands

| Command | Description |
|---------|-------------|
| `:CocCommand claude.ask` | Ask Claude about selected code or current file |
| `:CocCommand claude.explain` | Explain selected code |
| `:CocCommand claude.refactor` | Refactor selected code |
| `:CocCommand claude.fix` | Fix errors in selected code |
| `:CocCommand claude.review` | Review selected code or current file |
| `:CocCommand claude.chat` | Open chat with Claude |
| `:CocCommand claude.clearSession` | Clear current session |

## Key Mappings (Recommended)

Add these to your vim config:

```vim
" Claude Code mappings
nmap <leader>ca <Plug>(coc-codeaction-cursor)
vmap <leader>ca <Plug>(coc-codeaction-selected)

" Or use CocCommand directly
nmap <leader>cc :CocCommand claude.chat<CR>
vmap <leader>ce :CocCommand claude.explain<CR>
vmap <leader>cr :CocCommand claude.refactor<CR>
vmap <leader>cf :CocCommand claude.fix<CR>
vmap <leader>cv :CocCommand claude.review<CR>
nmap <leader>cv :CocCommand claude.review<CR>
```

## Configuration

Add these to your `coc-settings.json` (`:CocConfig`):

```json
{
  "claude.enable": true,
  "claude.cliPath": "claude",
  "claude.model": "",
  "claude.timeout": 120000,
  "claude.systemPrompt": ""
}
```

### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `claude.enable` | boolean | `true` | Enable/disable the extension |
| `claude.cliPath` | string | `"claude"` | Path to Claude CLI executable |
| `claude.model` | string | `""` | Model to use (e.g., 'sonnet', 'opus'). Empty for default |
| `claude.timeout` | number | `120000` | Timeout for CLI calls in milliseconds |
| `claude.systemPrompt` | string | `""` | Custom system prompt prepended to requests |

## Usage

1. Select code in visual mode
2. Run a command like `:CocCommand claude.explain`
3. View the response in the output channel

For chat without selection:
1. Run `:CocCommand claude.chat`
2. Enter your message
3. Claude will respond with context from your current file

## Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Watch mode
npm run watch
```

## License

MIT

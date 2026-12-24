# xQc Sweatshop for Claude Code · Fan edition

Modeled on the office from xQc’s coding streams, Sweatshop lets you watch your Claude Code sessions and subagents work in a pixel-art office. Each project gets a room. Each agent gets a desk. Click one to see what it’s doing or find out who’s waiting on you.

![Ten Claude Code agents across four project rooms in the Sweatshop demo](assets/0.png)

## Take a desk tour

With Node.js 20+ installed, download and unzip the repository, then run this from the project folder.

```sh
node server.js --demo
```

Open [localhost on port 7791](http://127.0.0.1:7791). Pick **Arcade**, then click **Tony Tombstone** to see why the player keeps jumping twice. The demo uses fictional sessions and skips the Claude reader.

| Follow a task | Open an agent’s screen |
| --- | --- |
| ![The Arcade crew fixing double jumps](assets/1.png) | ![Tony explaining the input bug](assets/2.png) |

## Watch your own sessions

On macOS, install Python 3 and start a Claude Code session in a project folder. Stop the demo with Ctrl+C, then run `node server.js` and refresh the page. You can also double-click **Open Sweatshop.command** on your Mac.

The dashboard reads session metadata from `~/.claude/sessions` and transcripts under `~/.claude/projects`. It can show prompts, tool activity and images. It cannot send commands to Claude. Status is inferred from session records and recent activity, so a long silent task can look idle.

**Before streaming**, use demo mode. Live screens can expose private work even with text filtering. Keep the server on loopback and avoid sharing its port.

If the office looks empty, give Claude a task and check that your installation writes session files in those directories. If the port is busy, try `SWEATSHOP_PORT=7792 node server.js` and open the matching port.

## Development

No npm or pip dependencies. Run the tests with `node --test test/model.test.js` and `python3 -m unittest discover -s test`.

## Inspiration

Inspired by xQc’s coding streams. This is an independent fan project, unaffiliated with xQc or Anthropic.

# Guide

The words Scion-Orchard uses, how it works, and everything it does. New here? Take [Getting started](GETTING-STARTED.md) first. Every command is in [COMMANDS.md](COMMANDS.md).

## The words

| Word | What it means here |
|---|---|
| Store | The folder where Scion-Orchard keeps everything: every version of every file, the records and the logs |
| Line | A line of work with a name, such as `main` or `work`. Git calls it a branch |
| Guarded line | A line that takes a change only after other people approved it |
| Change | One step of a line: files, a reason, and the signature of the key that made it |
| Key | Your signature. Each person has their own; an AI has its own too |
| Piece | One thing of the knowledge graph: a function, a class, a heading, a file |
| Contract | What a piece shows to the outside: its name, inputs and outputs |
| Door | The one place where every change is checked before it is stored |
| AI actor | An agent: an AI with its own key, which belongs to a named person |
| Helper | A sub-agent: it helps an agent inside one step, and the agent answers for it |
| Builder | A person who works in a store |
| Business word | A word such as "active customer", with its meaning on one page, an owner, and the tables and code that hold it |
| Playbook | The plan of a team's work, in phases and pieces of work. A phase can [wait for a checked word](PLAYBOOKS.md) |
| Skill, Connector, Plugin | Things a company gives its AI: instructions, a set of tools, a bundle of both. Scion-Orchard brings none; it keeps a [register](SKILLS.md) of which AI may use which |

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="one-door-dark.svg">
    <img src="one-door-light.svg" alt="A person or an AI brings a change to one door. It is stored, or it waits for votes and a signature. The map of the code is built from the store and gives the answers" width="880">
  </picture>
</p>

- **One door.** Every change, from a person or an AI, passes the same checks before it is stored.
- **Signed history.** Each change keeps its reason and the signature of the key that made it. So do votes, rights, rules, and each undo and redo. The logs are chained. `verify` checks every signature, and it finds a changed row.
- **A map that stays close.** The map of the code is built from your files and stays on your computer. It can be built again at any time.
- **No built-in AI.** Scion-Orchard has no model and no screen. You bring your own tools.

## What it does

| Area | In short |
|---|---|
| Files and history | Every change is a signed record with its reason; every content is stored once, by its hash, compressed. Checkout gives back the files byte for byte. Undo, redo, lines, named versions, stored conflicts. Work of one line is brought to another by offering it there (`propose`), by `sync`, or by `pick` for single changes; there is no command named `merge` |
| Works with Git | Import a Git branch with its history, export, compare, and answer a plain `git clone`. The commit ids stay the same, up to the first commit that holds a secret-looking value: that value is stored masked, so the ids differ from there on, and the import names each such commit |
| Rights | Who may read and write which store and folder. Shares with an end date. Every read is written to an access log. A search or a graph answer never shows, counts or hints at what the asker may not read |
| Safety | A secret-looking value is masked before it is stored. A leaked file can be hidden and purged without breaking the history. Outbound doors (`door-git`, `door-ci`) enforce `--class code` (blocking `internal`/`notes` stores unless explicitly released), `hide`, `restricted` marks (never exported), and `access set` read rights per key. Logs are chained, so a changed row is found |
| Server | One store can be served to clones, which fetch only what they need and can also work without a connection. Only a person who may read the whole store can make a clone. A person with a right on one folder works with a link. See [For companies](COMPANIES.md#separate-computers) |
| Notes | Links between notes, tags on any file, notes marked as stale when their code changes. Words inside Word, PowerPoint and Excel files (`.docx`, `.pptx`, `.xlsx`), and the text fields of pictures (`.png`, `.jpg`), films and sound (`.mp4`, `.m4a`, `.mp3`, `.wav`, `.flac`, `.ogg`) and subtitles (`.vtt`, `.srt`). Nothing is seen or heard: only the text the file carries is read. Such a file that holds a secret-looking value is held at intake, not stored |
| Knowledge graph | Declarations and links for JavaScript, TypeScript, Python, Go, Java, C#, Rust, Ruby, Markdown, HTML and CSS, and the top-level keys of JSON and YAML files; links across layers (a screen, an API route, a handler, a table), each with a score |
| People and AI | An AI actor has its own key and belongs to a named person. Its change waits until that person signs the final version. A register says which Skills, Connectors and Plugins each AI may use, with a log of every tool call; each row of that log names the session, the run and the piece of work of the call. The owner lists which of an AI's own tools (such as running a command) may run, with the rule `actors.own_tools`; one not on the list is refused, and an empty list refuses all |
| Work | Items given from person to person with boards, and Playbooks: the plan of a team's work in phases, with a record of every run: notes of what worked, what changed and what blocked, decisions with their reason, shared lessons, a note on a piece for a named person, and `run brief`, one answer that gives a person or an AI who comes back to a piece of work what they need, inside a size limit |
| Search | `search` finds a piece by its name and a file by its words, also the words inside office and media files. It splits code-style names (`totalPrice` is found by `total` and `price`), and a rare word weighs more than a common one. When few files hold all your words, files that hold some of them come too, ranked lower; with `--loose` any of the words may match. `graph measure` checks the graph and the search of a small project of your own against a list you write: the links that must be found, and questions with the pieces that must come back (`orchard help graph measure` says how the list is written; no such list comes with the program) |

## Using it with an AI tool

[Let an AI work](USE-WITH-AI.md) sets it up step by step. This part is the background.

An AI coding tool that can run commands on your computer can use Scion-Orchard directly: it types the commands above and reads the answers, which are plain text, or JSON with `--json`. That is a comfortable way for one person to use Scion-Orchard without learning its commands.

Know what that means: the answers the AI reads go wherever that AI runs. Scion-Orchard is built so that notes do not leave a company through its own doors, but it cannot see what a tool on your computer does with what a command printed. For your own projects that is your choice.

`orchard tools serve` gives an AI tool a set of 22 tools over standard input and output. An AI actor can read the store, ask the knowledge graph by itself (search, explain, trace, context, affected, impact, the links of a note, the notes that are out of date) and offer a change. Every tool reads only what the person behind the actor may read, and every call is written into a log. A tool runs only when your own Connector definition in the register lists it; `orchard tools list` prints every tool with its inputs, in plain text or as JSON, and the exact lines such a definition needs.

To connect an AI agent of any kind, its helper programs report the moments of its session with one command, `orchard session event`: the start, before and after a call, a call the agent refused itself, a change of the agent's settings (the owner and the auditor are told), a loaded file of instructions, a finished task, and the shortening of its memory (a short state card is kept before and handed back after, with a small piece of the graph). An agent's own actions that are not in the register, such as running a command or editing a file, can be recorded and refused by a rule too. Know the limit: whether such an action reads or changes is what the agent itself reports; Scion-Orchard cannot check it. `orchard help session event` says what each event takes and gives back.

`orchard ask --dry-run` shows what would be sent to a model, its size, and what would be held back, and sends nothing.

## Two editions

There are two separate projects with the same main features and the same store format. Each can check a store that the other made.

| | JavaScript | Rust |
| --- | --- | --- |
| Best for | Trying it now, with nothing to build | Speed, and one program file of about 13 MB |
| Needs | Node.js 24 or newer | Rust, to build it |
| Map of the code | Finds more links | Finds fewer links, answers faster |
| Where | This repository | [scion-orchard-rs](https://github.com/AgenticCoreLabs/scion-orchard-rs) |

This edition has more commands. More than a quarter of them are not in the Rust edition, or have another name there, such as `git serve`, `cache serve`, `store add`, `server link`, `named add` and `pick`.

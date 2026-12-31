# Changelog

## 0.1.0

The first release, under the Apache License 2.0.

- **Files and signed history:** every change has a reason and carries the signature of its author, which `verify` checks. Side lines, undo and redo, `revert`, `propose` to bring lines together, shelf, bisect, named versions, backup, and `verify` for the whole store.
- **Votes and reviews:** guarded lines, trusted people, voting deadlines, reviews afterwards, emergency changes, and undos that land at once when the owner allows it.
- **Knowledge graph:** `search`, `explain`, `trace`, `affected`, `impact` and `context` over code, notes and database schemas. Notes that name changed code are marked as stale.
- **Meanings of data:** `context` gives an AI what a table means, marked as checked, not checked or out of date. `impact` shows which checked meaning a change made out of date and what uses the table, and the person who checked it is told on their board. The check of a view covers its query too.
- **Business words:** a word such as "active customer" has its own page under `terms/`, with its meaning, its owner, and the tables and code that hold it. Only the owner can check it. The check ends by itself when the page, a table or the code changes. Commands: `term list`, `show`, `certify`, `uncertify`.
- **Playbooks that wait for a meaning:** a phase can name the words or tables that must be checked first (`needs-checked`). While one is unchecked or out of date, its pieces cannot be opened, handed in or approved. It is off until the company sets the rule `playbooks.needs_checked=true`.
- **Company setup:** one file for rules, login, teams and AI models. Invites for new people, `offboard` for leavers, and company login on the server.
- **Safety:** secret masking, hiding and purging of leaked files, legal holds, shares with an end date, regular reviews of powerful people, and chained logs.
- **AI actors:** their own keys, limited grants, a signature by the person behind them, a register of allowed tools, and 22 MCP tools.
- **Files that Node reads by itself:** Word, PowerPoint and Excel, and the text fields of pictures, films and sound. No npm package is needed.
- **Release on purpose:** a change made from stricter material is refused, until a person with the right releases exactly that change (`--packet-out`, then `release`).
- **Server and clones:** `clone`, `fetch`, `push` and `sync`, and a link for people who may read only one folder. The server judges every change itself, so it takes no change in the name of another person.
- **Git and CI:** import, export, compare, and a local gateway that answers `git clone`.
- **A setup skill for your AI tool:** a checklist for one person, for one business and for a company, with a check of five steps at the end.
- **Guides that are tested:** a test runs the commands of the pages and compares what they print. The tests are in [scion-orchard-demos](https://github.com/AgenticCoreLabs/scion-orchard-demos#tests).

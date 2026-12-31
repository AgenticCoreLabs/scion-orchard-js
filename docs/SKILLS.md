# Skills, connectors and plugins

An AI tool can be given more than a model. Scion-Orchard keeps a register of these things: what each one is, who checked it, and which AI may use it.

| Word | What it is | Its file |
| --- | --- | --- |
| Skill | Written instructions for one kind of work, with scripts if it needs them | `SKILL.md` |
| Connector | A set of tools that an AI can call, such as a mail server | `CONNECTOR.md` |
| Plugin | A bundle of skills and connectors | `PLUGIN.md` |

**This page is for a team.** Nothing gets into the register before two reviewers said yes. If you work alone, you do not need it: [let your AI work with the commands](USE-WITH-AI.md).

**Know the limit.** The register cannot stop a skill that somebody puts directly into the AI tool. It answers the question "may this be used?". Your AI tool, or the person who sets it up, has to ask.

## Who does what

| Who | What they do |
| --- | --- |
| **The author** | Writes the files. This can be anybody, also an AI |
| **The one who offers it** | Puts the folder into the register with `register add`. A person does this with their own key, or their AI does it while it has a grant. `--wrote ana` names an author who is somebody else |
| **The owner** of the store | Names the reviewers |
| **Two reviewers** | Look at the files and say yes. A reviewer is always a person, never an AI, and never the author or the one who offered it |
| **The one who picks** | Decides that the AI agents may use it. That is the person at the top of a part of the company, for everybody under them. If you have no manager, you pick for your own AI. If you have one, the person at the top of your part picks for you |
| **The AI** | Uses what was picked for it. It cannot name a reviewer, say yes to an entry or pick one |

## Before you start

You need the owner, somebody who offers the entry, and two reviewers. A reviewer never says yes to an entry that they wrote or offered.

Each entry is a folder with one of the three files at its top. The file starts with a few lines between two `---` lines. **The line `version` is needed.** A skill that you got from somewhere else often has none, so add it.

`check-page/SKILL.md`:

```text
---
name: check-page
version: 1.0.0
description: Checks a page before it goes out.
---

Read the page. Run scripts/links.py. Say what is broken.
```

`mail/CONNECTOR.md` names every tool, and says of each one if it only `reads` or also `changes` something:

```text
---
name: mail
version: 1.0.0
description: Our mail server.
tools:
  - read-mail: reads
  - send-mail: changes
---
```

`desk/PLUGIN.md` names its parts, each with its exact version:

```text
---
name: desk
version: 1.0.0
description: What our help desk uses.
skills:
  - check-page@1.0.0
connectors:
  - mail@1.0.0
---
```

## Set it up

1. **The owner** names two reviewers. `orchard key list` shows the KEY-ID of each person.

   ```sh
   orchard register reviewer-give KEY-ID-OF-ANA --reason "Ana checks our tools"
   orchard register reviewer-give KEY-ID-OF-BEN --reason "Ben checks our tools"
   ```

2. **Offer the folders.** The parts of a plugin come first.

   ```sh
   orchard register add check-page
   orchard register add mail
   orchard register add desk
   ```

3. **Each reviewer** looks at the files and says yes, with their own key. To say no, add `--no --reason "..."`.

   ```sh
   orchard register waiting
   orchard register review check-page@1.0.0
   ```

4. **Pick it** for the AI of yourself and of the people under you. [Who does what](#who-does-what) says who may pick. The parts of a plugin come with it.

   ```sh
   orchard register allow desk@1.0.0
   ```

**A changed skill is a new version.** The register keeps a fingerprint of every file in the folder, also in the folders below it. Offer changed files under the old version, and the answer is `EXISTS`. Write a new version into the file, and the two reviewers look again.

## How the AI uses it

Scion-Orchard does not put a skill into your AI tool, and it does not start a connector. You do that. Scion-Orchard answers "may this run now?", and writes the answer down.

1. **You put the files into your AI tool,** in the way that this tool asks for. Take the same files that the reviewers saw.
2. **You give the AI a grant** with `orchard grant give`, and your AI tool starts `orchard tools serve`. That opens the session of the AI. See [Over MCP](USE-WITH-AI.md#over-mcp).
3. **Your AI tool asks before each use,** with the key of the AI. This needs a small program in your AI tool, often called a hook:

   | Kind | What it asks | What happens |
   | --- | --- | --- |
   | Skill | `orchard session event load --entry check-page@1.0.0` | Yes, or no with the reason. With `--hash HASH` it says no when the files are not the ones that were checked |
   | Connector | `orchard session event pre-tool --entry mail@1.0.0 --tool send-mail` | A tool marked `reads` may run. A tool marked `changes` waits until the person behind the AI says yes |
   | Plugin | Nothing of its own. The tool asks for the skill or the connector in it | A part counts as picked while its plugin is picked and not blocked |

4. **The person answers** a tool that waits: `orchard approval list` shows the question, and `orchard approval decide ID yes --reason "..."` answers it. The AI cannot answer itself. Then the AI tool asks again, and the call may run.
5. **After the call,** the hook reports it with `orchard session event post-tool`, with the same `--entry` and `--tool`. Then it stands in `orchard tool log`. A call that was refused stands there at once.

**Without such a hook, nobody asks.** Then you ask yourself with `orchard register check`, and the AI tool runs what you put into it.

## Test it

```sh
orchard register check desk@1.0.0
orchard register show desk@1.0.0
orchard tool log
```

`register check` says yes, or no with the reason. `--actor KEY-ID` asks for one AI, and `--hash HASH` asks if the files are still the ones that were checked. `register show` prints the files, the reviewers and the parts. `tool log` shows which tool ran for your AI, and what was refused.

To give an AI the tools of Scion-Orchard itself, see [Over MCP](USE-WITH-AI.md#over-mcp).

## Take it away

| You want to | Command |
| --- | --- |
| Stop one version at once | `orchard register deny check-page@1.0.0 --reason "..."` |
| End that block | `orchard register undeny BLOCK-ID --also ben --reason "..."`. It needs the keys of two people |
| Take back your pick | `orchard register take desk@1.0.0` |
| Take an entry out | `orchard register remove desk@1.0.0 --reason "..."`. It is refused while somebody still uses it |
| End the time of one AI | `orchard grant end GRANT-ID` |
| Switch one AI off | `orchard actor off helper --reason "..."` |

- **A blocked part stops the whole plugin,** until the block ends or a new version of the plugin leaves the part out.
- **Nothing is erased.** The record of a removed entry stays readable.
- **Closing the AI tool ends its access too.** An AI session lasts only while `orchard tools serve` runs. For the next one, give a new grant with `orchard grant give`.

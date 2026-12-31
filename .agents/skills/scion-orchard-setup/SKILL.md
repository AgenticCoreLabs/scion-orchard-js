---
name: scion-orchard-setup
description: Sets up Scion-Orchard, JavaScript edition, with a person, step by step, and checks the result. Use it when somebody wants to install, set up, configure or start with Scion-Orchard, asks what its parts are (store, code map, checked business words, Playbooks, AI actors, MCP tools), wants to let an AI tool work with it safely, or wants to set it up for one person, for their own business or for a company. Not for the Rust edition, which has a skill of its own.
---

<!-- check: after ../.agents/skills/scion-orchard-setup/references/one-business.md -->
# Set up Scion-Orchard (JavaScript edition)

You are an AI, and you help a person to set up Scion-Orchard. **You prepare. The person signs.**

## How you work

1. Ask who it is for: one person, one person with a business, or a company. Take the checklist for that answer, and only that one.
2. Go through the checklist from top to bottom. Leave no step out. When a step does not fit, say so and let the person decide.
3. Show each command and say in one sentence what it does. **The person types every command that signs with their key.** You write the files.
4. Read the answer of the program before you go on. When it says `Refused`, read the reason and the line `Next`. Do not look for a way around it.
5. End with the [final check](#the-final-check). Say "it is set up" only after all five steps passed.

Before you name a command, look it up: `orchard help COMMAND`, or [Commands](../../../docs/COMMANDS.md). A command that is not there does not exist in this edition.

| Who | Checklist |
| --- | --- |
| One person, own files | [One person](references/one-person.md) |
| One person with a business, and an AI that helps | [One business](references/one-business.md) |
| Several people, or separate computers | [A company](references/company.md) |

## What is what

| Part | In plain words | Where to look |
| --- | --- | --- |
| **The store** | A folder that keeps every version of the files. Each change is signed with the key of who made it, and has a reason | `orchard history`, `orchard verify` |
| **Git** | A separate tool. It can stay as it is. The store does not replace it, and it does not write into it unless you ask | [Getting started](../../../docs/GETTING-STARTED.md#5-use-it-on-your-own-project) |
| **Your product or company database** | It stays where it is. Scion-Orchard does not connect to it. It reads the files that describe the tables, such as `schema.sql` | `orchard schema list` |
| **Files and history** | What changed, who changed it, and why. It is as new as the last `orchard read` | `orchard status`, `orchard blame` |
| **Code map** | Which piece uses which. It answers what a change can break. The list can miss a piece | `orchard graph status`, `orchard affected` |
| **Checked business words** | What a word such as "active customer" means here. Its owner says that it is right. When the page, the table or the code changes, the check is out of date | `orchard term list`, `orchard term certify` |
| **Playbook** | The steps of your work in plain text files, and who does each one | [Playbooks](../../../docs/PLAYBOOKS.md) |
| **Builder** | A **person** who leads a phase or a step, and says yes or no | [Playbooks](../../../docs/PLAYBOOKS.md) |
| **AI actor** | An **AI** with a key of its own. It does steps for one person, for a limited time, and never more than that person may do | [A Playbook for agents](../../../docs/PLAYBOOK-FOR-AI.md) |
| **Roles and access rules** | Who may read, write and decide | `orchard access show`, `orchard rules show` |
| **MCP tools** | 22 tools with which an AI tool can ask the store. Two reviewers must approve them first, so this needs a team | `orchard tools list`, `orchard tools serve`, `orchard register add` |

A builder and an AI actor are two different things. Never give an AI the key of a person.

## Rules that you never break

**The AI prepares, the person signs.** With the key of an AI actor, the program refuses to certify a business word, to say yes to work, and to change the rules. A phase is led by a person. Do not ask for the key or the passphrase of the person to get past this.

Tell the person these four things. None of them is done by itself:

| What | Why it matters | What to do |
| --- | --- | --- |
| **Reading is open at the start** | Until the first right is set, anyone who can open the store folder gets the files | `orchard access set`. The first right goes to the owner |
| **Waiting for checked words is off at the start** | A Playbook does not stop at an unchecked word by itself | `orchard rules set playbooks.needs_checked=true`, in the store of the Playbooks |
| **There is no backup, and the key folder is private** | Without the store the history is gone. With your key file, somebody can try to sign as you | `orchard backup`. Never put the key folder into Git, a chat or a shared folder |
| **A key without a passphrase is an open file** | Whoever copies it can sign as you | Set `ORCHARD_KEY_PASSPHRASE` before `orchard key make` |

Do not promise what the program does not do:

- It does not watch files. A change is in the store after `orchard read`.
- It has no connection to a running database.
- It shows no mark that is not in its answer. Quote what it printed. For a word that is `yes`, `no` or `out of date`.
- It guards the store, not the computer. [What this does not stop](../../../docs/USE-WITH-AI.md#what-this-does-not-stop) says more.

## Which edition is this?

There are two editions, and they are two programs. **This skill is for the JavaScript edition.** Some commands have the same name and take other words.

| | JavaScript (this one) | Rust |
| --- | --- | --- |
| Commands | 387 | 284 |
| Help for one command | `orchard help COMMAND` | One list for all |
| Playbooks | In a store of their own | In the same store as the files |
| A person who may read one folder only, on another computer | Makes a link: `orchard server link`, then `orchard link pull` | Works on the computer where the store is |
| Encrypted server | Has it: `orchard server cert` | Needs another program in front of it |
| Asking before each call of a connector | With a hook in your AI tool: `orchard session event pre-tool` | Not there |
| Log of tool calls | Every call that the hook reports | Only calls of its own MCP tools |
| Check a backup where it lies | `orchard backup check` | Not there |

Look at the folder before you start: this edition has the file `bin/orchard.mjs`. If you find `Cargo.toml` instead, stop and take the skill of the Rust edition. Never mix the commands of the two.

## The final check

Do all five steps with the person. The commands go with the names from the checklist.

**1. The store is whole.** The first line must start with "The store is whole":

<!-- check: terminal you -->
```sh
orchard verify
```

**2. The keys are right.** Every key in the list belongs to somebody you know, and the spare key is there:

```sh
orchard key list
```

Then open a new terminal **without** the passphrase, and set the other names. Your key must be refused there:

<!-- check: terminal new -->
```sh
export ORCHARD_STORE=~/my-project/.orchard ORCHARD_KEY=me
orchard access show                                    # refused
```

If it answers, the key file is not locked. Make a new key with a passphrase.

**3. The rules are what the person wants.** Read `trusted`, `votes.required` and `playbooks.needs_checked` aloud, and look at who may read. With a store for Playbooks, look there too:

<!-- check: terminal you -->
```sh
orchard rules show
orchard access show
pb rules show
```

**4. An AI is refused.** In the terminal of the AI, let it try to certify a word. This must fail:

<!-- check: terminal ai -->
```sh
orchard term certify "ideal customer" --reason "the AI tries it"   # refused
```

```text
Refused (NOT_ALLOWED): …
```

No AI yet? Then say that this step is open, and do it on the day an AI gets a key.

**5. There is a backup, and it is good.** Make a new one, check it, and agree on the day of the next one:

<!-- check: terminal you -->
```sh
orchard backup ~/my-project-backup-2
orchard backup check ~/my-project-backup-2
```

Then tell the person in a few lines: what is set up, which of the five steps passed, what is still open, and when the next backup is due.

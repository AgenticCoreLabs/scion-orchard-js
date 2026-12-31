<!-- check: after ../.agents/skills/scion-orchard-setup/references/one-person.md -->
# Checklist: one business

For one person who runs a business, with an AI that does steps of the work. First do all of [One person](one-person.md), in the same terminal. At the end there is a checked business word, a Playbook, and one AI with a key of its own.

The words, the steps and the names here are an example. Ask the person for theirs, and write those.

**No second person is needed for any step here.** The AI works with commands and its own key. The MCP tools need two reviewers, so they are for a [company](company.md).

## 1. Write down one business word

- [ ] The person tells you what the word means. You write it down. You do not invent it.

Save it as `terms/ideal-customer.md` in the project:

<!-- check: file ~/my-project/terms/ideal-customer.md -->
```markdown
---
term: ideal customer
owner: owner
---

A small shop that sells online and has no developer.
```

A word can also name the tables and the code that use it. [Playbooks](../../../../docs/PLAYBOOKS.md#1-write-down-a-word) shows how.

```sh
orchard read --reason "what an ideal customer is"
orchard term list
```

## 2. Write the Playbook

- [ ] Start with two phases. Each step says who does it, and when it is done.
- [ ] A person leads every phase. The line `accountable` names a place of the kind `builder`.

In this edition, Playbooks have a store of their own. Make the folder `~/my-company/desk/offers`. First `PLAYBOOK.md`:

<!-- check: file ~/my-company/desk/offers/PLAYBOOK.md -->
```markdown
---
name: offers
title: The weekly offer
goal: One good offer each week
builder: lead
phases:
  - plan
  - make
---

# The weekly offer

## Rules for agents

- Use only facts from the brief.
- When something is unclear, ask. Do not guess.

[[plan]] [[make]] [[lead]] [[writer]]
```

`team.md` keeps the person and the AI apart:

<!-- check: file ~/my-company/desk/offers/team.md -->
```markdown
---
playbook: offers
---

# Team

## lead
- kind: builder
- persona: owner
- does: plans, and says yes or no

## writer
- kind: actor
- persona: writer
- of: [[lead]]
- does: writes the text of the offer
```

`phases/plan.md` waits for the checked word:

<!-- check: file ~/my-company/desk/offers/phases/plan.md -->
```markdown
---
phase: plan
accountable: lead
needs-checked: [ideal customer]
output: a brief
done-when: the brief fits on one page
---

# Plan

## brief
- builder: [[lead]]
- done when: the brief fits on one page
```

`phases/make.md` gives a step to the AI:

<!-- check: file ~/my-company/desk/offers/phases/make.md -->
```markdown
---
phase: make
accountable: lead
output: the offer
done-when: the lead says yes
---

# Make

## text
- builder: [[lead]]
- actor: [[writer]]
- done when: the text uses only facts from the brief
```

## 3. Make the store for Playbooks

- [ ] The waiting for checked words is turned on. It is off at the start.
- [ ] This store is closed too.

`pb` works in the store of the Playbooks. `both` works in the project, with that store beside it:

```sh
pb() { orchard --store ~/my-company/playbooks --folder ~/my-company/desk "$@"; }
both() { orchard --with ~/my-company/playbooks "$@"; }
pb init --name playbooks --class internal
pb rules set trusted=owner playbooks.needs_checked=true
pb access set write --person owner --reason "only I use this store"
both store add ~/my-company/playbooks --store-kind playbooks --name playbooks --reason "our Playbooks"
pb team add office --reason "the whole business"
pb builder add KEY-ID-OF-ME --function owner --team office --name Me --reason "that is me"
pb read --reason "the first Playbook"
pb playbook check ~/my-company/desk/offers
pb playbook publish offers --reason "the first version"
pb teamplace fill offers lead owner --reason "I lead"
```

`orchard key list` shows the id of the key. For PowerShell, [Playbooks](../../../../docs/PLAYBOOKS.md#3-make-the-store-for-playbooks) shows the two helpers.

## 4. Give the AI a key and a folder of its own

- [ ] The AI has its own terminal. **The passphrase of the person is never typed there.**

Open a second terminal in the folder of this repository:

<!-- check: terminal ai -->
```sh
mkdir -p ~/my-company/ai
export ORCHARD_FOLDER=~/my-company/ai ORCHARD_STORE=~/my-project/.orchard
export ORCHARD_KEYS=~/my-company/ai-keys ORCHARD_KEY=helper
alias orchard="node --disallow-code-generation-from-strings '$PWD/bin/orchard.mjs'"
both() { orchard --with ~/my-company/playbooks "$@"; }
orchard key make helper
```

It prints the id and the public key.

## 5. Let the AI in, for one hour

- [ ] The person does this in their own terminal, once for each of the two stores.

<!-- check: terminal you -->
```sh
orchard key add --public PUBLIC-KEY-OF-HELPER --name helper --kind actor --person owner
orchard actor define helper --reason "an AI that writes offers"
orchard actor add KEY-ID-OF-HELPER --as helper --reason "my AI helper"
orchard grant give KEY-ID-OF-HELPER --minutes 60
pb key add --public PUBLIC-KEY-OF-HELPER --name helper --kind actor --person owner
pb actor define helper --reason "an AI that writes offers"
pb actor add KEY-ID-OF-HELPER --as helper --reason "my AI helper"
pb grant give KEY-ID-OF-HELPER --minutes 60
pb teamplace fill offers writer KEY-ID-OF-HELPER --reason "my AI writes"
```

After the hour the AI gets no more answers. A new `grant give` starts a new hour.

## 6. Play one run

- [ ] The first step waits, because nobody has checked the word yet.

```sh
pb item add "The first offer"
pb run open offers ITEM-ID --reason "the first week"
both piece open RUN-ID plan/brief                      # refused
```

- [ ] The person reads the page of the word, and certifies it with their own key.

```sh
orchard term certify "ideal customer" --reason "I read it and it is right"
both piece open RUN-ID plan/brief
both piece check RUN-ID plan/brief --met --note "one page"
both judge RUN-ID plan/brief --yes --reason "short and clear"
both piece open RUN-ID make/text
```

- [ ] The AI reads its brief, does its step and hands it in. It cannot say yes to its own work.

<!-- check: terminal ai -->
```sh
orchard checkout
both run brief RUN-ID --piece make/text
both piece check RUN-ID make/text --met --note "the text is ready"
both judge RUN-ID make/text --yes --reason "I like my own work"   # refused
```

- [ ] The person looks at the work, and says yes or no.

<!-- check: terminal you -->
```sh
both judge RUN-ID make/text --yes --reason "good, we send it"
```

When the AI changes files, it puts them on its own line, and the person brings them to `main`. [Let an AI work](../../../../docs/USE-WITH-AI.md#3-the-ai-works) shows it, and has a text for the instructions of your AI tool.

## 7. Finish

- [ ] Make a backup of **both** stores. `orchard backup` takes one store at a time.

```sh
pb backup ~/my-company-playbooks-backup
```

- [ ] Do the [final check](../SKILL.md#the-final-check), all five steps.

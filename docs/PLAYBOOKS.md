<!-- check: after GETTING-STARTED.md -->
# The software is the Playbook.

A Playbook is your way of working, written down in steps. It says what to do when something happens, who does it, and when it is done.

- **In a company,** sales has one, marketing has one, support has one.
- **If you run a business alone,** it says how your business works, and AI agents can do the steps.
- **For your own work,** it says what you want to have done.

Written as a document, a Playbook can get old, and nobody notices. Here it runs with the work. Scion-Orchard keeps the order of the steps, waits for the yes of a person, and keeps a record of each time you use it.

**A Playbook belongs to its owner.** Only the owner decides its steps, its words, who does what, and who says yes. It can be long or short. Scion-Orchard does not judge it. It keeps the order, waits for the yes, and writes down what happened. The Playbooks on this page are examples.

One thing makes it different. A step can wait until a person has checked what a word means. When the page, the table or the code behind that word changes, the check ends by itself, and the step waits again. An AI cannot give the check.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="playbook-loop-dark.svg">
    <img src="playbook-loop-light.svg" alt="A person checks the word, and the step goes on. When the page, the table or the code changes, the check ends by itself and the step waits until the owner has looked again" width="760">
  </picture>
</p>

We have not found another open project that ties the work, the words and the code together like this.

On this page:

- [Strategy, Playbook, instruction](#strategy-playbook-instruction)
- [A Playbook for the whole company](#a-playbook-for-the-whole-company), phase by phase and team by team
- [What a good Playbook needs](#what-a-good-playbook-needs), and where it stands here
- [Who may do what](#who-may-do-what), from the first version to the yes
- [Play it through](#play-it-through), one word and one step

Want agents to do the work? See [a Playbook for agents](PLAYBOOK-FOR-AI.md).

## Strategy, Playbook, instruction

| | It answers | Example |
| --- | --- | --- |
| Strategy | Where do we want to win? | "This year we sell to mid-size software companies." |
| **Playbook** | **What do we do, who does it, and what comes next?** | **"When someone answers our campaign, sales calls and asks five questions."** |
| Instruction | How is this one task done, the same way each time? | "How to send in an expense report." |

Scion-Orchard is made for the middle one. The other two can stand beside it as files.

## A Playbook for the whole company

This is an example, not a rule for your company. It takes a product from the first idea to a loyal customer. Its files, and a page to play it, are in the [demos](https://github.com/AgenticCoreLabs/scion-orchard-demos). Read it from left to right for the phases, and from top to bottom for the teams:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="playbook-teams-dark.svg">
    <img src="playbook-teams-light.svg" alt="The go-to-market Playbook: five phases from left to right, three teams from top to bottom, and the business words that three of the phases wait for" width="880">
  </picture>
</p>

*A script draws this picture and writes the two tables below from the files of the Playbook.*

### Phase by phase

| Phase | Leads | Steps | Waits for the word | Hands on |
| --- | --- | --- | --- | --- |
| 1. Positioning | Marketing | Brief | ideal customer | an approved brief with the customer, the message and the price |
| 2. Demand | Marketing | Campaign, first call | none | a list of qualified opportunities |
| 3. Deal | Sales | Discovery, offer | qualified opportunity | a signed order and a handoff note |
| 4. Onboarding | Success | Kickoff, first result | none | a customer who uses the product |
| 5. Growth | Success | Health check, lessons | active customer | renewals, and lessons for the next run |

A phase opens only when the phase before it is done. That is the handoff: no deal starts before the list of opportunities is done.

### Team by team

| Team | Leads | Its steps |
| --- | --- | --- |
| Marketing | Positioning, demand | `positioning/brief`, `demand/campaign`, `growth/lessons` |
| Sales | Deal | `demand/first-call`, `deal/discovery`, `deal/offer` |
| Success | Onboarding, growth | `onboarding/kickoff`, `onboarding/first-result`, `growth/health-check` |

### Why the words matter

What is a "qualified opportunity"? Marketing may mean one thing, and sales another. Here the meaning stands on one page, with an owner. The phase "deal" waits until the owner has checked it. When someone changes the page, the check ends, and the next deal waits until the owner has looked again.

## What a good Playbook needs

| It needs | Where it stands here |
| --- | --- |
| A goal, and the moment it starts | `goal` in `PLAYBOOK.md`. A run starts for one item on your board |
| Short steps, in order | One file for each phase, with its steps. `phases` in `PLAYBOOK.md` lists them in order. `after` in a phase file sets another order |
| Material that is ready to use | Any other file in the folder, such as the questions for a first call |
| Clear handoffs | `accountable` names who leads the phase. `output` says what it hands on. `done-when` says when it is finished |
| The same words for everybody | `needs-checked` names the business words that a person must have checked |
| Rules for whoever does the work | A list under a heading that starts with `## Rules` in `PLAYBOOK.md`. It stands in every brief (`run brief`) |
| A way to get better | Notes and lessons from each run, a score, and the next version |

The program refuses a Playbook where a phase has no lead or two, a step has no person behind it, or two steps wait for each other in a circle. A file `team.md` lists the places of the team. A place is for a person (`kind: builder`) or for an agent (`kind: actor`). An agent hands in only the steps of its own place. It can never lead a phase, and a person gives the yes.

## Who may do what

These are the rules for people. The rules for agents and sub-agents are in [a Playbook for agents](PLAYBOOK-FOR-AI.md#person-agent-sub-agent).

| What | Who may do it |
| --- | --- |
| Publish the first version | Any person. That person is then the owner of the Playbook |
| Publish a new version | The owner of the Playbook, or one of its reviewers |
| Name a reviewer | The owner of the Playbook, with `playbook reviewer-add` |
| Fill the places of the team | The owner of the Playbook. The person behind an agent can also put their own agent into its place |
| Start a run | The person in the place that `builder` names in `PLAYBOOK.md` |
| Open a step | The person who started the run. A step of somebody else is [given to them first](PLAYBOOK-FOR-AI.md#give-a-step-to-another-person) |
| Hand in a step | The person of that step. For a step with an agent, the agent or the person behind it |
| Say yes to a step | The person of that step |

**You can say yes to your own step.** If you work alone, that is what you want. In a company, know that the program does not ask for a second person here. If you want one, add a phase after it, with a checking step for the place of somebody else. The next phase waits for that yes. `piece show` tells who said yes.

## Play it through

You play it alone, on the sample shop. First do steps 1 to 3 of [Getting started](GETTING-STARTED.md). In PowerShell, write `$HOME/` where this page says `~/`.

### 1. Write down a word

The shop has a table of active customers. Save this as `db/schema.sql` in the demo shop:

<!-- check: file ~/orchard-demo/shop/db/schema.sql -->
```sql
CREATE TABLE active_customers (
  id INTEGER PRIMARY KEY,
  last_order DATE
);
```

What does "active customer" mean? Save the answer as `terms/active-customer.md`:

<!-- check: file ~/orchard-demo/shop/terms/active-customer.md -->
```markdown
---
term: active customer
owner: owner
tables: [active_customers]
---

A customer who bought something in the last 90 days.
```

`owner` names the person who may check the word. Here that is you, the owner of the store. In a company it could be `finance`. A word can also name the code that uses it, with a line such as `code: [src/prices.js::totalPrice]`.

```sh
orchard read --reason "what an active customer is"
orchard term list
```

```text
word             owner  checked  page                      meaning
active customer  owner  no       terms/active-customer.md  A customer who bought something in the last 90 days.
```

### 2. Write the Playbook

Playbooks have a store of their own, so that several projects can use them. Make a folder `~/orchard-demo/desk/discounts` with three files.

`PLAYBOOK.md` says what it is for:

<!-- check: file ~/orchard-demo/desk/discounts/PLAYBOOK.md -->
```markdown
---
name: discounts
title: The discount report
goal: The right customers get a discount
builder: lead
phases:
  - build
---

# Discounts

[[build]] [[lead]]
```

`team.md` says who takes part:

<!-- check: file ~/orchard-demo/desk/discounts/team.md -->
```markdown
---
playbook: discounts
---

# Team

## lead
- kind: builder
- persona: developer
- does: writes the report
```

`phases/build.md` is the step. The line `needs-checked` names the word it depends on:

<!-- check: file ~/orchard-demo/desk/discounts/phases/build.md -->
```markdown
---
phase: build
accountable: lead
needs-checked: [active customer]
output: the report
done-when: the report is right
---

# Build

## report
- builder: [[lead]]
- done when: the report is right
```

### 3. Make the store for Playbooks

Two short helpers save typing. `pb` works in the store of the Playbooks. `both` works in the shop, with that store beside it:

```sh
pb() { orchard --store ~/orchard-demo/playbooks --folder ~/orchard-demo/desk "$@"; }
both() { orchard --with ~/orchard-demo/playbooks "$@"; }
```

<details>
<summary>Windows PowerShell</summary>

```powershell
function pb { orchard --store "$HOME\orchard-demo\playbooks" --folder "$HOME\orchard-demo\desk" @args }
function both { orchard --with "$HOME\orchard-demo\playbooks" @args }
```

</details>

```sh
pb init --name playbooks --class internal
pb rules set trusted=owner playbooks.needs_checked=true
both store add ~/orchard-demo/playbooks --store-kind playbooks --name playbooks --reason "our Playbooks"
```

The rule `playbooks.needs_checked=true` turns the waiting on. It is off at the start.

Now say who you are, publish the Playbook, and take the place of the lead:

```sh
pb team add engineering --reason "the developers"
pb builder add KEY-ID-OF-ME --function developer --team engineering --name Me --reason "that is me"
pb read --reason "the discount Playbook"
pb playbook publish discounts --reason "the first version"
pb teamplace fill discounts lead owner --reason "I write the report"
```

`orchard key list` shows the id of your key.

### 4. Start the work. It waits.

A run is one time through the Playbook, for one item on your board:

```sh
pb item add "The discount report"
pb run open discounts ITEM-ID --reason "this month"
both piece open RUN-ID build/report                    # refused
```

```text
Refused (WAITS): Opening the piece "build/report" waits: the phase "build" goes on only when these meanings are checked. "active customer" is NOT CHECKED; its owner owner checks it: …
```

Check the word, and the same step goes through:

```sh
orchard term certify "active customer" --reason "finance agreed on 90 days"
both piece open RUN-ID build/report
```

### 5. The meaning changes. It waits again.

Someone changes 90 days to 60 in `terms/active-customer.md`:

<!-- check: edit ~/orchard-demo/shop/terms/active-customer.md :: last 90 days :: last 60 days -->
```sh
orchard read --reason "active means 60 days now"
orchard term list
both piece check RUN-ID build/report --met             # refused
```

```text
word             owner  checked      page                      meaning
active customer  owner  out of date  terms/active-customer.md  A customer who bought something in the last 60 days.
Refused (WAITS): Handing in the piece "build/report" waits: the phase "build" goes on only when these meanings are checked. "active customer" is OUT OF DATE (checked by owner on 2026-12-25, and changed since); …
```

Nobody had to remember to tell you. Check the new meaning, and hand in the report:

```sh
orchard term certify "active customer" --reason "finance agreed on 60 days"
both piece check RUN-ID build/report --met
both judge RUN-ID build/report --yes --reason "the report is right"
```

<!-- check: other pages go on from here -->
### 6. Learn from it

Write down what you saw. A lesson is shared with everybody who may read the store:

```sh
pb run notes RUN-ID "asking finance first saved a day" --worked
pb lesson add "Ask finance before the report, not after it" --run RUN-ID --tag discounts
pb playbook score discounts
```

```text
  Pieces done at the first try: 1 of 1 done (100.0%); 0 sent back.
```

Then change the files and publish the next version. A run that has started stays on the version it began with, so nobody's work changes under their hands.

## Good to know

- The order of the phases is always kept. Without the line `after`, a phase waits for the one before it in the list. With `after: [demand]`, it waits for the phases you name there instead, and with `after: []` it waits for none.
- A check also ends when the table or the named code changes, not only the page.
- The key of an AI cannot check a word. It can read the meaning, and it sees whether a person has checked it.
- The rule works in the store of the Playbooks. While it is off, a run says what it would wait for, and nothing waits.
- `orchard playbook check FOLDER` lists every mistake in the files of a Playbook.
- `orchard run brief` tells a person or an agent what to do next: first what the owner asks for, then what happened so far. `orchard decision add` keeps a decision with its reason.
- `orchard playbook derive` starts a new Playbook from one you have.

# What is not proven

Said plainly, so that nobody is misled.

## Who can get around it

Scion-Orchard guards its store. It does not guard your computer.

- **A key file without a passphrase is an open door.** Whoever can read the file can sign as that person. We tried it: a program that used the key files of three people signed for all of them, and the change landed. With a passphrase the same try was refused. Set `ORCHARD_KEY_PASSPHRASE` before you make a key, and never in the terminal of an AI tool.
- **An AI under your own user account can do what you can.** It can read your project folder and the store folder, and possibly the memory of your other programs. A different user account or a container is a real wall. This program is not.
- **Reading is open until you set a right.** On a new store, `orchard checkout` gives the files to anyone who can open the store folder, even without a key and without a grant. `orchard access set` closes that for the commands. From then on, the reason of a change is told only to a key that may read every file of that change. Someone who can open the store folder with other tools can still read the map of the code in it.
- **Business words are checked by a person, not by the program.** It records who said yes and when. It cannot know if they were right.

## What was measured

The times below were measured on earlier builds, before the first release.

It was tried on four real projects, on an ordinary Windows desktop. The case studies for Kubernetes, OpenShift Origin and the TypeScript compiler are in [scion-orchard-demos](https://github.com/AgenticCoreLabs/scion-orchard-demos#trials-on-large-projects).

| Trial | Reading the folder | First build of the graph and word index | Answers after that |
|---|---|---|---|
| A real project of about 23,000 files, 158 MB (measured during development) | about 90 seconds; 54 MB in the store | 45 to 60 minutes: 166,000 pieces, 269,000 links, a file of about 310 MB (larger than the files themselves) | `explain` and `affected` 1 to 2 seconds; `search` and `status` about 9 seconds; `note links` about 22 seconds |
| `kubernetes-master`: 32,119 files, 275 MiB | 87 seconds | 7 minutes 05 seconds: 444,819 pieces, 687,913 links, 379,506 different words, 447.7 MiB on disk | `search` 2.1 to 3.6 seconds (15 to 21 seconds for the rare name `DoHTTPProbe`); `affected` 1.3 to 1.4 seconds |
| `origin-main`: 50,578 files, 572 MiB (38,654 in `vendor/`) | 3 minutes 3 seconds | 18 minutes 10 seconds from a fresh store (one build plus a 13-second second pass to finish the word index) at peak RAM 3,270 MB: 1,000,508 pieces, 1,149,483 links, 537,111 different words, 967 MiB on disk | `search` 3.5 to 23 seconds; `affected` 0.8 to 1.8 seconds |
| `TypeScript-main`: 69,907 files, 221 MiB | not measured | 4 minutes 37 seconds (277.5 s), measured before the final memory and word-helper fixes, at peak RAM 3,053 MB: 232,802 pieces, 325,326 links, 172,983 different words, 254 MiB on disk | `search` 3.1 to 19.7 seconds; `affected` 4.7 seconds |

So on a project of that size the first build is slow, and the answers after it are fast. A second build took 2 seconds. Writing all files of the 23,000-file project out again into an empty folder took between 1 and 8 minutes. Bringing in a long Git history is slow too: about 3 commits a second, so 29,000 commits take about 3 hours.

## The other limits

- **The map of the code can miss a link,** for example when a function is handed on as a value. Treat `affected` as a strong hint.
- **Go projects with a one-word name.** When `go.mod` names the module without a dot, such as `myapp`, its own imports look like the standard library, and the map does not link them.
- **Byte for byte, with one exception.** In the 23,000-file trial, 22,916 of 22,945 files came out exactly as they went in. The other 29 hold a value that looks like a secret (most of them made-up passwords in tests). Such a value is stored masked, on purpose, so the file comes out with the mask in its place. `orchard read` names every such file and line. A project that keeps test passwords in its code will meet this. Four more files were not read at all, because the project's own `.gitignore` names them; `orchard read --no-gitignore` reads those too.
- **Secrets are found partly by guessing.** A key in a known format (a private key, a cloud key, a token with a known start) is found by its format. Any other secret is found by its shape: a name such as `password` followed by a value that looks made up. A guess can be wrong both ways: an unusual password may pass unmasked, and a harmless value may be masked. Do not treat the scanner as your only guard, and read what `orchard read` reports. The owner of a store can accept a value that was masked wrongly, by its fingerprint, with the rule `secrets.accepted` (`orchard rules set`).
- **A grant for one folder.** An AI whose grant covers only one folder cannot bring the newest `main` into its line when other folders changed too. You can do it for the AI: `orchard propose --from main --to actor/owner/helper --reason "..."`.
- **A merge is one change.** A merge made inside Scion-Orchard is stored as one change with its reason. The history is therefore shorter than the history Git would show for the same work.
- **Platforms.** It was built and tried on Windows, and all tests pass there. All tests also passed on Linux, in one run that an AI test tool made. We have its report, and did not see the run ourselves. That run was before the last small changes. Nobody has worked with it on Linux day by day, and it was never tried on macOS.
- **Review.** No outside person has checked the code.
- **AI models and AI agents.** The link to a model and the commands for an AI agent are there, but we never connected a real model or a real agent ourselves. We tested them with typed commands only. An AI test tool reported a short trial with one very small model. We did not see that trial.
- **Many people at the same moment.** An AI test tool tried it with 2, 5, 10 and 15 people who sent changes to one server at once, all on one Linux computer. We have its report, and did not see the run ourselves. No change was lost. With 15 people, half of the answers came within about 6 seconds, and the slowest took 8. More people than that, and very large stores, were never measured.
- **A review does not ask what you may read.** A person can say `orchard review CHANGE ok` to a change whose files are closed to them. So give your reviewers the right to read what they review.
- **A right on one folder, from another computer.** A clone holds the records of the whole store, so only a person who may read the whole store can make one. Someone with a right on one folder works with a link: `orchard server link`, `orchard link pull` and `orchard link push`. A link sends and brings no file of more than 4 MB. See [Separate computers](COMPANIES.md#separate-computers).
- **Search and context numbers.** In our own tests the known answer came first for 29 of 29 questions, and the full main answer was in the context 88% of the time. Those figures come from small test sets made for the tests, not from real projects.
- **What the server checks in a push.** The server does not rely on the checks of the other computer. A pushed change passes the same checks as a command on the store itself: the signature, the rights, the votes, the paths, the sizes, secrets, hidden files and edit locks. A right, an AI grant, a task or a Playbook passes the checks of its own command. The time of a change is the time of the server. Nobody can bring in a file by its id alone: they must have sent it, or be allowed to read it. In our test we sent bad requests straight to the server code. Each was refused, and a secret that was sent open was stored as a mask. The server cannot see who uses a key, and it does not look for secrets in PDF files. The files that came with a refused change can stay in the store.
- **What a signature proves.** Every change carries the signature of its author, and every undo and redo that of the person who made it. `verify` checks them all, so it finds a change in the name of another person. But someone who can write into the store folder with other tools can still put a change of *their own* on a line, past the votes. Its signature is good, and `verify` does not say that votes are missing. Let few people open the store folder.
- **Secrets in PDF files.** A secret inside a PowerPoint, Word or Excel file is found, and the file is not let in. The text of a PDF file is not looked at for secrets: in our test a PDF with a key in it was let in. Look at a PDF yourself before you add it.
- **One person alone.** The rules are made for a team: a second person approves, admins come in pairs. With `orchard rules set trusted=owner` your own changes land at once, and you still meet some warnings that are meant for companies. The MCP tools need two reviewers, so one person alone uses the commands.
- **Playbooks.** The rule that makes a step wait for a checked word is off until you turn it on.
- **Media files.** The readers of pictures, films, sound and subtitles were tried on small files made for the tests, not on a wide range of real files from many cameras and programs.
- **One known limit.** On a clone, a file so large that it travels in pieces cannot be fetched through a share.

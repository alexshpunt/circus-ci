---
name: circus-ci
description: Use when you ask what is slow in Circus or in its CI, since which commit, or whether a change makes the agent host or the page faster or slower.
---

# Questions about the speed of Circus

TOOL in this skill is the folder of the tool, three folders above this file. If a package is missing, run `npm ci --prefix TOOL` once.

## CI

1. Read the new runs: `node TOOL/cli.mjs collect`. A run needs two requests to GitHub, so do not repeat it in a loop.
2. Ask: `node TOOL/cli.mjs slow`, `changes` or `show <words>`. `--repo app` and `--workflow ci` choose the runs, `--last 20` only the last ones. `collect` and the questions write only into `TOOL/.local/`, which Git ignores.
3. A change names two commits. Read what is between them before you name a cause: `git log <before>..<after>`. A test can be slower because the program is slower, or because the test now does more: look if the commits change the test itself.
4. "nothing" with few runs, or with few runs that have times of single tests, does not prove that nothing changed. The answer names both numbers.

## The program

Look first at what is here already: `node TOOL/cli.mjs results` lists the results, and `results <file>` shows one.

These commands start a job on the build machine. Push the commit first, because the job gets it from GitHub. Start the command in the background.

| Question | Command | Time without the queue |
| --- | --- | --- |
| Did my commit change the agent host? | `node TOOL/cli.mjs bench host develop <commit>` | About 16 minutes, or 9 with `--agents 20` |
| Did the agent host become slower lately? | The same with an old commit, such as the last release, and `develop` | The same |
| Did my commit change the page? | `node TOOL/cli.mjs bench page develop <commit>` | About 6 minutes |
| Which functions are slow, or hold the memory? | `node TOOL/cli.mjs profile host <commit>`, or `page` | About 5 minutes for the host, 1 for the page |

- Believe only a difference that the table marks in bold. "none above the noise" does not prove that both are the same: a small difference needs more `--rounds`.
- In a profile, look first at the functions of the program with the libraries that they call. Then read the code of the first ones. The first column is without the functions of the program that it calls, the second with them.
- The host has the most memory while a chat with 30,000 entries opens and compacts. A comparison of a commit with itself shows only the noise.
- Tell the user the numbers before and after, and that the agents were stand-ins.

The user sees all results in the tab **Speed** of a chat in the folder `circus`.

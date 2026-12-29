# Speed of Circus

Shows what is slow in [Circus](https://github.com/alexshpunt/circus-app) and [Circus Core](https://github.com/alexshpunt/circus-core):

- In CI: which jobs, steps and tests take the most time, and which became slower since which commit.
- In the program: how fast the agent host and the page are, whether a commit changed that, and which functions take the time and the memory.

No model takes part, and the agents of the benchmarks are stand-ins. So a run costs no model calls. The tool only reports: it does not fail a check.

## Start

You need Node 22.15 or later and a login of [gh](https://cli.github.com).

```sh
npm ci
node cli.mjs collect
node cli.mjs changes --workflow ci
```

## Commands

| Command | Result |
| --- | --- |
| `collect --runs 100` | Reads the newest runs from GitHub that are not here yet. A run needs two requests |
| `slow` | The slowest jobs, steps and tests of the last 20 runs |
| `changes` | What became slower or faster, and between which commits. `--all` also shows a slowdown that is gone again |
| `show conversation` | The time of each run, for all names that hold this word |
| `bench host develop` | Measures the agent host of a commit. With two commits it compares them |
| `bench page develop` | The same for the page in Chromium |
| `profile host develop` | The functions of the agent host that take the processor, and those that hold the memory at its peak |
| `profile page develop` | The functions of the page that take the processor |
| `results` | The benchmarks and profiles that are here already. `results <file>` shows one |

`--repo`, `--workflow`, `--last`, `--limit` and `--branches` choose the runs. Run `node cli.mjs` to see all of them.

The runs stay in `.local/runs/` on your machine, also after GitHub deletes the logs.

## How it finds a change

There is no fixed limit such as "10 % slower". The noise of the runs gives the limit: the tool puts the same runs into 200 random orders and looks at the largest jump that chance makes. A change must be larger than that in 95 of 100 orders. Before this, it removes the speed of the machine: when all tests of a job are slower together, the runner was slow and not the tests.

- A change needs at least three runs after it. A small one needs more.
- A test that failed does not count, because it can have waited for its time limit.
- GitHub gives the times of jobs and steps in whole seconds. So a step that takes 0 or 1 s by chance shows no change.
- The browser checks run in parts, and a check can move to another part. So the parts count as one job.
- Two commits stand at a change, because CI does not run each commit. The cause is a commit between them, or the runner itself.

## Benchmarks and profiles

`bench host` starts the agent host of a commit with 20 and with 40 stand-in agents. They write words at the same time, and one more chat has 30,000 entries. The benchmark measures how late the words come to a window, the processor time, the memory, and the restart of the host.

`bench page` opens the page of a commit in Chromium with a chat of 600 messages. It measures the opening, the scrolling up to the first message, the steps of an agent and an answer that streams. It uses the stand-in of the checks of that commit, `checks/lib/disk-app.cjs`.

Both commits run in turns in one job, eight rounds each. The slowest quarter of the rounds of each commit does not count, because other work of the machine slows single rounds. The table marks a difference only when it is larger than what the same rounds show in random groups, in 95 of 100 of them. Compare a commit with itself to see the noise. Measure with more `--rounds` to find a smaller difference. A comparison needs at least four.

### The build machine

The benchmarks take much processor time, so they do not run on your computer. Write a program `.local/runner.sh` that runs its arguments as a command on a build machine, in a copy of the last commit of this repository, and gives back its output and exit code. That machine needs:

| For | Needs |
| --- | --- |
| All | Linux, Node 22.15 or later, Git, and a folder for the job in `TMPDIR` |
| `host` | Rust, and a program `pi-cargo-build` of your own. It runs the build command after `--` and copies the file of `--stage` out of the target folder. [bench/host/job.sh](bench/host/job.sh) shows its arguments |
| `page` | The variables of the [browser checks of Circus](https://github.com/alexshpunt/circus-app/blob/develop/docs/development.md#checks) |
| `profile host` | `perf` with the right to record, `heaptrack`, and `c++filt` of binutils 2.36 or later |

The results stay in `.local/bench/`.

## In Circus

This repository is also an extension of Circus. A chat in the folder of this tool, or in the folder `circus` above it, has the tab **Speed** with the times of CI and all results. Without Circus, run `node circus/server.mjs` and open http://localhost:41796.

## Work on it

`npm test` runs the tests with planted slowdowns. [logs/read-log.mjs](logs/read-log.mjs) reads the logs, [logs/changes.mjs](logs/changes.mjs) finds the changes, and [bench/compare.mjs](bench/compare.mjs) compares the rounds of two commits. [bench/start.mjs](bench/start.mjs) has the list of the benchmarks.

## Licence

[Apache License 2.0](LICENSE)

# CI of Circus

Shows what is slow in the CI of [Circus](https://github.com/alexshpunt/circus-app) and [Circus Core](https://github.com/alexshpunt/circus-core): which jobs, steps and tests take the most time, and which became slower since which commit. No model takes part, so the same runs always give the same answer.

Benchmarks of the program itself are not here yet.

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

`--repo`, `--workflow`, `--last`, `--limit` and `--branches` choose the runs. Run `node cli.mjs` to see all of them.

The runs stay in `.local/runs/` on your machine, also after GitHub deletes the logs.

## How it finds a change

There is no fixed limit such as "10 % slower". The noise of the runs gives the limit: the tool puts the same runs into 200 random orders and looks at the largest jump that chance makes. A change must be larger than that in 95 of 100 orders. Before this, it removes the speed of the machine: when all tests of a job are slower together, the runner was slow and not the tests.

- A change needs at least three runs after it. A small one needs more.
- A test that failed does not count, because it can have waited for its time limit.
- The browser checks run in parts, and a check can move to another part. So the parts count as one job.
- Two commits stand at a change, because CI does not run each commit. The cause is a commit between them, or the runner itself.

## Work on it

`npm test` runs the tests with planted slowdowns. [logs/read-log.mjs](logs/read-log.mjs) reads the logs, [logs/changes.mjs](logs/changes.mjs) finds the changes.

## Licence

[Apache License 2.0](LICENSE)

# Speed of Circus

[README.md](README.md) tells what this is and how to run it.

Agents develop this tool for agents. The user looks at the results and decides what to repair.

- Add data, commands and views on your own when they help to answer a question.
- This repository only measures. A repair of a slow place belongs to the repository of that place.
- Do not write a limit for "slower" by hand. It comes from the measured noise.
- This repository and its history are public. Keep names of machines, home paths and private projects out of it. The measured data stays in `.local/`.
- After a change of `logs/read-log.mjs`, compare its times with the raw logs of some runs of both repositories. After a change of the stored record, raise `FORMAT` in `logs/store.mjs`.
- After a change of a benchmark, compare a commit with itself: no difference may show. The job gets the last commit, so commit first.
- Run `npm test` before each push.
- Keep each file under 1,000 lines. Write documents and comments in plain English.
